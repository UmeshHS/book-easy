import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  Clock,
  Moon,
  Sun,
  Users,
  BarChart3,
  ShieldCheck,
  QrCode,
  Check,
  Menu,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api';
import { formatCurrencyAmount } from '../lib/scheduling';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import type { SubscriptionPlan } from '../types/bookeasy';
import { Button, FieldLabel, Input, Textarea } from '../components/ui/primitives';

const HERO_IMG = '/src/assets/images/hero_booking_studio_1796449354784.jpg';

const CATEGORIES = [
  {
    name: 'Salons & Beauty Parlours',
    detail: 'Stylist-specific durations, buffer times for cleanup, and repeat client histories.',
  },
  {
    name: 'Clinics & Wellness Centres',
    detail: 'Private patient schedules, doctor rosters, and automated 24-hour visit reminders.',
  },
  {
    name: 'Tutors & Coaching Centres',
    detail: '1-on-1 lesson booking windows, syllabus notes, and strict rescheduling cutoffs.',
  },
  {
    name: 'Consultants & Advisors',
    detail: 'Time-zone-aware calendars, online deposit collection, and instant booking links.',
  },
  {
    name: 'Fitness Trainers & Studios',
    detail: 'Individual trainer availability, break blocks, and attendance tracking.',
  },
  {
    name: 'Freelancers & Creative Studios',
    detail: 'Share a clean booking URL or QR code across WhatsApp and Instagram without signup friction.',
  },
];

