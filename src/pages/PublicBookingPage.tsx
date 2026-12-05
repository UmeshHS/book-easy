import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  User,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api';
import { formatCurrencyAmount, type AvailableSlot } from '../lib/scheduling';
import type {
  Business,
  BusinessSettings,
  ProviderStatusInfo,
  ServiceItem,
  StaffServiceLink,
  WorkingHourRow,
} from '../types/bookeasy';
import { Button, Card, FieldLabel, Input, SkeletonRows, Textarea } from '../components/ui/primitives';
import { QrShareCard } from '../components/QrShareCard';

interface PublicBusinessResponse {
  business: Business;
  settings: BusinessSettings | null;
  services: ServiceItem[];
  staff: { id: string; name: string; title: string; bio: string; avatarUrl?: string | null }[];
  staffServices: StaffServiceLink[];
  workingHours: WorkingHourRow[];
  blockedDates: { date: string; staffId?: string | null; reason: string }[];
  providers?: ProviderStatusInfo;
}

interface BookingConfirmation {
  appointment: {
    bookingRef: string;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    serviceName: string;
    staffName: string;
    customerName: string;
    customerEmail: string;
    price: number;
    currency: string;
    status: string;
    businessName: string;
    businessAddress: string;
    businessPhone: string;
  };
  manageUrl: string;
  notificationStatus: string;
}

