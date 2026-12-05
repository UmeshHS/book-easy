import crypto from 'node:crypto';
import { and, eq, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications } from '../db/schema.ts';

export interface ProviderStatus {
  resend: { configured: boolean; fromEmail: string };
  whatsapp: { configured: boolean };
  razorpay: { configured: boolean; webhookConfigured: boolean };
  stripe: { configured: boolean; webhookConfigured: boolean };
}

export function getProviderStatus(): ProviderStatus {
  return {
    resend: {
      configured: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim()),
      fromEmail: process.env.RESEND_FROM_EMAIL || 'bookings@bookeasy.app',
    },
    whatsapp: {
      configured: Boolean(
        process.env.WHATSAPP_API_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
      ),
    },
    razorpay: {
      configured: Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()),
      webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
    },
    stripe: {
      configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
    },
  };
}

export async function dispatchNotificationRecord(params: {
  businessId: string;
  appointmentId?: string | null;
  eventType: string;
  channel: 'email' | 'whatsapp';
  recipient: string;
  subject: string;
  body: string;
  scheduledFor?: Date | null;
}) {
  // If scheduled in the future, store as 'queued' for background worker processing
  if (params.scheduledFor && params.scheduledFor.getTime() > Date.now() + 30_000) {
    const [row] = await db
      .insert(notifications)
      .values({
        businessId: params.businessId,
        appointmentId: params.appointmentId ?? null,
        eventType: params.eventType,
        channel: params.channel,
        recipient: params.recipient,
        subject: params.subject,
        body: params.body,
        status: 'queued',
        scheduledFor: params.scheduledFor,
        providerResponse: 'Scheduled for background reminder worker',
      })
      .returning();
    return row;
  }

  const delivery = await deliverImmediately(params.channel, params.recipient, params.subject, params.body);

  const [row] = await db
    .insert(notifications)
    .values({
      businessId: params.businessId,
      appointmentId: params.appointmentId ?? null,
      eventType: params.eventType,
      channel: params.channel,
      recipient: params.recipient,
      subject: params.subject,
      body: params.body,
      status: delivery.status,
      providerResponse: delivery.message,
      scheduledFor: params.scheduledFor ?? null,
      sentAt: delivery.status === 'sent' ? new Date() : null,
    })
    .returning();

  return row;
}

async function deliverImmediately(
  channel: 'email' | 'whatsapp',
  recipient: string,
  subject: string,
  body: string
): Promise<{ status: 'sent' | 'provider_not_configured' | 'failed'; message: string }> {
  if (channel === 'email') {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return {
        status: 'provider_not_configured',
        message: 'RESEND_API_KEY is not configured. Email logged but not transmitted.',
      };
    }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || 'BookEasy <bookings@bookeasy.app>',
          to: [recipient],
          subject,
          text: body,
        }),
      });
      if (!response.ok) {
        const errText = await response.text();
        return { status: 'failed', message: `Resend HTTP ${response.status}: ${errText.slice(0, 200)}` };
      }
      const data = (await response.json()) as { id?: string };
      return { status: 'sent', message: `Resend ID: ${data.id || 'accepted'}` };
    } catch (error) {
      return {
        status: 'failed',
        message: error instanceof Error ? error.message : 'Resend request failed',
      };
    }
  }

  // WhatsApp Business Cloud API
  const waToken = process.env.WHATSAPP_API_TOKEN?.trim();
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!waToken || !waPhoneId) {
    return {
      status: 'provider_not_configured',
      message: 'WHATSAPP_API_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured. Message not transmitted.',
    };
  }
  try {
    const cleanPhone = recipient.replace(/[^\d]/g, '');
    const response = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${waToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'text',
        text: { body: `${subject}\n\n${body}` },
      }),
    });
    if (!response.ok) {
      const errText = await response.text();
      return { status: 'failed', message: `WhatsApp HTTP ${response.status}: ${errText.slice(0, 200)}` };
    }
    return { status: 'sent', message: 'Dispatched via WhatsApp Business Cloud API' };
  } catch (error) {
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'WhatsApp API request failed',
    };
  }
}

export function isAnyNotificationProviderConfigured(): boolean {
  const status = getProviderStatus();
  return status.resend.configured || status.whatsapp.configured;
}

export function isPaymentProviderConfigured(provider: 'none' | 'razorpay' | 'stripe'): boolean {
  if (provider === 'none') return true;
  const status = getProviderStatus();
  return provider === 'razorpay' ? status.razorpay.configured : status.stripe.configured;
}

export async function processDueReminders(): Promise<{
  processed: number;
  sent: number;
  unconfigured: number;
  skippedReason?: string;
}> {
  if (!isAnyNotificationProviderConfigured()) {
    return {
      processed: 0,
      sent: 0,
      unconfigured: 0,
      skippedReason: 'External notification providers (Resend / WhatsApp) are not configured.',
    };
  }

  const dueRows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.status, 'queued'), lte(notifications.scheduledFor, new Date())))
    .limit(50);

  let sent = 0;
  let unconfigured = 0;

  for (const row of dueRows) {
    const result = await deliverImmediately(
      row.channel === 'whatsapp' ? 'whatsapp' : 'email',
      row.recipient,
      row.subject,
      row.body
    );
    if (result.status === 'sent') sent++;
    if (result.status === 'provider_not_configured') unconfigured++;

    await db
      .update(notifications)
      .set({
        status: result.status,
        providerResponse: result.message,
        sentAt: result.status === 'sent' ? new Date() : null,
      })
      .where(eq(notifications.id, row.id));
  }

  return { processed: dueRows.length, sent, unconfigured };
}

export function verifyRazorpaySignature(rawBody: string, signature: string | undefined): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyStripeSignature(rawBody: string, header: string | undefined): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=')));
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const a = Buffer.from(v1);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
