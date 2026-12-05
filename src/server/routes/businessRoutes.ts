import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appointmentEvents,
  appointments,
  blockedDates,
  businessMembers,
  businessSettings,
  businesses,
  customers,
  notifications,
  payments,
  services,
  staff,
  staffAvailability,
  staffServices,
  subscriptionPlans,
  subscriptions,
  workingHours,
} from '../../db/schema.ts';
import {
  checkSubscriptionLimit,
  formatMinutesToTime,
  getTimezoneOffsetMinutes,
  hasTimeConflict,
  localDateTimeToUtc,
  parseTimeToMinutes,
  sanitizeCsvCell,
  slugifyBusinessName,
} from '../../lib/scheduling.ts';
import { AuthRequest, requireAuth, requireBusinessAccess } from '../auth.ts';
import { dispatchNotificationRecord, getProviderStatus, processDueReminders } from '../providers.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();
router.use(requireAuth);

// Business Onboarding Creation
const createBusinessSchema = z.object({
  name: z.string().trim().min(2, 'Business name is required').max(120),
  slug: z.string().trim().max(64).optional(),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional().default(''),
  logoUrl: z.string().trim().max(500).optional().nullable(),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#2563EB'),
  phone: z.string().trim().min(5, 'Phone number is required').max(32),
  email: z.string().trim().email('Valid business email is required').max(180),
  address: z.string().trim().min(3, 'Address is required').max(300),
  country: z.string().trim().min(2).max(80).default('India'),
  timezone: z.string().trim().min(2).max(80).default('Asia/Kolkata'),
  currency: z.string().trim().min(3).max(6).default('INR'),
  workingDays: z.array(z.number().int().min(0).max(6)).optional(),
  openTime: z.string().regex(/^\d{2}:\d{2}$/).optional().default('09:00'),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/).optional().default('18:00'),
});

router.post('/', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    if (!req.profile) return res.status(401).json({ error: 'Unauthorized' });

    const parsed = createBusinessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid onboarding details' });
    }

    const baseSlug = slugifyBusinessName(parsed.data.slug || parsed.data.name);
    let finalSlug = baseSlug;
    const slugCheck = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, finalSlug)).limit(1);
    if (slugCheck.length > 0) {
      finalSlug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const [freePlan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, 'free')).limit(1);
    if (!freePlan) {
      return res.status(500).json({ error: 'Default Free plan not initialized.' });
    }

    const [createdBiz] = await db
      .insert(businesses)
      .values({
        ownerId: req.profile.id,
        name: parsed.data.name,
        slug: finalSlug,
        category: parsed.data.category,
        description: parsed.data.description,
        logoUrl: parsed.data.logoUrl || null,
        brandColor: parsed.data.brandColor,
        phone: parsed.data.phone,
        email: parsed.data.email,
        address: parsed.data.address,
        country: parsed.data.country,
        timezone: parsed.data.timezone,
        currency: parsed.data.currency,
        status: 'active',
        onboardingCompleted: true,
      })
      .returning();

    await db.insert(businessMembers).values({
      businessId: createdBiz.id,
      profileId: req.profile.id,
      role: 'business_owner',
      isActive: true,
    });

    await db.insert(businessSettings).values({
      businessId: createdBiz.id,
    });

    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    await db.insert(subscriptions).values({
      businessId: createdBiz.id,
      planId: freePlan.id,
      status: 'active',
      billingCycle: 'monthly',
      currentPeriodStart: new Date(),
      currentPeriodEnd: periodEnd,
    });

    const openDays = new Set(parsed.data.workingDays ?? [1, 2, 3, 4, 5, 6]);
    const hoursRows = [];
    for (let day = 0; day <= 6; day++) {
      hoursRows.push({
        businessId: createdBiz.id,
        dayOfWeek: day,
        isOpen: openDays.has(day),
        openTime: parsed.data.openTime,
        closeTime: parsed.data.closeTime,
      });
    }
    await db.insert(workingHours).values(hoursRows);

    // Add owner as initial staff member so they can immediately take bookings
    const [initialStaff] = await db
      .insert(staff)
      .values({
        businessId: createdBiz.id,
        profileId: req.profile.id,
        name: req.profile.fullName,
        email: req.profile.email,
        phone: parsed.data.phone,
        title: 'Owner & Lead Specialist',
        isActive: true,
      })
      .returning();

    const staffAvailRows = [];
    for (let day = 0; day <= 6; day++) {
      staffAvailRows.push({
        businessId: createdBiz.id,
        staffId: initialStaff.id,
        dayOfWeek: day,
        isAvailable: openDays.has(day),
        startTime: parsed.data.openTime,
        endTime: parsed.data.closeTime,
      });
    }
    await db.insert(staffAvailability).values(staffAvailRows);

    // Seed 1 starter consultation service so their public booking page works immediately
    const [starterService] = await db
      .insert(services)
      .values({
        businessId: createdBiz.id,
        name: 'Standard Consultation',
        description: 'Initial 30-minute appointment session.',
        category: parsed.data.category,
        price: parsed.data.currency === 'INR' ? 500 : 25,
        durationMinutes: 30,
        bufferMinutes: 10,
        isActive: true,
      })
      .returning();

    await db.insert(staffServices).values({
      businessId: createdBiz.id,
      staffId: initialStaff.id,
      serviceId: starterService.id,
    });

    return res.status(201).json({ business: { ...createdBiz, memberRole: 'business_owner' } });
  } catch (error) {
    console.error('Onboarding business create error:', error);
    return res.status(500).json({ error: 'Unable to create business workspace.' });
  }
});

