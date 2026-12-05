import React, { useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { DAY_NAMES } from '../../lib/utils';
import type {
  BlockedDateItem,
  BusinessSettings,
  StaffMember,
  WorkingHourRow,
} from '../../types/bookeasy';
import { Button, Card, FieldLabel, Input, Select, Textarea } from '../ui/primitives';

export function AvailabilityTab({
  businessId,
  workingHours,
  blockedDates,
  settings,
  staff,
  onRefresh,
}: {
  businessId: string;
  workingHours: WorkingHourRow[];
  blockedDates: BlockedDateItem[];
  settings: BusinessSettings;
  staff: StaffMember[];
  onRefresh: () => Promise<void>;
}) {
  const [hours, setHours] = useState<WorkingHourRow[]>(() =>
    Array.from({ length: 7 }, (_, day) => {
      const found = workingHours.find((h) => h.dayOfWeek === day);
      return (
        found || {
          dayOfWeek: day,
          isOpen: day !== 0,
          openTime: '09:00',
          closeTime: '18:00',
          breakStart: null,
          breakEnd: null,
        }
      );
    })
  );

  const [slotInterval, setSlotInterval] = useState(settings.slotIntervalMinutes);
  const [minAdvance, setMinAdvance] = useState(settings.minAdvanceMinutes);
  const [maxAdvanceDays, setMaxAdvanceDays] = useState(settings.maxAdvanceDays);
  const [defaultBuffer, setDefaultBuffer] = useState(settings.defaultBufferMinutes);
  const [cancelHours, setCancelHours] = useState(settings.cancellationPolicyHours);
  const [cancelPolicyText, setCancelPolicyText] = useState(settings.cancellationPolicyText);
  const [autoConfirm, setAutoConfirm] = useState(settings.autoConfirmBookings);

  // Blocked date form
  const [blockDate, setBlockDate] = useState('');
  const [blockStaffId, setBlockStaffId] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [savingHours, setSavingHours] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  const saveHours = async () => {
    setSavingHours(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/working-hours`, {
        method: 'PUT',
        body: {
          hours: hours.map((h) => ({
            dayOfWeek: h.dayOfWeek,
            isOpen: h.isOpen,
            openTime: h.openTime,
            closeTime: h.closeTime,
            breakStart: h.breakStart || null,
            breakEnd: h.breakEnd || null,
          })),
        },
      });
      toast.success('Weekly working hours saved.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save working hours.');
    } finally {
      setSavingHours(false);
    }
  };

  const saveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRules(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/settings`, {
        method: 'PATCH',
        body: {
          slotIntervalMinutes: Number(slotInterval),
          minAdvanceMinutes: Number(minAdvance),
          maxAdvanceDays: Number(maxAdvanceDays),
          defaultBufferMinutes: Number(defaultBuffer),
          cancellationPolicyHours: Number(cancelHours),
          cancellationPolicyText: cancelPolicyText,
          autoConfirmBookings: autoConfirm,
        },
      });
      toast.success('Scheduling & cancellation policies saved.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save scheduling rules.');
    } finally {
      setSavingRules(false);
    }
  };

  const addBlocked = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockDate || !blockReason.trim()) return;
    try {
      await apiRequest(`/api/businesses/${businessId}/blocked-dates`, {
        method: 'POST',
        body: {
          date: blockDate,
          staffId: blockStaffId || null,
          reason: blockReason.trim(),
        },
      });
      toast.success('Blocked date added.');
      setBlockDate('');
      setBlockReason('');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add blocked date.');
    }
  };

  const removeBlocked = async (id: string) => {
    try {
      await apiRequest(`/api/businesses/${businessId}/blocked-dates/${id}`, {
        method: 'DELETE',
      });
      toast.success('Blocked date removed.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove date.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Weekly Hours */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold">Business Weekly Schedule &amp; Breaks</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set distinct opening, closing, and break periods for each day of the week.
            </p>
          </div>
          <Button type="button" size="sm" loading={savingHours} onClick={saveHours}>
            Save Working Hours
          </Button>
        </div>

        <div className="space-y-2.5 overflow-x-auto">
          {hours.map((row, idx) => (
            <div
              key={row.dayOfWeek}
              className="grid grid-cols-12 items-center gap-2 min-w-[540px] py-2 border-b border-slate-100 dark:border-slate-800/80 last:border-0 text-sm"
            >
              <label className="col-span-3 flex items-center gap-2.5 font-medium">
                <input
                  type="checkbox"
                  checked={row.isOpen}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((h, i) => (i === idx ? { ...h, isOpen: e.target.checked } : h))
                    )
                  }
                />
                <span>{DAY_NAMES[row.dayOfWeek]}</span>
              </label>

              <div className="col-span-2">
                <Input
                  type="time"
                  disabled={!row.isOpen}
                  value={row.openTime}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((h, i) => (i === idx ? { ...h, openTime: e.target.value } : h))
                    )
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="col-span-2">
                <Input
                  type="time"
                  disabled={!row.isOpen}
                  value={row.closeTime}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((h, i) => (i === idx ? { ...h, closeTime: e.target.value } : h))
                    )
                  }
                  className="h-9 text-xs"
                />
              </div>
              <span className="col-span-1 text-center text-xs text-slate-400">Break</span>
              <div className="col-span-2">
                <Input
                  type="time"
                  disabled={!row.isOpen}
                  value={row.breakStart || ''}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((h, i) => (i === idx ? { ...h, breakStart: e.target.value || null } : h))
                    )
                  }
                  className="h-9 text-xs"
                />
              </div>
              <div className="col-span-2">
                <Input
                  type="time"
                  disabled={!row.isOpen}
                  value={row.breakEnd || ''}
                  onChange={(e) =>
                    setHours((prev) =>
                      prev.map((h, i) => (i === idx ? { ...h, breakEnd: e.target.value || null } : h))
                    )
                  }
                  className="h-9 text-xs"
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Booking Window & Cancellation Policies */}
        <Card className="p-6">
          <h3 className="font-display text-base font-bold">Booking Rules &amp; Cancellation Policy</h3>
          <form onSubmit={saveRules} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="rule-interval">Slot Interval (min)</FieldLabel>
                <Select
                  id="rule-interval"
                  value={slotInterval}
                  onChange={(e) => setSlotInterval(Number(e.target.value))}
                >
                  <option value={15}>Every 15 minutes</option>
                  <option value={30}>Every 30 minutes</option>
                  <option value={45}>Every 45 minutes</option>
                  <option value={60}>Every 60 minutes</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="rule-buffer">Default Buffer (min)</FieldLabel>
                <Input
                  id="rule-buffer"
                  type="number"
                  min={0}
                  max={120}
                  value={defaultBuffer}
                  onChange={(e) => setDefaultBuffer(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="rule-min-adv">Min Advance Notice (min)</FieldLabel>
                <Input
                  id="rule-min-adv"
                  type="number"
                  min={0}
                  value={minAdvance}
                  onChange={(e) => setMinAdvance(Number(e.target.value))}
                />
              </div>
              <div>
                <FieldLabel htmlFor="rule-max-adv">Max Advance Window (days)</FieldLabel>
                <Input
                  id="rule-max-adv"
                  type="number"
                  min={1}
                  max={365}
                  value={maxAdvanceDays}
                  onChange={(e) => setMaxAdvanceDays(Number(e.target.value))}
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="rule-cancel-hrs">Cancellation Cutoff (hours before)</FieldLabel>
              <Input
                id="rule-cancel-hrs"
                type="number"
                min={0}
                max={168}
                value={cancelHours}
                onChange={(e) => setCancelHours(Number(e.target.value))}
              />
            </div>

            <div>
              <FieldLabel htmlFor="rule-cancel-text">Customer Policy Summary</FieldLabel>
              <Textarea
                id="rule-cancel-text"
                rows={2}
                value={cancelPolicyText}
                onChange={(e) => setCancelPolicyText(e.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoConfirm}
                onChange={(e) => setAutoConfirm(e.target.checked)}
              />
              Auto-confirm new online bookings immediately
            </label>

            <Button type="submit" loading={savingRules}>
              Save Scheduling Rules
            </Button>
          </form>
        </Card>

        {/* Public Holidays & Staff Leave */}
        <Card className="p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold">Holidays &amp; Staff Leave</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Blocked dates automatically remove slots from your public booking page.
            </p>
          </div>

          <form onSubmit={addBlocked} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="blk-date" required>
                  Date
                </FieldLabel>
                <Input
                  id="blk-date"
                  type="date"
                  required
                  value={blockDate}
                  onChange={(e) => setBlockDate(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="blk-staff">Applies To</FieldLabel>
                <Select
                  id="blk-staff"
                  value={blockStaffId}
                  onChange={(e) => setBlockStaffId(e.target.value)}
                >
                  <option value="">Entire Business (Holiday)</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Personal Leave)
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="blk-reason" required>
                Reason
              </FieldLabel>
              <Input
                id="blk-reason"
                required
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Diwali Holiday, Staff Training, Sick Leave..."
              />
            </div>
            <Button type="submit" size="sm">
              <Plus className="w-3.5 h-3.5" />
              Add Blocked Date
            </Button>
          </form>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            {blockedDates.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No upcoming blocked dates configured.</p>
            ) : (
              blockedDates.map((b) => {
                const stName = b.staffId
                  ? staff.find((s) => s.id === b.staffId)?.name || 'Staff'
                  : 'Business-wide';
                return (
                  <div key={b.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-mono text-xs font-semibold tabular-nums">
                        {b.date} · {stName}
                      </p>
                      <p className="text-xs text-slate-500">{b.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeBlocked(b.id)}
                      aria-label={`Remove blocked date ${b.date}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
