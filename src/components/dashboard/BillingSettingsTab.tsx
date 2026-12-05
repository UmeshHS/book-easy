import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import { BUSINESS_CATEGORIES, CURRENCIES, TIMEZONES } from '../../lib/utils';
import { useAuth } from '../../context/AuthContext';
import type {
  Business,
  PaymentRecord,
  ProviderStatusInfo,
  SubscriptionPlan,
  SubscriptionRecord,
} from '../../types/bookeasy';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../ui/primitives';

interface SubResponse {
  plans: SubscriptionPlan[];
  subscription: SubscriptionRecord | null;
  currentPlan: SubscriptionPlan | null;
  usage: {
    activeStaffCount: number;
    monthlyAppointmentsCount: number;
  };
  billingHistory: PaymentRecord[];
  providers?: ProviderStatusInfo;
}

export function BillingTab({
  businessId,
  onRefreshBootstrap,
}: {
  businessId: string;
  onRefreshBootstrap: () => Promise<void>;
}) {
  const [data, setData] = useState<SubResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [changingCode, setChangingCode] = useState<string | null>(null);

  const loadSub = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SubResponse>(`/api/businesses/${businessId}/subscription`);
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load subscription.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSub();
  }, [businessId]);

  const handlePlanChange = async (planCode: 'free' | 'starter' | 'pro') => {
    setChangingCode(planCode);
    try {
      const res = await apiRequest<{ trialActivated?: boolean; plan: SubscriptionPlan }>(
        `/api/businesses/${businessId}/subscription/change`,
        { method: 'POST', body: { planCode, billingCycle: 'monthly' } }
      );
      toast.success(
        res.trialActivated
          ? `Switched to ${res.plan.name} (14-day trial active until payment gateway credentials are configured).`
          : `Subscription updated to ${res.plan.name}.`
      );
      await loadSub();
      await onRefreshBootstrap();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to change plan.');
    } finally {
      setChangingCode(null);
    }
  };

  const handleCancel = async () => {
    try {
      await apiRequest(`/api/businesses/${businessId}/subscription/cancel`, { method: 'POST' });
      toast.success('Subscription marked for cancellation.');
      await loadSub();
      await onRefreshBootstrap();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to cancel subscription.');
    }
  };

  if (loading || !data) return <SkeletonRows count={5} />;

  const { currentPlan, subscription, usage, plans, billingHistory, providers } = data;
  const billingGatewayConfigured = Boolean(
    providers?.razorpay.configured || providers?.stripe.configured
  );
  const staffPct = currentPlan ? Math.min(100, Math.round((usage.activeStaffCount / currentPlan.maxStaff) * 100)) : 0;
  const apptPct =
    currentPlan && currentPlan.maxMonthlyAppointments
      ? Math.min(100, Math.round((usage.monthlyAppointmentsCount / currentPlan.maxMonthlyAppointments) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {!billingGatewayConfigured && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <p className="font-semibold">Online subscription billing is optional and not configured yet</p>
          <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">
            Razorpay and Stripe credentials are not set on the server. Live card charging is
            disabled; switching to Starter or Pro activates a 14-day development trial so you can
            test staff and appointment quotas without generating fake paid invoices.
          </p>
        </div>
      )}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500">Active Subscription</p>
            <h2 className="font-display text-xl font-bold mt-0.5">
              {currentPlan?.name || 'Free'} Plan ·{' '}
              <span className="font-mono">
                {formatCurrencyAmount(currentPlan?.priceInr || 0, 'INR')}/mo
              </span>
            </h2>
            {subscription && (
              <p className="text-xs text-slate-500 mt-1">
                Renews {new Date(subscription.currentPeriodEnd).toISOString().slice(0, 10)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            {subscription && <StatusText status={subscription.status} />}
            {subscription && subscription.status !== 'cancelled' && currentPlan?.code !== 'free' && (
              <Button type="button" variant="outline" size="sm" onClick={handleCancel}>
                Cancel Renewal
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium">Active Staff Seats</span>
              <span className="font-mono tabular-nums">
                {usage.activeStaffCount} / {currentPlan?.maxStaff ?? 2}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-blue-600 rounded-full" style={{ width: `${staffPct}%` }} />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="font-medium">Monthly Appointments</span>
              <span className="font-mono tabular-nums">
                {usage.monthlyAppointmentsCount} / {currentPlan?.maxMonthlyAppointments ?? 'Unlimited'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full"
                style={{ width: `${currentPlan?.maxMonthlyAppointments ? apptPct : 15}%` }}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Plan Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {plans.map((p) => {
          const isCurrent = currentPlan?.code === p.code;
          return (
            <Card
              key={p.id}
              className={`p-6 flex flex-col justify-between ${
                isCurrent ? 'border-blue-600 dark:border-blue-500' : ''
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between">
                  <h3 className="font-display text-lg font-bold">{p.name}</h3>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                      Current Plan
                    </span>
                  )}
                </div>
                <p className="font-mono text-3xl font-bold tabular-nums mt-3">
                  {formatCurrencyAmount(p.priceInr, 'INR')}
                  <span className="text-xs font-sans font-normal text-slate-500">/month</span>
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Up to {p.maxStaff} staff ·{' '}
                  {p.maxMonthlyAppointments ? `${p.maxMonthlyAppointments} appts/mo` : 'Unlimited appts'}
                </p>

                <ul className="mt-5 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  {p.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6">
                <Button
                  type="button"
                  variant={isCurrent ? 'outline' : 'primary'}
                  className="w-full"
                  disabled={isCurrent}
                  loading={changingCode === p.code}
                  onClick={() => handlePlanChange(p.code)}
                >
                  {isCurrent ? 'Active Plan' : `Switch to ${p.name}`}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Billing History */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold">Subscription Billing History</h3>
        </div>
        {billingHistory.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">No subscription invoices generated yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-500">
                  <th className="py-2.5 px-4">Invoice</th>
                  <th className="py-2.5 px-4">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {billingHistory.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-4 font-mono font-medium">{b.receiptNumber}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {formatCurrencyAmount(b.amount, b.currency)}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText status={b.status} />
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">
                      {new Date(b.createdAt).toISOString().slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function SettingsTab({
  business,
  onRefreshBootstrap,
}: {
  business: Business;
  onRefreshBootstrap: () => Promise<void>;
}) {
  const { profile, refreshSession } = useAuth();
  const [name, setName] = useState(business.name);
  const [slug, setSlug] = useState(business.slug);
  const [category, setCategory] = useState(business.category);
  const [description, setDescription] = useState(business.description);
  const [brandColor, setBrandColor] = useState(business.brandColor);
  const [phone, setPhone] = useState(business.phone);
  const [email, setEmail] = useState(business.email);
  const [address, setAddress] = useState(business.address);
  const [timezone, setTimezone] = useState(business.timezone);
  const [currency, setCurrency] = useState(business.currency);
  const [savingBiz, setSavingBiz] = useState(false);

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [userPhone, setUserPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const saveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBiz(true);
    try {
      await apiRequest(`/api/businesses/${business.id}`, {
        method: 'PATCH',
        body: {
          name,
          slug,
          category,
          description,
          brandColor,
          phone,
          email,
          address,
          timezone,
          currency,
        },
      });
      toast.success('Business profile & branding updated.');
      await onRefreshBootstrap();
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save business settings.');
    } finally {
      setSavingBiz(false);
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: { fullName, phone: userPhone },
      });
      toast.success('Personal profile updated.');
      await refreshSession();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <Card className="lg:col-span-8 p-6">
        <h2 className="font-display text-base font-bold">Business Profile &amp; Branding</h2>
        <form onSubmit={saveBusiness} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="set-name" required>
                Business Name
              </FieldLabel>
              <Input
                id="set-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="set-slug" required>
                Booking URL Slug
              </FieldLabel>
              <Input
                id="set-slug"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="set-cat">Category</FieldLabel>
              <Select
                id="set-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {BUSINESS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="set-color">Brand Accent Color</FieldLabel>
              <div className="flex items-center gap-2">
                <input
                  id="set-color"
                  type="color"
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="h-10 w-12 rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                />
                <Input
                  value={brandColor}
                  onChange={(e) => setBrandColor(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="set-desc">Description</FieldLabel>
            <Textarea
              id="set-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="set-phone">Phone</FieldLabel>
              <Input
                id="set-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="set-email">Business Email</FieldLabel>
              <Input
                id="set-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="set-addr">Address</FieldLabel>
            <Input
              id="set-addr"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="set-tz">Time Zone</FieldLabel>
              <Select id="set-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="set-curr">Currency</FieldLabel>
              <Select
                id="set-curr"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Button type="submit" loading={savingBiz}>
            Save Business Profile
          </Button>
        </form>
      </Card>

      <Card className="lg:col-span-4 p-6">
        <h2 className="font-display text-base font-bold">Your Account Profile</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Signed in as {profile?.email} ({profile?.role.replace('_', ' ')})
        </p>
        <form onSubmit={saveProfile} className="mt-4 space-y-4">
          <div>
            <FieldLabel htmlFor="prof-name">Full Name</FieldLabel>
            <Input
              id="prof-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="prof-phone">Phone Number</FieldLabel>
            <Input
              id="prof-phone"
              value={userPhone}
              onChange={(e) => setUserPhone(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" loading={savingProfile}>
            Update Profile
          </Button>
        </form>
      </Card>
    </div>
  );
}
