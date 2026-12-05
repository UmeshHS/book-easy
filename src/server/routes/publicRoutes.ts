import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, eq, gte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appointmentEvents,
  appointments,
  blockedDates,
  businessSettings,
  businesses,
  contactInquiries,
  customers,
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
  canCustomerModifyBooking,
  checkSubscriptionLimit,
  computeAvailableSlots,
  formatMinutesToTime,
  getDayOfWeekForDate,
  getTimezoneOffsetMinutes,
  hasTimeConflict,
  localDateTimeToUtc,
  parseTimeToMinutes,
} from '../../lib/scheduling.ts';
import { createRateLimiter } from '../auth.ts';
import { dispatchNotificationRecord, getProviderStatus } from '../providers.ts';
import { ensureSeeded } from '../seed.ts';

const router = Router();
const publicBookingLimiter = createRateLimiter(25, 10 * 60 * 1000);
const contactLimiter = createRateLimiter(10, 15 * 60 * 1000);

router.get('/plans', async (_req, res) => {
  try {
    await ensureSeeded();
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(asc(subscriptionPlans.priceInr));
    return res.json({ plans });
  } catch (error) {
    console.error('Load plans error:', error);
    return res.status(500).json({ error: 'Unable to load subscription plans.' });
  }
});

router.post('/contact', contactLimiter, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2, 'Please enter your name').max(120),
      email: z.string().trim().email('Please enter a valid email').max(180),
      businessName: z.string().trim().max(140).optional().default(''),
      message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid inquiry data' });
    }

    const [created] = await db
      .insert(contactInquiries)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        businessName: parsed.data.businessName,
        message: parsed.data.message,
      })
      .returning();

    return res.status(201).json({
      id: created.id,
      message: 'Thanks for reaching out. Our onboarding team has received your inquiry.',
    });
  } catch (error) {
    console.error('Contact inquiry error:', error);
    return res.status(500).json({ error: 'Unable to submit inquiry right now.' });
  }
});

// Public business booking page bootstrap
router.get('/business/:slug', async (req, res) => {
  try {
    await ensureSeeded();
    const slug = req.params.slug.trim().toLowerCase();
    const [biz] = await db.select().from(businesses).where(eq(businesses.slug, slug)).limit(1);

    if (!biz) {
      return res.status(404).json({ error: 'Business booking page not found.' });
    }
    if (biz.status !== 'active') {
      return res.status(403).json({ error: 'This business is currently not accepting online bookings.' });
    }

    const [settingsRow] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, biz.id))
      .limit(1);

    const activeServices = await db
      .select()
      .from(services)
      .where(and(eq(services.businessId, biz.id), eq(services.isActive, true)))
      .orderBy(asc(services.name));

    const activeStaff = await db
      .select({
        id: staff.id,
        name: staff.name,
        title: staff.title,
        bio: staff.bio,
        avatarUrl: staff.avatarUrl,
      })
      .from(staff)
      .where(and(eq(staff.businessId, biz.id), eq(staff.isActive, true)))
      .orderBy(asc(staff.name));

    const mappings = await db
      .select({ staffId: staffServices.staffId, serviceId: staffServices.serviceId })
      .from(staffServices)
      .where(eq(staffServices.businessId, biz.id));

    const hours = await db
      .select()
      .from(workingHours)
      .where(eq(workingHours.businessId, biz.id))
      .orderBy(asc(workingHours.dayOfWeek));

    const blocked = await db
      .select({ date: blockedDates.date, staffId: blockedDates.staffId, reason: blockedDates.reason })
      .from(blockedDates)
      .where(eq(blockedDates.businessId, biz.id));

    return res.json({
      business: {
        id: biz.id,
        name: biz.name,
        slug: biz.slug,
        category: biz.category,
        description: biz.description,
        logoUrl: biz.logoUrl,
        brandColor: biz.brandColor,
        phone: biz.phone,
        email: biz.email,
        address: biz.address,
        country: biz.country,
        timezone: biz.timezone,
        currency: biz.currency,
      },
      settings: settingsRow || null,
      services: activeServices,
      staff: activeStaff,
      staffServices: mappings,
      workingHours: hours,
      blockedDates: blocked,
      providers: getProviderStatus(),
    });
  } catch (error) {
    console.error('Public business load error:', error);
    return res.status(500).json({ error: 'Unable to load booking page.' });
  }
});

