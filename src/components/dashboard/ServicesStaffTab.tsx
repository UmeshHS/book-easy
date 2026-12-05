import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../lib/api';
import { formatCurrencyAmount } from '../../lib/scheduling';
import { DAY_NAMES } from '../../lib/utils';
import type {
  ServiceItem,
  StaffAvailabilityRow,
  StaffMember,
  StaffServiceLink,
  WorkingHourRow,
} from '../../types/bookeasy';
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Modal,
  StatusText,
  Textarea,
} from '../ui/primitives';

const PRESET_SERVICE_IMAGES = [
  { label: 'Salon Styling', url: '/src/assets/images/service_haircut_styling_1796449355061.jpg' },
  { label: 'Wellness Facial', url: '/src/assets/images/service_wellness_facial_1796449355342.jpg' },
  { label: 'Consultation Suite', url: '/src/assets/images/service_clinic_consultation_1796449356139.jpg' },
];

export function ServicesTab({
  businessId,
  currency,
  services,
  staff,
  staffServices,
  onRefresh,
}: {
  businessId: string;
  currency: string;
  services: ServiceItem[];
  staff: StaffMember[];
  staffServices: StaffServiceLink[];
  onRefresh: () => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(500);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [bufferMinutes, setBufferMinutes] = useState(10);
  const [imageUrl, setImageUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [assignedStaffIds, setAssignedStaffIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditingId(null);
    setName('');
    setCategory('General');
    setDescription('');
    setPrice(500);
    setDurationMinutes(30);
    setBufferMinutes(10);
    setImageUrl('');
    setIsActive(true);
    setAssignedStaffIds(staff.filter((s) => s.isActive).map((s) => s.id));
    setModalOpen(true);
  };

  const openEdit = (svc: ServiceItem) => {
    setEditingId(svc.id);
    setName(svc.name);
    setCategory(svc.category);
    setDescription(svc.description);
    setPrice(svc.price);
    setDurationMinutes(svc.durationMinutes);
    setBufferMinutes(svc.bufferMinutes);
    setImageUrl(svc.imageUrl || '');
    setIsActive(svc.isActive);
    setAssignedStaffIds(staffServices.filter((m) => m.serviceId === svc.id).map((m) => m.staffId));
    setModalOpen(true);
  };

  const toggleStaff = (id: string) => {
    setAssignedStaffIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        category,
        description,
        price: Number(price),
        durationMinutes: Number(durationMinutes),
        bufferMinutes: Number(bufferMinutes),
        imageUrl: imageUrl.trim() || null,
        isActive,
        staffIds: assignedStaffIds,
      };
      if (editingId) {
        await apiRequest(`/api/businesses/${businessId}/services/${editingId}`, {
          method: 'PATCH',
          body: payload,
        });
        toast.success('Service updated.');
      } else {
        await apiRequest(`/api/businesses/${businessId}/services`, {
          method: 'POST',
          body: payload,
        });
        toast.success('Service added.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save service.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (svc: ServiceItem) => {
    try {
      const res = await apiRequest<{ archived?: boolean; deleted?: boolean }>(
        `/api/businesses/${businessId}/services/${svc.id}`,
        { method: 'DELETE' }
      );
      toast.success(
        res.archived
          ? 'Service archived because it has historical appointments.'
          : 'Service deleted.'
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete service.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold">Services Catalog</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure service pricing, duration, buffer gaps, and qualified staff.
          </p>
        </div>
        <Button type="button" size="sm" onClick={openNew}>
          <Plus className="w-4 h-4" />
          Add Service
        </Button>
      </div>

      {services.length === 0 ? (
        <EmptyState
          title="No services created yet"
          description="Add your first service so customers can book appointments online."
          action={
            <Button type="button" onClick={openNew}>
              Add First Service
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {services.map((svc) => {
            const staffCount = staffServices.filter((m) => m.serviceId === svc.id).length;
            return (
              <Card key={svc.id} className="overflow-hidden flex flex-col justify-between">
                <div>
                  {svc.imageUrl && (
                    <div className="aspect-[16/9] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <img
                        src={svc.imageUrl}
                        alt={svc.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                          {svc.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {svc.category} · {svc.durationMinutes} min
                          {svc.bufferMinutes > 0 ? ` (+${svc.bufferMinutes}m buffer)` : ''}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-sm tabular-nums shrink-0">
                        {formatCurrencyAmount(svc.price, currency)}
                      </span>
                    </div>
                    {svc.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-2.5 line-clamp-2">
                        {svc.description}
                      </p>
                    )}
                  </div>
                </div>
                <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <StatusText status={svc.isActive ? 'active' : 'suspended'} />
                    <span className="text-slate-500">{staffCount} staff</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(svc)}
                      aria-label={`Edit ${svc.name}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(svc)}
                      aria-label={`Delete ${svc.name}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Service' : 'Add Service'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="svc-name" required>
                Service Name
              </FieldLabel>
              <Input
                id="svc-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Haircut"
              />
            </div>
            <div>
              <FieldLabel htmlFor="svc-cat">Category</FieldLabel>
              <Input
                id="svc-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Hair, Skincare, Clinic..."
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="svc-desc">Description</FieldLabel>
            <Textarea
              id="svc-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <FieldLabel htmlFor="svc-price" required>
                Price ({currency})
              </FieldLabel>
              <Input
                id="svc-price"
                type="number"
                min={0}
                required
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
              />
            </div>
            <div>
              <FieldLabel htmlFor="svc-dur" required>
                Duration (min)
              </FieldLabel>
              <Input
                id="svc-dur"
                type="number"
                min={5}
                max={480}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </div>
            <div>
              <FieldLabel htmlFor="svc-buf">Buffer (min)</FieldLabel>
              <Input
                id="svc-buf"
                type="number"
                min={0}
                max={120}
                value={bufferMinutes}
                onChange={(e) => setBufferMinutes(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="svc-img">Service Image URL (optional)</FieldLabel>
            <Input
              id="svc-img"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="/src/assets/images/..."
            />
            <div className="flex flex-wrap gap-2 mt-2">
              {PRESET_SERVICE_IMAGES.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setImageUrl(p.url)}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Use {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <FieldLabel>Assigned Staff Members</FieldLabel>
            <div className="flex flex-wrap gap-2 mt-1">
              {staff.map((st) => {
                const checked = assignedStaffIds.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => toggleStaff(st.id)}
                    aria-pressed={checked}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      checked
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {st.name}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            Active on public booking page
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingId ? 'Save Changes' : 'Create Service'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function StaffTab({
  businessId,
  staff,
  services,
  staffServices,
  staffAvailability,
  workingHours,
  maxStaff,
  planName,
  onRefresh,
  onGoBilling,
}: {
  businessId: string;
  staff: StaffMember[];
  services: ServiceItem[];
  staffServices: StaffServiceLink[];
  staffAvailability: StaffAvailabilityRow[];
  workingHours?: WorkingHourRow[];
  maxStaff: number;
  planName: string;
  onRefresh: () => Promise<void>;
  onGoBilling: () => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('Specialist');
  const [bio, setBio] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [assignedServiceIds, setAssignedServiceIds] = useState<string[]>([]);
  const [schedule, setSchedule] = useState<
    { dayOfWeek: number; isAvailable: boolean; startTime: string; endTime: string; breakStart: string; breakEnd: string }[]
  >([]);
  const [saving, setSaving] = useState(false);

  const activeCount = staff.filter((s) => s.isActive).length;
  const atLimit = activeCount >= maxStaff;

  const defaultWeek = () =>
    Array.from({ length: 7 }, (_, day) => {
      const bizDay = workingHours?.find((w) => w.dayOfWeek === day);
      return {
        dayOfWeek: day,
        isAvailable: bizDay ? bizDay.isOpen : day !== 0,
        startTime: bizDay?.openTime || '09:00',
        endTime: bizDay?.closeTime || '18:00',
        breakStart: bizDay?.breakStart || '13:00',
        breakEnd: bizDay?.breakEnd || '13:30',
      };
    });

  const openNew = () => {
    setEditingId(null);
    setName('');
    setEmail('');
    setPhone('');
    setTitle('Specialist');
    setBio('');
    setIsActive(true);
    setAssignedServiceIds(services.map((s) => s.id));
    setSchedule(defaultWeek());
    setModalOpen(true);
  };

  const openEdit = (member: StaffMember) => {
    setEditingId(member.id);
    setName(member.name);
    setEmail(member.email);
    setPhone(member.phone);
    setTitle(member.title);
    setBio(member.bio);
    setIsActive(member.isActive);
    setAssignedServiceIds(staffServices.filter((m) => m.staffId === member.id).map((m) => m.serviceId));

    const existingSched = defaultWeek().map((d) => {
      const found = staffAvailability.find(
        (r) => r.staffId === member.id && r.dayOfWeek === d.dayOfWeek
      );
      return found
        ? {
            dayOfWeek: found.dayOfWeek,
            isAvailable: found.isAvailable,
            startTime: found.startTime,
            endTime: found.endTime,
            breakStart: found.breakStart || '',
            breakEnd: found.breakEnd || '',
          }
        : d;
    });
    setSchedule(existingSched);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        email,
        phone,
        title,
        bio,
        isActive,
        serviceIds: assignedServiceIds,
        availability: schedule.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          isAvailable: s.isAvailable,
          startTime: s.startTime,
          endTime: s.endTime,
          breakStart: s.breakStart || null,
          breakEnd: s.breakEnd || null,
        })),
      };
      if (editingId) {
        await apiRequest(`/api/businesses/${businessId}/staff/${editingId}`, {
          method: 'PATCH',
          body: payload,
        });
        toast.success('Staff profile & schedule updated.');
      } else {
        await apiRequest(`/api/businesses/${businessId}/staff`, {
          method: 'POST',
          body: payload,
        });
        toast.success('Staff member added.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold">Staff &amp; Team Roster</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {activeCount} of {maxStaff} active staff seats used on your {planName} plan.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {atLimit && (
            <Button type="button" variant="outline" size="sm" onClick={onGoBilling}>
              Upgrade Plan
            </Button>
          )}
          <Button type="button" size="sm" onClick={openNew}>
            <Plus className="w-4 h-4" />
            Add Staff Member
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {staff.map((member) => {
          const linkedServices = staffServices
            .filter((m) => m.staffId === member.id)
            .map((m) => services.find((s) => s.id === m.serviceId)?.name)
            .filter(Boolean);
          return (
            <Card key={member.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                      {member.name}
                    </h3>
                    <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">{member.title}</p>
                  </div>
                  <StatusText status={member.isActive ? 'active' : 'suspended'} />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                  {member.email} {member.phone ? `· ${member.phone}` : ''}
                </p>
                {member.bio && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 line-clamp-2">
                    {member.bio}
                  </p>
                )}
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
                  <strong>Services:</strong>{' '}
                  {linkedServices.length > 0 ? linkedServices.join(', ') : 'All services'}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <Button type="button" variant="outline" size="sm" onClick={() => openEdit(member)}>
                  <Pencil className="w-3.5 h-3.5" />
                  Edit &amp; Schedule
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Staff & Availability' : 'Add Staff Member'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="st-name" required>
                Full Name
              </FieldLabel>
              <Input
                id="st-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="st-title">Role / Title</FieldLabel>
              <Input
                id="st-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Senior Stylist, Doctor, Coach..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel htmlFor="st-email" required>
                Email
              </FieldLabel>
              <Input
                id="st-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel htmlFor="st-phone">Phone</FieldLabel>
              <Input
                id="st-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="st-bio">Short Bio</FieldLabel>
            <Textarea id="st-bio" rows={2} value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>

          <div>
            <FieldLabel>Assigned Services</FieldLabel>
            <div className="flex flex-wrap gap-2 mt-1">
              {services.map((svc) => {
                const checked = assignedServiceIds.includes(svc.id);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() =>
                      setAssignedServiceIds((prev) =>
                        prev.includes(svc.id) ? prev.filter((x) => x !== svc.id) : [...prev, svc.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                      checked
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {svc.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <FieldLabel>Weekly Individual Working Hours &amp; Breaks</FieldLabel>
            <div className="space-y-2 mt-1">
              {schedule.map((row, idx) => (
                <div
                  key={row.dayOfWeek}
                  className="grid grid-cols-12 items-center gap-2 text-xs py-1 border-b border-slate-100 dark:border-slate-800/70"
                >
                  <label className="col-span-3 flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={row.isAvailable}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, isAvailable: e.target.checked } : item
                          )
                        )
                      }
                    />
                    {DAY_NAMES[row.dayOfWeek].slice(0, 3)}
                  </label>
                  <Input
                    type="time"
                    disabled={!row.isAvailable}
                    value={row.startTime}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, startTime: e.target.value } : item))
                      )
                    }
                    className="col-span-2 h-8 px-2 text-xs"
                  />
                  <Input
                    type="time"
                    disabled={!row.isAvailable}
                    value={row.endTime}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, endTime: e.target.value } : item))
                      )
                    }
                    className="col-span-2 h-8 px-2 text-xs"
                  />
                  <span className="col-span-1 text-center text-slate-400">Brk</span>
                  <Input
                    type="time"
                    disabled={!row.isAvailable}
                    value={row.breakStart}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, breakStart: e.target.value } : item))
                      )
                    }
                    className="col-span-2 h-8 px-2 text-xs"
                  />
                  <Input
                    type="time"
                    disabled={!row.isAvailable}
                    value={row.breakEnd}
                    onChange={(e) =>
                      setSchedule((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, breakEnd: e.target.value } : item))
                      )
                    }
                    className="col-span-2 h-8 px-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active staff account
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingId ? 'Save Staff Profile' : 'Add Staff Member'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
