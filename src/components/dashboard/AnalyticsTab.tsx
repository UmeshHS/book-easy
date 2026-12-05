import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import { Card, Input, SkeletonRows } from '../ui/primitives';

interface AnalyticsPayload {
  range: { from: string; to: string };
  summary: {
    totalBookings: number;
    completed: number;
    cancelled: number;
    noShow: number;
    totalRevenue: number;
    monthlyRevenue: number;
    newCustomers: number;
    returningCustomers: number;
  };
  trends: { date: string; bookings: number; revenue: number; completed: number }[];
  popularServices: { name: string; bookings: number; revenue: number }[];
  activeStaff: { name: string; bookings: number; revenue: number }[];
}

export function AnalyticsTab({
  businessId,
  currency,
}: {
  businessId: string;
  currency: string;
}) {
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'month' | 'custom'>('30d');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({ range });
    if (range === 'custom') {
      qs.set('from', customFrom);
      qs.set('to', customTo);
    }
    apiRequest<AnalyticsPayload>(`/api/businesses/${businessId}/analytics?${qs.toString()}`)
      .then((res) => setData(res))
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Unable to load analytics.'))
      .finally(() => setLoading(false));
  }, [businessId, range, customFrom, customTo]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Business Analytics</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live booking performance, revenue, and customer retention computed from PostgreSQL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
            {[
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
              { id: 'month', label: 'This Month' },
              { id: 'custom', label: 'Custom' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id as typeof range)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  range === opt.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                aria-label="Start date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 w-36 text-xs"
              />
              <span className="text-xs text-slate-400">to</span>
              <Input
                type="date"
                aria-label="End date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 w-36 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {loading || !data ? (
        <SkeletonRows count={5} />
      ) : (
        <>
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Total Bookings</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {data.summary.totalBookings}
              </p>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                {data.summary.completed} completed · {data.summary.cancelled} cancelled ·{' '}
                {data.summary.noShow} no-show
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Range Revenue</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatCurrencyAmount(data.summary.totalRevenue, currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {data.range.from} to {data.range.to}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Monthly Revenue</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {formatCurrencyAmount(data.summary.monthlyRevenue, currency)}
              </p>
              <p className="text-xs text-slate-500 mt-1">Current calendar month</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">New vs Returning</p>
              <p className="font-mono text-2xl font-bold tabular-nums mt-1">
                {data.summary.newCustomers} / {data.summary.returningCustomers}
              </p>
              <p className="text-xs text-slate-500 mt-1">Unique customers in period</p>
            </Card>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7 p-5">
              <h3 className="font-display text-sm font-semibold mb-4">
                Revenue &amp; Booking Trends
              </h3>
              <div className="h-64 w-full">
                {data.trends.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    No appointment trend data in selected range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data.trends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        name={`Revenue (${currency})`}
                        stroke="#2563EB"
                        fill="#2563EB"
                        fillOpacity={0.14}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="lg:col-span-5 p-5">
              <h3 className="font-display text-sm font-semibold mb-4">Most Popular Services</h3>
              <div className="h-64 w-full">
                {data.popularServices.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500">
                    No services booked in selected range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.popularServices} layout="vertical" margin={{ left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="bookings" name="Bookings" fill="#2563EB" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>

          {/* Staff Leaderboard Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold">Most Active Staff Members</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-xs text-slate-500">
                    <th className="py-2.5 px-5">Staff Member</th>
                    <th className="py-2.5 px-5 text-right">Bookings</th>
                    <th className="py-2.5 px-5 text-right">Generated Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {data.activeStaff.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 text-center text-xs text-slate-500">
                        No staff activity recorded in this range.
                      </td>
                    </tr>
                  ) : (
                    data.activeStaff.map((s) => (
                      <tr key={s.name}>
                        <td className="py-3 px-5 font-medium">{s.name}</td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums">{s.bookings}</td>
                        <td className="py-3 px-5 text-right font-mono tabular-nums font-medium">
                          {formatCurrencyAmount(s.revenue, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