// Workspace Bootstrap
router.get('/:businessId/bootstrap', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    const [settings] = await db.select().from(businessSettings).where(eq(businessSettings.businessId, businessId)).limit(1);
    const [subJoin] = await db
      .select({ subscription: subscriptions, plan: subscriptionPlans })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .where(eq(subscriptions.businessId, businessId))
      .limit(1);

    const [bizServices, bizStaff, bizStaffServices, bizHours, bizBlocked, staffAvail] = await Promise.all([
      db.select().from(services).where(eq(services.businessId, businessId)).orderBy(asc(services.name)),
      db.select().from(staff).where(eq(staff.businessId, businessId)).orderBy(asc(staff.name)),
      db.select().from(staffServices).where(eq(staffServices.businessId, businessId)),
      db.select().from(workingHours).where(eq(workingHours.businessId, businessId)).orderBy(asc(workingHours.dayOfWeek)),
      db.select().from(blockedDates).where(eq(blockedDates.businessId, businessId)).orderBy(asc(blockedDates.date)),
      db.select().from(staffAvailability).where(eq(staffAvailability.businessId, businessId)),
    ]);

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [{ monthlyAppts }] = await db
      .select({ monthlyAppts: sql<number>`count(*)::int` })
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, businessId),
          gte(appointments.createdAt, monthStart),
          ne(appointments.status, 'cancelled')
        )
      );

    return res.json({
      business: biz,
      memberRole: req.profile?.role === 'super_admin' ? 'super_admin' : req.businessMember?.role || 'staff',
      settings,
      subscription: subJoin?.subscription || null,
      plan: subJoin?.plan || null,
      usage: {
        activeStaffCount: bizStaff.filter((s) => s.isActive).length,
        monthlyAppointmentsCount: monthlyAppts,
      },
      services: bizServices,
      staff: bizStaff,
      staffServices: bizStaffServices,
      staffAvailability: staffAvail,
      workingHours: bizHours,
      blockedDates: bizBlocked,
      providers: getProviderStatus(),
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    return res.status(500).json({ error: 'Unable to load workspace data.' });
  }
});

// Update Business Profile
router.patch(
  '/:businessId',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        name: z.string().trim().min(2).max(120).optional(),
        slug: z.string().trim().min(2).max(64).optional(),
        category: z.string().trim().min(2).max(80).optional(),
        description: z.string().trim().max(1000).optional(),
        logoUrl: z.string().trim().max(500).nullable().optional(),
        brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        phone: z.string().trim().max(32).optional(),
        email: z.string().trim().email().max(180).optional(),
        address: z.string().trim().max(300).optional(),
        country: z.string().trim().max(80).optional(),
        timezone: z.string().trim().max(80).optional(),
        currency: z.string().trim().min(3).max(6).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid business profile' });
      }

      const updateData: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
      if (parsed.data.slug) {
        const cleanSlug = slugifyBusinessName(parsed.data.slug);
        const dup = await db
          .select({ id: businesses.id })
          .from(businesses)
          .where(and(eq(businesses.slug, cleanSlug), ne(businesses.id, businessId)))
          .limit(1);
        if (dup.length > 0) {
          return res.status(409).json({ error: 'This booking URL slug is already taken.' });
        }
        updateData.slug = cleanSlug;
      }

      const [updated] = await db
        .update(businesses)
        .set(updateData)
        .where(eq(businesses.id, businessId))
        .returning();

      return res.json({ business: updated });
    } catch (error) {
      console.error('Update business error:', error);
      return res.status(500).json({ error: 'Unable to update business profile.' });
    }
  }
);

// Update Business Settings
router.patch(
  '/:businessId/settings',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        slotIntervalMinutes: z.number().int().min(10).max(120).optional(),
        minAdvanceMinutes: z.number().int().min(0).max(10080).optional(),
        maxAdvanceDays: z.number().int().min(1).max(365).optional(),
        defaultBufferMinutes: z.number().int().min(0).max(120).optional(),
        cancellationPolicyHours: z.number().int().min(0).max(168).optional(),
        cancellationPolicyText: z.string().trim().max(500).optional(),
        autoConfirmBookings: z.boolean().optional(),
        onlinePaymentsEnabled: z.boolean().optional(),
        depositPercent: z.number().int().min(0).max(100).optional(),
        paymentProvider: z.enum(['none', 'razorpay', 'stripe']).optional(),
        reminderHoursBefore: z.array(z.number().int().min(1).max(168)).optional(),
        emailNotificationsEnabled: z.boolean().optional(),
        whatsappEnabled: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
      }

      const providers = getProviderStatus();
      if (parsed.data.whatsappEnabled === true && !providers.whatsapp.configured) {
        return res.status(400).json({
          error:
            'WhatsApp Business API is not configured yet. Set WHATSAPP_API_TOKEN and WHATSAPP_PHONE_NUMBER_ID in server environment variables to enable it.',
        });
      }
      if (parsed.data.paymentProvider === 'razorpay' && !providers.razorpay.configured) {
        return res.status(400).json({
          error:
            'Razorpay is not configured yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables to enable it.',
        });
      }
      if (parsed.data.paymentProvider === 'stripe' && !providers.stripe.configured) {
        return res.status(400).json({
          error:
            'Stripe is not configured yet. Set STRIPE_SECRET_KEY in server environment variables to enable it.',
        });
      }
      if (
        parsed.data.onlinePaymentsEnabled === true &&
        !providers.razorpay.configured &&
        !providers.stripe.configured
      ) {
        return res.status(400).json({
          error:
            'Online payments cannot be enabled until Razorpay or Stripe credentials are configured on the server.',
        });
      }

      const [updated] = await db
        .update(businessSettings)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(businessSettings.businessId, businessId))
        .returning();

      return res.json({ settings: updated });
    } catch (error) {
      console.error('Update settings error:', error);
      return res.status(500).json({ error: 'Unable to save settings.' });
    }
  }
);

// Update Working Hours
router.put(
  '/:businessId/working-hours',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        hours: z.array(
          z.object({
            dayOfWeek: z.number().int().min(0).max(6),
            isOpen: z.boolean(),
            openTime: z.string().regex(/^\d{2}:\d{2}$/),
            closeTime: z.string().regex(/^\d{2}:\d{2}$/),
            breakStart: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
            breakEnd: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
          })
        ),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid working hours format.' });
      }

      for (const h of parsed.data.hours) {
        await db
          .insert(workingHours)
          .values({
            businessId,
            dayOfWeek: h.dayOfWeek,
            isOpen: h.isOpen,
            openTime: h.openTime,
            closeTime: h.closeTime,
            breakStart: h.breakStart || null,
            breakEnd: h.breakEnd || null,
          })
          .onConflictDoUpdate({
            target: [workingHours.businessId, workingHours.dayOfWeek],
            set: {
              isOpen: h.isOpen,
              openTime: h.openTime,
              closeTime: h.closeTime,
              breakStart: h.breakStart || null,
              breakEnd: h.breakEnd || null,
            },
          });
      }

      const updated = await db
        .select()
        .from(workingHours)
        .where(eq(workingHours.businessId, businessId))
        .orderBy(asc(workingHours.dayOfWeek));

      return res.json({ workingHours: updated });
    } catch (error) {
      console.error('Working hours update error:', error);
      return res.status(500).json({ error: 'Unable to update working hours.' });
    }
  }
);