// Live server-side available slots calculation
router.get('/business/:slug/slots', async (req, res) => {
  try {
    await ensureSeeded();
    const slug = req.params.slug.trim().toLowerCase();
    const serviceId = String(req.query.serviceId || '');
    const staffIdParam = String(req.query.staffId || 'any');
    const dateStr = String(req.query.date || '');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
    }
    if (!/^[0-9a-f-]{36}$/i.test(serviceId)) {
      return res.status(400).json({ error: 'Valid serviceId is required.' });
    }

    const [biz] = await db.select().from(businesses).where(eq(businesses.slug, slug)).limit(1);
    if (!biz || biz.status !== 'active') {
      return res.status(404).json({ error: 'Business not found.' });
    }

    const [svc] = await db
      .select()
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.businessId, biz.id), eq(services.isActive, true)))
      .limit(1);
    if (!svc) {
      return res.status(404).json({ error: 'Service not found.' });
    }

    const [settings] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, biz.id))
      .limit(1);

    const dayOfWeek = getDayOfWeekForDate(dateStr);
    const [bizHours] = await db
      .select()
      .from(workingHours)
      .where(and(eq(workingHours.businessId, biz.id), eq(workingHours.dayOfWeek, dayOfWeek)))
      .limit(1);

    // Qualified active staff for this service
    const allStaff = await db
      .select()
      .from(staff)
      .where(and(eq(staff.businessId, biz.id), eq(staff.isActive, true)));

    const assignedRows = await db
      .select()
      .from(staffServices)
      .where(and(eq(staffServices.businessId, biz.id), eq(staffServices.serviceId, svc.id)));

    const assignedSet = new Set(assignedRows.map((r) => r.staffId));
    // If service has explicit staff assignments, filter by them; else allow all active staff
    let eligibleStaff = assignedSet.size > 0 ? allStaff.filter((s) => assignedSet.has(s.id)) : allStaff;
    if (staffIdParam && staffIdParam !== 'any') {
      eligibleStaff = eligibleStaff.filter((s) => s.id === staffIdParam);
    }

    const staffAvailRows = await db
      .select()
      .from(staffAvailability)
      .where(and(eq(staffAvailability.businessId, biz.id), eq(staffAvailability.dayOfWeek, dayOfWeek)));

    const blockedRows = await db
      .select()
      .from(blockedDates)
      .where(and(eq(blockedDates.businessId, biz.id), eq(blockedDates.date, dateStr)));

    const dayBookings = await db
      .select({
        staffId: appointments.staffId,
        startTime: appointments.startTime,
        endTime: appointments.endTime,
        bufferMinutes: appointments.bufferMinutes,
        status: appointments.status,
      })
      .from(appointments)
      .where(and(eq(appointments.businessId, biz.id), eq(appointments.appointmentDate, dateStr)));

    const tzOffset = getTimezoneOffsetMinutes(biz.timezone || 'Asia/Kolkata');

    const slots = computeAvailableSlots({
      date: dateStr,
      businessWindow: bizHours
        ? {
            dayOfWeek: bizHours.dayOfWeek,
            isOpen: bizHours.isOpen,
            startTime: bizHours.openTime,
            endTime: bizHours.closeTime,
            breakStart: bizHours.breakStart,
            breakEnd: bizHours.breakEnd,
          }
        : null,
      staffSchedules: eligibleStaff.map((st) => {
        const av = staffAvailRows.find((r) => r.staffId === st.id);
        return {
          staffId: st.id,
          staffName: st.name,
          availability: av
            ? {
                dayOfWeek: av.dayOfWeek,
                isOpen: av.isAvailable,
                startTime: av.startTime,
                endTime: av.endTime,
                breakStart: av.breakStart,
                breakEnd: av.breakEnd,
              }
            : null,
        };
      }),
      blockedDates: blockedRows.map((b) => ({ date: b.date, staffId: b.staffId, reason: b.reason })),
      existingBookings: dayBookings,
      serviceDurationMinutes: svc.durationMinutes,
      serviceBufferMinutes: svc.bufferMinutes || settings?.defaultBufferMinutes || 0,
      slotIntervalMinutes: settings?.slotIntervalMinutes || 30,
      minAdvanceMinutes: settings?.minAdvanceMinutes ?? 60,
      maxAdvanceDays: settings?.maxAdvanceDays ?? 60,
      now: new Date(),
      timezoneOffsetMinutes: tzOffset,
    });

    return res.json({
      date: dateStr,
      timezone: biz.timezone,
      slots,
    });
  } catch (error) {
    console.error('Compute slots error:', error);
    return res.status(500).json({ error: 'Unable to calculate available slots.' });
  }
});

