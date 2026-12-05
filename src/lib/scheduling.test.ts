import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canCustomerModifyBooking,
  checkSubscriptionLimit,
  computeAvailableSlots,
  formatCurrencyAmount,
  hasTimeConflict,
  sanitizeCsvCell,
  slugifyBusinessName,
} from './scheduling';

test('computes available slots respecting breaks, duration, and buffer times', () => {
  const slots = computeAvailableSlots({
    date: '2026-12-10',
    businessWindow: {
      dayOfWeek: 4,
      isOpen: true,
      startTime: '09:00',
      endTime: '14:00',
      breakStart: '12:00',
      breakEnd: '13:00',
    },
    staffSchedules: [
      {
        staffId: 'staff-1',
        staffName: 'Ananya',
        availability: {
          dayOfWeek: 4,
          isOpen: true,
          startTime: '09:00',
          endTime: '14:00',
          breakStart: '12:00',
          breakEnd: '13:00',
        },
      },
    ],
    blockedDates: [],
    existingBookings: [
      {
        staffId: 'staff-1',
        startTime: '10:00',
        endTime: '10:30',
        bufferMinutes: 15,
        status: 'confirmed',
      },
    ],
    serviceDurationMinutes: 30,
    serviceBufferMinutes: 15,
    slotIntervalMinutes: 30,
    minAdvanceMinutes: 60,
    maxAdvanceDays: 60,
    now: new Date('2026-12-09T08:00:00Z'),
    timezoneOffsetMinutes: 330,
  });

  const times = slots.map((s) => s.startTime);
  assert.ok(times.includes('09:00'), '09:00 should be available');
  assert.ok(!times.includes('09:30'), '09:30 + 30m + 15m buffer conflicts with 10:00 booking');
  assert.ok(!times.includes('10:00'), '10:00 is already booked');
  assert.ok(!times.includes('10:30'), '10:30 conflicts with 10:00-10:30 + 15m buffer');
  assert.ok(times.includes('11:00'), '11:00 should be available after buffer');
  assert.ok(!times.includes('12:00'), '12:00 falls in lunch break');
  assert.ok(!times.includes('12:30'), '12:30 falls in lunch break');
  assert.ok(times.includes('13:00'), '13:00 after lunch break should be available');
  assert.ok(times.includes('13:30'), '13:30 ends at 14:00 closing');
});

test('blocks all slots on business holiday and excludes staff on personal leave', () => {
  const holidaySlots = computeAvailableSlots({
    date: '2026-12-25',
    businessWindow: { dayOfWeek: 5, isOpen: true, startTime: '09:00', endTime: '12:00' },
    staffSchedules: [{ staffId: 's1', staffName: 'A', availability: null }],
    blockedDates: [{ date: '2026-12-25', staffId: null, reason: 'Christmas' }],
    existingBookings: [],
    serviceDurationMinutes: 30,
    serviceBufferMinutes: 0,
    slotIntervalMinutes: 30,
    minAdvanceMinutes: 0,
    maxAdvanceDays: 90,
    now: new Date('2026-12-01T00:00:00Z'),
  });
  assert.equal(holidaySlots.length, 0);

  const staffLeaveSlots = computeAvailableSlots({
    date: '2026-12-12',
    businessWindow: { dayOfWeek: 6, isOpen: true, startTime: '09:00', endTime: '11:00' },
    staffSchedules: [
      { staffId: 's1', staffName: 'On Leave', availability: null },
      { staffId: 's2', staffName: 'Available', availability: null },
    ],
    blockedDates: [{ date: '2026-12-12', staffId: 's1', reason: 'Personal Leave' }],
    existingBookings: [],
    serviceDurationMinutes: 30,
    serviceBufferMinutes: 0,
    slotIntervalMinutes: 30,
    minAdvanceMinutes: 0,
    maxAdvanceDays: 60,
    now: new Date('2026-12-01T00:00:00Z'),
  });

  assert.ok(staffLeaveSlots.length > 0);
  for (const slot of staffLeaveSlots) {
    assert.deepEqual(slot.availableStaffIds, ['s2']);
  }
});

test('detects overlapping appointments and ignores cancelled bookings', () => {
  const bookings = [
    { staffId: 's1', startTime: '14:00', endTime: '15:00', bufferMinutes: 10, status: 'confirmed' },
    { staffId: 's1', startTime: '16:00', endTime: '16:30', bufferMinutes: 0, status: 'cancelled' },
  ];

  // Overlaps 14:00-15:00
  assert.equal(hasTimeConflict(14 * 60 + 30, 30, 0, bookings, 's1'), true);
  // Overlaps 10m post-booking buffer (15:00-15:10)
  assert.equal(hasTimeConflict(15 * 60 + 5, 30, 0, bookings, 's1'), true);
  // Starts cleanly at 15:10
  assert.equal(hasTimeConflict(15 * 60 + 10, 30, 0, bookings, 's1'), false);
  // Cancelled booking at 16:00 does NOT block
  assert.equal(hasTimeConflict(16 * 60, 30, 0, bookings, 's1'), false);
});

test('enforces cancellation policy window and subscription limits', () => {
  const now = new Date('2026-12-10T10:00:00Z');
  const farAppt = new Date('2026-12-11T10:00:00Z'); // 24h away
  const nearAppt = new Date('2026-12-10T14:00:00Z'); // 4h away

  assert.equal(canCustomerModifyBooking(farAppt, now, 12).allowed, true);
  assert.equal(canCustomerModifyBooking(nearAppt, now, 12).allowed, false);

  assert.deepEqual(checkSubscriptionLimit({ maxLimit: 2, currentUsage: 1 }), {
    allowed: true,
    remaining: 1,
  });
  assert.deepEqual(checkSubscriptionLimit({ maxLimit: 2, currentUsage: 2 }), {
    allowed: false,
    remaining: 0,
  });
  assert.deepEqual(checkSubscriptionLimit({ maxLimit: null, currentUsage: 500 }), {
    allowed: true,
    remaining: null,
  });
});

test('sanitizes CSV formula injection and formats slugs and currency', () => {
  assert.equal(sanitizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(sanitizeCsvCell('+12345'), `"'+12345"`);
  assert.equal(sanitizeCsvCell('Priya "Studio" Sharma'), `"Priya ""Studio"" Sharma"`);
  assert.equal(slugifyBusinessName('Urban Salon & Spa!'), 'urban-salon-spa');
  assert.equal(formatCurrencyAmount(499, 'INR'), '₹499');
  assert.equal(formatCurrencyAmount(29, 'USD'), '$29');
});
