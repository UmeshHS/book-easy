import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Clock, AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api';
import { formatCurrencyAmount, type AvailableSlot } from '../lib/scheduling';
import { Button, Card, FieldLabel, Input, SkeletonRows, StatusText } from '../components/ui/primitives';

interface ManageBookingData {
  appointment: {
    id: string;
    bookingRef: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    price: number;
    currency: string;
    status: string;
    paymentStatus: string;
    notes: string;
    cancellationReason?: string | null;
    serviceId: string;
    serviceName: string;
    staffId: string;
    staffName: string;
    customerName: string;
    customerEmail: string;
  };
  business: {
    name: string;
    slug: string;
    phone: string;
    address: string;
    timezone: string;
    currency: string;
    brandColor: string;
  };
  policy: {
    cancellationPolicyHours: number;
    cancellationPolicyText: string;
    canModify: boolean;
    hoursRemaining: number;
  };
}

export function ManageBookingPage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<ManageBookingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [mode, setMode] = useState<'view' | 'reschedule' | 'cancel'>('view');
  const [cancelReason, setCancelReason] = useState('');
  const [newDate, setNewDate] = useState('');
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [newSlot, setNewSlot] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadBooking = () => {
    setLoading(true);
    apiRequest<ManageBookingData>(`/api/public/manage/${encodeURIComponent(token)}`)
      .then((res) => {
        setData(res);
        setNewDate(res.appointment.appointmentDate);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to find booking.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBooking();
  }, [token]);

  useEffect(() => {
    if (mode !== 'reschedule' || !data || !newDate) return;
    setLoadingSlots(true);
    setNewSlot('');
    const qs = new URLSearchParams({
      serviceId: data.appointment.serviceId,
      staffId: data.appointment.staffId,
      date: newDate,
    });
    apiRequest<{ slots: AvailableSlot[] }>(
      `/api/public/business/${encodeURIComponent(data.business.slug)}/slots?${qs.toString()}`
    )
      .then((r) => setSlots(r.slots))
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [mode, data, newDate]);

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest(`/api/public/manage/${encodeURIComponent(token)}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason || 'Cancelled by customer' },
      });
      toast.success('Appointment cancelled.');
      setMode('view');
      loadBooking();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not cancel booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReschedule = async () => {
    if (!newDate || !newSlot) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/public/manage/${encodeURIComponent(token)}/reschedule`, {
        method: 'POST',
        body: { date: newDate, startTime: newSlot },
      });
      toast.success('Appointment rescheduled successfully!');
      setMode('view');
      loadBooking();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reschedule booking.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 px-4">
        <div className="max-w-xl mx-auto">
          <SkeletonRows count={5} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-8 text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
          <h1 className="font-display text-lg font-bold">Booking not found</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{error}</p>
          <Link to="/" className="mt-5 inline-block text-sm font-medium text-blue-600 hover:underline">
            Go to BookEasy
          </Link>
        </Card>
      </div>
    );
  }

  const { appointment, business, policy } = data;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 px-4 sm:px-6">
      <div className="max-w-xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Manage Your Appointment
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {business.name}
            </h1>
          </div>
          <StatusText status={appointment.status} />
        </div>

        <Card className="p-6 space-y-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500">Booking Reference</p>
              <p className="font-mono font-bold text-base text-slate-900 dark:text-white">
                {appointment.bookingRef}
              </p>
            </div>
            <p className="font-mono font-semibold text-base tabular-nums">
              {formatCurrencyAmount(appointment.price, appointment.currency)}
            </p>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Service</dt>
              <dd className="font-medium text-right">
                {appointment.serviceName} ({appointment.durationMinutes} min)
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Specialist</dt>
              <dd className="font-medium text-right">{appointment.staffName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Date &amp; Time</dt>
              <dd className="font-mono font-medium tabular-nums text-right">
                {appointment.appointmentDate} · {appointment.startTime}–{appointment.endTime}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Customer</dt>
              <dd className="text-right">{appointment.customerName}</dd>
            </div>
          </dl>

          {policy.cancellationPolicyText && (
            <p className="text-xs text-slate-500 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              {policy.cancellationPolicyText}
            </p>
          )}

          {mode === 'view' && (
            <div className="pt-2 flex flex-wrap items-center gap-3">
              {policy.canModify ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setMode('reschedule')}>
                    <Calendar className="w-4 h-4" />
                    Reschedule
                  </Button>
                  <Button type="button" variant="danger" onClick={() => setMode('cancel')}>
                    Cancel Appointment
                  </Button>
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {appointment.status === 'cancelled'
                    ? 'This appointment has been cancelled.'
                    : `Online modifications close ${policy.cancellationPolicyHours} hours before your appointment. Please call ${business.phone}.`}
                </p>
              )}
            </div>
          )}

          {mode === 'cancel' && (
            <form onSubmit={handleCancel} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <FieldLabel htmlFor="cancel-reason">Reason for cancellation (optional)</FieldLabel>
                <Input
                  id="cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Schedule conflict"
                />
              </div>
              <div className="flex items-center gap-3">
                <Button type="submit" variant="danger" loading={submitting}>
                  Confirm Cancellation
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                  Keep Appointment
                </Button>
              </div>
            </form>
          )}

          {mode === 'reschedule' && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <FieldLabel htmlFor="resched-date">Select New Date</FieldLabel>
                <Input
                  id="resched-date"
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Available Time Slots
                </p>
                {loadingSlots ? (
                  <SkeletonRows count={2} />
                ) : slots.length === 0 ? (
                  <p className="text-xs text-slate-500">No slots open on this date.</p>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {slots.map((s) => (
                      <button
                        key={s.startTime}
                        type="button"
                        onClick={() => setNewSlot(s.startTime)}
                        className={`h-9 rounded-lg border font-mono text-xs tabular-nums cursor-pointer ${
                          newSlot === s.startTime
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-300 dark:border-slate-700 hover:border-blue-500'
                        }`}
                      >
                        {s.startTime}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  disabled={!newSlot}
                  loading={submitting}
                  onClick={handleReschedule}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Save New Time
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </Card>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <Link to={`/book/${business.slug}`} className="text-blue-600 dark:text-blue-400 hover:underline">
            Book another appointment at {business.name}
          </Link>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {business.timezone}
          </span>
        </div>
      </div>
    </div>
  );
}
