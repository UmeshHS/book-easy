import React, { useState } from 'react';
import { Download, History, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, downloadAuthenticatedCsv } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import type { AppointmentItem, ServiceItem, StaffMember } from '../../types/bookeasy';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Modal,
  Select,
  StatusText,
  Textarea,
} from '../ui/primitives';

interface AppointmentEventItem {
  id: string;
  eventType: string;
  actor: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export function AppointmentsTab({
  businessId,
  currency,
  appointments,
  services,
  staff,
  onRefresh,
  openCreateModal,
  setOpenCreateModal,
}: {
  businessId: string;
  currency: string;
  appointments: AppointmentItem[];
  services: ServiceItem[];
  staff: StaffMember[];
  onRefresh: () => Promise<void>;
  openCreateModal: boolean;
  setOpenCreateModal: (v: boolean) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [staffFilter, setStaffFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const activeServices = services.filter((s) => s.isActive);
  const activeStaff = staff.filter((s) => s.isActive);

  // Manual booking form
  const [serviceId, setServiceId] = useState(activeServices[0]?.id || '');
  const [staffId, setStaffId] = useState(activeStaff[0]?.id || '');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('10:00');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit / Reschedule modal
  const [editing, setEditing] = useState<AppointmentItem | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editStaffId, setEditStaffId] = useState('');
  const [editStatus, setEditStatus] = useState<AppointmentItem['status']>('confirmed');
  const [editNotes, setEditNotes] = useState('');
  const [events, setEvents] = useState<AppointmentEventItem[]>([]);

  const filtered = appointments.filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (staffFilter !== 'all' && a.staffId !== staffFilter) return false;
    if (dateFilter && a.appointmentDate !== dateFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.customerName.toLowerCase().includes(q) ||
        a.bookingRef.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        a.customerEmail.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedServiceId = activeServices.some((s) => s.id === serviceId)
      ? serviceId
      : activeServices[0]?.id;
    const resolvedStaffId = activeStaff.some((s) => s.id === staffId)
      ? staffId
      : activeStaff[0]?.id;
    if (!resolvedServiceId || !resolvedStaffId) {
      toast.error('Please add at least one active service and active staff member first.');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/appointments`, {
        method: 'POST',
        body: {
          serviceId: resolvedServiceId,
          staffId: resolvedStaffId,
          date,
          startTime,
          customerName,
          customerEmail,
          customerPhone,
          notes,
        },
      });
      toast.success('Manual appointment created.');
      setOpenCreateModal(false);
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setNotes('');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create appointment.');
    } finally {
      setSaving(false);
    }
  };

  const openEditDrawer = async (appt: AppointmentItem) => {
    setEditing(appt);
    setEditDate(appt.appointmentDate);
    setEditTime(appt.startTime);
    setEditStaffId(appt.staffId);
    setEditStatus(appt.status);
    setEditNotes(appt.notes || '');
    setEvents([]);
    try {
      const res = await apiRequest<{ events: AppointmentEventItem[] }>(
        `/api/businesses/${businessId}/appointments/${appt.id}/events`
      );
      setEvents(res.events);
    } catch {
      // Non-blocking
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiRequest(`/api/businesses/${businessId}/appointments/${editing.id}`, {
        method: 'PATCH',
        body: {
          appointmentDate: editDate,
          startTime: editTime,
          staffId: editStaffId,
          status: editStatus,
          notes: editNotes,
        },
      });
      toast.success('Appointment updated.');
      setEditing(null);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update appointment.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (id: string, status: AppointmentItem['status']) => {
    try {
      await apiRequest(`/api/businesses/${businessId}/appointments/${id}`, {
        method: 'PATCH',
        body: { status },
      });
      toast.success(`Appointment marked as ${status.replace('_', ' ')}`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadAuthenticatedCsv(
        `/api/businesses/${businessId}/appointments/export.csv`,
        `bookeasy-appointments-${new Date().toISOString().slice(0, 10)}.csv`
      );
      toast.success('CSV booking report downloaded.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export CSV.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Search appointments by customer or booking reference"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or BKE ref..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-36 h-9 text-xs"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="no_show">No-show</option>
          </Select>

          <Select
            aria-label="Filter by staff"
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="w-40 h-9 text-xs"
          >
            <option value="all">All staff</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>

          <Input
            aria-label="Filter by date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-40 h-9 text-xs"
          />

          {dateFilter && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setDateFilter('')}>
              Clear date
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
          <Button type="button" size="sm" onClick={() => setOpenCreateModal(true)}>
            <Plus className="w-3.5 h-3.5" />
            New Appointment
          </Button>
        </div>
      </div>

      {/* Appointments Table */}
      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No matching appointments"
              description="Adjust your filters or create a manual appointment."
              action={
                <Button type="button" onClick={() => setOpenCreateModal(true)}>
                  Create Appointment
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Reference &amp; Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Service &amp; Staff</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map((appt) => (
                  <tr
                    key={appt.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {appt.bookingRef}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                        {appt.appointmentDate} · {appt.startTime}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900 dark:text-white">{appt.customerName}</p>
                      <p className="text-xs text-slate-500">{appt.customerPhone || appt.customerEmail}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{appt.serviceName}</p>
                      <p className="text-xs text-slate-500">
                        {appt.staffName} · {appt.durationMinutes}m
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatCurrencyAmount(appt.price, currency)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={appt.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {appt.status === 'pending' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickStatus(appt.id, 'confirmed')}
                          >
                            Confirm
                          </Button>
                        )}
                        {appt.status === 'confirmed' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickStatus(appt.id, 'completed')}
                          >
                            Complete
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditDrawer(appt)}
                        >
                          Manage
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Manual Appointment Modal */}
      <Modal
        open={openCreateModal}
        onClose={() => setOpenCreateModal(false)}
        title="Create Manual Appointment"
        description="Server-side conflict validation ensures this staff member is not double-booked."
      >
        <form onSubmit={handleCreateManual} className="space-y-4">
          {(activeServices.length === 0 || activeStaff.length === 0) && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
              Add at least one active service and one active staff member before scheduling manual appointments.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="man-svc" required>
                Service
              </FieldLabel>
              <Select
                id="man-svc"
                value={activeServices.some((s) => s.id === serviceId) ? serviceId : activeServices[0]?.id || ''}
                onChange={(e) => setServiceId(e.target.value)}
                required
                disabled={activeServices.length === 0}
              >
                {activeServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.durationMinutes}m · {formatCurrencyAmount(s.price, currency)})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="man-staff" required>
                Staff Member
              </FieldLabel>
              <Select
                id="man-staff"
                value={activeStaff.some((s) => s.id === staffId) ? staffId : activeStaff[0]?.id || ''}
                onChange={(e) => setStaffId(e.target.value)}
                required
                disabled={activeStaff.length === 0}
              >
                {activeStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="man-date" required>
                Date
              </FieldLabel>
              <Input
                id="man-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="man-time" required>
                Start Time
              </FieldLabel>
              <Input
                id="man-time"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="man-cust-name" required>
              Customer Full Name
            </FieldLabel>
            <Input
              id="man-cust-name"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Rohan Desai"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="man-cust-email" required>
                Customer Email
              </FieldLabel>
              <Input
                id="man-cust-email"
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="rohan@example.com"
              />
            </div>
            <div>
              <FieldLabel htmlFor="man-cust-phone">Customer Phone</FieldLabel>
              <Input
                id="man-cust-phone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+91 98450 00000"
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="man-notes">Booking Notes</FieldLabel>
            <Textarea
              id="man-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Walk-in or phone reservation details..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpenCreateModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={saving}
              disabled={activeServices.length === 0 || activeStaff.length === 0}
            >
              Save Appointment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Reschedule / Audit History Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Manage ${editing.bookingRef}` : ''}
        description={editing ? `${editing.customerName} · ${editing.serviceName}` : ''}
        maxWidth="max-w-xl"
      >
        {editing && (
          <div className="space-y-6">
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <FieldLabel htmlFor="edit-date">Date</FieldLabel>
                  <Input
                    id="edit-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="edit-time">Start Time</FieldLabel>
                  <Input
                    id="edit-time"
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="edit-status">Status</FieldLabel>
                  <Select
                    id="edit-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as AppointmentItem['status'])}
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="no_show">No-show</option>
                  </Select>
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="edit-staff">Assigned Staff</FieldLabel>
                <Select
                  id="edit-staff"
                  value={editStaffId}
                  onChange={(e) => setEditStaffId(e.target.value)}
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="edit-notes">Notes</FieldLabel>
                <Textarea
                  id="edit-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Close
                </Button>
                <Button type="submit" loading={saving}>
                  Save Changes
                </Button>
              </div>
            </form>

            {/* Audit History */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-3">
                <History className="w-3.5 h-3.5" />
                Appointment History
              </h3>
              {events.length === 0 ? (
                <p className="text-xs text-slate-500">No history events recorded.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {events.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0"
                    >
                      <span>
                        <strong className="capitalize">{ev.eventType.replace('_', ' ')}</strong> by{' '}
                        {ev.actor}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