// Blocked Dates (Holidays & Leave)
router.post(
  '/:businessId/blocked-dates',
  requireBusinessAccess(['business_owner', 'business_manager', 'staff']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        staffId: z.string().uuid().nullable().optional(),
        reason: z.string().trim().min(2).max(160),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Valid date and reason are required.' });
      }

      const [created] = await db
        .insert(blockedDates)
        .values({
          businessId,
          staffId: parsed.data.staffId || null,
          date: parsed.data.date,
          reason: parsed.data.reason,
        })
        .returning();

      return res.status(201).json({ blockedDate: created });
    } catch (error) {
      console.error('Create blocked date error:', error);
      return res.status(500).json({ error: 'Unable to add blocked date.' });
    }
  }
);

router.delete(
  '/:businessId/blocked-dates/:id',
  requireBusinessAccess(['business_owner', 'business_manager', 'staff']),
  async (req: AuthRequest, res) => {
    try {
      await db
        .delete(blockedDates)
        .where(and(eq(blockedDates.id, req.params.id), eq(blockedDates.businessId, req.params.businessId)));
      return res.json({ ok: true });
    } catch (error) {
      console.error('Delete blocked date error:', error);
      return res.status(500).json({ error: 'Unable to remove blocked date.' });
    }
  }
);

// SERVICES CRUD
const serviceSchema = z.object({
  name: z.string().trim().min(2, 'Service name is required').max(120),
  description: z.string().trim().max(800).optional().default(''),
  category: z.string().trim().max(80).optional().default('General'),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  price: z.number().int().min(0).max(1_000_000),
  durationMinutes: z.number().int().min(5).max(480),
  bufferMinutes: z.number().int().min(0).max(120).optional().default(0),
  isActive: z.boolean().optional().default(true),
  staffIds: z.array(z.string().uuid()).optional(),
});

router.post(
  '/:businessId/services',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const parsed = serviceSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service data' });
      }

      const [created] = await db
        .insert(services)
        .values({
          businessId,
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          imageUrl: parsed.data.imageUrl || null,
          price: parsed.data.price,
          durationMinutes: parsed.data.durationMinutes,
          bufferMinutes: parsed.data.bufferMinutes,
          isActive: parsed.data.isActive,
        })
        .returning();

      if (parsed.data.staffIds && parsed.data.staffIds.length > 0) {
        await db
          .insert(staffServices)
          .values(parsed.data.staffIds.map((staffId) => ({ businessId, staffId, serviceId: created.id })))
          .onConflictDoNothing();
      }

      return res.status(201).json({ service: created });
    } catch (error) {
      console.error('Create service error:', error);
      return res.status(500).json({ error: 'Unable to create service.' });
    }
  }
);

router.patch(
  '/:businessId/services/:serviceId',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const { businessId, serviceId } = req.params;
      const parsed = serviceSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service update' });
      }

      const { staffIds, ...fields } = parsed.data;
      const [updated] = await db
        .update(services)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)))
        .returning();

      if (!updated) return res.status(404).json({ error: 'Service not found.' });

      if (staffIds) {
        await db
          .delete(staffServices)
          .where(and(eq(staffServices.businessId, businessId), eq(staffServices.serviceId, serviceId)));
        if (staffIds.length > 0) {
          await db
            .insert(staffServices)
            .values(staffIds.map((staffId) => ({ businessId, staffId, serviceId })))
            .onConflictDoNothing();
        }
      }

      return res.json({ service: updated });
    } catch (error) {
      console.error('Update service error:', error);
      return res.status(500).json({ error: 'Unable to update service.' });
    }
  }
);

router.delete(
  '/:businessId/services/:serviceId',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const { businessId, serviceId } = req.params;
      const linked = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(and(eq(appointments.businessId, businessId), eq(appointments.serviceId, serviceId)))
        .limit(1);

      if (linked.length > 0) {
        // Deactivate instead of breaking historical appointment foreign keys
        const [deactivated] = await db
          .update(services)
          .set({ isActive: false, updatedAt: new Date() })
          .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)))
          .returning();
        return res.json({ archived: true, service: deactivated });
      }

      await db
        .delete(services)
        .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)));
      return res.json({ deleted: true });
    } catch (error) {
      console.error('Delete service error:', error);
      return res.status(500).json({ error: 'Unable to delete service.' });
    }
  }
);

// STAFF CRUD (with backend subscription staff limit enforcement)
const staffSchema = z.object({
  name: z.string().trim().min(2, 'Staff name is required').max(120),
  email: z.string().trim().email('Valid staff email is required').max(180),
  phone: z.string().trim().max(32).optional().default(''),
  title: z.string().trim().max(100).optional().default('Specialist'),
  bio: z.string().trim().max(500).optional().default(''),
  isActive: z.boolean().optional().default(true),
  serviceIds: z.array(z.string().uuid()).optional(),
  availability: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        isAvailable: z.boolean(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        breakStart: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        breakEnd: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
      })
    )
    .optional(),
});

