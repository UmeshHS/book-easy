import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { formatCurrencyAmount } from '../../lib/scheduling';
import { SHORT_DAY_NAMES } from '../../lib/utils';
import type { AppointmentItem, StaffMember } from '../../types/bookeasy';
import { Button, Card, Modal, Select, StatusText } from '../ui/primitives';

type CalendarViewMode = 'day' | 'week' | 'month';

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

function getStatusAccent(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'border-blue-500/40 bg-blue-50/80 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100';
    case 'completed':
      return 'border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100';
    case 'pending':
      return 'border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100';
    case 'cancelled':
    case 'no_show':
      return 'border-red-500/30 bg-red-50/60 dark:bg-red-950/30 text-red-900 dark:text-red-200 line-through opacity-75';
    default:
      return 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800';
  }
}

export function CalendarTab({
  appointments,
  staff,
  currency,
  onUpdateStatus,
  onOpenNewAppointment,
}: {
  appointments: AppointmentItem[];
  staff: StaffMember[];
  currency: string;
  onUpdateStatus: (id: string, status: AppointmentItem['status']) => Promise<void>;
  onOpenNewAppointment: () => void;
}) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [staffFilter, setStaffFilter] = useState<string>('all');
  const [selectedAppt, setSelectedAppt] = useState<AppointmentItem | null>(null);
  const [updating, setUpdating] = useState(false);

  const filteredAppointments = useMemo(() => {
    if (staffFilter === 'all') return appointments;
    return appointments.filter((a) => a.staffId === staffFilter);
  }, [appointments, staffFilter]);

  const byDate = useMemo(() => {
    const map = new Map<string, AppointmentItem[]>();
    for (const a of filteredAppointments) {
      const list = map.get(a.appointmentDate) || [];
      list.push(a);
      map.set(a.appointmentDate, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [filteredAppointments]);

  const navigate = (dir: -1 | 1) => {
    if (viewMode === 'day') setCursorDate((d) => addDays(d, dir));
    else if (viewMode === 'week') setCursorDate((d) => addDays(d, dir * 7));
    else {
      setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() + dir, 1));
    }
  };

  // Compute visible week days (Mon-Sun)
  const weekDays = useMemo(() => {
    const day = cursorDate.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const monday = addDays(cursorDate, diffToMon);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }, [cursorDate]);

  // Compute month grid (42 cells)
  const monthDays = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const startOffset = first.getDay();
    const gridStart = addDays(first, -startOffset);
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  }, [cursorDate]);

  const headerLabel = useMemo(() => {
    if (viewMode === 'day') {
      return cursorDate.toLocaleDateString('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
    if (viewMode === 'week') {
      const first = weekDays[0];
      const last = weekDays[6];
      return `${first.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return cursorDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewMode, cursorDate, weekDays]);

  const handleStatusChange = async (status: AppointmentItem['status']) => {
    if (!selectedAppt) return;
    setUpdating(true);
    try {
      await onUpdateStatus(selectedAppt.id, status);
      setSelectedAppt({ ...selectedAppt, status });
    } finally {
      setUpdating(false);
    }
  };

  const todayYmd = formatYmd(new Date());
  const cursorYmd = formatYmd(cursorDate);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            {(['day', 'week', 'month'] as CalendarViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                  viewMode === m
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {m === 'day' ? 'Daily' : m === 'week' ? 'Weekly' : 'Monthly'}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Previous period"
              onClick={() => navigate(-1)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCursorDate(new Date())}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Next period"
              onClick={() => navigate(1)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white ml-1">
            {headerLabel}
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <Select
            aria-label="Filter calendar by staff member"
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="w-48 h-9 text-xs"
          >
            <option value="all">All staff members</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Button type="button" size="sm" onClick={onOpenNewAppointment}>
            <Plus className="w-3.5 h-3.5" />
            Add Booking
          </Button>
        </div>
      </div>

      {/* DAILY VIEW */}
      {viewMode === 'day' && (
        <Card className="p-5">
          <div className="space-y-3">
            {(byDate.get(cursorYmd) || []).length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                No appointments scheduled on {cursorYmd}.
              </p>
            ) : (
              (byDate.get(cursorYmd) || []).map((appt) => (
                <button
                  key={appt.id}
                  type="button"
                  onClick={() => setSelectedAppt(appt)}
                  className={`w-full text-left rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors cursor-pointer ${getStatusAccent(
                    appt.status
                  )}`}
                >
                  <div>
                    <p className="font-mono text-xs font-semibold tabular-nums">
                      {appt.startTime} – {appt.endTime} · {appt.bookingRef}
                    </p>
                    <p className="font-semibold text-sm mt-1">
                      {appt.customerName} — {appt.serviceName}
                    </p>
                    <p className="text-xs opacity-80 mt-0.5">Specialist: {appt.staffName}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {formatCurrencyAmount(appt.price, currency)}
                    </span>
                    <StatusText status={appt.status} />
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>
      )}

      {/* WEEKLY VIEW */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const ymd = formatYmd(day);
            const isToday = ymd === todayYmd;
            const list = byDate.get(ymd) || [];
            return (
              <Card
                key={ymd}
                className={`p-3 min-h-[260px] flex flex-col ${
                  isToday ? 'ring-1 ring-blue-600/40' : ''
                }`}
              >
                <div className="pb-2 mb-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    {SHORT_DAY_NAMES[day.getDay()]}
                  </span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      isToday ? 'text-blue-600 dark:text-blue-400' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>
                <div className="space-y-2 flex-1">
                  {list.length === 0 ? (
                    <p className="text-[11px] text-slate-400 dark:text-slate-600 py-2">Open</p>
                  ) : (
                    list.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => setSelectedAppt(appt)}
                        className={`w-full text-left rounded-md border p-2 text-xs transition-colors cursor-pointer ${getStatusAccent(
                          appt.status
                        )}`}
                      >
                        <p className="font-mono font-semibold tabular-nums">{appt.startTime}</p>
                        <p className="font-medium truncate mt-0.5">{appt.customerName}</p>
                        <p className="text-[11px] opacity-80 truncate">{appt.serviceName}</p>
                      </button>
                    ))
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* MONTHLY VIEW */}
      {viewMode === 'month' && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
            {SHORT_DAY_NAMES.map((name) => (
              <div
                key={name}
                className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400"
              >
                {name}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {monthDays.map((day) => {
              const ymd = formatYmd(day);
              const inMonth = day.getMonth() === cursorDate.getMonth();
              const isToday = ymd === todayYmd;
              const list = byDate.get(ymd) || [];
              return (
                <div
                  key={ymd}
                  className={`min-h-[104px] p-2 ${
                    inMonth
                      ? 'bg-white dark:bg-slate-900'
                      : 'bg-slate-50/70 dark:bg-slate-950/60 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isToday
                          ? 'font-bold text-blue-600 dark:text-blue-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {day.getDate()}
                    </span>
                    {list.length > 0 && (
                      <span className="text-[10px] font-mono text-slate-400">{list.length}</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {list.slice(0, 3).map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => setSelectedAppt(appt)}
                        className={`w-full text-left truncate rounded px-1.5 py-0.5 text-[11px] border cursor-pointer ${getStatusAccent(
                          appt.status
                        )}`}
                      >
                        {appt.startTime} {appt.customerName}
                      </button>
                    ))}
                    {list.length > 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCursorDate(day);
                          setViewMode('day');
                        }}
                        className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        +{list.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Appointment Detail Modal */}
      <Modal
        open={Boolean(selectedAppt)}
        onClose={() => setSelectedAppt(null)}
        title={selectedAppt ? `Appointment ${selectedAppt.bookingRef}` : ''}
        description={selectedAppt ? `${selectedAppt.appointmentDate} · ${selectedAppt.startTime}–${selectedAppt.endTime}` : ''}
      >
        {selectedAppt && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <StatusText status={selectedAppt.status} />
              <span className="font-mono font-semibold text-base tabular-nums">
                {formatCurrencyAmount(selectedAppt.price, currency)}
              </span>
            </div>

            <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Customer</dt>
                <dd className="text-right font-medium">
                  {selectedAppt.customerName}
                  <div className="text-xs font-normal text-slate-500">
                    {selectedAppt.customerEmail} · {selectedAppt.customerPhone}
                  </div>
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Service</dt>
                <dd className="font-medium">
                  {selectedAppt.serviceName} ({selectedAppt.durationMinutes} min)
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Specialist</dt>
                <dd className="font-medium">{selectedAppt.staffName}</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500">Payment</dt>
                <dd>
                  <StatusText status={selectedAppt.paymentStatus} />
                </dd>
              </div>
              {selectedAppt.notes && (
                <div className="py-2.5">
                  <dt className="text-slate-500 mb-1">Notes</dt>
                  <dd className="text-slate-700 dark:text-slate-300">{selectedAppt.notes}</dd>
                </div>
              )}
            </dl>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
              {selectedAppt.status === 'pending' && (
                <Button size="sm" loading={updating} onClick={() => handleStatusChange('confirmed')}>
                  Confirm
                </Button>
              )}
              {['pending', 'confirmed'].includes(selectedAppt.status) && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={updating}
                    onClick={() => handleStatusChange('completed')}
                  >
                    Mark Completed
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={updating}
                    onClick={() => handleStatusChange('no_show')}
                  >
                    Mark No-Show
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    loading={updating}
                    onClick={() => handleStatusChange('cancelled')}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
