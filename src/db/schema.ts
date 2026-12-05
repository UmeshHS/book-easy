import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. User Profiles (linked to Firebase Auth UID or email/password auth)
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authUid: text('auth_uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    emailVerified: boolean('email_verified').notNull().default(false),
    verificationToken: text('verification_token'),
    resetToken: text('reset_token'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at', { withTimezone: true }),
    fullName: text('full_name').notNull(),
    phone: text('phone'),
    avatarUrl: text('avatar_url'),
    role: text('role').notNull().default('business_owner'), // super_admin | business_owner | business_manager | staff | customer
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('profiles_email_idx').on(table.email)]
);

// 2. SaaS Subscription Plans
export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(), // free | starter | pro
  name: text('name').notNull(),
  tagline: text('tagline').notNull().default(''),
  priceInr: integer('price_inr').notNull().default(0),
  priceUsd: integer('price_usd').notNull().default(0),
  maxLocations: integer('max_locations').notNull().default(1),
  maxStaff: integer('max_staff').notNull().default(2),
  maxMonthlyAppointments: integer('max_monthly_appointments'), // null = unlimited fair-use
  features: jsonb('features').$type<string[]>().notNull().default([]),
  customBranding: boolean('custom_branding').notNull().default(false),
  analyticsEnabled: boolean('analytics_enabled').notNull().default(false),
  automatedReminders: boolean('automated_reminders').notNull().default(false),
  exportReports: boolean('export_reports').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 3. Multi-Tenant Businesses
export const businesses = pgTable(
  'businesses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    category: text('category').notNull(),
    description: text('description').notNull().default(''),
    logoUrl: text('logo_url'),
    brandColor: text('brand_color').notNull().default('#2563EB'),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    country: text('country').notNull().default('India'),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull().default('active'), // active | suspended
    onboardingCompleted: boolean('onboarding_completed').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('businesses_slug_idx').on(table.slug),
    index('businesses_owner_idx').on(table.ownerId),
  ]
);

// 4. Business Members (Tenant RBAC)
export const businessMembers = pgTable(
  'business_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: uuid('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('business_owner'), // business_owner | business_manager | staff
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('business_members_unique_idx').on(table.businessId, table.profileId),
    index('business_members_profile_idx').on(table.profileId),
  ]
);

// 5. Business Settings
export const businessSettings = pgTable('business_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  businessId: uuid('business_id')
    .references(() => businesses.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  slotIntervalMinutes: integer('slot_interval_minutes').notNull().default(30),
  minAdvanceMinutes: integer('min_advance_minutes').notNull().default(60),
  maxAdvanceDays: integer('max_advance_days').notNull().default(60),
  defaultBufferMinutes: integer('default_buffer_minutes').notNull().default(10),
  cancellationPolicyHours: integer('cancellation_policy_hours').notNull().default(12),
  cancellationPolicyText: text('cancellation_policy_text')
    .notNull()
    .default('Free cancellation or rescheduling up to 12 hours before the appointment.'),
  autoConfirmBookings: boolean('auto_confirm_bookings').notNull().default(true),
  onlinePaymentsEnabled: boolean('online_payments_enabled').notNull().default(false),
  depositPercent: integer('deposit_percent').notNull().default(0),
  paymentProvider: text('payment_provider').notNull().default('none'), // none | razorpay | stripe
  reminderHoursBefore: jsonb('reminder_hours_before').$type<number[]>().notNull().default([24, 1]),
  emailNotificationsEnabled: boolean('email_notifications_enabled').notNull().default(true),
  whatsappEnabled: boolean('whatsapp_enabled').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// 6. Services
export const services = pgTable(
  'services',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('General'),
    imageUrl: text('image_url'),
    price: integer('price').notNull().default(0),
    durationMinutes: integer('duration_minutes').notNull().default(30),
    bufferMinutes: integer('buffer_minutes').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('services_business_idx').on(table.businessId)]
);

// 7. Staff
export const staff = pgTable(
  'staff',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull().default(''),
    title: text('title').notNull().default('Specialist'),
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('staff_business_idx').on(table.businessId)]
);

// 8. Staff-to-Services Join Table
export const staffServices = pgTable(
  'staff_services',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: uuid('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    serviceId: uuid('service_id')
      .references(() => services.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [
    uniqueIndex('staff_services_unique_idx').on(table.staffId, table.serviceId),
    index('staff_services_business_idx').on(table.businessId),
  ]
);

// 9. Business Weekly Working Hours
export const workingHours = pgTable(
  'working_hours',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sun, 1 = Mon ... 6 = Sat
    isOpen: boolean('is_open').notNull().default(true),
    openTime: text('open_time').notNull().default('09:00'),
    closeTime: text('close_time').notNull().default('18:00'),
    breakStart: text('break_start'),
    breakEnd: text('break_end'),
  },
  (table) => [uniqueIndex('working_hours_business_day_idx').on(table.businessId, table.dayOfWeek)]
);

// 10. Staff Individual Weekly Availability
export const staffAvailability = pgTable(
  'staff_availability',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: uuid('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(),
    isAvailable: boolean('is_available').notNull().default(true),
    startTime: text('start_time').notNull().default('09:00'),
    endTime: text('end_time').notNull().default('18:00'),
    breakStart: text('break_start'),
    breakEnd: text('break_end'),
  },
  (table) => [uniqueIndex('staff_avail_unique_idx').on(table.staffId, table.dayOfWeek)]
);

// 11. Holidays & Blocked Dates (staffId null = business-wide holiday)
export const blockedDates = pgTable(
  'blocked_dates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    staffId: uuid('staff_id').references(() => staff.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    reason: text('reason').notNull().default('Closed'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('blocked_dates_business_date_idx').on(table.businessId, table.date)]
);

// 12. Business Customers (strictly isolated by businessId)
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull().default(''),
    notes: text('notes').notNull().default(''),
    totalAppointments: integer('total_appointments').notNull().default(0),
    totalSpent: integer('total_spent').notNull().default(0),
    lastAppointmentAt: timestamp('last_appointment_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('customers_business_email_idx').on(table.businessId, table.email),
    index('customers_business_idx').on(table.businessId),
  ]
);

