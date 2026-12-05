import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Briefcase,
  Calendar,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Shield,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AppointmentItem, WorkspaceBootstrap } from '../types/bookeasy';
import { Button, Select, SkeletonRows } from '../components/ui/primitives';
import { OverviewTab } from '../components/dashboard/OverviewTab';
import { CalendarTab } from '../components/dashboard/CalendarTab';
import { AppointmentsTab } from '../components/dashboard/AppointmentsTab';
import { ServicesTab, StaffTab } from '../components/dashboard/ServicesStaffTab';
import { AvailabilityTab } from '../components/dashboard/AvailabilityTab';
import { CustomersTab } from '../components/dashboard/CustomersTab';
import { AnalyticsTab } from '../components/dashboard/AnalyticsTab';
import { NotificationsTab, PaymentsTab } from '../components/dashboard/OperationsTab';
import { BillingTab, SettingsTab } from '../components/dashboard/BillingSettingsTab';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'calendar', label: 'Calendar', Icon: Calendar },
  { id: 'appointments', label: 'Appointments', Icon: ListChecks },
  { id: 'services', label: 'Services', Icon: Briefcase },
  { id: 'staff', label: 'Staff', Icon: Users },
  { id: 'availability', label: 'Availability', Icon: Clock },
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'analytics', label: 'Analytics', Icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', Icon: Bell },
  { id: 'payments', label: 'Payments', Icon: Wallet },
  { id: 'billing', label: 'Subscription', Icon: CreditCard },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export function DashboardPage() {
  const { profile, businesses, activeBusiness, setActiveBusinessId, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [bootstrap, setBootstrap] = useState<WorkspaceBootstrap | null>(null);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [createApptOpen, setCreateApptOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!activeBusiness) {
      setLoading(false);
      return;
    }
    try {
      const [boot, appts] = await Promise.all([
        apiRequest<WorkspaceBootstrap>(`/api/businesses/${activeBusiness.id}/bootstrap`),
        apiRequest<{ appointments: AppointmentItem[] }>(
          `/api/businesses/${activeBusiness.id}/appointments`
        ),
      ]);
      setBootstrap(boot);
      setAppointments(appts.appointments);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeBusiness]);

  useEffect(() => {
    setLoading(true);
    loadWorkspace();
  }, [loadWorkspace]);

  const handleStatusUpdate = async (id: string, status: AppointmentItem['status']) => {
    if (!activeBusiness) return;
    await apiRequest(`/api/businesses/${activeBusiness.id}/appointments/${id}`, {
      method: 'PATCH',
      body: { status },
    });
    toast.success(`Appointment updated to ${status.replace('_', ' ')}`);
    await loadWorkspace();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (!activeBusiness) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h1 className="font-display text-xl font-bold">No Business Workspace Yet</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
            Complete the quick onboarding wizard to launch your public booking page.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Button onClick={() => navigate('/onboarding')}>Start Onboarding</Button>
            {profile?.role === 'super_admin' && (
              <Button variant="outline" onClick={() => navigate('/admin')}>
                Super Admin Console
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <Link to="/" className="font-display text-lg font-bold text-slate-900 dark:text-white">
          BookEasy
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Business Switcher */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2">
        {businesses.length > 1 ? (
          <Select
            aria-label="Switch business workspace"
            value={activeBusiness.id}
            onChange={(e) => setActiveBusinessId(e.target.value)}
            className="h-9 text-xs font-medium"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        ) : (
          <div className="px-1">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {activeBusiness.name}
            </p>
            <p className="text-xs text-slate-500 truncate">/book/{activeBusiness.slug}</p>
          </div>
        )}
        <Link
          to="/onboarding"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline px-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Add New Business
        </Link>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Dashboard navigation" className="flex-1 overflow-y-auto p-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.Icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        {profile?.role === 'super_admin' && (
          <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
            <Link
              to="/admin"
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Shield className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Super Admin Console</span>
            </Link>
          </div>
        )}
      </nav>

      {/* Bottom Profile & Controls */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
            {profile?.fullName}
          </p>
          <p className="text-[11px] text-slate-500 truncate">{profile?.email}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-red-600 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full shadow-xl">
            {SidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-slate-950/50 cursor-pointer"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation sidebar"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeBusiness.name} / {activeNavMeta.label}
              </p>
              <h1 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                {activeNavMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={`/book/${activeBusiness.slug}`}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Public Booking Page
            </Link>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setActiveTab('appointments');
                setCreateApptOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Booking
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {loading || !bootstrap ? (
            <SkeletonRows count={6} />
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  key={bootstrap.business.id}
                  bootstrap={bootstrap}
                  appointments={appointments}
                  onNavigateTab={setActiveTab}
                  onOpenNewAppointment={() => {
                    setActiveTab('appointments');
                    setCreateApptOpen(true);
                  }}
                />
              )}

              {activeTab === 'calendar' && (
                <CalendarTab
                  key={bootstrap.business.id}
                  appointments={appointments}
                  staff={bootstrap.staff}
                  currency={bootstrap.business.currency}
                  onUpdateStatus={handleStatusUpdate}
                  onOpenNewAppointment={() => {
                    setActiveTab('appointments');
                    setCreateApptOpen(true);
                  }}
                />
              )}

              {activeTab === 'appointments' && (
                <AppointmentsTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  currency={bootstrap.business.currency}
                  appointments={appointments}
                  services={bootstrap.services}
                  staff={bootstrap.staff}
                  onRefresh={loadWorkspace}
                  openCreateModal={createApptOpen}
                  setOpenCreateModal={setCreateApptOpen}
                />
              )}

              {activeTab === 'services' && (
                <ServicesTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  currency={bootstrap.business.currency}
                  services={bootstrap.services}
                  staff={bootstrap.staff}
                  staffServices={bootstrap.staffServices}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeTab === 'staff' && (
                <StaffTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  staff={bootstrap.staff}
                  services={bootstrap.services}
                  staffServices={bootstrap.staffServices}
                  staffAvailability={bootstrap.staffAvailability}
                  workingHours={bootstrap.workingHours}
                  maxStaff={bootstrap.plan?.maxStaff ?? 2}
                  planName={bootstrap.plan?.name || 'Free'}
                  onRefresh={loadWorkspace}
                  onGoBilling={() => setActiveTab('billing')}
                />
              )}

              {activeTab === 'availability' && (
                <AvailabilityTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  workingHours={bootstrap.workingHours}
                  blockedDates={bootstrap.blockedDates}
                  settings={bootstrap.settings}
                  staff={bootstrap.staff}
                  onRefresh={loadWorkspace}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  currency={bootstrap.business.currency}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  currency={bootstrap.business.currency}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  settings={bootstrap.settings}
                  providers={bootstrap.providers}
                  onRefreshBootstrap={loadWorkspace}
                />
              )}

              {activeTab === 'payments' && (
                <PaymentsTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  currency={bootstrap.business.currency}
                  settings={bootstrap.settings}
                  providers={bootstrap.providers}
                  appointments={appointments}
                  onRefreshBootstrap={loadWorkspace}
                />
              )}

              {activeTab === 'billing' && (
                <BillingTab
                  key={bootstrap.business.id}
                  businessId={bootstrap.business.id}
                  onRefreshBootstrap={loadWorkspace}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  key={bootstrap.business.id}
                  business={bootstrap.business}
                  onRefreshBootstrap={loadWorkspace}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
