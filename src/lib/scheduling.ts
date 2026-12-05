export interface WorkingWindow {
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  isOpen: boolean;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface ExistingBookingInterval {
  staffId: string;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  bufferMinutes: number;
  status: string;
}

export interface BlockedDateEntry {
  staffId?: string | null; // null/undefined = entire business closed
  date: string; // "YYYY-MM-DD"
  reason?: string;
}

export interface StaffScheduleInput {
  staffId: string;
  staffName: string;
  availability: WorkingWindow | null; // null means fallback to business working window
}

export interface SlotComputationInput {
  date: string; // "YYYY-MM-DD"
  businessWindow: WorkingWindow | null;
  staffSchedules: StaffScheduleInput[];
  blockedDates: BlockedDateEntry[];
  existingBookings: ExistingBookingInterval[];
  serviceDurationMinutes: number;
  serviceBufferMinutes: number;
  slotIntervalMinutes: number;
  minAdvanceMinutes: number;
  maxAdvanceDays: number;
  now: Date;
  timezoneOffsetMinutes?: number; // e.g., +330 for IST (UTC+5:30)
}

export interface AvailableSlot {
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  availableStaffIds: string[];
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return -1;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayOfWeekForDate(dateStr: string): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return -1;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.getUTCDay();
}

export function getTimezoneOffsetMinutes(timezone: string, referenceDate: Date = new Date()): number {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(referenceDate);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hr = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hr, get('minute'), get('second'));
    return Math.round((asUtc - referenceDate.getTime()) / 60000);
  } catch {
    return 0;
  }
}

export function localDateTimeToUtc(dateStr: string, timeStr: string, offsetMinutes: number): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const mins = parseTimeToMinutes(timeStr);
  const utcMs = Date.UTC(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0) - offsetMinutes * 60000;
  return new Date(utcMs);
}

export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

const ACTIVE_BOOKING_STATUSES = new Set(['pending', 'confirmed', 'completed']);

export function hasTimeConflict(
  candidateStartMin: number,
  candidateDurationMin: number,
  candidateBufferMin: number,
  existingBookings: ExistingBookingInterval[],
  staffId: string
): boolean {
  const candEndWithBuffer = candidateStartMin + candidateDurationMin + Math.max(0, candidateBufferMin);

  for (const booking of existingBookings) {
    if (booking.staffId !== staffId) continue;
    if (!ACTIVE_BOOKING_STATUSES.has(booking.status)) continue;

    const bStart = parseTimeToMinutes(booking.startTime);
    const bEnd = parseTimeToMinutes(booking.endTime);
    if (bStart < 0 || bEnd < 0) continue;

    const bEndWithBuffer = bEnd + Math.max(0, booking.bufferMinutes || 0);
    if (intervalsOverlap(candidateStartMin, candEndWithBuffer, bStart, bEndWithBuffer)) {
      return true;
    }
  }
  return false;
}