// 13. Appointments
export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    bookingRef: text('booking_ref').notNull().unique(),
    manageToken: text('manage_token').notNull().unique(),
    serviceId: uuid('service_id')
      .references(() => services.id, { onDelete: 'restrict' })
      .notNull(),
    staffId: uuid('staff_id')
      .references(() => staff.id, { onDelete: 'restrict' })
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id, { onDelete: 'restrict' })
      .notNull(),
    appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD in business timezone
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    startAt: timestamp('start_at', { withTimezone: true }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    bufferMinutes: integer('buffer_minutes').notNull().default(0),
    price: integer('price').notNull().default(0),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull().default('confirmed'), // pending | confirmed | completed | cancelled | no_show
    paymentStatus: text('payment_status').notNull().default('unpaid'), // unpaid | deposit_paid | paid | refunded
    notes: text('notes').notNull().default(''),
    cancellationReason: text('cancellation_reason'),
    source: text('source').notNull().default('online'), // online | manual
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('appointments_business_date_idx').on(table.businessId, table.appointmentDate),
    index('appointments_staff_date_idx').on(table.staffId, table.appointmentDate),
    index('appointments_customer_idx').on(table.customerId),
    uniqueIndex('appointments_ref_idx').on(table.bookingRef),
    uniqueIndex('appointments_token_idx').on(table.manageToken),
  ]
);

// 14. Appointment Events / Audit Trail
export const appointmentEvents = pgTable(
  'appointment_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    appointmentId: uuid('appointment_id')
      .references(() => appointments.id, { onDelete: 'cascade' })
      .notNull(),
    eventType: text('event_type').notNull(), // created | confirmed | rescheduled | completed | cancelled | no_show | edited
    actor: text('actor').notNull().default('system'),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('appointment_events_appt_idx').on(table.appointmentId)]
);

// 15. Subscriptions (per Business)
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    planId: uuid('plan_id')
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' })
      .notNull(),
    status: text('status').notNull().default('active'), // active | trialing | past_due | cancelled
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).defaultNow().notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    provider: text('provider'), // razorpay | stripe | null
    providerSubId: text('provider_sub_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('subscriptions_status_idx').on(table.status)]
);

// 16. Payments (Appointment Deposits/Full & SaaS Billing)
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
    provider: text('provider').notNull().default('manual'), // razorpay | stripe | manual
    providerPaymentId: text('provider_payment_id'),
    amount: integer('amount').notNull().default(0),
    currency: text('currency').notNull().default('INR'),
    paymentType: text('payment_type').notNull().default('full'), // deposit | full | subscription
    status: text('status').notNull().default('pending'), // pending | requires_provider_config | paid | failed | refunded
    receiptNumber: text('receipt_number').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('payments_business_idx').on(table.businessId)]
);

// 17. Notifications & Scheduled Reminders
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    businessId: uuid('business_id')
      .references(() => businesses.id, { onDelete: 'cascade' })
      .notNull(),
    appointmentId: uuid('appointment_id').references(() => appointments.id, { onDelete: 'set null' }),
    eventType: text('event_type').notNull(), // new_booking | booking_confirmation | cancellation | reschedule | reminder_24h | reminder_1h | completion
    channel: text('channel').notNull().default('email'), // email | whatsapp
    recipient: text('recipient').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('queued'), // queued | sent | provider_not_configured | failed
    providerResponse: text('provider_response'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('notifications_business_idx').on(table.businessId),
    index('notifications_status_sched_idx').on(table.status, table.scheduledFor),
  ]
);

// 18. Public Marketing Contact Inquiries
export const contactInquiries = pgTable('contact_inquiries', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  businessName: text('business_name').notNull().default(''),
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Drizzle Relations
export const businessesRelations = relations(businesses, ({ one, many }) => ({
  owner: one(profiles, { fields: [businesses.ownerId], references: [profiles.id] }),
  settings: one(businessSettings, { fields: [businesses.id], references: [businessSettings.businessId] }),
  subscription: one(subscriptions, { fields: [businesses.id], references: [subscriptions.businessId] }),
  services: many(services),
  staff: many(staff),
  customers: many(customers),
  appointments: many(appointments),
  workingHours: many(workingHours),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  business: one(businesses, { fields: [appointments.businessId], references: [businesses.id] }),
  service: one(services, { fields: [appointments.serviceId], references: [services.id] }),
  staff: one(staff, { fields: [appointments.staffId], references: [staff.id] }),
  customer: one(customers, { fields: [appointments.customerId], references: [customers.id] }),
  events: many(appointmentEvents),
}));
