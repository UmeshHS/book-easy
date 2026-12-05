import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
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
  profiles,
  services,
  staff,
  staffAvailability,
  staffServices,
  subscriptionPlans,
  subscriptions,
  workingHours,
} from '../db/schema.ts';
import { hashPassword } from './auth.ts';

let seededOnce = false;
let seedingPromise: Promise<void> | null = null;

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function makeDateAt(daysOffset: number, hh: number, mm: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hh, mm, 0, 0);
  return d;
}

export async function ensureSeeded(): Promise<void> {
  if (seededOnce) return;
  if (seedingPromise) return seedingPromise;

  seedingPromise = (async () => {
    try {
      // 1. Ensure the 3 SaaS subscription plans exist
      const existingPlans = await db.select().from(subscriptionPlans);
      if (existingPlans.length === 0) {
        await db
          .insert(subscriptionPlans)
          .values([
            {
              code: 'free',
              name: 'Free',
              tagline: 'For solo practitioners getting started',
              priceInr: 0,
              priceUsd: 0,
              maxLocations: 1,
              maxStaff: 2,
              maxMonthlyAppointments: 50,
              features: [
                '1 business location',
                'Up to 2 staff members',
                'Up to 50 appointments / month',
                'Public online booking page',
                'Core scheduling dashboard',
              ],
              customBranding: false,
              analyticsEnabled: false,
              automatedReminders: false,
              exportReports: false,
            },
            {
              code: 'starter',
              name: 'Starter',
              tagline: 'For growing salons, studios, and clinics',
              priceInr: 499,
              priceUsd: 9,
              maxLocations: 1,
              maxStaff: 5,
              maxMonthlyAppointments: 300,
              features: [
                'Up to 5 staff members',
                'Up to 300 appointments / month',
                'Customer CRM & internal notes',
                'Email appointment reminders',
                'Business revenue & staff analytics',
              ],
              customBranding: false,
              analyticsEnabled: true,
              automatedReminders: true,
              exportReports: false,
            },
            {
              code: 'pro',
              name: 'Pro',
              tagline: 'For established multi-staff practices',
              priceInr: 999,
              priceUsd: 19,
              maxLocations: 3,
              maxStaff: 15,
              maxMonthlyAppointments: null,
              features: [
                'Up to 15 staff members',
                'Unlimited appointments (fair-use)',
                'Advanced analytics & conversion trends',
                'Automated email & WhatsApp reminders',
                'Custom booking page branding',
                'Downloadable CSV booking reports',
              ],
              customBranding: true,
              analyticsEnabled: true,
              automatedReminders: true,
              exportReports: true,
            },
          ])
          .onConflictDoNothing();
      }

      // 2. Seed realistic demo businesses only if zero businesses exist
      const existingBiz = await db.select({ id: businesses.id }).from(businesses).limit(1);
      if (existingBiz.length > 0) {
        seededOnce = true;
        return;
      }

      const allPlans = await db.select().from(subscriptionPlans);
      const proPlan = allPlans.find((p) => p.code === 'pro') ?? allPlans[0];
      const starterPlan = allPlans.find((p) => p.code === 'starter') ?? allPlans[0];

      // Create demo owner accounts (demo password documented in README & login page for easy testing)
      const [owner1] = await db
        .insert(profiles)
        .values({
          authUid: 'demo-owner-urban-salon',
          email: 'meera@urbansalon.in',
          passwordHash: hashPassword('BookEasy2026!'),
          emailVerified: true,
          fullName: 'Meera Nair',
          phone: '+91 98201 44210',
          role: 'business_owner',
        })
        .onConflictDoNothing()
        .returning();

      const [owner2] = await db
        .insert(profiles)
        .values({
          authUid: 'demo-owner-clarity-clinic',
          email: 'dr.rohan@clarityclinic.in',
          passwordHash: hashPassword('BookEasy2026!'),
          emailVerified: true,
          fullName: 'Dr. Rohan Kulkarni',
          phone: '+91 98450 77890',
          role: 'business_owner',
        })
        .onConflictDoNothing()
        .returning();

      // Ensure super admin profile exists for platform owner email
      await db
        .insert(profiles)
        .values({
          authUid: 'platform-super-admin',
          email: (process.env.SUPER_ADMIN_EMAIL || 'uhs260066@gmail.com').toLowerCase(),
          passwordHash: hashPassword('AdminBookEasy2026!'),
          emailVerified: true,
          fullName: 'Platform Administrator',
          role: 'super_admin',
        })
        .onConflictDoNothing();

      if (!owner1 || !owner2) {
        seededOnce = true;
        return;
      }

      // Business 1: Urban Salon (Indiranagar, Bengaluru)
      const [urbanSalon] = await db
        .insert(businesses)
        .values({
          ownerId: owner1.id,
          name: 'Urban Salon & Skin Studio',
          slug: 'urban-salon',
          category: 'Salon & Beauty',
          description:
            'Contemporary hair artistry, botanical skincare facials, and scalp therapy in the heart of Indiranagar, Bengaluru.',
          brandColor: '#2563EB',
          phone: '+91 80 4123 8890',
          email: 'hello@urbansalon.in',
          address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
          country: 'India',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          status: 'active',
          onboardingCompleted: true,
        })
        .returning();

      await db.insert(businessMembers).values({
        businessId: urbanSalon.id,
        profileId: owner1.id,
        role: 'business_owner',
        isActive: true,
      });

      await db.insert(businessSettings).values({
        businessId: urbanSalon.id,
        slotIntervalMinutes: 30,
        minAdvanceMinutes: 30,
        maxAdvanceDays: 45,
        defaultBufferMinutes: 10,
        cancellationPolicyHours: 6,
        cancellationPolicyText:
          'Free cancellation or rescheduling up to 6 hours before your scheduled time.',
        autoConfirmBookings: true,
        onlinePaymentsEnabled: false,
        depositPercent: 25,
        paymentProvider: 'razorpay',
        reminderHoursBefore: [24, 1],
        emailNotificationsEnabled: true,
        whatsappEnabled: true,
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      const [sub1] = await db
        .insert(subscriptions)
        .values({
          businessId: urbanSalon.id,
          planId: proPlan.id,
          status: 'active',
          billingCycle: 'monthly',
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
        })
        .returning();

      // Working hours Mon-Sat 09:00-20:00 (lunch break 13:30-14:00), Sun 10:00-18:00
      await db.insert(workingHours).values([
        { businessId: urbanSalon.id, dayOfWeek: 0, isOpen: true, openTime: '10:00', closeTime: '18:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 1, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 2, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 3, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 4, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 5, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
        { businessId: urbanSalon.id, dayOfWeek: 6, isOpen: true, openTime: '09:00', closeTime: '20:00', breakStart: '13:30', breakEnd: '14:00' },
      ]);

      const [svcHaircut, svcFacial, svcConsult, svcColor] = await db
        .insert(services)
        .values([
          {
            businessId: urbanSalon.id,
            name: 'Signature Haircut & Styling',
            description: 'Precision consultation, wash, tailored haircut, and natural blowout finish.',
            category: 'Hair',
            imageUrl: '/src/assets/images/service_haircut_styling_1796449355061.jpg',
            price: 300,
            durationMinutes: 30,
            bufferMinutes: 10,
            isActive: true,
          },
          {
            businessId: urbanSalon.id,
            name: 'Botanical Radiance Facial',
            description: 'Deep cleanse, lymphatic massage, and custom botanical hydration serum ritual.',
            category: 'Skincare',
            imageUrl: '/src/assets/images/service_wellness_facial_1796449355342.jpg',
            price: 800,
            durationMinutes: 60,
            bufferMinutes: 15,
            isActive: true,
          },
          {
            businessId: urbanSalon.id,
            name: 'Scalp & Hair Consultation',
            description: 'Diagnostic scalp health review and personalized care plan with a senior stylist.',
            category: 'Consultation',
            imageUrl: '/src/assets/images/service_clinic_consultation_1796449356139.jpg',
            price: 500,
            durationMinutes: 30,
            bufferMinutes: 10,
            isActive: true,
          },
          {
            businessId: urbanSalon.id,
            name: 'Global Color & Gloss Treatment',
            description: 'Ammonia-free rich pigment application with bond-repair gloss treatment.',
            category: 'Hair',
            imageUrl: '/src/assets/images/service_haircut_styling_1796449355061.jpg',
            price: 2400,
            durationMinutes: 90,
            bufferMinutes: 15,
            isActive: true,
          },
        ])
        .returning();

      const [stAnanya, stVikram, stKavya] = await db
        .insert(staff)
        .values([
          {
            businessId: urbanSalon.id,
            name: 'Ananya Deshmukh',
            email: 'ananya@urbansalon.in',
            phone: '+91 98201 11001',
            title: 'Creative Director & Master Stylist',
            bio: '9 years specializing in textured precision cuts and botanical scalp care.',
            isActive: true,
          },
          {
            businessId: urbanSalon.id,
            name: 'Vikram Menon',
            email: 'vikram@urbansalon.in',
            phone: '+91 98201 11002',
            title: 'Senior Hair Stylist & Colorist',
            bio: 'Editorial grooming and low-maintenance lived-in color specialist.',
            isActive: true,
          },
          {
            businessId: urbanSalon.id,
            name: 'Kavya Rao',
            email: 'kavya@urbansalon.in',
            phone: '+91 98201 11003',
            title: 'Lead Aesthetician',
            bio: 'Certified dermal therapist focused on barrier restoration facials.',
            isActive: true,
          },
        ])
        .returning();

      // Staff-service links
      await db.insert(staffServices).values([
        { businessId: urbanSalon.id, staffId: stAnanya.id, serviceId: svcHaircut.id },
        { businessId: urbanSalon.id, staffId: stAnanya.id, serviceId: svcConsult.id },
        { businessId: urbanSalon.id, staffId: stAnanya.id, serviceId: svcColor.id },
        { businessId: urbanSalon.id, staffId: stVikram.id, serviceId: svcHaircut.id },
        { businessId: urbanSalon.id, staffId: stVikram.id, serviceId: svcColor.id },
        { businessId: urbanSalon.id, staffId: stKavya.id, serviceId: svcFacial.id },
        { businessId: urbanSalon.id, staffId: stKavya.id, serviceId: svcConsult.id },
      ]);

      // Staff weekly availability
      for (const s of [stAnanya, stVikram, stKavya]) {
        const rows = [];
        for (let day = 0; day <= 6; day++) {
          rows.push({
            businessId: urbanSalon.id,
            staffId: s.id,
            dayOfWeek: day,
            isAvailable: true,
            startTime: day === 0 ? '10:00' : '09:00',
            endTime: day === 0 ? '18:00' : '19:30',
            breakStart: '13:30',
            breakEnd: '14:00',
          });
        }
        await db.insert(staffAvailability).values(rows);
      }

      // Blocked holiday example (14 days out)
      await db.insert(blockedDates).values({
        businessId: urbanSalon.id,
        staffId: null,
        date: formatDateOffset(14),
        reason: 'Annual Staff Training Day',
      });

      // Demo Customers
      const [cust1, cust2, cust3, cust4, cust5] = await db
        .insert(customers)
        .values([
          {
            businessId: urbanSalon.id,
            fullName: 'Priya Sharma',
            email: 'priya.sharma@example.com',
            phone: '+91 98451 22310',
            notes: 'Prefers botanical sulfate-free wash and morning appointments.',
            totalAppointments: 4,
            totalSpent: 3900,
            lastAppointmentAt: makeDateAt(-2, 11, 0),
          },
          {
            businessId: urbanSalon.id,
            fullName: 'Arjun Mehta',
            email: 'arjun.mehta@example.com',
            phone: '+91 98452 33411',
            notes: 'Regular haircut every 4 weeks with Vikram.',
            totalAppointments: 3,
            totalSpent: 900,
            lastAppointmentAt: makeDateAt(-5, 16, 0),
          },
          {
            businessId: urbanSalon.id,
            fullName: 'Neha Kapoor',
            email: 'neha.kapoor@example.com',
            phone: '+91 98453 44512',
            notes: 'Sensitive skin — avoid essential oil fragrances.',
            totalAppointments: 2,
            totalSpent: 1600,
            lastAppointmentAt: makeDateAt(-1, 15, 0),
          },
          {
            businessId: urbanSalon.id,
            fullName: 'Siddharth Verma',
            email: 'siddharth.v@example.com',
            phone: '+91 98454 55613',
            notes: '',
            totalAppointments: 1,
            totalSpent: 500,
            lastAppointmentAt: makeDateAt(0, 10, 0),
          },
          {
            businessId: urbanSalon.id,
            fullName: 'Ritu Joshi',
            email: 'ritu.joshi@example.com',
            phone: '+91 98455 66714',
            notes: 'First-time color client.',
            totalAppointments: 2,
            totalSpent: 2700,
            lastAppointmentAt: makeDateAt(-8, 12, 0),
          },
        ])
        .returning();

      // Seed realistic appointments across past 14 days, today, and upcoming 4 days
      const seedAppts = [
        { offset: -12, start: '10:00', end: '10:30', svc: svcHaircut, st: stAnanya, cust: cust1, status: 'completed', pay: 'paid' },
        { offset: -10, start: '11:00', end: '12:00', svc: svcFacial, st: stKavya, cust: cust3, status: 'completed', pay: 'paid' },
        { offset: -8, start: '12:00', end: '13:30', svc: svcColor, st: stVikram, cust: cust5, status: 'completed', pay: 'paid' },
        { offset: -6, start: '15:00', end: '15:30', svc: svcConsult, st: stAnanya, cust: cust1, status: 'completed', pay: 'paid' },
        { offset: -5, start: '16:00', end: '16:30', svc: svcHaircut, st: stVikram, cust: cust2, status: 'completed', pay: 'paid' },
        { offset: -4, start: '11:00', end: '12:00', svc: svcFacial, st: stKavya, cust: cust3, status: 'cancelled', pay: 'unpaid' },
        { offset: -3, start: '14:30', end: '15:00', svc: svcHaircut, st: stAnanya, cust: cust2, status: 'no_show', pay: 'unpaid' },
        { offset: -2, start: '11:00', end: '12:30', svc: svcColor, st: stAnanya, cust: cust1, status: 'completed', pay: 'paid' },
        { offset: -1, start: '15:00', end: '16:00', svc: svcFacial, st: stKavya, cust: cust3, status: 'completed', pay: 'paid' },
        { offset: 0, start: '10:00', end: '10:30', svc: svcConsult, st: stAnanya, cust: cust4, status: 'confirmed', pay: 'unpaid' },
        { offset: 0, start: '11:30', end: '12:30', svc: svcFacial, st: stKavya, cust: cust1, status: 'confirmed', pay: 'deposit_paid' },
        { offset: 0, start: '16:00', end: '16:30', svc: svcHaircut, st: stVikram, cust: cust2, status: 'pending', pay: 'unpaid' },
        { offset: 1, start: '10:30', end: '11:00', svc: svcHaircut, st: stAnanya, cust: cust5, status: 'confirmed', pay: 'unpaid' },
        { offset: 1, start: '15:00', end: '16:00', svc: svcFacial, st: stKavya, cust: cust3, status: 'confirmed', pay: 'unpaid' },
        { offset: 2, start: '11:00', end: '12:30', svc: svcColor, st: stVikram, cust: cust1, status: 'pending', pay: 'unpaid' },
      ];

      for (let i = 0; i < seedAppts.length; i++) {
        const a = seedAppts[i];
        const [sh, sm] = a.start.split(':').map(Number);
        const [eh, em] = a.end.split(':').map(Number);
        const ref = `BKE-${String(240100 + i)}`;
        const token = crypto.randomBytes(24).toString('hex');
        const [inserted] = await db
          .insert(appointments)
          .values({
            businessId: urbanSalon.id,
            bookingRef: ref,
            manageToken: token,
            serviceId: a.svc.id,
            staffId: a.st.id,
            customerId: a.cust.id,
            appointmentDate: formatDateOffset(a.offset),
            startTime: a.start,
            endTime: a.end,
            startAt: makeDateAt(a.offset, sh, sm),
            endAt: makeDateAt(a.offset, eh, em),
            durationMinutes: a.svc.durationMinutes,
            bufferMinutes: a.svc.bufferMinutes,
            price: a.svc.price,
            currency: 'INR',
            status: a.status,
            paymentStatus: a.pay,
            notes: i === 10 ? 'Birthday facial session' : '',
            source: i % 3 === 0 ? 'manual' : 'online',
          })
          .returning();

        await db.insert(appointmentEvents).values({
          businessId: urbanSalon.id,
          appointmentId: inserted.id,
          eventType: 'created',
          actor: a.cust.fullName,
          details: { status: a.status, source: inserted.source },
        });

        if (a.pay === 'paid' || a.pay === 'deposit_paid') {
          await db.insert(payments).values({
            businessId: urbanSalon.id,
            appointmentId: inserted.id,
            provider: 'manual',
            amount: a.pay === 'deposit_paid' ? Math.round(a.svc.price * 0.25) : a.svc.price,
            currency: 'INR',
            paymentType: a.pay === 'deposit_paid' ? 'deposit' : 'full',
            status: 'paid',
            receiptNumber: `RCP-${240100 + i}`,
          });
        }
      }

      // SaaS subscription payment record
      await db.insert(payments).values({
        businessId: urbanSalon.id,
        subscriptionId: sub1.id,
        provider: 'manual',
        amount: 999,
        currency: 'INR',
        paymentType: 'subscription',
        status: 'paid',
        receiptNumber: 'SUB-2026-001',
        metadata: { planCode: 'pro', billingCycle: 'monthly' },
      });

      // Sample notification log (honestly reflecting unconfigured email provider unless key is set)
      await db.insert(notifications).values({
        businessId: urbanSalon.id,
        eventType: 'booking_confirmation',
        channel: 'email',
        recipient: 'priya.sharma@example.com',
        subject: 'Booking Confirmed — Urban Salon & Skin Studio',
        body: 'Your Botanical Radiance Facial with Kavya Rao is confirmed for 11:30.',
        status: process.env.RESEND_API_KEY ? 'sent' : 'provider_not_configured',
        providerResponse: process.env.RESEND_API_KEY
          ? 'Sent via Resend'
          : 'RESEND_API_KEY is not configured. Email logged but not transmitted.',
      });

      // Business 2: Clarity Wellness & Physio Clinic (demonstrates strict multi-tenant separation)
      const [clarityClinic] = await db
        .insert(businesses)
        .values({
          ownerId: owner2.id,
          name: 'Clarity Physio & Wellness Clinic',
          slug: 'clarity-clinic',
          category: 'Clinic & Wellness',
          description: 'Evidence-based physiotherapy, sports recovery, and ergonomic consultations in Mumbai.',
          brandColor: '#0F766E',
          phone: '+91 22 2640 5511',
          email: 'care@clarityclinic.in',
          address: 'Linking Road, Bandra West, Mumbai 400050',
          country: 'India',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          status: 'active',
          onboardingCompleted: true,
        })
        .returning();

      await db.insert(businessMembers).values({
        businessId: clarityClinic.id,
        profileId: owner2.id,
        role: 'business_owner',
        isActive: true,
      });

      await db.insert(businessSettings).values({
        businessId: clarityClinic.id,
        slotIntervalMinutes: 30,
        minAdvanceMinutes: 60,
        maxAdvanceDays: 30,
        defaultBufferMinutes: 15,
        cancellationPolicyHours: 12,
        cancellationPolicyText: 'Please cancel or reschedule at least 12 hours prior to your consultation.',
        autoConfirmBookings: true,
      });

      const [sub2] = await db
        .insert(subscriptions)
        .values({
          businessId: clarityClinic.id,
          planId: starterPlan.id,
          status: 'active',
          billingCycle: 'monthly',
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
        })
        .returning();

      await db.insert(payments).values({
        businessId: clarityClinic.id,
        subscriptionId: sub2.id,
        provider: 'manual',
        amount: 499,
        currency: 'INR',
        paymentType: 'subscription',
        status: 'paid',
        receiptNumber: 'SUB-2026-002',
        metadata: { planCode: 'starter', billingCycle: 'monthly' },
      });

      for (let day = 1; day <= 6; day++) {
        await db.insert(workingHours).values({
          businessId: clarityClinic.id,
          dayOfWeek: day,
          isOpen: true,
          openTime: '09:30',
          closeTime: '18:30',
          breakStart: '13:00',
          breakEnd: '14:00',
        });
      }
      await db.insert(workingHours).values({
        businessId: clarityClinic.id,
        dayOfWeek: 0,
        isOpen: false,
        openTime: '09:30',
        closeTime: '18:30',
      });

      const [physioSvc] = await db
        .insert(services)
        .values({
          businessId: clarityClinic.id,
          name: 'Physiotherapy Assessment',
          description: 'Full posture and mobility diagnostic session with customized recovery exercises.',
          category: 'Clinic',
          imageUrl: '/src/assets/images/service_clinic_consultation_1796449356139.jpg',
          price: 1200,
          durationMinutes: 45,
          bufferMinutes: 15,
          isActive: true,
        })
        .returning();

      const [drRohan] = await db
        .insert(staff)
        .values({
          businessId: clarityClinic.id,
          name: 'Dr. Rohan Kulkarni',
          email: 'dr.rohan@clarityclinic.in',
          phone: '+91 98450 77890',
          title: 'Principal Physiotherapist',
          bio: 'MPT Sports Physiotherapy with 12 years clinical experience.',
          isActive: true,
        })
        .returning();

      await db.insert(staffServices).values({
        businessId: clarityClinic.id,
        staffId: drRohan.id,
        serviceId: physioSvc.id,
      });

      for (let day = 0; day <= 6; day++) {
        await db.insert(staffAvailability).values({
          businessId: clarityClinic.id,
          staffId: drRohan.id,
          dayOfWeek: day,
          isAvailable: day !== 0,
          startTime: '09:30',
          endTime: '18:30',
          breakStart: '13:00',
          breakEnd: '14:00',
        });
      }

      seededOnce = true;
    } catch (error) {
      console.error('Seed check error:', error);
      seedingPromise = null;
      throw error;
    }
  })();

  return seedingPromise;
}