function getNextDates(count: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

export function PublicBookingPage() {
  const { slug = 'urban-salon' } = useParams();
  const [data, setData] = useState<PublicBusinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Step state: 1=Service, 2=Staff, 3=Date & Slot, 4=Customer Details, 5=Review, 6=Confirmed
  const [step, setStep] = useState(1);
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('any');
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  // Customer info
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    apiRequest<PublicBusinessResponse>(`/api/public/business/${encodeURIComponent(slug)}`)
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load booking page.');
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const selectedService = useMemo(
    () => data?.services.find((s) => s.id === selectedServiceId) || null,
    [data, selectedServiceId]
  );

  const eligibleStaff = useMemo(() => {
    if (!data || !selectedServiceId) return data?.staff || [];
    const linked = data.staffServices
      .filter((m) => m.serviceId === selectedServiceId)
      .map((m) => m.staffId);
    if (linked.length === 0) return data.staff;
    return data.staff.filter((s) => linked.includes(s.id));
  }, [data, selectedServiceId]);

  const selectedStaffName = useMemo(() => {
    if (selectedStaffId === 'any') return 'Any available specialist';
    return data?.staff.find((s) => s.id === selectedStaffId)?.name || 'Selected staff';
  }, [data, selectedStaffId]);

  // Fetch real-time available slots from server whenever service, staff, or date changes
  useEffect(() => {
    if (!data || !selectedServiceId || !selectedDate) return;
    setLoadingSlots(true);
    setSelectedSlot('');
    const qs = new URLSearchParams({
      serviceId: selectedServiceId,
      staffId: selectedStaffId,
      date: selectedDate,
    });
    apiRequest<{ slots: AvailableSlot[] }>(
      `/api/public/business/${encodeURIComponent(slug)}/slots?${qs.toString()}`
    )
      .then((res) => setSlots(res.slots))
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [data, slug, selectedServiceId, selectedStaffId, selectedDate]);

  const upcomingDates = useMemo(() => getNextDates(14), []);

  const handleConfirmBooking = async () => {
    if (!selectedService || !selectedDate || !selectedSlot) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<BookingConfirmation>(
        `/api/public/business/${encodeURIComponent(slug)}/book`,
        {
          method: 'POST',
          body: {
            serviceId: selectedService.id,
            staffId: selectedStaffId,
            date: selectedDate,
            startTime: selectedSlot,
            customerName,
            customerEmail,
            customerPhone,
            notes,
          },
        }
      );
      setConfirmation(res);
      setStep(6);
      toast.success('Appointment confirmed!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to confirm booking.');
      // Reload slots in case of race conflict
      if (selectedServiceId && selectedDate) {
        const qs = new URLSearchParams({
          serviceId: selectedServiceId,
          staffId: selectedStaffId,
          date: selectedDate,
        });
        apiRequest<{ slots: AvailableSlot[] }>(
          `/api/public/business/${encodeURIComponent(slug)}/slots?${qs.toString()}`
        )
          .then((r) => setSlots(r.slots))
          .catch(() => {});
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-12 px-4">
        <div className="max-w-4xl mx-auto">
          <SkeletonRows count={6} />
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-8 text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
          <h1 className="font-display text-xl font-bold">Booking page unavailable</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
            {loadError || 'We could not find this business booking page.'}
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center justify-center h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium"
          >
            Back to BookEasy
          </Link>
        </Card>
      </div>
    );
  }

  const { business, settings } = data;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Business Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                style={{ backgroundColor: business.brandColor || '#2563EB' }}
                aria-hidden="true"
              >
                {business.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {business.name}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {business.category} · {business.timezone}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            {business.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[260px]">{business.address}</span>
              </span>
            )}
            {business.phone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>{business.phone}</span>
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        {/* Progress Steps */}
        {step < 6 && (
          <nav aria-label="Booking progress" className="mb-8">
            <ol className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium">
              {[
                { num: 1, label: '1. Service' },
                { num: 2, label: '2. Specialist' },
                { num: 3, label: '3. Date & Time' },
                { num: 4, label: '4. Your Details' },
                { num: 5, label: '5. Review' },
              ].map((s) => (
                <li
                  key={s.num}
                  className={
                    step === s.num
                      ? 'text-blue-600 dark:text-blue-400 font-semibold'
                      : step > s.num
                      ? 'text-slate-900 dark:text-slate-200'
                      : 'text-slate-400 dark:text-slate-600'
                  }
                >
                  {s.label}
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className={step === 6 ? 'lg:col-span-12' : 'lg:col-span-8'}>
            {/* STEP 1: Select Service */}
            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold">Select a service</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Choose the appointment type you would like to book.
                  </p>
                </div>

                {data.services.length === 0 ? (
                  <Card className="p-8 text-center text-sm text-slate-500">
                    No active services are currently listed for online booking.
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {data.services.map((svc) => {
                      const active = selectedServiceId === svc.id;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => {
                            setSelectedServiceId(svc.id);
                            setSelectedStaffId('any');
                            setStep(2);
                          }}
                          className={`text-left rounded-xl border overflow-hidden transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                            active
                              ? 'border-blue-600 ring-2 ring-blue-600/20'
                              : 'border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600'
                          }`}
                        >
                          {svc.imageUrl && (
                            <div className="aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                              <img
                                src={svc.imageUrl}
                                alt={svc.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-display font-semibold text-slate-900 dark:text-white text-base">
                                {svc.name}
                              </h3>
                              <span className="font-mono font-semibold text-sm tabular-nums text-slate-900 dark:text-white shrink-0">
                                {formatCurrencyAmount(svc.price, business.currency)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {svc.category} · {svc.durationMinutes} min
                            </p>
                            {svc.description && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2">
                                {svc.description}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: Select Staff */}
            {step === 2 && (
              <Card className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">Choose a specialist</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Pick a preferred team member or select any available specialist for the
                      earliest openings.
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setStep(1)}>
                    <ArrowLeft className="w-4 h-4" />
                    Back
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStaffId('any');
                      setStep(3);
                    }}
                    className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                      selectedStaffId === 'any'
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                    }`}
                  >
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      Any available specialist
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Shows the maximum number of available time slots across the team.
                    </p>
                  </button>

                  {eligibleStaff.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => {
                        setSelectedStaffId(member.id);
                        setStep(3);
                      }}
                      className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                        selectedStaffId === member.id
                          ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                      }`}
                    >
                      <p className="font-semibold text-sm text-slate-900 dark:text-white">
                        {member.name}
                      </p>
                      <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">
                        {member.title}
                      </p>
                      {member.bio && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                          {member.bio}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {/* STEP 3: Select Date & Time Slot */}
            {step === 3 && (
              <Card className="p-6 space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">Select date &amp; time</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Only live available slots are shown ({business.timezone}).
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setStep(2)}>
                    <ArrowLeft className="w-4 h-4" />
                    Back
                  </Button>
                </div>

                <div>
                  <FieldLabel htmlFor="booking-date">Choose a date</FieldLabel>
                  <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
                    {upcomingDates.map((dStr) => {
                      const dt = new Date(dStr + 'T12:00:00Z');
                      const dayLabel = dt.toLocaleDateString('en-US', { weekday: 'short' });
                      const dayNum = dt.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
                      const isBlocked = data.blockedDates.some((b) => b.date === dStr && !b.staffId);
                      const isActive = selectedDate === dStr;
                      return (
                        <button
                          key={dStr}
                          type="button"
                          disabled={isBlocked}
                          onClick={() => setSelectedDate(dStr)}
                          className={`shrink-0 w-20 py-2.5 px-2 rounded-lg border text-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            isActive
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-400'
                          }`}
                        >
                          <div className="text-[11px] opacity-80">{dayLabel}</div>
                          <div className="text-xs font-semibold tabular-nums mt-0.5">{dayNum}</div>
                        </button>
                      );
                    })}
                  </div>
                  <Input
                    id="booking-date"
                    type="date"
                    value={selectedDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="max-w-xs"
                  />
                </div>

                <div>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-3">
                    Available time slots for {selectedDate}
                  </p>
                  {loadingSlots ? (
                    <SkeletonRows count={2} />
                  ) : slots.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                      No open slots available on {selectedDate}. Try choosing another date or
                      selecting Any available specialist.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                      {slots.map((slot) => {
                        const isPicked = selectedSlot === slot.startTime;
                        return (
                          <button
                            key={slot.startTime}
                            type="button"
                            onClick={() => setSelectedSlot(slot.startTime)}
                            className={`h-10 rounded-lg border text-sm font-mono tabular-nums transition-colors cursor-pointer ${
                              isPicked
                                ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-blue-500 text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {slot.startTime}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
                  <Button
                    type="button"
                    disabled={!selectedSlot}
                    onClick={() => setStep(4)}
                  >
                    Continue to Details
                  </Button>
                </div>
              </Card>
            )}

            {/* STEP 4: Customer Information */}
            {step === 4 && (
              <Card className="p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">Your contact details</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      No account required. We use these details for your booking confirmation and
                      reminders.
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setStep(3)}>
                    <ArrowLeft className="w-4 h-4" />
                    Back
                  </Button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customerName.trim() || !customerEmail.trim() || !customerPhone.trim()) {
                      toast.error('Please fill in your name, email, and phone number.');
                      return;
                    }
                    setStep(5);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <FieldLabel htmlFor="cust-name" required>
                      Full Name
                    </FieldLabel>
                    <Input
                      id="cust-name"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Priya Sharma"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <FieldLabel htmlFor="cust-email" required>
                        Email Address
                      </FieldLabel>
                      <Input
                        id="cust-email"
                        type="email"
                        required
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="priya@example.com"
                      />
                    </div>
                    <div>
                      <FieldLabel htmlFor="cust-phone" required>
                        Phone Number
                      </FieldLabel>
                      <Input
                        id="cust-phone"
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+91 98451 22310"
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel htmlFor="cust-notes">Optional Notes</FieldLabel>
                    <Textarea
                      id="cust-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any preferences, allergies, or arrival notes..."
                    />
                  </div>
                  <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
                    <Button type="submit">Review Appointment</Button>
                  </div>
                </form>
              </Card>
            )}

            {/* STEP 5: Review & Confirm */}
            {step === 5 && selectedService && (
              <Card className="p-6 space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold">Review &amp; confirm booking</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Verify your appointment details below before confirming.
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setStep(4)}>
                    <ArrowLeft className="w-4 h-4" />
                    Edit Details
                  </Button>
                </div>

                <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Service</dt>
                    <dd className="font-medium text-right">
                      {selectedService.name} ({selectedService.durationMinutes} min)
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Specialist</dt>
                    <dd className="font-medium text-right">{selectedStaffName}</dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Date &amp; Time</dt>
                    <dd className="font-mono font-medium tabular-nums text-right">
                      {selectedDate} · {selectedSlot} ({business.timezone})
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Customer</dt>
                    <dd className="text-right">
                      <p className="font-medium">{customerName}</p>
                      <p className="text-xs text-slate-500">
                        {customerEmail} · {customerPhone}
                      </p>
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Total Price</dt>
                    <dd className="font-mono font-bold text-base tabular-nums">
                      {formatCurrencyAmount(selectedService.price, business.currency)}
                    </dd>
                  </div>
                </dl>

                {settings?.cancellationPolicyText && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3.5">
                    <strong>Cancellation Policy:</strong> {settings.cancellationPolicyText}
                  </p>
                )}

                {(!settings?.onlinePaymentsEnabled ||
                  (!data.providers?.razorpay.configured && !data.providers?.stripe.configured)) && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5">
                    <strong>Payment:</strong> Pay at venue upon arrival. No online card payment is
                    charged during booking.
                  </p>
                )}

                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="lg"
                    loading={submitting}
                    onClick={handleConfirmBooking}
                  >
                    Confirm Appointment
                  </Button>
                </div>
              </Card>
            )}

            {/* STEP 6: Confirmation Screen */}
            {step === 6 && confirmation && (
              <div className="max-w-2xl mx-auto space-y-6">
                <Card className="p-6 sm:p-8">
                  <div className="flex items-start gap-4">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                        Booking {confirmation.appointment.status === 'confirmed' ? 'Confirmed' : 'Received'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        Your reference code is{' '}
                        <strong className="font-mono text-slate-900 dark:text-white">
                          {confirmation.appointment.bookingRef}
                        </strong>
                        .
                      </p>
                    </div>
                  </div>

                  <dl className="mt-6 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 text-sm">
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Business</dt>
                      <dd className="font-medium">{confirmation.appointment.businessName}</dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Service</dt>
                      <dd className="font-medium">{confirmation.appointment.serviceName}</dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Specialist</dt>
                      <dd className="font-medium">{confirmation.appointment.staffName}</dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Date &amp; Time</dt>
                      <dd className="font-mono font-medium tabular-nums">
                        {confirmation.appointment.appointmentDate} ·{' '}
                        {confirmation.appointment.startTime}–{confirmation.appointment.endTime}
                      </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                      <dt className="text-slate-500 dark:text-slate-400">Amount</dt>
                      <dd className="font-mono font-semibold tabular-nums">
                        {formatCurrencyAmount(
                          confirmation.appointment.price,
                          confirmation.appointment.currency
                        )}
                      </dd>
                    </div>
                  </dl>

                  {confirmation.notificationStatus === 'provider_not_configured' && (
                    <p className="mt-4 text-xs text-amber-700 dark:text-amber-400">
                      Note: Confirmation logged in the business dashboard. External email delivery
                      requires Resend credentials on the server, so save your booking management
                      link below.
                    </p>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      to={confirmation.manageUrl}
                      className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                    >
                      Manage / Reschedule Booking
                      <ExternalLink className="w-4 h-4" />
                    </Link>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setConfirmation(null);
                        setSelectedSlot('');
                        setStep(1);
                      }}
                    >
                      Book Another Appointment
                    </Button>
                  </div>
                </Card>

                <QrShareCard slug={business.slug} businessName={business.name} compact />
              </div>
            )}
          </div>

          {/* Right Summary Rail (steps 1-5) */}
          {step < 6 && (
            <aside className="lg:col-span-4 space-y-5">
              <Card className="p-5 space-y-4">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Booking Summary
                </h3>
                <div className="space-y-3 text-sm">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {selectedService ? selectedService.name : 'No service selected'}
                      </p>
                      {selectedService && (
                        <p className="text-xs text-slate-500 tabular-nums">
                          {selectedService.durationMinutes} min ·{' '}
                          {formatCurrencyAmount(selectedService.price, business.currency)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <User className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <p className="text-slate-700 dark:text-slate-300">{selectedStaffName}</p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <p className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {selectedDate}
                      {selectedSlot ? ` at ${selectedSlot}` : ' · Choose time'}
                    </p>
                  </div>
                </div>

                {settings?.cancellationPolicyText && (
                  <p className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {settings.cancellationPolicyText}
                  </p>
                )}
              </Card>

              <div className="text-center text-xs text-slate-500 dark:text-slate-400">
                Powered by{' '}
                <Link to="/" className="font-semibold text-slate-700 dark:text-slate-200 hover:underline">
                  BookEasy
                </Link>
              </div>
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