router.post(
  '/:businessId/staff',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const parsed = staffSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff details' });
      }

      // Enforce subscription maxStaff limit on the backend!
      const [subRow] = await db
        .select({ plan: subscriptionPlans })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(eq(subscriptions.businessId, businessId))
        .limit(1);

      if (subRow) {
        const [{ activeStaffCount }] = await db
          .select({ activeStaffCount: sql<number>`count(*)::int` })
          .from(staff)
          .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));

        const check = checkSubscriptionLimit({
          maxLimit: subRow.plan.maxStaff,
          currentUsage: activeStaffCount,
        });
        if (!check.allowed) {
          return res.status(403).json({
            error: `Your ${subRow.plan.name} plan allows up to ${subRow.plan.maxStaff} active staff members. Upgrade your plan in Billing to add more staff.`,
            code: 'STAFF_LIMIT_REACHED',
          });
        }
      }

      const [created] = await db
        .insert(staff)
        .values({
          businessId,
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          phone: parsed.data.phone,
          title: parsed.data.title,
          bio: parsed.data.bio,
          isActive: parsed.data.isActive,
        })
        .returning();

      if (parsed.data.serviceIds && parsed.data.serviceIds.length > 0) {
        await db
          .insert(staffServices)
          .values(parsed.data.serviceIds.map((serviceId) => ({ businessId, staffId: created.id, serviceId })))
          .onConflictDoNothing();
      }

      // Copy business working hours as default availability unless provided
      if (parsed.data.availability && parsed.data.availability.length > 0) {
        await db.insert(staffAvailability).values(
          parsed.data.availability.map((a) => ({
            businessId,
            staffId: created.id,
            dayOfWeek: a.dayOfWeek,
            isAvailable: a.isAvailable,
            startTime: a.startTime,
            endTime: a.endTime,
            breakStart: a.breakStart || null,
            breakEnd: a.breakEnd || null,
          }))
        );
      } else {
        const bizHours = await db.select().from(workingHours).where(eq(workingHours.businessId, businessId));
        if (bizHours.length > 0) {
          await db.insert(staffAvailability).values(
            bizHours.map((h) => ({
              businessId,
              staffId: created.id,
              dayOfWeek: h.dayOfWeek,
              isAvailable: h.isOpen,
              startTime: h.openTime,
              endTime: h.closeTime,
              breakStart: h.breakStart,
              breakEnd: h.breakEnd,
            }))
          );
        }
      }

      return res.status(201).json({ staff: created });
    } catch (error) {
      console.error('Create staff error:', error);
      return res.status(500).json({ error: 'Unable to add staff member.' });
    }
  }
);

router.patch(
  '/:businessId/staff/:staffId',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const { businessId, staffId } = req.params;
      const parsed = staffSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff update' });
      }

      const [existing] = await db
        .select()
        .from(staff)
        .where(and(eq(staff.id, staffId), eq(staff.businessId, businessId)))
        .limit(1);
      if (!existing) return res.status(404).json({ error: 'Staff member not found.' });

      // Check staff limit if re-activating an inactive staff member
      if (parsed.data.isActive === true && !existing.isActive) {
        const [subRow] = await db
          .select({ plan: subscriptionPlans })
          .from(subscriptions)
          .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
          .where(eq(subscriptions.businessId, businessId))
          .limit(1);

        if (subRow) {
          const [{ activeStaffCount }] = await db
            .select({ activeStaffCount: sql<number>`count(*)::int` })
            .from(staff)
            .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));
          if (activeStaffCount >= subRow.plan.maxStaff) {
            return res.status(403).json({
              error: `Your ${subRow.plan.name} plan allows up to ${subRow.plan.maxStaff} active staff members.`,
            });
          }
        }
      }

      const { serviceIds, availability, ...fields } = parsed.data;
      const [updated] = await db
        .update(staff)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(staff.id, staffId), eq(staff.businessId, businessId)))
        .returning();

      if (serviceIds) {
        await db
          .delete(staffServices)
          .where(and(eq(staffServices.businessId, businessId), eq(staffServices.staffId, staffId)));
        if (serviceIds.length > 0) {
          await db
            .insert(staffServices)
            .values(serviceIds.map((serviceId) => ({ businessId, staffId, serviceId })))
            .onConflictDoNothing();
        }
      }

      if (availability) {
        for (const a of availability) {
          await db
            .insert(staffAvailability)
            .values({
              businessId,
              staffId,
              dayOfWeek: a.dayOfWeek,
              isAvailable: a.isAvailable,
              startTime: a.startTime,
              endTime: a.endTime,
              breakStart: a.breakStart || null,
              breakEnd: a.breakEnd || null,
            })
            .onConflictDoUpdate({
              target: [staffAvailability.staffId, staffAvailability.dayOfWeek],
              set: {
                isAvailable: a.isAvailable,
                startTime: a.startTime,
                endTime: a.endTime,
                breakStart: a.breakStart || null,
                breakEnd: a.breakEnd || null,
              },
            });
        }
      }

      return res.json({ staff: updated });
    } catch (error) {
      console.error('Update staff error:', error);
      return res.status(500).json({ error: 'Unable to update staff member.' });
    }
  }
);

// APPOINTMENTS LIST, MANUAL CREATE, UPDATE, EXPORT
router.get('/:businessId/appointments', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const status = String(req.query.status || '').trim();
    const staffId = String(req.query.staffId || '').trim();
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();

    const conditions = [eq(appointments.businessId, businessId)];
    if (status && status !== 'all') conditions.push(eq(appointments.status, status));
    if (staffId && staffId !== 'all') conditions.push(eq(appointments.staffId, staffId));
    if (from) conditions.push(gte(appointments.appointmentDate, from));
    if (to) conditions.push(lte(appointments.appointmentDate, to));

    const rows = await db
      .select({
        appointment: appointments,
        serviceName: services.name,
        staffName: staff.name,
        customerName: customers.fullName,
        customerEmail: customers.email,
        customerPhone: customers.phone,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .where(and(...conditions))
      .orderBy(desc(appointments.appointmentDate), asc(appointments.startTime));

    let items = rows.map((r) => ({
      ...r.appointment,
      serviceName: r.serviceName,
      staffName: r.staffName,
      customerName: r.customerName,
      customerEmail: r.customerEmail,
      customerPhone: r.customerPhone,
    }));

    if (search) {
      items = items.filter(
        (a) =>
          a.customerName.toLowerCase().includes(search) ||
          a.bookingRef.toLowerCase().includes(search) ||
          a.serviceName.toLowerCase().includes(search) ||
          a.customerEmail.toLowerCase().includes(search)
      );
    }

    return res.json({ appointments: items });
  } catch (error) {
    console.error('List appointments error:', error);
    return res.status(500).json({ error: 'Unable to load appointments.' });
  }
});

