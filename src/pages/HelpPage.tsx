import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calendar, CreditCard, Shield, Bell } from 'lucide-react';
import { Card } from '../components/ui/primitives';

export function HelpPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="font-display text-xl font-bold">
            BookEasy
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
        <div>
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Help &amp; Support</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2">
            BookEasy Setup &amp; Operations Guide
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mt-2 max-w-2xl">
            Everything you need to configure your booking rules, connect notification or payment
            providers, and manage your team cleanly.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-semibold">Scheduling &amp; Double-Booking Protection</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Configure weekly opening hours, lunch breaks, and business holidays under Availability.
              Every service supports a custom duration and cleanup buffer. When customers book online,
              PostgreSQL locks staff availability transactionally so overlapping slots are rejected.
            </p>
          </Card>

          <Card className="p-6 space-y-2">
            <Bell className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-semibold">Email &amp; WhatsApp Notifications</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Add <code className="font-mono text-xs">RESEND_API_KEY</code> to send transactional
              confirmations and 24h/1h reminders automatically. Add{' '}
              <code className="font-mono text-xs">WHATSAPP_API_TOKEN</code> and{' '}
              <code className="font-mono text-xs">WHATSAPP_PHONE_NUMBER_ID</code> to enable WhatsApp
              Business Cloud API delivery. Without credentials, BookEasy logs events honestly without
              faking delivery.
            </p>
          </Card>

          <Card className="p-6 space-y-2">
            <CreditCard className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-semibold">Razorpay &amp; Stripe Payments</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Businesses can toggle online full payments or percentage deposits in Settings. Configure
              Razorpay keys for INR or Stripe keys for international currencies. Payment confirmations
              are verified server-side via signed webhooks (<code className="font-mono text-xs">/api/webhooks/razorpay</code> and{' '}
              <code className="font-mono text-xs">/api/webhooks/stripe</code>).
            </p>
          </Card>

          <Card className="p-6 space-y-2">
            <Shield className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-lg font-semibold">Multi-Tenant Security &amp; Roles</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Business Owners control billing, branding, and staff rosters. Business Managers handle
              services, schedules, and appointments. Staff Members manage their assigned appointments.
              Customers access only their own booking via cryptographically signed management tokens.
            </p>
          </Card>
        </div>

        <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold">Need direct assistance?</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Submit an inquiry on the landing page contact form or launch a live demo booking.
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              to="/#contact"
              className="inline-flex items-center justify-center h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
            >
              Contact Support
            </Link>
            <Link
              to="/book/urban-salon"
              className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Live Booking Demo
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
