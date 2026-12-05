# BookEasy — Multi-Tenant Appointment Booking SaaS

BookEasy is a full-stack, multi-tenant appointment booking and scheduling SaaS platform designed for salons, wellness clinics, tutors, consultants, fitness trainers, and service businesses.

## Architecture

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn-style UI primitives + Lucide React + Recharts + QRCode
- **Backend**: Express (`server.ts`) with Zod request validation, server-side RBAC, sliding-window rate limiting, and scheduled reminder processing
- **Database**: Cloud SQL for PostgreSQL + Drizzle ORM (`src/db/schema.ts`, 18 normalized tables with UUID primary keys, foreign keys, and composite indexes)
- **Authentication**: Firebase Authentication (Google Sign-In verified via `firebase-admin`) + email/password authentication (`crypto.scrypt` password hashing + HMAC-SHA256 in-memory bearer sessions)
- **Double-Booking Protection**: PostgreSQL transactional row locking (`SELECT ... FOR UPDATE`) combined with the conflict-free scheduling engine (`src/lib/scheduling.ts`)

## Key Features

- **Public Marketing Landing Page (`/`)**: Hero, asymmetric features bento, how it works, supported categories, live database pricing plans (Free / Starter ₹499 / Pro ₹999), FAQ, and PostgreSQL contact inquiry form.
- **Public Customer Booking Portal (`/book/:slug`)**: Account-free 8-step booking experience with real-time slot computation, "Any Available Staff" pooling, booking confirmation code, QR code & WhatsApp link sharing, and private self-service reschedule/cancel links (`/manage/:token`).
- **Business Onboarding Wizard (`/onboarding`)**: Guided 3-step setup creating a unique public booking URL slug, working hours, currency, timezone, and starter service.
- **Multi-Tenant Business Dashboard (`/dashboard`)**:
  - Overview KPIs & QR/WhatsApp share card
  - Interactive Daily / Weekly / Monthly Calendar
  - Appointments table with search, filters, manual booking, status transitions, audit history, and CSV report export
  - Services & Staff management with individual weekly schedules, breaks, and backend-enforced subscription limits
  - Business Availability, breaks, holidays/leave, and cancellation policy rules
  - Business-isolated Customer CRM with visit history, total spend, and internal notes
  - Live PostgreSQL Business Analytics with Recharts and date range filters
  - Notifications (Resend email + WhatsApp Business API integration layer) and Payments (Razorpay + Stripe webhook verification layer)
  - Subscription & Billing plan switcher with usage meters
- **SaaS Super Admin Console (`/admin`)**: Restricted to designated admin accounts (never granted via public signup) for monitoring platform metrics, suspending/reactivating businesses, and configuring plan pricing & limits.

## Environment Variables

See `.env.example` for all optional integration keys:

- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`: Transactional email confirmations and reminders (without keys, emails are logged honestly as `provider_not_configured`).
- `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`: WhatsApp Business Cloud API delivery.
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`: India INR payments & webhook verification (`/api/webhooks/razorpay`).
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`: International payments & webhook verification (`/api/webhooks/stripe`).
- `AUTH_SESSION_SECRET`, `SUPER_ADMIN_EMAIL`: Optional session signing secret and platform admin email override.

## Running & Testing Locally

```bash
# Run unit tests for scheduling, double-booking detection, policies, and limits
npx --yes tsx --test src/lib/scheduling.test.ts

# Start development server (Express + Vite on port 3000)
npm run dev

# Build for production
npm run build
```

## Demo Accounts (Development Seed)

- **Demo Business Owner (Urban Salon)**: `meera@urbansalon.in` / `BookEasy2026!`
- **Public Demo Booking Pages**: `/book/urban-salon` and `/book/clarity-clinic`