router.get('/:businessId/appointments/export.csv', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const rows = await db
      .select({
        appointment: appointments,
        serviceName: services.name,
        staffName: staff.name,
        customerName: customers.fullName,
        customerEmail: customers.email,
        customerPhone: customers.phone,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .where(eq(appointments.businessId, businessId))
      .orderBy(desc(appointments.appointmentDate), asc(appointments.startTime));

    const header = [
      'Booking Ref',
      'Date',
      'Start Time',
      'End Time',
      'Status',
      'Payment Status',
      'Service',
      'Staff',
      'Customer Name',
      'Customer Email',
      'Customer Phone',
      'Price',
      'Currency',
      'Source',
      'Notes',
    ]
      .map(sanitizeCsvCell)
      .join(',');

    const lines = rows.map((r) =>
      [
        r.appointment.bookingRef,
        r.appointment.appointmentDate,
        r.appointment.startTime,
        r.appointment.endTime,
        r.appointment.status,
        r.appointment.paymentStatus,
        r.serviceName,
        r.staffName,
        r.customerName,
        r.customerEmail,
        r.customerPhone,
        r.appointment.price,
        r.appointment.currency,
        r.appointment.source,
        r.appointment.notes,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bookeasy-appointments.csv"');
    return res.send([header, ...lines].join('\n'));
  } catch (error) {
    console.error('CSV export error:', error);
    return res.status(500).json({ error: 'Unable to export booking report.' });
  }
});

router.get('/:businessId/appointments/:appointmentId/events', requireBusinessAccess(), async (req, res) => {
  try {
    const events = await db
      .select()
      .from(appointmentEvents)
      .where(
        and(
          eq(appointmentEvents.businessId, req.params.businessId),
          eq(appointmentEvents.appointmentId, req.params.appointmentId)
        )
      )
      .orderBy(desc(appointmentEvents.createdAt));
    return res.json({ events });
  } catch (error) {
    console.error('Appointment events error:', error);
    return res.status(500).json({ error: 'Unable to load appointment history.' });
  }
});

const manualBookingSchema = z.object({
  serviceId: z.string().uuid(),
  staffId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().max(180),
  customerPhone: z.string().trim().max(32).optional().default(''),
  status: z.enum(['pending', 'confirmed']).optional().default('confirmed'),
  notes: z.string().trim().max(500).optional().default(''),
});

router.post('/:businessId/appointments', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const parsed = manualBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment details' });
    }

    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    const [svc] = await db
      .select()
      .from(services)
      .where(and(eq(services.id, parsed.data.serviceId), eq(services.businessId, businessId)))
      .limit(1);
    const [st] = await db
      .select()
      .from(staff)
      .where(and(eq(staff.id, parsed.data.staffId), eq(staff.businessId, businessId)))
      .limit(1);

    if (!biz || !svc || !st) {
      return res.status(404).json({ error: 'Business, service, or staff member not found.' });
    }

    // Enforce monthly subscription limit
    const [subRow] = await db
      .select({ plan: subscriptionPlans })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .where(eq(subscriptions.businessId, businessId))
      .limit(1);

    if (subRow?.plan.maxMonthlyAppointments !== null && subRow?.plan.maxMonthlyAppointments !== undefined) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(appointments)
        .where(
          and(
            eq(appointments.businessId, businessId),
            gte(appointments.createdAt, monthStart),
            ne(appointments.status, 'cancelled')
          )
        );
      if (count >= subRow.plan.maxMonthlyAppointments) {
        return res.status(403).json({
          error: `Monthly appointment limit (${subRow.plan.maxMonthlyAppointments}) reached on your ${subRow.plan.name} plan. Upgrade in Billing.`,
        });
      }
    }

    const startMin = parseTimeToMinutes(parsed.data.startTime);
    const endTime = formatMinutesToTime(startMin + svc.durationMinutes);
    const tzOffset = getTimezoneOffsetMinutes(biz.timezone || 'Asia/Kolkata');
    const startAt = localDateTimeToUtc(parsed.data.date, parsed.data.startTime, tzOffset);
    const endAt = localDateTimeToUtc(parsed.data.date, endTime, tzOffset);

    const txRes = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM staff WHERE id = ${st.id} FOR UPDATE`);
      const sameDay = await tx
        .select({
          staffId: appointments.staffId,
          startTime: appointments.startTime,
          endTime: appointments.endTime,
          bufferMinutes: appointments.bufferMinutes,
          status: appointments.status,
        })
        .from(appointments)
        .where(and(eq(appointments.businessId, businessId), eq(appointments.appointmentDate, parsed.data.date)));

      if (hasTimeConflict(startMin, svc.durationMinutes, svc.bufferMinutes, sameDay, st.id)) {
        return { conflict: true as const };
      }

      const [cust] = await tx
        .insert(customers)
        .values({
          businessId,
          fullName: parsed.data.customerName,
          email: parsed.data.customerEmail.toLowerCase(),
          phone: parsed.data.customerPhone,
          totalAppointments: 1,
          totalSpent: svc.price,
          lastAppointmentAt: startAt,
        })
        .onConflictDoUpdate({
          target: [customers.businessId, customers.email],
          set: {
            fullName: parsed.data.customerName,
            phone: parsed.data.customerPhone || sql`${customers.phone}`,
            totalAppointments: sql`${customers.totalAppointments} + 1`,
            totalSpent: sql`${customers.totalSpent} + ${svc.price}`,
            lastAppointmentAt: startAt,
            updatedAt: new Date(),
          },
        })
        .returning();

      const bookingRef = `BKE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const manageToken = crypto.randomBytes(32).toString('hex');

      const [appt] = await tx
        .insert(appointments)
        .values({
          businessId,
          bookingRef,
          manageToken,
          serviceId: svc.id,
          staffId: st.id,
          customerId: cust.id,
          appointmentDate: parsed.data.date,
          startTime: parsed.data.startTime,
          endTime,
          startAt,
          endAt,
          durationMinutes: svc.durationMinutes,
          bufferMinutes: svc.bufferMinutes,
          price: svc.price,
          currency: biz.currency,
          status: parsed.data.status,
          paymentStatus: 'unpaid',
          notes: parsed.data.notes,
          source: 'manual',
        })
        .returning();

      await tx.insert(appointmentEvents).values({
        businessId,
        appointmentId: appt.id,
        eventType: 'created',
        actor: req.profile?.fullName || 'Staff',
        details: { source: 'manual', status: parsed.data.status },
      });

      return { conflict: false as const, appt, cust };
    });

    if (txRes.conflict) {
      return res.status(409).json({
        error: `${st.name} already has a conflicting appointment during ${parsed.data.startTime}–${endTime}.`,
      });
    }

    await dispatchNotificationRecord({
      businessId,
      appointmentId: txRes.appt.id,
      eventType: 'booking_confirmation',
      channel: 'email',
      recipient: txRes.cust.email,
      subject: `Appointment Scheduled — ${biz.name} (${txRes.appt.bookingRef})`,
      body: `Hi ${txRes.cust.fullName}, your ${svc.name} with ${st.name} is booked for ${parsed.data.date} at ${parsed.data.startTime}.`,
    });

    return res.status(201).json({ appointment: txRes.appt });
  } catch (error) {
    console.error('Manual appointment create error:', error);
    return res.status(500).json({ error: 'Unable to create appointment.' });
  }
});

