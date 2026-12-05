import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import type {
  AppointmentItem,
  BusinessSettings,
  NotificationLog,
  PaymentRecord,
  ProviderStatusInfo,
} from '../../types/bookeasy';
import { Button, Card, FieldLabel, Input, Select, SkeletonRows, StatusText } from '../ui/primitives';

export function NotificationsTab({
  businessId,
  settings,
  providers,
  onRefreshBootstrap,
}: {
  businessId: string;
  settings: BusinessSettings;
  providers: ProviderStatusInfo;
  onRefreshBootstrap: () => Promise<void>;
}) {
  const [logs, setLogs] = useState<NotificationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [emailEnabled, setEmailEnabled] = useState(settings.emailNotificationsEnabled);
  const [whatsappEnabled, setWhatsappEnabled] = useState(settings.whatsappEnabled);
  const [remind24, setRemind24] = useState(settings.reminderHoursBefore.includes(24));
  const [remind1, setRemind1] = useState(settings.reminderHoursBefore.includes(1));
  const [saving, setSaving] = useState(false);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationLog[] }>(
        `/api/businesses/${businessId}/notifications`
      );
      setLogs(res.notifications);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, [businessId]);

  const savePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const reminderHoursBefore = [remind24 ? 24 : null, remind1 ? 1 : null].filter(
        (v): v is number => v !== null
      );
      const body: Record<string, unknown> = { reminderHoursBefore };
      if (providers.resend.configured) body.emailNotificationsEnabled = emailEnabled;
      if (providers.whatsapp.configured) body.whatsappEnabled = whatsappEnabled;
      await apiRequest(`/api/businesses/${businessId}/settings`, {
        method: 'PATCH',
        body,
      });
      toast.success('Notification schedule saved.');
      await onRefreshBootstrap();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  const runReminders = async () => {
    setProcessing(true);
    try {
      const res = await apiRequest<{ processed: number; sent: number; unconfigured: number }>(
        `/api/businesses/${businessId}/notifications/process-reminders`,
        { method: 'POST' }
      );
      toast.success(
        `Processed ${res.processed} due reminders (${res.sent} sent, ${res.unconfigured} awaiting provider config).`
      );
      await loadLogs();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to run reminder processor.');
    } finally {
      setProcessing(false);
    }
  };

  const anyMessagingConfigured = providers.resend.configured || providers.whatsapp.configured;

  return (
    <div className="space-y-6">
      {!anyMessagingConfigured && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Optional messaging integrations are not configured yet</p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">
              Email (Resend) and WhatsApp (Meta Business API) delivery controls are disabled until
              server environment variables are added. Core booking, calendar, and in-app activity
              logs continue working normally.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Optional Integration Status</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-medium">Email Provider (Resend)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Optional · Add <code className="font-mono">RESEND_API_KEY</code> &amp;{' '}
                  <code className="font-mono">RESEND_FROM_EMAIL</code> on the server when ready
                </p>
              </div>
              {providers.resend.configured ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> Not configured
                </span>
              )}
            </div>

            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-medium">WhatsApp (Meta Business API)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Optional · Add <code className="font-mono">WHATSAPP_API_TOKEN</code> &amp;{' '}
                  <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code> on the server when ready
                </p>
              </div>
              {providers.whatsapp.configured ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                  <AlertCircle className="w-3.5 h-3.5" /> Not configured
                </span>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            BookEasy never generates fake sent confirmations. While credentials are missing,
            outbound dispatch is disabled and booking events are logged honestly as{' '}
            <span className="font-mono">provider_not_configured</span>.
          </p>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-base font-bold">Reminder Schedule</h2>
          <form onSubmit={savePrefs} className="mt-4 space-y-3 text-sm">
            <div>
              <label
                className={`flex items-center gap-2.5 ${
                  !providers.resend.configured ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={providers.resend.configured ? emailEnabled : false}
                  disabled={!providers.resend.configured}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                />
                <span>Send email notifications via Resend</span>
              </label>
              {!providers.resend.configured && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-6 mt-0.5">
                  Disabled until <code className="font-mono">RESEND_API_KEY</code> is configured.
                </p>
              )}
            </div>

            <div>
              <label
                className={`flex items-center gap-2.5 ${
                  !providers.whatsapp.configured ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={providers.whatsapp.configured ? whatsappEnabled : false}
                  disabled={!providers.whatsapp.configured}
                  onChange={(e) => setWhatsappEnabled(e.target.checked)}
                />
                <span>Send WhatsApp Business notifications</span>
              </label>
              {!providers.whatsapp.configured && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-6 mt-0.5">
                  Disabled until <code className="font-mono">WHATSAPP_API_TOKEN</code> and{' '}
                  <code className="font-mono">WHATSAPP_PHONE_NUMBER_ID</code> are configured.
                </p>
              )}
            </div>

            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={remind24}
                onChange={(e) => setRemind24(e.target.checked)}
              />
              Queue automatic reminder 24 hours before appointment
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={remind1}
                onChange={(e) => setRemind1(e.target.checked)}
              />
              Queue automatic reminder 1 hour before appointment
            </label>
            <div className="pt-2 flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={saving}>
                Save Schedule
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={processing}
                disabled={!anyMessagingConfigured}
                title={
                  !anyMessagingConfigured
                    ? 'Configure Resend or WhatsApp Business API credentials to dispatch reminders'
                    : undefined
                }
                onClick={runReminders}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Process Due Reminders Now
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold">Notification Dispatch Log</h3>
        </div>
        {loading ? (
          <div className="p-5">
            <SkeletonRows count={4} />
          </div>
        ) : logs.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No notifications logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-500">
                  <th className="py-2.5 px-4">Event</th>
                  <th className="py-2.5 px-4">Recipient</th>
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Provider Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 font-mono">{log.eventType}</td>
                    <td className="py-2.5 px-4">{log.recipient}</td>
                    <td className="py-2.5 px-4 font-medium max-w-xs truncate">{log.subject}</td>
                    <td className="py-2.5 px-4">
                      <StatusText status={log.status} />
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 max-w-xs truncate">
                      {log.providerResponse || '—'}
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

export function PaymentsTab({
  businessId,
  currency,
  settings,
  providers,
  appointments,
  onRefreshBootstrap,
}: {
  businessId: string;
  currency: string;
  settings: BusinessSettings;
  providers: ProviderStatusInfo;
  appointments: AppointmentItem[];
  onRefreshBootstrap: () => Promise<void>;
}) {
  const [txns, setTxns] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [onlineEnabled, setOnlineEnabled] = useState(settings.onlinePaymentsEnabled);
  const [provider, setProvider] = useState<'none' | 'razorpay' | 'stripe'>(settings.paymentProvider);
  const [depositPercent, setDepositPercent] = useState(settings.depositPercent);
  const [savingConfig, setSavingConfig] = useState(false);

  // Record in-person payment form
  const [selectedApptId, setSelectedApptId] = useState('');
  const [payAmount, setPayAmount] = useState(500);
  const [payType, setPayType] = useState<'full' | 'deposit'>('full');
  const [payStatus, setPayStatus] = useState<'paid' | 'refunded'>('paid');
  const [recording, setRecording] = useState(false);

  const loadPayments = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ payments: PaymentRecord[] }>(
        `/api/businesses/${businessId}/payments`
      );
      setTxns(res.payments);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [businessId]);

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/settings`, {
        method: 'PATCH',
        body: {
          onlinePaymentsEnabled: onlineEnabled,
          paymentProvider: provider,
          depositPercent: Number(depositPercent),
        },
      });
      toast.success('Payment settings saved.');
      await onRefreshBootstrap();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save payment config.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApptId) {
      toast.error('Choose an appointment first.');
      return;
    }
    setRecording(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/payments/record`, {
        method: 'POST',
        body: {
          appointmentId: selectedApptId,
          amount: Number(payAmount),
          paymentType: payType,
          status: payStatus,
        },
      });
      toast.success('Payment receipt recorded.');
      await loadPayments();
      await onRefreshBootstrap();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setRecording(false);
    }
  };

  const anyGatewayConfigured = providers.razorpay.configured || providers.stripe.configured;

  return (
    <div className="space-y-6">
      {!anyGatewayConfigured && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Optional online payment gateways are not configured yet</p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-300/90">
              Online checkout via Razorpay and Stripe is disabled until credentials are added to
              server environment variables. Pay-at-venue bookings and manual in-person receipt
              recording work normally.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <h2 className="font-display text-base font-bold">Online Payment Gateways (Optional)</h2>
          <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <p className="font-medium text-slate-900 dark:text-white">Razorpay (India)</p>
              <p className={providers.razorpay.configured ? 'text-emerald-600 dark:text-emerald-400 mt-0.5' : 'text-amber-700 dark:text-amber-400 mt-0.5'}>
                {providers.razorpay.configured ? 'API Keys Configured' : 'Not configured'}
              </p>
              <p className="text-slate-500">
                Webhook: {providers.razorpay.webhookConfigured ? 'Verified' : 'Optional / not set'}
              </p>
            </div>
            <div>
              <p className="font-medium text-slate-900 dark:text-white">Stripe (Global)</p>
              <p className={providers.stripe.configured ? 'text-emerald-600 dark:text-emerald-400 mt-0.5' : 'text-amber-700 dark:text-amber-400 mt-0.5'}>
                {providers.stripe.configured ? 'API Key Configured' : 'Not configured'}
              </p>
              <p className="text-slate-500">
                Webhook: {providers.stripe.webhookConfigured ? 'Verified' : 'Optional / not set'}
              </p>
            </div>
          </div>

          <form onSubmit={saveConfig} className="space-y-4">
            <div>
              <label
                className={`flex items-center gap-2 text-sm ${
                  !anyGatewayConfigured ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={anyGatewayConfigured ? onlineEnabled : false}
                  disabled={!anyGatewayConfigured}
                  onChange={(e) => setOnlineEnabled(e.target.checked)}
                />
                <span>Enable online appointment payments / deposits</span>
              </label>
              {!anyGatewayConfigured && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 ml-6 mt-0.5">
                  Disabled until Razorpay or Stripe credentials are configured on the server.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="pay-prov">Active Gateway</FieldLabel>
                <Select
                  id="pay-prov"
                  value={anyGatewayConfigured ? provider : 'none'}
                  disabled={!anyGatewayConfigured}
                  onChange={(e) => setProvider(e.target.value as 'none' | 'razorpay' | 'stripe')}
                >
                  <option value="none">None (Pay at venue)</option>
                  <option value="razorpay" disabled={!providers.razorpay.configured}>
                    Razorpay (INR){!providers.razorpay.configured ? ' — Not configured' : ''}
                  </option>
                  <option value="stripe" disabled={!providers.stripe.configured}>
                    Stripe (Global){!providers.stripe.configured ? ' — Not configured' : ''}
                  </option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="pay-dep">Deposit % (0 or 100 = full)</FieldLabel>
                <Input
                  id="pay-dep"
                  type="number"
                  min={0}
                  max={100}
                  disabled={!anyGatewayConfigured}
                  value={depositPercent}
                  onChange={(e) => setDepositPercent(Number(e.target.value))}
                />
              </div>
            </div>

            <Button
              type="submit"
              size="sm"
              loading={savingConfig}
              disabled={!anyGatewayConfigured}
            >
              Save Payment Settings
            </Button>
          </form>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-base font-bold">Record In-Person Payment / Refund</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Log cash, UPI, or card desk receipts without storing any card details.
          </p>
          <form onSubmit={handleRecordPayment} className="mt-4 space-y-3">
            <div>
              <FieldLabel htmlFor="rec-appt" required>
                Appointment
              </FieldLabel>
              <Select
                id="rec-appt"
                value={selectedApptId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedApptId(id);
                  const found = appointments.find((a) => a.id === id);
                  if (found) setPayAmount(found.price);
                }}
                required
              >
                <option value="">Select an appointment...</option>
                {appointments.slice(0, 30).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.bookingRef} · {a.customerName} · {a.serviceName} (
                    {formatCurrencyAmount(a.price, currency)})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <FieldLabel htmlFor="rec-amt">Amount ({currency})</FieldLabel>
                <Input
                  id="rec-amt"
                  type="number"
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                />
              </div>
              <div>
                <FieldLabel htmlFor="rec-type">Type</FieldLabel>
                <Select
                  id="rec-type"
                  value={payType}
                  onChange={(e) => setPayType(e.target.value as 'full' | 'deposit')}
                >
                  <option value="full">Full Payment</option>
                  <option value="deposit">Deposit</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="rec-status">Status</FieldLabel>
                <Select
                  id="rec-status"
                  value={payStatus}
                  onChange={(e) => setPayStatus(e.target.value as 'paid' | 'refunded')}
                >
                  <option value="paid">Paid</option>
                  <option value="refunded">Refunded</option>
                </Select>
              </div>
            </div>
            <Button type="submit" size="sm" loading={recording}>
              Record Receipt
            </Button>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-semibold">Transaction &amp; Receipt History</h3>
        </div>
        {loading ? (
          <div className="p-5">
            <SkeletonRows count={4} />
          </div>
        ) : txns.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No payment transactions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-500">
                  <th className="py-2.5 px-4">Receipt</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Provider</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {txns.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4 font-mono font-medium">{t.receiptNumber}</td>
                    <td className="py-2.5 px-4 capitalize">{t.paymentType}</td>
                    <td className="py-2.5 px-4 capitalize">{t.provider}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">
                      {formatCurrencyAmount(t.amount, t.currency)}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText status={t.status} />
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 tabular-nums">
                      {new Date(t.createdAt).toISOString().slice(0, 10)}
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
