import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api';
import { formatCurrencyAmount } from '../lib/scheduling';
import type { SubscriptionPlan } from '../types/bookeasy';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Modal,
  SkeletonRows,
  StatusText,
} from '../components/ui/primitives';

interface AdminOverviewResponse {
  metrics: {
    totalBusinesses: number;
    totalUsers: number;
    activeSubscriptions: number;
    cancelledSubscriptions: number;
    platformRevenue: number;
    totalAppointments: number;
  };
  businesses: {
    id: string;
    name: string;
    slug: string;
    category: string;
    status: 'active' | 'suspended';
    ownerName: string;
    ownerEmail: string;
    planName: string;
    planCode: string;
    subscriptionStatus: string;
    activeStaffCount: number;
    maxStaff: number;
    totalAppointments: number;
    maxMonthlyAppointments: number | null;
    createdAt: string;
  }[];
  plans: SubscriptionPlan[];
  recentActivity: {
    id: string;
    eventType: string;
    actor: string;
    createdAt: string;
  }[];
}

export function SuperAdminPage() {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [priceInr, setPriceInr] = useState(0);
  const [priceUsd, setPriceUsd] = useState(0);
  const [maxStaff, setMaxStaff] = useState(2);
  const [maxMonthlyAppts, setMaxMonthlyAppts] = useState<string>('');
  const [savingPlan, setSavingPlan] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverviewResponse>('/api/admin/overview');
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load Super Admin data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const toggleBusinessStatus = async (id: string, current: 'active' | 'suspended') => {
    const next = current === 'active' ? 'suspended' : 'active';
    try {
      await apiRequest(`/api/admin/businesses/${id}/status`, {
        method: 'PATCH',
        body: { status: next },
      });
      toast.success(`Business ${next === 'suspended' ? 'suspended' : 'reactivated'}.`);
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const openPlanEditor = (p: SubscriptionPlan) => {
    setEditingPlan(p);
    setPriceInr(p.priceInr);
    setPriceUsd(p.priceUsd);
    setMaxStaff(p.maxStaff);
    setMaxMonthlyAppts(p.maxMonthlyAppointments === null ? '' : String(p.maxMonthlyAppointments));
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    setSavingPlan(true);
    try {
      await apiRequest(`/api/admin/plans/${editingPlan.id}`, {
        method: 'PATCH',
        body: {
          priceInr: Number(priceInr),
          priceUsd: Number(priceUsd),
          maxStaff: Number(maxStaff),
          maxMonthlyAppointments: maxMonthlyAppts.trim() === '' ? null : Number(maxMonthlyAppts),
        },
      });
      toast.success(`${editingPlan.name} plan updated.`);
      setEditingPlan(null);
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-blue-600" />
            <span className="font-display text-lg font-bold">BookEasy Super Admin</span>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Workspace
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {loading || !data ? (
          <SkeletonRows count={6} />
        ) : (
          <>
            {/* Platform Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
              {[
                { label: 'Businesses', value: data.metrics.totalBusinesses },
                { label: 'Total Users', value: data.metrics.totalUsers },
                { label: 'Active Subs', value: data.metrics.activeSubscriptions },
                { label: 'Cancelled Subs', value: data.metrics.cancelledSubscriptions },
                { label: 'Appointments', value: data.metrics.totalAppointments },
                {
                  label: 'Platform Revenue',
                  value: formatCurrencyAmount(data.metrics.platformRevenue, 'INR'),
                },
              ].map((kpi) => (
                <Card key={kpi.label} className="p-4">
                  <p className="text-xs text-slate-500">{kpi.label}</p>
                  <p className="font-mono text-2xl font-bold tabular-nums mt-1">{kpi.value}</p>
                </Card>
              ))}
            </div>

            {/* Registered Businesses Table */}
            <Card className="overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-base font-bold">Registered Tenant Businesses</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-500">
                      <th className="py-3 px-4">Business</th>
                      <th className="py-3 px-4">Owner</th>
                      <th className="py-3 px-4">Plan &amp; Sub</th>
                      <th className="py-3 px-4 text-right">Usage</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {data.businesses.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-4">
                          <p className="font-medium">{b.name}</p>
                          <p className="text-xs font-mono text-slate-500">
                            /book/{b.slug} · {b.category}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium">{b.ownerName}</p>
                          <p className="text-slate-500">{b.ownerEmail}</p>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-semibold">{b.planName}</p>
                          <StatusText status={b.subscriptionStatus} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          <p>
                            {b.activeStaffCount}/{b.maxStaff} staff
                          </p>
                          <p className="text-slate-500">
                            {b.totalAppointments} appts
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={b.status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={b.status === 'active' ? 'danger' : 'outline'}
                            onClick={() => toggleBusinessStatus(b.id, b.status)}
                          >
                            {b.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Subscription Plans Manager */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {data.plans.map((p) => (
                <Card key={p.id} className="p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold">{p.name}</h3>
                      <span className="font-mono text-xs text-slate-500">{p.code}</span>
                    </div>
                    <p className="font-mono text-2xl font-bold tabular-nums mt-2">
                      {formatCurrencyAmount(p.priceInr, 'INR')}/mo{' '}
                      <span className="text-xs text-slate-500 font-normal">
                        (${p.priceUsd}/mo)
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      Max Staff: {p.maxStaff} · Monthly Appts:{' '}
                      {p.maxMonthlyAppointments ?? 'Unlimited'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openPlanEditor(p)}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Configure Limits &amp; Price
                  </Button>
                </Card>
              ))}
            </div>

            {/* Platform Activity */}
            <Card className="p-5">
              <h2 className="font-display text-sm font-semibold mb-3">Recent Platform Activity</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {data.recentActivity.map((ev) => (
                  <div key={ev.id} className="py-2 flex items-center justify-between gap-4">
                    <span>
                      <strong className="capitalize">{ev.eventType.replace('_', ' ')}</strong> by{' '}
                      {ev.actor}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </main>

      <Modal
        open={Boolean(editingPlan)}
        onClose={() => setEditingPlan(null)}
        title={`Configure ${editingPlan?.name || ''} Plan`}
      >
        <form onSubmit={savePlan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="adm-inr">Monthly Price (INR)</FieldLabel>
              <Input
                id="adm-inr"
                type="number"
                min={0}
                value={priceInr}
                onChange={(e) => setPriceInr(Number(e.target.value))}
              />
            </div>
            <div>
              <FieldLabel htmlFor="adm-usd">Monthly Price (USD)</FieldLabel>
              <Input
                id="adm-usd"
                type="number"
                min={0}
                value={priceUsd}
                onChange={(e) => setPriceUsd(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="adm-staff">Max Staff Limit</FieldLabel>
              <Input
                id="adm-staff"
                type="number"
                min={1}
                value={maxStaff}
                onChange={(e) => setMaxStaff(Number(e.target.value))}
              />
            </div>
            <div>
              <FieldLabel htmlFor="adm-appts">Max Monthly Appts (empty = unlimited)</FieldLabel>
              <Input
                id="adm-appts"
                type="number"
                min={1}
                value={maxMonthlyAppts}
                onChange={(e) => setMaxMonthlyAppts(e.target.value)}
                placeholder="Unlimited"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingPlan(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingPlan}>
              Save Plan Limits
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
