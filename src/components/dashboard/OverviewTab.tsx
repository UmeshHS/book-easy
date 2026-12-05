import React from 'react';
import { Calendar, Plus, ArrowRight, Users, TrendingUp, Clock } from 'lucide-react';
import { formatCurrencyAmount } from '../../lib/scheduling';
import type { AppointmentItem, WorkspaceBootstrap } from '../../types/bookeasy';
import { Button, Card, EmptyState, StatusText } from '../ui/primitives';
import { QrShareCard } from '../QrShareCard';

export function OverviewTab({
  bootstrap,
  appointments,
  onNavigateTab,
  onOpenNewAppointment,
}: {
  bootstrap: WorkspaceBootstrap;
  appointments: AppointmentItem[];
  onNavigateTab: (tab: string) => void;
  onOpenNewAppointment: () => void;
}) {
  const { business, plan, usage, services, staff } = bootstrap;
  const todayStr = new Date().toISOString().slice(0, 10);

  const todaysAppointments = appointments.filter((a) => a.appointmentDate === todayStr);
  const upcomingAppointments = appointments
    .filter((a) => a.appointmentDate >= todayStr && ['pending', 'confirmed'].includes(a.status))
    .sort((a, b) => `${a.appointmentDate} ${a.startTime}`.localeCompare(`${b.appointmentDate} ${b.startTime}`))
    .slice(0, 6);

  const monthPrefix = todayStr.slice(0, 7);
  const monthlyRevenue = appointments
    .filter(
      (a) =>
        a.appointmentDate.startsWith(monthPrefix) &&
        (a.status === 'completed' || a.status === 'confirmed')
    )
    .reduce((sum, a) => sum + a.price, 0);

  const pendingCount = appointments.filter((a) => a.status === 'pending').length;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Today&apos;s Appointments</span>
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="font-display font-mono text-2xl font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
            {todaysAppointments.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {pendingCount} pending confirmation overall
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>This Month&apos;s Revenue</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="font-display font-mono text-2xl font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
            {formatCurrencyAmount(monthlyRevenue, business.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Confirmed &amp; completed bookings
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Monthly Plan Usage</span>
            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="font-display font-mono text-2xl font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
            {usage.monthlyAppointmentsCount}
            <span className="text-sm font-normal text-slate-500">
              {' '}
              / {plan?.maxMonthlyAppointments ?? '∞'}
            </span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {plan?.name || 'Free'} plan monthly quota
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Staff &amp; Services</span>
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="font-display font-mono text-2xl font-bold tabular-nums mt-2 text-slate-900 dark:text-white">
            {usage.activeStaffCount}
            <span className="text-sm font-normal text-slate-500"> / {plan?.maxStaff ?? 2}</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {services.filter((s) => s.isActive).length} active services · {staff.length} staff total
          </p>
        </Card>
      </div>

      {/* Main Split: Upcoming Appointments + Public Share */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Upcoming Appointments
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Next scheduled bookings across your team
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" onClick={onOpenNewAppointment}>
                <Plus className="w-3.5 h-3.5" />
                New Booking
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onNavigateTab('appointments')}
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {upcomingAppointments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No upcoming appointments yet"
                description="Share your public booking link or create a manual appointment to populate your calendar."
                action={
                  <Button type="button" onClick={onOpenNewAppointment}>
                    Create First Appointment
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {upcomingAppointments.map((appt) => (
                <div
                  key={appt.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                      <span className="truncate">{appt.customerName}</span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-xs font-mono text-slate-500">{appt.bookingRef}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {appt.serviceName} with {appt.staffName}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <p className="text-xs font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {appt.appointmentDate}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {appt.startTime}–{appt.endTime}
                      </p>
                    </div>
                    <StatusText status={appt.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 space-y-6">
          <QrShareCard slug={business.slug} businessName={business.name} />

          <Card className="p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Quick Workspace Actions
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => onNavigateTab('calendar')}
              >
                Open Calendar
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => onNavigateTab('services')}
              >
                Manage Services
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => onNavigateTab('staff')}
              >
                Manage Staff
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-start"
                onClick={() => onNavigateTab('analytics')}
              >
                View Analytics
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