router.patch('/:businessId/appointments/:appointmentId', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const { businessId, appointmentId } = req.params;
    const schema = z.object({
      status: z.enum(['pending', 'confirmed', 'completed', 'cancelled', 'no_show']).optional(),
      paymentStatus: z.enum(['unpaid', 'deposit_paid', 'paid', 'refunded']).optional(),
      appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      staffId: z.string().uuid().optional(),
      notes: z.string().trim().max(500).optional(),
      cancellationReason: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data' });
    }

    const [existing] = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.businessId, businessId)))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Appointment not found.' });

    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    const [cust] = await db.select().from(customers).where(eq(customers.id, existing.customerId)).limit(1);

    const newDate = parsed.data.appointmentDate ?? existing.appointmentDate;
    const newStartTime = parsed.data.startTime ?? existing.startTime;
    const newStaffId = parsed.data.staffId ?? existing.staffId;
    if (parsed.data.staffId && parsed.data.staffId !== existing.staffId) {
      const [validStaff] = await db
        .select({ id: staff.id })
        .from(staff)
        .where(and(eq(staff.id, parsed.data.staffId), eq(staff.businessId, businessId)))
        .limit(1);
      if (!validStaff) {
        return res.status(400).json({ error: 'Selected staff member does not belong to this business.' });
      }
    }
    const isRescheduling =
      newDate !== existing.appointmentDate ||
      newStartTime !== existing.startTime ||
      newStaffId !== existing.staffId;

    const startMin = parseTimeToMinutes(newStartTime);
    const newEndTime = formatMinutesToTime(startMin + existing.durationMinutes);
    const tzOffset = getTimezoneOffsetMinutes(biz?.timezone || 'Asia/Kolkata');
    const newStartAt = localDateTimeToUtc(newDate, newStartTime, tzOffset);
    const newEndAt = localDateTimeToUtc(newDate, newEndTime, tzOffset);

    const txResult = await db.transaction(async (tx) => {
      if (isRescheduling) {
        await tx.execute(sql`SELECT id FROM staff WHERE id = ${newStaffId} FOR UPDATE`);
        const sameDay = await tx
          .select({
            staffId: appointments.staffId,
            startTime: appointments.startTime,
            endTime: appointments.endTime,
            bufferMinutes: appointments.bufferMinutes,
            status: appointments.status,
          })
          .from(appointments)
          .where(
            and(
              eq(appointments.businessId, businessId),
              eq(appointments.appointmentDate, newDate),
              ne(appointments.id, appointmentId)
            )
          );

        if (hasTimeConflict(startMin, existing.durationMinutes, existing.bufferMinutes, sameDay, newStaffId)) {
          return { conflict: true as const };
        }
      }

      const [updated] = await tx
        .update(appointments)
        .set({
          status: parsed.data.status ?? existing.status,
          paymentStatus: parsed.data.paymentStatus ?? existing.paymentStatus,
          appointmentDate: newDate,
          startTime: newStartTime,
          endTime: newEndTime,
          startAt: newStartAt,
          endAt: newEndAt,
          staffId: newStaffId,
          notes: parsed.data.notes ?? existing.notes,
          cancellationReason: parsed.data.cancellationReason ?? existing.cancellationReason,
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, appointmentId))
        .returning();

      const eventType = isRescheduling
        ? 'rescheduled'
        : parsed.data.status && parsed.data.status !== existing.status
        ? parsed.data.status
        : 'edited';

      await tx.insert(appointmentEvents).values({
        businessId,
        appointmentId,
        eventType,
        actor: req.profile?.fullName || 'Staff',
        details: parsed.data,
      });

      return { conflict: false as const, updated, eventType };
    });

    if (txResult.conflict) {
      return res.status(409).json({ error: 'Selected time conflicts with an existing booking for this staff member.' });
    }

    if (cust && biz && ['confirmed', 'cancelled', 'completed', 'rescheduled'].includes(txResult.eventType)) {
      const eventMap: Record<string, string> = {
        confirmed: 'booking_confirmation',
        cancelled: 'cancellation',
        completed: 'completion',
        rescheduled: 'reschedule',
      };
      await dispatchNotificationRecord({
        businessId,
        appointmentId,
        eventType: eventMap[txResult.eventType] || 'booking_confirmation',
        channel: 'email',
        recipient: cust.email,
        subject: `Appointment ${txResult.eventType} — ${biz.name} (${existing.bookingRef})`,
        body: `Your appointment (${existing.bookingRef}) is now ${txResult.updated.status} for ${txResult.updated.appointmentDate} at ${txResult.updated.startTime}.`,
      });
    }

    return res.json({ appointment: txResult.updated });
  } catch (error) {
    console.error('Update appointment error:', error);
    return res.status(500).json({ error: 'Unable to update appointment.' });
  }
});

// CUSTOMERS CRM (Strictly Tenant Isolated)
router.get('/:businessId/customers', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const search = String(req.query.search || '').trim().toLowerCase();

    const list = await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, businessId))
      .orderBy(desc(customers.lastAppointmentAt), desc(customers.createdAt));

    const filtered = search
      ? list.filter(
          (c) =>
            c.fullName.toLowerCase().includes(search) ||
            c.email.toLowerCase().includes(search) ||
            c.phone.toLowerCase().includes(search)
        )
      : list;

    return res.json({ customers: filtered });
  } catch (error) {
    console.error('Customers list error:', error);
    return res.status(500).json({ error: 'Unable to load customers.' });
  }
});

router.get('/:businessId/customers/:customerId', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const { businessId, customerId } = req.params;
    const [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
      .limit(1);
    if (!customer) return res.status(404).json({ error: 'Customer not found.' });

    const history = await db
      .select({
        appointment: appointments,
        serviceName: services.name,
        staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .where(and(eq(appointments.businessId, businessId), eq(appointments.customerId, customerId)))
      .orderBy(desc(appointments.appointmentDate), desc(appointments.startTime));

    return res.json({
      customer,
      appointments: history.map((h) => ({ ...h.appointment, serviceName: h.serviceName, staffName: h.staffName })),
    });
  } catch (error) {
    console.error('Customer detail error:', error);
    return res.status(500).json({ error: 'Unable to load customer profile.' });
  }
});

router.patch('/:businessId/customers/:customerId', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const { businessId, customerId } = req.params;
    const schema = z.object({
      fullName: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().max(32).optional(),
      notes: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer update.' });
    }

    const [updated] = await db
      .update(customers)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Customer not found.' });
    return res.json({ customer: updated });
  } catch (error) {
    console.error('Update customer error:', error);
    return res.status(500).json({ error: 'Unable to update customer notes.' });
  }
});

