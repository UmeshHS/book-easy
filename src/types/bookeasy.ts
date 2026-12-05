export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: 'super_admin' | 'business_owner' | 'business_manager' | 'staff' | 'customer' | string;
  emailVerified: boolean;
  createdAt?: string;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  logoUrl?: string | null;
  brandColor: string;
  phone: string;
  email: string;
  address: string;
  country: string;
  timezone: string;
  currency: string;
  status: 'active' | 'suspended';
  memberRole?: string;
  createdAt?: string;
}

export interface BusinessSettings {
  id: string;
  businessId: string;
  slotIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  defaultBufferMinutes: number;
  cancellationPolicyHours: number;
  cancellationPolicyText: string;
  autoConfirmBookings: boolean;
  onlinePaymentsEnabled: boolean;
  depositPercent: number;
  paymentProvider: 'none' | 'razorpay' | 'stripe';
  reminderHoursBefore: number[];
  emailNotificationsEnabled: boolean;
  whatsappEnabled: boolean;
}

export interface ServiceItem {
  id: string;
  businessId: string;
  name: string;
  description: string;
  category: string;
  imageUrl?: string | null;
  price: number;
  durationMinutes: number;
  bufferMinutes: number;
  isActive: boolean;
}

export interface StaffMember {
  id: string;
  businessId: string;
  name: string;
  email: string;
  phone: string;
  title: string;
  bio: string;
  avatarUrl?: string | null;
  isActive: boolean;
}

export interface StaffServiceLink {
  staffId: string;
  serviceId: string;
}

export interface WorkingHourRow {
  dayOfWeek: number;
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface StaffAvailabilityRow {
  staffId: string;
  dayOfWeek: number;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface BlockedDateItem {
  id: string;
  businessId: string;
  staffId?: string | null;
  date: string;
  reason: string;
}

export interface CustomerItem {
  id: string;
  businessId: string;
  fullName: string;
  email: string;
  phone: string;
  notes: string;
  totalAppointments: number;
  totalSpent: number;
  lastAppointmentAt?: string | null;
  createdAt: string;
}

export interface AppointmentItem {
  id: string;
  businessId: string;
  bookingRef: string;
  manageToken: string;
  serviceId: string;
  staffId: string;
  customerId: string;
  serviceName: string;
  staffName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  bufferMinutes: number;
  price: number;
  currency: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';
  paymentStatus: 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';
  notes: string;
  cancellationReason?: string | null;
  source: 'online' | 'manual';
  createdAt: string;
}

export interface SubscriptionPlan {
  id: string;
  code: 'free' | 'starter' | 'pro';
  name: string;
  tagline: string;
  priceInr: number;
  priceUsd: number;
  maxLocations: number;
  maxStaff: number;
  maxMonthlyAppointments: number | null;
  features: string[];
  customBranding: boolean;
  analyticsEnabled: boolean;
  automatedReminders: boolean;
  exportReports: boolean;
}

export interface SubscriptionRecord {
  id: string;
  businessId: string;
  planId: string;
  status: 'active' | 'trialing' | 'past_due' | 'cancelled';
  billingCycle: 'monthly' | 'annual';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt?: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface ProviderStatusInfo {
  resend: { configured: boolean; fromEmail: string };
  whatsapp: { configured: boolean };
  razorpay: { configured: boolean; webhookConfigured: boolean };
  stripe: { configured: boolean; webhookConfigured: boolean };
}

export interface NotificationLog {
  id: string;
  eventType: string;
  channel: 'email' | 'whatsapp';
  recipient: string;
  subject: string;
  body: string;
  status: 'queued' | 'sent' | 'provider_not_configured' | 'failed';
  providerResponse?: string | null;
  scheduledFor?: string | null;
  sentAt?: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  appointmentId?: string | null;
  subscriptionId?: string | null;
  provider: string;
  amount: number;
  currency: string;
  paymentType: 'deposit' | 'full' | 'subscription';
  status: 'pending' | 'requires_provider_config' | 'paid' | 'failed' | 'refunded';
  receiptNumber: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface WorkspaceBootstrap {
  business: Business;
  memberRole: string;
  settings: BusinessSettings;
  subscription: SubscriptionRecord | null;
  plan: SubscriptionPlan | null;
  usage: {
    activeStaffCount: number;
    monthlyAppointmentsCount: number;
  };
  services: ServiceItem[];
  staff: StaffMember[];
  staffServices: StaffServiceLink[];
  staffAvailability: StaffAvailabilityRow[];
  workingHours: WorkingHourRow[];
  blockedDates: BlockedDateItem[];
  providers: ProviderStatusInfo;
}
