import express, { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { appointments, payments } from '../../db/schema.ts';
import { verifyRazorpaySignature, verifyStripeSignature } from '../providers.ts';

const router = Router();

router.post('/razorpay', express.text({ type: '*/*' }), async (req, res) => {
  try {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
      return res.status(503).json({
        error: 'Razorpay webhook is disabled: RAZORPAY_WEBHOOK_SECRET is not configured on the server.',
      });
    }
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const signature = req.headers['x-razorpay-signature'] as string | undefined;

    if (!verifyRazorpaySignature(rawBody, signature)) {
      return res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
    }

    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; notes?: { paymentRecordId?: string } } } };
    };

    const recordId = event.payload?.payment?.entity?.notes?.paymentRecordId;
    const providerPaymentId = event.payload?.payment?.entity?.id;

    if (event.event === 'payment.captured' && recordId) {
      const [pay] = await db
        .update(payments)
        .set({ status: 'paid', providerPaymentId: providerPaymentId || null, updatedAt: new Date() })
        .where(eq(payments.id, recordId))
        .returning();

      if (pay?.appointmentId) {
        await db
          .update(appointments)
          .set({ paymentStatus: pay.paymentType === 'deposit' ? 'deposit_paid' : 'paid', updatedAt: new Date() })
          .where(eq(appointments.id, pay.appointmentId));
      }
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Razorpay webhook error:', error);
    return res.status(400).json({ error: 'Webhook processing failed.' });
  }
});

router.post('/stripe', express.text({ type: '*/*' }), async (req, res) => {
  try {
    if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) {
      return res.status(503).json({
        error: 'Stripe webhook is disabled: STRIPE_WEBHOOK_SECRET is not configured on the server.',
      });
    }
    const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    const signature = req.headers['stripe-signature'] as string | undefined;

    if (!verifyStripeSignature(rawBody, signature)) {
      return res.status(401).json({ error: 'Invalid Stripe webhook signature.' });
    }

    const event = JSON.parse(rawBody) as {
      type?: string;
      data?: { object?: { id?: string; metadata?: { paymentRecordId?: string } } };
    };

    const recordId = event.data?.object?.metadata?.paymentRecordId;
    const providerPaymentId = event.data?.object?.id;

    if (event.type === 'checkout.session.completed' && recordId) {
      const [pay] = await db
        .update(payments)
        .set({ status: 'paid', providerPaymentId: providerPaymentId || null, updatedAt: new Date() })
        .where(eq(payments.id, recordId))
        .returning();

      if (pay?.appointmentId) {
        await db
          .update(appointments)
          .set({ paymentStatus: pay.paymentType === 'deposit' ? 'deposit_paid' : 'paid', updatedAt: new Date() })
          .where(eq(appointments.id, pay.appointmentId));
      }
    }

    return res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook error:', error);
    return res.status(400).json({ error: 'Webhook processing failed.' });
  }
});

export default router;