// REAL DATABASE ANALYTICS
router.get('/:businessId/analytics', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const range = String(req.query.range || '30d');
    const customFrom = String(req.query.from || '');
    const customTo = String(req.query.to || '');

    const today = new Date();
    const toDateStr =
      range === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(customTo)
        ? customTo
        : today.toISOString().slice(0, 10);

    let fromDateObj = new Date(today);
    if (range === 'today') {
      // same day
    } else if (range === '7d') {
      fromDateObj.setDate(today.getDate() - 6);
    } else if (range === 'month') {
      fromDateObj = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (range === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(customFrom)) {
      fromDateObj = new Date(customFrom + 'T00:00:00Z');
    } else {
      fromDateObj.setDate(today.getDate() - 29);
    }
    const fromDateStr =
      range === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(customFrom)
        ? customFrom
        : fromDateObj.toISOString().slice(0, 10);

    const rows = await db
      .select({
        appointment: appointments,
        serviceName: services.name,
        staffName: staff.name,
        customerTotalAppts: customers.totalAppointments,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .where(
        and(
          eq(appointments.businessId, businessId),
          gte(appointments.appointmentDate, fromDateStr),
          lte(appointments.appointmentDate, toDateStr)
        )
      )
      .orderBy(asc(appointments.appointmentDate));

    const monthStartStr = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
    const monthAppts = await db
      .select({ price: appointments.price, status: appointments.status })
      .from(appointments)
      .where(and(eq(appointments.businessId, businessId), gte(appointments.appointmentDate, monthStartStr)));

    const monthlyRevenue = monthAppts
      .filter((a) => a.status === 'completed' || a.status === 'confirmed')
      .reduce((sum, a) => sum + a.price, 0);

    let completed = 0;
    let cancelled = 0;
    let noShow = 0;
    let totalRevenue = 0;
    const customerIdsSeen = new Set<string>();
    let newCustomersCount = 0;
    let returningCustomersCount = 0;

    const serviceMap = new Map<string, { name: string; bookings: number; revenue: number }>();
    const staffMap = new Map<string, { name: string; bookings: number; revenue: number }>();
    const dailyMap = new Map<string, { date: string; bookings: number; revenue: number; completed: number }>();

    for (const r of rows) {
      const a = r.appointment;
      if (a.status === 'completed') completed++;
      if (a.status === 'cancelled') cancelled++;
      if (a.status === 'no_show') noShow++;

      const countsRevenue = a.status === 'completed' || a.status === 'confirmed';
      if (countsRevenue) totalRevenue += a.price;

      if (!customerIdsSeen.has(a.customerId)) {
        customerIdsSeen.add(a.customerId);
        if (r.customerTotalAppts > 1) returningCustomersCount++;
        else newCustomersCount++;
      }

      const svcEntry = serviceMap.get(a.serviceId) || { name: r.serviceName, bookings: 0, revenue: 0 };
      svcEntry.bookings++;
      if (countsRevenue) svcEntry.revenue += a.price;
      serviceMap.set(a.serviceId, svcEntry);

      const stEntry = staffMap.get(a.staffId) || { name: r.staffName, bookings: 0, revenue: 0 };
      stEntry.bookings++;
      if (countsRevenue) stEntry.revenue += a.price;
      staffMap.set(a.staffId, stEntry);

      const dayEntry = dailyMap.get(a.appointmentDate) || {
        date: a.appointmentDate,
        bookings: 0,
        revenue: 0,
        completed: 0,
      };
      dayEntry.bookings++;
      if (countsRevenue) dayEntry.revenue += a.price;
      if (a.status === 'completed') dayEntry.completed++;
      dailyMap.set(a.appointmentDate, dayEntry);
    }

    return res.json({
      range: { from: fromDateStr, to: toDateStr },
      summary: {
        totalBookings: rows.length,
        completed,
        cancelled,
        noShow,
        totalRevenue,
        monthlyRevenue,
        newCustomers: newCustomersCount,
        returningCustomers: returningCustomersCount,
      },
      trends: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      popularServices: Array.from(serviceMap.values()).sort((a, b) => b.bookings - a.bookings),
      activeStaff: Array.from(staffMap.values()).sort((a, b) => b.bookings - a.bookings),
    });
  } catch (error) {
    console.error('Analytics error:', error);
    return res.status(500).json({ error: 'Unable to compute analytics.' });
  }
});

// NOTIFICATIONS & REMINDERS
router.get('/:businessId/notifications', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.businessId, req.params.businessId))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    return res.json({ notifications: logs, providers: getProviderStatus() });
  } catch (error) {
    console.error('Notifications fetch error:', error);
    return res.status(500).json({ error: 'Unable to load notification logs.' });
  }
});

router.post(
  '/:businessId/notifications/process-reminders',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (_req, res) => {
    try {
      const providers = getProviderStatus();
      if (!providers.resend.configured && !providers.whatsapp.configured) {
        return res.status(503).json({
          error:
            'External reminder dispatch is disabled because neither Resend nor WhatsApp Business API credentials are configured on the server.',
        });
      }
      const result = await processDueReminders();
      return res.json(result);
    } catch (error) {
      console.error('Process reminders error:', error);
      return res.status(500).json({ error: 'Failed to process scheduled reminders.' });
    }
  }
);

// PAYMENTS
router.get('/:businessId/payments', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const txns = await db
      .select()
      .from(payments)
      .where(eq(payments.businessId, req.params.businessId))
      .orderBy(desc(payments.createdAt))
      .limit(100);
    return res.json({ payments: txns, providers: getProviderStatus() });
  } catch (error) {
    console.error('Payments fetch error:', error);
    return res.status(500).json({ error: 'Unable to load payment transactions.' });
  }
});