const FAQS = [
  {
    q: 'Do my customers need to create a BookEasy account to book an appointment?',
    a: 'No. Customers open your public booking URL (such as bookeasy.com/book/urban-salon), pick a service, staff member, date, and open time slot, and confirm in under a minute. They receive a private booking management link to reschedule or cancel within your policy window.',
  },
  {
    q: 'How does BookEasy prevent double bookings?',
    a: 'Every booking request runs inside a server-side PostgreSQL transaction with row-level locking on staff schedules. Service durations, cleanup buffer times, breaks, and holidays are verified before confirmation, so two people can never reserve the same slot.',
  },
  {
    q: 'Is my customer and revenue data isolated from other businesses?',
    a: 'Yes. Every business operates in a strictly isolated multi-tenant workspace scoped by business ID and role-based access control. Staff members only see permitted data for their assigned business.',
  },
  {
    q: 'Can I accept payments via Razorpay in India or Stripe internationally?',
    a: 'Yes. BookEasy includes configurable integration layers for both Razorpay and Stripe with server-side webhook signature verification. You can collect full payments, partial deposits, or leave online payments off and accept payment at your location.',
  },
  {
    q: 'Can I switch plans as my team grows?',
    a: 'You can start on the Free plan (up to 2 staff and 50 monthly appointments) and upgrade to Starter (₹499/month) or Pro (₹999/month) anytime directly from your dashboard.',
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { profile } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactBiz, setContactBiz] = useState('');
  const [contactMsg, setContactMsg] = useState('');
  const [submittingContact, setSubmittingContact] = useState(false);
  const [contactSent, setContactSent] = useState(false);

  useEffect(() => {
    apiRequest<{ plans: SubscriptionPlan[] }>('/api/public/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingContact(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: {
          name: contactName,
          email: contactEmail,
          businessName: contactBiz,
          message: contactMsg,
        },
      });
      toast.success(res.message);
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactBiz('');
      setContactMsg('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmittingContact(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Brand wordmark — 4-5 nav links — 1 primary action */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            BookEasy
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#features"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#pricing"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <Link
              to="/book/urban-salon"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Live Demo
            </Link>
            <Link
              to={profile ? '/dashboard' : '/login'}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {profile ? 'Dashboard' : 'Sign In'}
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={profile ? '/dashboard' : '/register'}
              className="hidden sm:inline-flex items-center justify-center h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              {profile ? 'Open Workspace' : 'Start Free'}
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-2">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-medium">
              Features
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-medium">
              How It Works
            </a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-medium">
              Pricing
            </a>
            <Link to="/book/urban-salon" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-medium">
              Live Demo
            </Link>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-sm font-medium">
              Sign In
            </Link>
            <Link
              to="/register"
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 inline-flex w-full items-center justify-center h-10 rounded-lg bg-blue-600 text-white text-sm font-medium"
            >
              Start Free
            </Link>
          </div>
        )}
      </header>

      <main>
        {/* Hero Section */}
        <section className="pt-14 pb-20 lg:pt-20 lg:pb-24 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-sm font-medium text-blue-600 dark:text-blue-400 mb-4">
                  Appointment Scheduling Platform for Service Businesses
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-tight leading-[1.08] text-slate-950 dark:text-white [text-wrap:balance]">
                  Your Business. Your Schedule. Simplified.
                </h1>
                <p className="mt-5 text-base sm:text-lg leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl">
                  Manage appointments, customers and staff in one simple platform. Let your customers
                  book anytime, anywhere.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    Start Free
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <a
                    href="#features"
                    className="inline-flex items-center justify-center h-11 px-6 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Explore Features
                  </a>
                  <Link
                    to="/book/urban-salon"
                    className="inline-flex items-center justify-center h-11 px-4 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Try Live Booking Page
                  </Link>
                </div>

                <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>No customer login required</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span>Double-booking protection</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span>Built for India (INR) &amp; global teams</span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="relative w-full h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                  {!heroImgFailed ? (
                    <img
                      src={HERO_IMG}
                      alt="Modern boutique salon and wellness studio reception using BookEasy"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-slate-100 to-blue-50 dark:from-slate-900 dark:to-slate-800">
                      <Calendar className="w-12 h-12 text-blue-600 mb-3" />
                      <p className="font-display font-semibold text-slate-900 dark:text-white">
                        BookEasy Reception &amp; Online Scheduling
                      </p>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent p-6 text-white">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-200">Public Booking Example</p>
                        <p className="font-mono text-sm font-medium mt-0.5">
                          bookeasy.com/book/urban-salon
                        </p>
                      </div>
                      <Link
                        to="/book/urban-salon"
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                      >
                        Book Demo Slot
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Concrete Mechanism Strip below Hero */}
            <div className="mt-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
                  &lt; 60 sec
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Average customer booking completion without account signup
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
                  0 overlaps
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Transactional PostgreSQL slot locking prevents double bookings
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
                  24h + 1h
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Automated reminder scheduling via Resend email &amp; WhatsApp layer
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
                  ₹0 to start
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Free tier with 2 staff &amp; 50 monthly appointments included
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Product Features Bento */}
        <section id="features" className="py-20 bg-slate-50/70 dark:bg-slate-900/30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Core Capabilities</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2 [text-wrap:balance]">
                Every operational tool a service business needs in one workspace
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-3 text-base">
                Replace spreadsheets, WhatsApp back-and-forth, and manual diaries with real-time
                scheduling backed by strict tenant isolation.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">01</span>
                  <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-semibold mt-4">
                  Conflict-Free Scheduling Engine
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed max-w-xl">
                  Configure different hours per weekday, staff-specific schedules, lunch breaks,
                  holidays, service durations, cleanup buffer times, and advance booking windows.
                  Slots already reserved are never shown and concurrency locks prevent race
                  conditions.
                </p>
                <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Custom Buffers</p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">Per service cleanup gap</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Any Staff Pool</p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">Auto-assigns open staff</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Time-Zone Aware</p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">IST, SGT, GMT, EST+</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">Policy Cutoffs</p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">Self-service cancel rules</p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">02</span>
                    <QrCode className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-xl font-semibold mt-4">
                    Branded Public Booking Page &amp; QR
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                    Every business gets a clean booking link, printable reception QR code, and
                    one-tap WhatsApp sharing.
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Link
                    to="/book/urban-salon"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Inspect live booking page
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">03</span>
                  <Users className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-semibold mt-4">
                  Customer CRM &amp; Staff Rosters
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                  Automatically builds customer profiles on every booking with visit history, total
                  spend, and private staff notes.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">04</span>
                  <BarChart3 className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-semibold mt-4">
                  Real-Time Revenue Analytics
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                  Track completed bookings, no-show rates, top-earning services, staff utilization,
                  and export CSV reports directly from live PostgreSQL records.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">05</span>
                  <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-semibold mt-4">
                  Multi-Tenant Security &amp; RBAC
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                  Strict business-level data isolation, role-based access for owners, managers, and
                  staff, rate-limited public endpoints, and signed customer management links.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="py-20 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-blue-600 dark:text-blue-400">How It Works</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2">
                Live online bookings in three straightforward steps
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8">
              {[
                {
                  step: 'Step 01',
                  title: 'Configure your business profile',
                  desc: 'Complete the 2-minute onboarding wizard with your location, currency, timezone, opening hours, and unique booking URL slug.',
                },
                {
                  step: 'Step 02',
                  title: 'Add services and assign staff',
                  desc: 'Set service prices, durations, buffer gaps, and individual staff schedules, breaks, or upcoming holiday dates.',
                },
                {
                  step: 'Step 03',
                  title: 'Share your link and confirm bookings',
                  desc: 'Publish your BookEasy URL or reception QR code. Manage confirmations, reschedules, analytics, and customer history from one dashboard.',
                },
              ].map((item) => (
                <div key={item.step} className="pt-6 border-t border-slate-300 dark:border-slate-700">
                  <p className="text-xs font-mono font-medium text-blue-600 dark:text-blue-400">
                    {item.step}
                  </p>
                  <h3 className="font-display text-lg font-semibold mt-2">{item.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Supported Business Categories */}
        <section className="py-20 bg-slate-50/70 dark:bg-slate-900/30 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
                  Built for Local &amp; Global Service Teams
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2">
                  Designed for appointment-driven businesses
                </h2>
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
                <Link to="/book/urban-salon" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
                  Demo: Urban Salon
                </Link>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <Link to="/book/clarity-clinic" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
                  Demo: Clarity Clinic
                </Link>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {CATEGORIES.map((cat) => (
                <div
                  key={cat.name}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
                >
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {cat.name}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                    {cat.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Plans (Live from PostgreSQL) */}
        <section id="pricing" className="py-20 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Transparent Pricing</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mt-2">
                Simple monthly plans with backend-enforced limits
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-3 text-base">
                Start free with zero credit card required. Upgrade anytime as your staff and monthly
                bookings expand.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 lg:grid-cols-3 gap-6">
              {(plans.length > 0
                ? plans
                : [
                    {
                      id: 'free',
                      code: 'free' as const,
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
                      id: 'starter',
                      code: 'starter' as const,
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
                      id: 'pro',
                      code: 'pro' as const,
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
                  ]
              ).map((plan) => {
                const isHighlight = plan.code === 'starter';
                return (
                  <div
                    key={plan.id}
                    className={`rounded-xl border p-7 flex flex-col justify-between ${
                      isHighlight
                        ? 'border-blue-600 dark:border-blue-500 bg-white dark:bg-slate-900'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                          {plan.name}
                        </h3>
                        {isHighlight && (
                          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                            Most Popular
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {plan.tagline}
                      </p>

                      <div className="mt-6 pb-6 border-b border-slate-200 dark:border-slate-800">
                        <div className="flex items-baseline gap-1">
                          <span className="font-display font-mono text-4xl font-bold tabular-nums text-slate-950 dark:text-white">
                            {formatCurrencyAmount(plan.priceInr, 'INR')}
                          </span>
                          <span className="text-sm text-slate-500 dark:text-slate-400">/month</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                          Up to {plan.maxStaff} staff ·{' '}
                          {plan.maxMonthlyAppointments
                            ? `${plan.maxMonthlyAppointments} appointments/mo`
                            : 'Unlimited appointments (fair-use)'}
                        </p>
                      </div>

                      <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check
                              className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-8">
                      <Link
                        to="/register"
                        className={`inline-flex w-full items-center justify-center h-10 px-4 rounded-lg text-sm font-medium transition-colors ${
                          isHighlight
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {plan.priceInr === 0 ? 'Start Free' : `Choose ${plan.name}`}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="py-20 bg-slate-50/70 dark:bg-slate-900/30 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
              Frequently Asked Questions
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight mt-2">
              Answers before you get started
            </h2>

            <div className="mt-8 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="font-medium text-slate-900 dark:text-white text-base">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 text-slate-500 shrink-0 transition-transform duration-150 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed pr-8">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact Section */}
        <section id="contact" className="py-20 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
              <div className="lg:col-span-5">
                <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Contact Us</p>
                <h2 className="font-display text-3xl font-bold tracking-tight mt-2">
                  Questions about onboarding or multi-location teams?
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed">
                  Send us a note about your business category and team size. Inquiries are saved
                  directly to our support database and answered within one business day.
                </p>
                <div className="mt-8 space-y-3 text-sm text-slate-600 dark:text-slate-400">
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">Support Hours:</strong>{' '}
                    Mon–Sat, 09:00–19:00 IST
                  </p>
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">Documentation:</strong>{' '}
                    <Link to="/help" className="text-blue-600 dark:text-blue-400 hover:underline">
                      Visit Help &amp; Support Center
                    </Link>
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
                  {contactSent ? (
                    <div className="py-8 text-center">
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                        Inquiry received
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        Thank you for contacting BookEasy. Our team will follow up via email.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-5"
                        onClick={() => setContactSent(false)}
                      >
                        Send another message
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <FieldLabel htmlFor="contact-name" required>
                            Full Name
                          </FieldLabel>
                          <Input
                            id="contact-name"
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder="Aarav Patel"
                          />
                        </div>
                        <div>
                          <FieldLabel htmlFor="contact-email" required>
                            Work Email
                          </FieldLabel>
                          <Input
                            id="contact-email"
                            type="email"
                            required
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="aarav@studio.in"
                          />
                        </div>
                      </div>
                      <div>
                        <FieldLabel htmlFor="contact-biz">Business Name</FieldLabel>
                        <Input
                          id="contact-biz"
                          value={contactBiz}
                          onChange={(e) => setContactBiz(e.target.value)}
                          placeholder="Urban Salon & Skin Studio"
                        />
                      </div>
                      <div>
                        <FieldLabel htmlFor="contact-msg" required>
                          How can we help?
                        </FieldLabel>
                        <Textarea
                          id="contact-msg"
                          rows={4}
                          required
                          value={contactMsg}
                          onChange={(e) => setContactMsg(e.target.value)}
                          placeholder="Tell us about your team size, services, or migration needs..."
                        />
                      </div>
                      <Button type="submit" loading={submittingContact}>
                        Send Inquiry
                      </Button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-10 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-4">
            <span className="font-display font-bold text-slate-900 dark:text-white">BookEasy</span>
            <span aria-hidden="true">·</span>
            <span>© {new Date().getFullYear()} BookEasy Technologies</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link to="/book/urban-salon" className="hover:text-slate-900 dark:hover:text-white">
              Live Demo
            </Link>
            <Link to="/help" className="hover:text-slate-900 dark:hover:text-white">
              Help &amp; Support
            </Link>
            <Link to="/login" className="hover:text-slate-900 dark:hover:text-white">
              Sign In
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