// Concurrency-safe public booking creation (prevents double bookings via PostgreSQL transaction + row lock)
const publicBookSchema = z.object({
  serviceId: z.string().uuid(),
  staffId: z.string().min(1), // UUID or "any"
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  customerName: z.string().trim().min(2, 'Full name is required').max(120),
  customerEmail: z.string().trim().email('Valid email address is required').max(180),
  customerPhone: z.string().trim().min(7, 'Phone number is required').max(32),
  notes: z.string().trim().max(500).optional().default(''),
});

router.post('/business/:slug/book', publicBookingLimiter, async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = publicBookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking details' });
    }

    const slug = req.params.slug.trim().toLowerCase();
    const [biz] = await db.select().from(businesses).where(eq(businesses.slug, slug)).limit(1);
    if (!biz || biz.status !== 'active') {
      return res.status(404).json({ error: 'Business not found or not accepting bookings.' });
    }

    const [svc] = await db
      .select()
      .from(services)
      .where(and(eq(services.id, parsed.data.serviceId), eq(services.businessId, biz.id), eq(services.isActive, true)))
      .limit(1);
    if (!svc) {
      return res.status(404).json({ error: 'Selected service is unavailable.' });
    }

    const [settings] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, biz.id))
      .limit(1);

    // Backend Subscription Monthly Appointment Limit Enforcement
    const [subRow] = await db
      .select({
        sub: subscriptions,
        plan: subscriptionPlans,
      })
      .from(subscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .where(eq(subscriptions.businessId, biz.id))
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
            eq(appointments.businessId, biz.id),
            gte(appointments.createdAt, monthStart),
            ne(appointments.status, 'cancelled')
          )
        );
      const limitCheck = checkSubscriptionLimit({
        maxLimit: subRow.plan.maxMonthlyAppointments,
        currentUsage: count,
      });
      if (!limitCheck.allowed) {
        return res.status(403).json({
          error: 'This business has reached its monthly booking limit. Please contact the business directly.',
        });
      }
    }

    // Recompute slots server-side to confirm requested date/time/staff is genuinely open
    const dayOfWeek = getDayOfWeekForDate(parsed.data.date);
    const [bizHours] = await db
      .select()
      .from(workingHours)
      .where(and(eq(workingHours.businessId, biz.id), eq(workingHours.dayOfWeek, dayOfWeek)))
      .limit(1);

    const allStaff = await db
      .select()
      .from(staff)
      .where(and(eq(staff.businessId, biz.id), eq(staff.isActive, true)));

    const assignedRows = await db
      .select()
      .from(staffServices)
      .where(and(eq(staffServices.businessId, biz.id), eq(staffServices.serviceId, svc.id)));
    const assignedSet = new Set(assignedRows.map((r) => r.staffId));
    let candidateStaff = assignedSet.size > 0 ? allStaff.filter((s) => assignedSet.has(s.id)) : allStaff;
    if (parsed.data.staffId !== 'any') {
      candidateStaff = candidateStaff.filter((s) => s.id === parsed.data.staffId);
    }

    if (candidateStaff.length === 0) {
      return res.status(400).json({ error: 'No qualified staff member available for this service.' });
    }

    const staffAvailRows = await db
      .select()
      .from(staffAvailability)
      .where(and(eq(staffAvailability.businessId, biz.id), eq(staffAvailability.dayOfWeek, dayOfWeek)));

    const blockedRows = await db
      .select()
      .from(blockedDates)
      .where(and(eq(blockedDates.businessId, biz.id), eq(blockedDates.date, parsed.data.date)));

    const tzOffset = getTimezoneOffsetMinutes(biz.timezone || 'Asia/Kolkata');
    const bufferMin = svc.bufferMinutes || settings?.defaultBufferMinutes || 0;
    const startMin = parseTimeToMinutes(parsed.data.startTime);
    if (startMin < 0) {
      return res.status(400).json({ error: 'Invalid time slot format.' });
    }
    const endTime = formatMinutesToTime(startMin + svc.durationMinutes);
    const startAt = localDateTimeToUtc(parsed.data.date, parsed.data.startTime, tzOffset);
    const endAt = localDateTimeToUtc(parsed.data.date, endTime, tzOffset);

    // Transactional reservation with FOR UPDATE lock on candidate staff rows to eliminate race double-bookings
    const bookingResult = await db.transaction(async (tx) => {
      // Lock staff rows for this business to serialize concurrent booking writes
      await tx.execute(
        sql`SELECT id FROM staff WHERE business_id = ${biz.id} AND is_active = true FOR UPDATE`
      );

      const currentBookings = await tx
        .select({
          staffId: appointments.staffId,
          startTime: appointments.startTime,
          endTime: appointments.endTime,
          bufferMinutes: appointments.bufferMinutes,
          status: appointments.status,
        })
        .from(appointments)
        .where(and(eq(appointments.businessId, biz.id), eq(appointments.appointmentDate, parsed.data.date)));

      const validSlots = computeAvailableSlots({
        date: parsed.data.date,
        businessWindow: bizHours
          ? {
              dayOfWeek: bizHours.dayOfWeek,
              isOpen: bizHours.isOpen,
              startTime: bizHours.openTime,
              endTime: bizHours.closeTime,
              breakStart: bizHours.breakStart,
              breakEnd: bizHours.breakEnd,
            }
          : null,
        staffSchedules: candidateStaff.map((st) => {
          const av = staffAvailRows.find((r) => r.staffId === st.id);
          return {
            staffId: st.id,
            staffName: st.name,
            availability: av
              ? {
                  dayOfWeek: av.dayOfWeek,
                  isOpen: av.isAvailable,
                  startTime: av.startTime,
                  endTime: av.endTime,
                  breakStart: av.breakStart,
                  breakEnd: av.breakEnd,
                }
              : null,
          };
        }),
        blockedDates: blockedRows.map((b) => ({ date: b.date, staffId: b.staffId, reason: b.reason })),
        existingBookings: currentBookings,
        serviceDurationMinutes: svc.durationMinutes,
        serviceBufferMinutes: bufferMin,
        slotIntervalMinutes: settings?.slotIntervalMinutes || 30,
        minAdvanceMinutes: settings?.minAdvanceMinutes ?? 60,
        maxAdvanceDays: settings?.maxAdvanceDays ?? 60,
        now: new Date(),
        timezoneOffsetMinutes: tzOffset,
      });

      const matchingSlot = validSlots.find((s) => s.startTime === parsed.data.startTime);
      if (!matchingSlot || matchingSlot.availableStaffIds.length === 0) {
        return { conflict: true as const };
      }

      const assignedStaffId = matchingSlot.availableStaffIds[0];
      // Double-check direct conflict for that exact staff member
      if (hasTimeConflict(startMin, svc.durationMinutes, bufferMin, currentBookings, assignedStaffId)) {
        return { conflict: true as const };
      }

      const assignedStaff = candidateStaff.find((s) => s.id === assignedStaffId)!;

      // Upsert business-isolated customer
      const custEmail = parsed.data.customerEmail.toLowerCase();
      const [customer] = await tx
        .insert(customers)
        .values({
          businessId: biz.id,
          fullName: parsed.data.customerName,
          email: custEmail,
          phone: parsed.data.customerPhone,
          totalAppointments: 1,
          totalSpent: svc.price,
          lastAppointmentAt: startAt,
        })
        .onConflictDoUpdate({
          target: [customers.businessId, customers.email],
          set: {
            fullName: parsed.data.customerName,
            phone: parsed.data.customerPhone,
            totalAppointments: sql`${customers.totalAppointments} + 1`,
            totalSpent: sql`${customers.totalSpent} + ${svc.price}`,
            lastAppointmentAt: startAt,
            updatedAt: new Date(),
          },
        })
        .returning();

      const bookingRef = `BKE-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const manageToken = crypto.randomBytes(32).toString('hex');
      const initialStatus = settings?.autoConfirmBookings === false ? 'pending' : 'confirmed';

      const [appointment] = await tx
        .insert(appointments)
        .values({
          businessId: biz.id,
          bookingRef,
          manageToken,
          serviceId: svc.id,
          staffId: assignedStaffId,
          customerId: customer.id,
          appointmentDate: parsed.data.date,
          startTime: parsed.data.startTime,
          endTime,
          startAt,
          endAt,
          durationMinutes: svc.durationMinutes,
          bufferMinutes: bufferMin,
          price: svc.price,
          currency: biz.currency,
          status: initialStatus,
          paymentStatus: 'unpaid',
          notes: parsed.data.notes,
          source: 'online',
        })
        .returning();

      await tx.insert(appointmentEvents).values({
        businessId: biz.id,
        appointmentId: appointment.id,
        eventType: 'created',
        actor: customer.fullName,
        details: {
          bookingRef,
          staffName: assignedStaff.name,
          serviceName: svc.name,
          status: initialStatus,
        },
      });

      // If online payment is enabled, create a pending/requires_provider_config payment record (never fake paid!)
      let paymentRecord = null;
      if (settings?.onlinePaymentsEnabled && svc.price > 0) {
        const provider = settings.paymentProvider === 'stripe' ? 'stripe' : 'razorpay';
        const provStatus = getProviderStatus();
        const isConfigured =
          provider === 'razorpay' ? provStatus.razorpay.configured : provStatus.stripe.configured;
        const payAmount =
          settings.depositPercent > 0 && settings.depositPercent < 100
            ? Math.round((svc.price * settings.depositPercent) / 100)
            : svc.price;

        const [pay] = await tx
          .insert(payments)
          .values({
            businessId: biz.id,
            appointmentId: appointment.id,
            provider,
            amount: payAmount,
            currency: biz.currency,
            paymentType: settings.depositPercent > 0 && settings.depositPercent < 100 ? 'deposit' : 'full',
            status: isConfigured ? 'pending' : 'requires_provider_config',
            receiptNumber: `RCP-${bookingRef}`,
            metadata: {
              configured: isConfigured,
              note: isConfigured
                ? 'Awaiting checkout verification via webhook'
                : 'Online payment provider credentials not configured on server',
            },
          })
          .returning();
        paymentRecord = pay;
      }

      return {
        conflict: false as const,
        appointment,
        customer,
        assignedStaff,
        paymentRecord,
      };
    });

    if (bookingResult.conflict) {
      return res.status(409).json({
        error: 'That time slot was just booked by someone else. Please pick another available slot.',
      });
    }

    const { appointment, customer, assignedStaff, paymentRecord } = bookingResult;

    // Dispatch confirmation + queue scheduled reminders (never fakes delivery if unconfigured)
    const managePath = `/manage/${appointment.manageToken}`;
    const confirmationLog = await dispatchNotificationRecord({
      businessId: biz.id,
      appointmentId: appointment.id,
      eventType: appointment.status === 'confirmed' ? 'booking_confirmation' : 'new_booking',
      channel: 'email',
      recipient: customer.email,
      subject: `Booking ${appointment.status === 'confirmed' ? 'Confirmed' : 'Received'} — ${biz.name} (${appointment.bookingRef})`,
      body: `Hi ${customer.fullName}, your ${svc.name} with ${assignedStaff.name} is scheduled for ${appointment.appointmentDate} at ${appointment.startTime}. Booking reference: ${appointment.bookingRef}. Manage your booking at ${managePath}`,
    });

    // Queue configured reminders (e.g., 24h and 1h before)
    const reminderHours = Array.isArray(settings?.reminderHoursBefore) ? settings.reminderHoursBefore : [24, 1];
    for (const hrs of reminderHours) {
      const scheduledFor = new Date(startAt.getTime() - hrs * 60 * 60 * 1000);
      if (scheduledFor.getTime() > Date.now() + 60_000) {
        await dispatchNotificationRecord({
          businessId: biz.id,
          appointmentId: appointment.id,
          eventType: hrs >= 24 ? 'reminder_24h' : 'reminder_1h',
          channel: 'email',
          recipient: customer.email,
          subject: `Reminder: ${svc.name} at ${biz.name} in ${hrs} hour${hrs > 1 ? 's' : ''}`,
          body: `Hi ${customer.fullName}, friendly reminder for your ${svc.name} on ${appointment.appointmentDate} at ${appointment.startTime} (${appointment.bookingRef}).`,
          scheduledFor,
        });
      }
    }

    return res.status(201).json({
      appointment: {
        ...appointment,
        serviceName: svc.name,
        staffName: assignedStaff.name,
        customerName: customer.fullName,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        businessName: biz.name,
        businessSlug: biz.slug,
        businessAddress: biz.address,
        businessPhone: biz.phone,
      },
      manageUrl: managePath,
      notificationStatus: confirmationLog.status,
      payment: paymentRecord,
    });
  } catch (error) {
    console.error('Public booking error:', error);
    return res.status(500).json({ error: 'Unable to complete your booking right now.' });
  }
});

// Scoped Customer Booking Management via secure token
router.get('/manage/:token', async (req, res) => {
  try {
    const token = req.params.token.trim();
    const rows = await db
      .select({
        appointment: appointments,
        service: services,
        staff: staff,
        customer: customers,
        business: businesses,
        settings: businessSettings,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .innerJoin(businesses, eq(appointments.businessId, businesses.id))
      .leftJoin(businessSettings, eq(businesses.id, businessSettings.businessId))
      .where(eq(appointments.manageToken, token))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Booking link is invalid or expired.' });
    }

    const r = rows[0];
    const policyHours = r.settings?.cancellationPolicyHours ?? 12;
    const modCheck = canCustomerModifyBooking(r.appointment.startAt, new Date(), policyHours);

    return res.json({
      appointment: {
        id: r.appointment.id,
        bookingRef: r.appointment.bookingRef,
        appointmentDate: r.appointment.appointmentDate,
        startTime: r.appointment.startTime,
        endTime: r.appointment.endTime,
        durationMinutes: r.appointment.durationMinutes,
        price: r.appointment.price,
        currency: r.appointment.currency,
        status: r.appointment.status,
        paymentStatus: r.appointment.paymentStatus,
        notes: r.appointment.notes,
        cancellationReason: r.appointment.cancellationReason,
        serviceId: r.service.id,
        serviceName: r.service.name,
        staffId: r.staff.id,
        staffName: r.staff.name,
        customerName: r.customer.fullName,
        customerEmail: r.customer.email,
      },
      business: {
        name: r.business.name,
        slug: r.business.slug,
        phone: r.business.phone,
        address: r.business.address,
        timezone: r.business.timezone,
        currency: r.business.currency,
        brandColor: r.business.brandColor,
      },
      policy: {
        cancellationPolicyHours: policyHours,
        cancellationPolicyText: r.settings?.cancellationPolicyText || '',
        canModify: modCheck.allowed && ['pending', 'confirmed'].includes(r.appointment.status),
        hoursRemaining: modCheck.hoursRemaining,
      },
    });
  } catch (error) {
    console.error('Manage booking lookup error:', error);
    return res.status(500).json({ error: 'Unable to load booking details.' });
  }
});

router.post('/manage/:token/cancel', publicBookingLimiter, async (req, res) => {
  try {
    const token = req.params.token.trim();
    const reason = String(req.body?.reason || 'Cancelled by customer').trim().slice(0, 300);

    const rows = await db
      .select({
        appointment: appointments,
        customer: customers,
        business: businesses,
        settings: businessSettings,
      })
      .from(appointments)
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .innerJoin(businesses, eq(appointments.businessId, businesses.id))
      .leftJoin(businessSettings, eq(businesses.id, businessSettings.businessId))
      .where(eq(appointments.manageToken, token))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found.' });
    }
    const r = rows[0];
    if (!['pending', 'confirmed'].includes(r.appointment.status)) {
      return res.status(400).json({ error: `Booking is already ${r.appointment.status}.` });
    }

    const policyHours = r.settings?.cancellationPolicyHours ?? 12;
    const modCheck = canCustomerModifyBooking(r.appointment.startAt, new Date(), policyHours);
    if (!modCheck.allowed) {
      return res.status(403).json({
        error: `Cancellations must be made at least ${policyHours} hours in advance. Please contact ${r.business.name} directly.`,
      });
    }

    const [updated] = await db
      .update(appointments)
      .set({ status: 'cancelled', cancellationReason: reason, updatedAt: new Date() })
      .where(eq(appointments.id, r.appointment.id))
      .returning();

    await db.insert(appointmentEvents).values({
      businessId: r.business.id,
      appointmentId: r.appointment.id,
      eventType: 'cancelled',
      actor: r.customer.fullName,
      details: { reason },
    });

    await dispatchNotificationRecord({
      businessId: r.business.id,
      appointmentId: r.appointment.id,
      eventType: 'cancellation',
      channel: 'email',
      recipient: r.customer.email,
      subject: `Booking Cancelled — ${r.business.name} (${r.appointment.bookingRef})`,
      body: `Your appointment (${r.appointment.bookingRef}) on ${r.appointment.appointmentDate} at ${r.appointment.startTime} has been cancelled.`,
    });

    return res.json({ appointment: updated });
  } catch (error) {
    console.error('Customer cancel error:', error);
    return res.status(500).json({ error: 'Unable to cancel booking.' });
  }
});

router.post('/manage/:token/reschedule', publicBookingLimiter, async (req, res) => {
  try {
    const token = req.params.token.trim();
    const schema = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid new date and start time are required.' });
    }

    const rows = await db
      .select({
        appointment: appointments,
        customer: customers,
        business: businesses,
        settings: businessSettings,
      })
      .from(appointments)
      .innerJoin(customers, eq(appointments.customerId, customers.id))
      .innerJoin(businesses, eq(appointments.businessId, businesses.id))
      .leftJoin(businessSettings, eq(businesses.id, businessSettings.businessId))
      .where(eq(appointments.manageToken, token))
      .limit(1);

    if (rows.length === 0) return res.status(404).json({ error: 'Booking not found.' });
    const r = rows[0];

    if (!['pending', 'confirmed'].includes(r.appointment.status)) {
      return res.status(400).json({ error: 'Only pending or confirmed bookings can be rescheduled.' });
    }

    const policyHours = r.settings?.cancellationPolicyHours ?? 12;
    const modCheck = canCustomerModifyBooking(r.appointment.startAt, new Date(), policyHours);
    if (!modCheck.allowed) {
      return res.status(403).json({
        error: `Rescheduling requires at least ${policyHours} hours notice.`,
      });
    }

    const startMin = parseTimeToMinutes(parsed.data.startTime);
    if (startMin < 0) {
      return res.status(400).json({ error: 'Invalid time slot format.' });
    }
    const endTime = formatMinutesToTime(startMin + r.appointment.durationMinutes);
    const tzOffset = getTimezoneOffsetMinutes(r.business.timezone || 'Asia/Kolkata');
    const newStartAt = localDateTimeToUtc(parsed.data.date, parsed.data.startTime, tzOffset);
    const newEndAt = localDateTimeToUtc(parsed.data.date, endTime, tzOffset);

    const dayOfWeek = getDayOfWeekForDate(parsed.data.date);
    const [bizHours] = await db
      .select()
      .from(workingHours)
      .where(and(eq(workingHours.businessId, r.business.id), eq(workingHours.dayOfWeek, dayOfWeek)))
      .limit(1);

    const [assignedStaff] = await db
      .select()
      .from(staff)
      .where(and(eq(staff.id, r.appointment.staffId), eq(staff.businessId, r.business.id), eq(staff.isActive, true)))
      .limit(1);

    if (!assignedStaff) {
      return res.status(409).json({ error: 'Assigned staff member is currently unavailable.' });
    }

    const [staffAvail] = await db
      .select()
      .from(staffAvailability)
      .where(
        and(
          eq(staffAvailability.businessId, r.business.id),
          eq(staffAvailability.staffId, assignedStaff.id),
          eq(staffAvailability.dayOfWeek, dayOfWeek)
        )
      )
      .limit(1);

    const blockedRows = await db
      .select()
      .from(blockedDates)
      .where(and(eq(blockedDates.businessId, r.business.id), eq(blockedDates.date, parsed.data.date)));

    const txResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM staff WHERE id = ${r.appointment.staffId} FOR UPDATE`);
      const sameDay = await tx
        .select({
          id: appointments.id,
          staffId: appointments.staffId,
          startTime: appointments.startTime,
          endTime: appointments.endTime,
          bufferMinutes: appointments.bufferMinutes,
          status: appointments.status,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.businessId, r.business.id),
            eq(appointments.appointmentDate, parsed.data.date),
            ne(appointments.id, r.appointment.id)
          )
        );

      const validSlots = computeAvailableSlots({
        date: parsed.data.date,
        businessWindow: bizHours
          ? {
              dayOfWeek: bizHours.dayOfWeek,
              isOpen: bizHours.isOpen,
              startTime: bizHours.openTime,
              endTime: bizHours.closeTime,
              breakStart: bizHours.breakStart,
              breakEnd: bizHours.breakEnd,
            }
          : null,
        staffSchedules: [
          {
            staffId: assignedStaff.id,
            staffName: assignedStaff.name,
            availability: staffAvail
              ? {
                  dayOfWeek: staffAvail.dayOfWeek,
                  isOpen: staffAvail.isAvailable,
                  startTime: staffAvail.startTime,
                  endTime: staffAvail.endTime,
                  breakStart: staffAvail.breakStart,
                  breakEnd: staffAvail.breakEnd,
                }
              : null,
          },
        ],
        blockedDates: blockedRows.map((b) => ({ date: b.date, staffId: b.staffId, reason: b.reason })),
        existingBookings: sameDay,
        serviceDurationMinutes: r.appointment.durationMinutes,
        serviceBufferMinutes: r.appointment.bufferMinutes,
        slotIntervalMinutes: r.settings?.slotIntervalMinutes || 30,
        minAdvanceMinutes: r.settings?.minAdvanceMinutes ?? 60,
        maxAdvanceDays: r.settings?.maxAdvanceDays ?? 60,
        now: new Date(),
        timezoneOffsetMinutes: tzOffset,
      });

      const slotIsValid = validSlots.some(
        (s) => s.startTime === parsed.data.startTime && s.availableStaffIds.includes(assignedStaff.id)
      );

      if (
        !slotIsValid ||
        hasTimeConflict(
          startMin,
          r.appointment.durationMinutes,
          r.appointment.bufferMinutes,
          sameDay,
          r.appointment.staffId
        )
      ) {
        return { conflict: true as const };
      }

      const [updated] = await tx
        .update(appointments)
        .set({
          appointmentDate: parsed.data.date,
          startTime: parsed.data.startTime,
          endTime,
          startAt: newStartAt,
          endAt: newEndAt,
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, r.appointment.id))
        .returning();

      await tx.insert(appointmentEvents).values({
        businessId: r.business.id,
        appointmentId: r.appointment.id,
        eventType: 'rescheduled',
        actor: r.customer.fullName,
        details: {
          previousDate: r.appointment.appointmentDate,
          previousTime: r.appointment.startTime,
          newDate: parsed.data.date,
          newTime: parsed.data.startTime,
        },
      });

      return { conflict: false as const, updated };
    });

    if (txResult.conflict) {
      return res.status(409).json({ error: 'Selected date or time slot is not available.' });
    }

    await dispatchNotificationRecord({
      businessId: r.business.id,
      appointmentId: r.appointment.id,
      eventType: 'reschedule',
      channel: 'email',
      recipient: r.customer.email,
      subject: `Booking Rescheduled — ${r.business.name} (${r.appointment.bookingRef})`,
      body: `Your booking (${r.appointment.bookingRef}) has been moved to ${parsed.data.date} at ${parsed.data.startTime}.`,
    });

    return res.json({ appointment: txResult.updated });
  } catch (error) {
    console.error('Customer reschedule error:', error);
    return res.status(500).json({ error: 'Unable to reschedule booking.' });
  }
});

export default router;
