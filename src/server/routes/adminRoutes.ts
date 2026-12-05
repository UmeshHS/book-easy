import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appointmentEvents,
  appointments,
  businesses,
  payments,
  profiles,
  staff,
  subscriptionPlans,
  subscriptions,
} from '../../db/schema.ts';
import { requireAuth, requireSuperAdmin } from '../auth.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();
router.use(requireAuth, requireSuperAdmin);

router.get('/overview', async (_req, res) => {
  try {
    await ensureSeeded();

    const [
      allBusinesses,
      allProfiles,
      allSubscriptions,
      allPlans,
      allPayments,
      recentEvents,
      [{ totalAppointments }],
    ] = await Promise.all([
      db.select().from(businesses).orderBy(desc(businesses.createdAt)),
      db.select({ id: profiles.id, email: profiles.email, fullName: profiles.fullName, role: profiles.role, createdAt: profiles.createdAt }).from(profiles),
      db.select().from(subscriptions),
      db.select().from(subscriptionPlans).orderBy(asc(subscriptionPlans.priceInr)),
      db.select().from(payments).where(eq(payments.paymentType, 'subscription')),
      db.select().from(appointmentEvents).orderBy(desc(appointmentEvents.createdAt)).limit(20),
      db.select({ totalAppointments: sql<number>`count(*)::int` }).from(appointments),
    ]);

    const staffCounts = await db
      .select({ businessId: staff.businessId, count: sql<number>`count(*)::int` })
      .from(staff)
      .where(eq(staff.isActive, true))
      .groupBy(staff.businessId);

    const apptCounts = await db
      .select({ businessId: appointments.businessId, count: sql<number>`count(*)::int` })
      .from(appointments)
      .groupBy(appointments.businessId);

    const staffCountMap = new Map(staffCounts.map((r) => [r.businessId, r.count]));
    const apptCountMap = new Map(apptCounts.map((r) => [r.businessId, r.count]));
    const planMap = new Map(allPlans.map((p) => [p.id, p]));
    const subMap = new Map(allSubscriptions.map((s) => [s.businessId, s]));
    const ownerMap = new Map(allProfiles.map((p) => [p.id, p]));

    const activeSubs = allSubscriptions.filter((s) => s.status === 'active' || s.status === 'trialing').length;
    const cancelledSubs = allSubscriptions.filter((s) => s.status === 'cancelled').length;
    const platformRevenue = allPayments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0);

    const enrichedBusinesses = allBusinesses.map((b) => {
      const sub = subMap.get(b.id);
      const plan = sub ? planMap.get(sub.planId) : null;
      const owner = ownerMap.get(b.ownerId);
      return {
        ...b,
        ownerName: owner?.fullName || 'Unknown',
        ownerEmail: owner?.email || '',
        planName: plan?.name || 'Free',
        planCode: plan?.code || 'free',
        subscriptionStatus: sub?.status || 'active',
        activeStaffCount: staffCountMap.get(b.id) || 0,
        maxStaff: plan?.maxStaff ?? 2,
        totalAppointments: apptCountMap.get(b.id) || 0,
        maxMonthlyAppointments: plan?.maxMonthlyAppointments ?? null,
      };
    });

    return res.json({
      metrics: {
        totalBusinesses: allBusinesses.length,
        totalUsers: allProfiles.length,
        activeSubscriptions: activeSubs,
        cancelledSubscriptions: cancelledSubs,
        platformRevenue,
        totalAppointments,
      },
      businesses: enrichedBusinesses,
      plans: allPlans,
      recentActivity: recentEvents,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    return res.status(500).json({ error: 'Unable to load platform administration metrics.' });
  }
});

router.patch('/businesses/:businessId/status', async (req, res) => {
  try {
    const schema = z.object({ status: z.enum(['active', 'suspended']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid business status.' });

    const [updated] = await db
      .update(businesses)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(businesses.id, req.params.businessId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Business not found.' });
    return res.json({ business: updated });
  } catch (error) {
    console.error('Suspend/reactivate business error:', error);
    return res.status(500).json({ error: 'Unable to update business account status.' });
  }
});

router.patch('/plans/:planId', async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(60).optional(),
      priceInr: z.number().int().min(0).max(500_000).optional(),
      priceUsd: z.number().int().min(0).max(10_000).optional(),
      maxStaff: z.number().int().min(1).max(500).optional(),
      maxLocations: z.number().int().min(1).max(100).optional(),
      maxMonthlyAppointments: z.number().int().min(1).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid plan configuration.' });

    const [updated] = await db
      .update(subscriptionPlans)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(subscriptionPlans.id, req.params.planId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Plan not found.' });
    return res.json({ plan: updated });
  } catch (error) {
    console.error('Update plan error:', error);
    return res.status(500).json({ error: 'Unable to update subscription plan.' });
  }
});

export default router;
