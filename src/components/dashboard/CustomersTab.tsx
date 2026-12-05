import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import type { AppointmentItem, CustomerItem } from '../../types/bookeasy';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Modal,
  SkeletonRows,
  StatusText,
  Textarea,
} from '../ui/primitives';

export function CustomersTab({
  businessId,
  currency,
}: {
  businessId: string;
  currency: string;
}) {
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState<CustomerItem | null>(null);
  const [history, setHistory] = useState<AppointmentItem[]>([]);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiRequest<{ customers: CustomerItem[] }>(
        `/api/businesses/${businessId}/customers${qs}`
      );
      setCustomers(res.customers);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadCustomers, 180);
    return () => clearTimeout(t);
  }, [businessId, search]);

  const openProfile = async (cust: CustomerItem) => {
    setSelected(cust);
    setNotes(cust.notes || '');
    setHistory([]);
    try {
      const res = await apiRequest<{ customer: CustomerItem; appointments: AppointmentItem[] }>(
        `/api/businesses/${businessId}/customers/${cust.id}`
      );
      setSelected(res.customer);
      setNotes(res.customer.notes || '');
      setHistory(res.appointments);
    } catch {
      // Keep summary data
    }
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingNotes(true);
    try {
      const res = await apiRequest<{ customer: CustomerItem }>(
        `/api/businesses/${businessId}/customers/${selected.id}`,
        { method: 'PATCH', body: { notes } }
      );
      setSelected(res.customer);
      setCustomers((prev) => prev.map((c) => (c.id === res.customer.id ? res.customer : c)));
      toast.success('Internal customer notes updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save notes.');
    } finally {
      setSavingNotes(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Customer Directory</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Automatically synced when appointments are booked. Strictly isolated to this business.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            aria-label="Search customers by name, email, or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or phone..."
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-6">
            <SkeletonRows count={5} />
          </div>
        ) : customers.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No customer records found"
              description="Customers are automatically added here whenever someone books online or via manual entry."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4 text-right">Appointments</th>
                  <th className="py-3 px-4 text-right">Total Spend</th>
                  <th className="py-3 px-4">Last Visit</th>
                  <th className="py-3 px-4 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {customers.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                      {c.fullName}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      <p>{c.email}</p>
                      {c.phone && <p>{c.phone}</p>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {c.totalAppointments}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatCurrencyAmount(c.totalSpent, currency)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      {c.lastAppointmentAt
                        ? new Date(c.lastAppointmentAt).toISOString().slice(0, 10)
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => openProfile(c)}>
                        View Profile
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.fullName || ''}
        description={selected ? `${selected.email} ${selected.phone ? `· ${selected.phone}` : ''}` : ''}
        maxWidth="max-w-xl"
      >
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <p className="text-xs text-slate-500">Total Visits</p>
                <p className="font-mono text-xl font-bold tabular-nums mt-0.5">
                  {selected.totalAppointments}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Spend</p>
                <p className="font-mono text-xl font-bold tabular-nums mt-0.5">
                  {formatCurrencyAmount(selected.totalSpent, currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Last Appointment</p>
                <p className="font-mono text-sm font-medium tabular-nums mt-1.5">
                  {selected.lastAppointmentAt
                    ? new Date(selected.lastAppointmentAt).toISOString().slice(0, 10)
                    : '—'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveNotes} className="space-y-3">
              <div>
                <FieldLabel htmlFor="cust-internal-notes">
                  Internal Staff Notes (private to business)
                </FieldLabel>
                <Textarea
                  id="cust-internal-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferences, allergies, stylist notes..."
                />
              </div>
              <Button type="submit" size="sm" loading={savingNotes}>
                Save Internal Notes
              </Button>
            </form>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                Appointment History ({history.length})
              </h3>
              {history.length === 0 ? (
                <p className="text-xs text-slate-500">No appointment history recorded.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {history.map((h) => (
                    <div key={h.id} className="py-2.5 flex items-center justify-between text-xs gap-4">
                      <div>
                        <p className="font-medium text-slate-900 dark:text-white">
                          {h.serviceName} · {h.staffName}
                        </p>
                        <p className="font-mono text-slate-500 tabular-nums">
                          {h.appointmentDate} · {h.startTime} · {h.bookingRef}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-medium tabular-nums">
                          {formatCurrencyAmount(h.price, currency)}
                        </p>
                        <StatusText status={h.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