router.post(
  '/:businessId/payments/record',
  requireBusinessAccess(['business_owner', 'business_manager']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        appointmentId: z.string().uuid(),
        amount: z.number().int().min(1),
        paymentType: z.enum(['deposit', 'full']).default('full'),
        status: z.enum(['paid', 'refunded']).default('paid'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid payment payload.' });
      }

      const [appt] = await db
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, parsed.data.appointmentId), eq(appointments.businessId, businessId)))
        .limit(1);
      if (!appt) return res.status(404).json({ error: 'Appointment not found.' });

      const [created] = await db
        .insert(payments)
        .values({
          businessId,
          appointmentId: appt.id,
          provider: 'manual',
          amount: parsed.data.amount,
          currency: appt.currency,
          paymentType: parsed.data.paymentType,
          status: parsed.data.status,
          receiptNumber: `RCP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          metadata: { recordedBy: req.profile?.email || 'staff' },
        })
        .returning();

      const nextPayStatus =
        parsed.data.status === 'refunded'
          ? 'refunded'
          : parsed.data.paymentType === 'deposit'
          ? 'deposit_paid'
          : 'paid';

      await db
        .update(appointments)
        .set({ paymentStatus: nextPayStatus, updatedAt: new Date() })
        .where(eq(appointments.id, appt.id));

      return res.status(201).json({ payment: created });
    } catch (error) {
      console.error('Record manual payment error:', error);
      return res.status(500).json({ error: 'Unable to record payment.' });
    }
  }
);

// SUBSCRIPTION & BILLING MANAGEMENT
router.get('/:businessId/subscription', requireBusinessAccess(), async (req: AuthRequest, res) => {
  try {
    const businessId = req.params.businessId;
    const allPlans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(asc(subscriptionPlans.priceInr));

    const [subJoin] = await db
      .select({ subscription: subscriptions, plan: subscriptionPlans })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .where(eq(subscriptions.businessId, businessId))
      .limit(1);

    const billingHistory = await db
      .select()
      .from(payments)
      .where(and(eq(payments.businessId, businessId), eq(payments.paymentType, 'subscription')))
      .orderBy(desc(payments.createdAt));

    const [{ activeStaffCount }] = await db
      .select({ activeStaffCount: sql<number>`count(*)::int` })
      .from(staff)
      .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [{ monthlyAppts }] = await db
      .select({ monthlyAppts: sql<number>`count(*)::int` })
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, businessId),
          gte(appointments.createdAt, monthStart),
          ne(appointments.status, 'cancelled')
        )
      );

    return res.json({
      plans: allPlans,
      subscription: subJoin?.subscription || null,
      currentPlan: subJoin?.plan || null,
      usage: {
        activeStaffCount,
        monthlyAppointmentsCount: monthlyAppts,
      },
      billingHistory,
      providers: getProviderStatus(),
    });
  } catch (error) {
    console.error('Subscription fetch error:', error);
    return res.status(500).json({ error: 'Unable to load subscription details.' });
  }
});

router.post(
  '/:businessId/subscription/change',
  requireBusinessAccess(['business_owner']),
  async (req: AuthRequest, res) => {
    try {
      const businessId = req.params.businessId;
      const schema = z.object({
        planCode: z.enum(['free', 'starter', 'pro']),
        billingCycle: z.enum(['monthly', 'annual']).optional().default('monthly'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid plan selection.' });

      const [targetPlan] = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.code, parsed.data.planCode))
        .limit(1);
      if (!targetPlan) return res.status(404).json({ error: 'Selected plan not found.' });

      // Prevent downgrade if active staff exceeds target plan limit
      const [{ activeStaffCount }] = await db
        .select({ activeStaffCount: sql<number>`count(*)::int` })
        .from(staff)
        .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));

      if (activeStaffCount > targetPlan.maxStaff) {
        return res.status(400).json({
          error: `You currently have ${activeStaffCount} active staff members, which exceeds the ${targetPlan.name} plan limit of ${targetPlan.maxStaff}. Deactivate staff before downgrading.`,
        });
      }

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + (parsed.data.billingCycle === 'annual' ? 12 : 1));
      const provStatus = getProviderStatus();
      const paymentConfigured = provStatus.razorpay.configured || provStatus.stripe.configured;

      const [updatedSub] = await db
        .update(subscriptions)
        .set({
          planId: targetPlan.id,
          status: targetPlan.priceInr === 0 ? 'active' : paymentConfigured ? 'active' : 'trialing',
          billingCycle: parsed.data.billingCycle,
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
          trialEndsAt: targetPlan.priceInr > 0 && !paymentConfigured ? new Date(Date.now() + 14 * 86400_000) : null,
          cancelAtPeriodEnd: false,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.businessId, businessId))
        .returning();

      if (targetPlan.priceInr > 0) {
        await db.insert(payments).values({
          businessId,
          subscriptionId: updatedSub.id,
          provider: provStatus.razorpay.configured ? 'razorpay' : provStatus.stripe.configured ? 'stripe' : 'manual',
          amount: parsed.data.billingCycle === 'annual' ? targetPlan.priceInr * 10 : targetPlan.priceInr,
          currency: 'INR',
          paymentType: 'subscription',
          status: paymentConfigured ? 'pending' : 'requires_provider_config',
          receiptNumber: `SUB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
          metadata: {
            planCode: targetPlan.code,
            billingCycle: parsed.data.billingCycle,
            note: paymentConfigured
              ? 'Invoice created — awaiting gateway confirmation'
              : '14-day trial activated; configure Razorpay or Stripe credentials for live subscription charging',
          },
        });
      }

      return res.json({
        subscription: updatedSub,
        plan: targetPlan,
        trialActivated: targetPlan.priceInr > 0 && !paymentConfigured,
      });
    } catch (error) {
      console.error('Subscription change error:', error);
      return res.status(500).json({ error: 'Unable to update subscription.' });
    }
  }
);

router.post(
  '/:businessId/subscription/cancel',
  requireBusinessAccess(['business_owner']),
  async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(subscriptions)
        .set({ cancelAtPeriodEnd: true, status: 'cancelled', updatedAt: new Date() })
        .where(eq(subscriptions.businessId, req.params.businessId))
        .returning();
      return res.json({ subscription: updated });
    } catch (error) {
      console.error('Subscription cancel error:', error);
      return res.status(500).json({ error: 'Unable to cancel subscription.' });
    }
  }
);

export default router;