export function computeAvailableSlots(input: SlotComputationInput): AvailableSlot[] {
  const {
    date,
    businessWindow,
    staffSchedules,
    blockedDates,
    existingBookings,
    serviceDurationMinutes,
    serviceBufferMinutes,
    slotIntervalMinutes,
    minAdvanceMinutes,
    maxAdvanceDays,
    now,
    timezoneOffsetMinutes = 0,
  } = input;

  if (!businessWindow || !businessWindow.isOpen) return [];
  if (serviceDurationMinutes <= 0 || slotIntervalMinutes <= 0) return [];
  if (staffSchedules.length === 0) return [];

  // Business-wide blocked date check
  const isBusinessBlocked = blockedDates.some((b) => b.date === date && !b.staffId);
  if (isBusinessBlocked) return [];

  const bizStart = parseTimeToMinutes(businessWindow.startTime);
  const bizEnd = parseTimeToMinutes(businessWindow.endTime);
  if (bizStart < 0 || bizEnd <= bizStart) return [];

  const bizBreakStart = businessWindow.breakStart ? parseTimeToMinutes(businessWindow.breakStart) : -1;
  const bizBreakEnd = businessWindow.breakEnd ? parseTimeToMinutes(businessWindow.breakEnd) : -1;

  // Date range check (maxAdvanceDays)
  const localNowMs = now.getTime() + timezoneOffsetMinutes * 60000;
  const maxDateMs = localNowMs + maxAdvanceDays * 24 * 60 * 60 * 1000;
  const [y, m, d] = date.split('-').map(Number);
  const targetDayStartUtc = Date.UTC(y, m - 1, d, 0, 0, 0);
  if (targetDayStartUtc > maxDateMs + 24 * 60 * 60 * 1000) {
    return [];
  }

  const minAllowedUtcMs = now.getTime() + minAdvanceMinutes * 60 * 1000;
  const maxAllowedUtcMs = now.getTime() + maxAdvanceDays * 24 * 60 * 60 * 1000;

  const slotMap = new Map<string, AvailableSlot>();

  for (const staffSched of staffSchedules) {
    // Staff-specific blocked date / leave
    const isStaffBlocked = blockedDates.some((b) => b.date === date && b.staffId === staffSched.staffId);
    if (isStaffBlocked) continue;

    const effWindow = staffSched.availability ?? businessWindow;
    if (!effWindow.isOpen) continue;

    const sStart = parseTimeToMinutes(effWindow.startTime);
    const sEnd = parseTimeToMinutes(effWindow.endTime);
    if (sStart < 0 || sEnd <= sStart) continue;

    const effectiveStart = Math.max(bizStart, sStart);
    const effectiveEnd = Math.min(bizEnd, sEnd);
    if (effectiveEnd - effectiveStart < serviceDurationMinutes) continue;

    const staffBreakStart = effWindow.breakStart ? parseTimeToMinutes(effWindow.breakStart) : -1;
    const staffBreakEnd = effWindow.breakEnd ? parseTimeToMinutes(effWindow.breakEnd) : -1;

    for (let cursor = effectiveStart; cursor + serviceDurationMinutes <= effectiveEnd; cursor += slotIntervalMinutes) {
      const slotEnd = cursor + serviceDurationMinutes;

      // Check business break overlap
      if (bizBreakStart >= 0 && bizBreakEnd > bizBreakStart) {
        if (intervalsOverlap(cursor, slotEnd, bizBreakStart, bizBreakEnd)) continue;
      }

      // Check staff break overlap
      if (staffBreakStart >= 0 && staffBreakEnd > staffBreakStart) {
        if (intervalsOverlap(cursor, slotEnd, staffBreakStart, staffBreakEnd)) continue;
      }

      // Check min/max advance booking window
      const slotStartStr = formatMinutesToTime(cursor);
      const slotUtc = localDateTimeToUtc(date, slotStartStr, timezoneOffsetMinutes);
      if (slotUtc.getTime() < minAllowedUtcMs) continue;
      if (slotUtc.getTime() > maxAllowedUtcMs) continue;

      // Check existing bookings + buffers
      if (hasTimeConflict(cursor, serviceDurationMinutes, serviceBufferMinutes, existingBookings, staffSched.staffId)) {
        continue;
      }

      const existingEntry = slotMap.get(slotStartStr);
      if (existingEntry) {
        existingEntry.availableStaffIds.push(staffSched.staffId);
      } else {
        slotMap.set(slotStartStr, {
          startTime: slotStartStr,
          endTime: formatMinutesToTime(slotEnd),
          availableStaffIds: [staffSched.staffId],
        });
      }
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function canCustomerModifyBooking(
  appointmentStartAt: Date,
  now: Date,
  policyHours: number
): { allowed: boolean; hoursRemaining: number } {
  const diffMs = appointmentStartAt.getTime() - now.getTime();
  const hoursRemaining = diffMs / (1000 * 60 * 60);
  return {
    allowed: hoursRemaining >= policyHours,
    hoursRemaining: Math.round(hoursRemaining * 10) / 10,
  };
}

export function checkSubscriptionLimit(params: {
  maxLimit: number | null | undefined;
  currentUsage: number;
}): { allowed: boolean; remaining: number | null } {
  if (params.maxLimit === null || params.maxLimit === undefined) {
    return { allowed: true, remaining: null };
  }
  const remaining = Math.max(0, params.maxLimit - params.currentUsage);
  return {
    allowed: params.currentUsage < params.maxLimit,
    remaining,
  };
}

export function slugifyBusinessName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'business';
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatCurrencyAmount(amount: number, currency: string = 'INR'): string {
  const symbolMap: Record<string, string> = {
    INR: '₹',
    USD: '$',
    EUR: '€',
    GBP: '£',
    AUD: 'A$',
    SGD: 'S$',
    AED: 'AED ',
  };
  const sym = symbolMap[currency.toUpperCase()] ?? `${currency} `;
  return `${sym}${Number(amount || 0).toLocaleString('en-IN')}`;
}
