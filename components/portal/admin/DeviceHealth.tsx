'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Device } from '@/lib/dataStore';
import {
  getTechnicians,
  syncTicketsWithServer,
  createTicketAsync,
  TechnicianProfile,
} from '@/lib/ticketStore';
import {
  Plus,
  Wrench,
  Pencil,
  Trash2,
  MapPin,
  Calendar,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  FileDown,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import { exportMaintenanceTicketPdf } from '@/lib/pdfExport';
import { toast as appToast } from '@/components/ui/Toast';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError } from '@/components/ui/ResourceState';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';
import { useLanguage } from '@/lib/languageContext';

const DEVICE_CATEGORIES = [
  'Thang máy',
  'Máy bơm',
  'Hệ thống PCCC',
  'Trạm biến áp',
  'Thông gió & Hút khói',
  'Khác',
] as const;

const DEVICE_STATUSES: Device['status'][] = [
  'Hoạt động tốt',
  'Cần kiểm tra',
  'Cảnh báo hỏng',
];

const CATEGORY_IMAGES: Record<string, string> = {
  'Thang máy': '/devices/elevator.jpg',
  'Máy bơm': '/devices/pump.jpg',
  'Hệ thống PCCC': '/devices/fire-safety.jpg',
  'Trạm biến áp': '/devices/transformer.jpg',
  'Thông gió & Hút khói': '/devices/ventilation.jpg',
  'Khác': '/devices/transformer.jpg',
};

function getDeviceImage(device: Pick<Device, 'category' | 'image_url'>): string {
  if (device.image_url && device.image_url.trim().length > 0) {
    return device.image_url.trim();
  }
  return CATEGORY_IMAGES[device.category] || '/devices/transformer.jpg';
}

function getStatusBadge(status: Device['status']) {
  switch (status) {
    case 'Hoạt động tốt':
      return {
        wrapper: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        dot: 'bg-emerald-400',
        icon: CheckCircle2,
      };
    case 'Cần kiểm tra':
      return {
        wrapper: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        dot: 'bg-amber-400',
        icon: AlertTriangle,
      };
    default:
      return {
        wrapper: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
        dot: 'bg-rose-400',
        icon: XCircle,
      };
  }
}

interface DeviceFormState {
  id?: string;
  name: string;
  category: string;
  location: string;
  status: Device['status'];
  last_maintenance: string;
  predict_date: string;
  image_url: string;
}

const emptyForm = (): DeviceFormState => ({
  name: '',
  category: 'Thang máy',
  location: 'Tòa BS-07',
  status: 'Hoạt động tốt',
  last_maintenance: new Date().toISOString().split('T')[0],
  predict_date: '',
  image_url: CATEGORY_IMAGES['Thang máy'],
});

const CATEGORY_EN: Record<string, string> = {
  'Thang máy': 'Elevator',
  'Máy bơm': 'Water Pump',
  'Hệ thống PCCC': 'Fire Safety System',
  'Trạm biến áp': 'Transformer Station',
  'Thông gió & Hút khói': 'Ventilation & Smoke Exhaust',
  'Khác': 'Other',
};

const STATUS_EN: Record<string, string> = {
  'Hoạt động tốt': 'Operational',
  'Cần kiểm tra': 'Needs Inspection',
  'Cảnh báo hỏng': 'Fault Alert',
};

export default function DeviceHealth() {
  const { isEn } = useLanguage();
  const catLabel = (c: string) => (isEn ? CATEGORY_EN[c] || c : c);
  const statusLabel = (s: string) => (isEn ? STATUS_EN[s] || s : s);
  const { data: devices, loading, error, retry, setData } = useAsyncResource<Device[]>(
    async () => {
      const res = await fetch('/api/devices');
      if (!res.ok) throw new Error('Không thể tải danh sách thiết bị');
      const json = await res.json();
      return Array.isArray(json) ? json : (json.devices ?? []);
    },
    []
  );

  const [technicians, setTechnicians] = useState<TechnicianProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | Device['status']>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  // Add / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<DeviceFormState>(emptyForm());
  const [saving, setSaving] = useState(false);

  // Maintenance ticket modal
  const [ticketDevice, setTicketDevice] = useState<Device | null>(null);
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketPriority, setTicketPriority] = useState<'Thấp' | 'Trung bình' | 'Cao' | 'Khẩn cấp'>('Trung bình');
  const [ticketTechId, setTicketTechId] = useState('');
  const [creatingTicket, setCreatingTicket] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Device | null>(null);

  useEffect(() => {
    syncTicketsWithServer().then(() => {
      const techs = getTechnicians();
      setTechnicians(techs);
      if (techs.length > 0) setTicketTechId(techs[0].id);
    });
  }, []);

  const list = useMemo(() => devices || [], [devices]);

  const counts = useMemo(() => {
    let ok = 0;
    let warn = 0;
    let danger = 0;
    for (const d of list) {
      if (d.status === 'Hoạt động tốt') ok++;
      else if (d.status === 'Cần kiểm tra') warn++;
      else danger++;
    }
    return { total: list.length, ok, warn, danger };
  }, [list]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q)
      );
    });
  }, [list, searchQuery, statusFilter, categoryFilter]);

  const openCreateModal = () => {
    setFormState(emptyForm());
    setFormOpen(true);
  };

  const openEditModal = (device: Device) => {
    setFormState({
      id: device.id,
      name: device.name,
      category: device.category,
      location: device.location,
      status: device.status,
      last_maintenance: device.last_maintenance || '',
      predict_date: device.predict_date || '',
      image_url: device.image_url || CATEGORY_IMAGES[device.category] || '',
    });
    setFormOpen(true);
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.name.trim()) {
      appToast.error('Vui lòng nhập tên thiết bị');
      return;
    }
    setSaving(true);
    try {
      const isEdit = Boolean(formState.id);
      const res = await fetch('/api/devices', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: formState.id } : {}),
          name: formState.name.trim(),
          category: formState.category,
          location: formState.location.trim() || 'Tòa BS-07',
          status: formState.status,
          last_maintenance: formState.last_maintenance || null,
          predict_date: formState.predict_date || null,
          image_url: formState.image_url.trim() || CATEGORY_IMAGES[formState.category] || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || json.message || 'Lưu thiết bị thất bại');
      const saved: Device = json.device ?? json;

      if (isEdit) {
        setData((prev) => (prev || []).map((item) => (item.id === saved.id ? saved : item)));
        appToast.success('Đã cập nhật thiết bị');
      } else {
        setData((prev) => [saved, ...(prev || [])]);
        appToast.success('Đã thêm thiết bị mới');
      }
      setFormOpen(false);
    } catch (err) {
      appToast.error(err instanceof Error ? err.message : 'Có lỗi xảy ra');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/devices?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Không thể xóa thiết bị');
      }
      setData((prev) => (prev || []).filter((d) => d.id !== deleteTarget.id));
      appToast.success(`Đã xóa ${deleteTarget.name}`);
      setDeleteTarget(null);
    } catch (err) {
      appToast.error(err instanceof Error ? err.message : 'Xóa thiết bị thất bại');
    }
  };

  const openTicketModal = (device: Device) => {
    setTicketDevice(device);
    setTicketTitle(`Bảo trì ${device.name}`);
    setTicketDesc(`Kiểm tra & bảo dưỡng định kỳ tại ${device.location} (${device.category}).`);
    setTicketPriority(device.status === 'Cảnh báo hỏng' ? 'Khẩn cấp' : 'Trung bình');
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketDevice || !ticketTitle.trim()) return;
    setCreatingTicket(true);
    try {
      const tech = technicians.find((t) => t.id === ticketTechId);
      const created = await createTicketAsync({
        apartment_id: 'BQL-TECH',
        apt_code: ticketDevice.location,
        resident_name: tech?.name || 'Ban Quản Lý Kỹ Thuật',
        resident_phone: '1900 8899',
        content: `[${ticketPriority}] ${ticketTitle.trim()} — ${ticketDesc.trim()}`,
        ticket_type_label: ticketDevice.category,
        ai_category: ticketDevice.category,
      });

      if (created) {
        appToast.success(`Đã tạo phiếu bảo trì #${created.id}`);
        await exportMaintenanceTicketPdf({
          device: ticketDevice,
          ticketId: created.id,
          assignedTechnician: tech?.name || 'Chưa phân công',
          priority: ticketPriority,
          scheduledDate: ticketDevice.predict_date || undefined,
          notes: ticketDesc.trim(),
        });
      }
      setTicketDevice(null);
    } catch {
      appToast.error('Không thể tạo phiếu bảo trì');
    } finally {
      setCreatingTicket(false);
    }
  };

  if (loading) return <ResourceSkeleton label={isEn ? 'Loading building devices...' : 'Đang tải danh sách thiết bị...'} />;
  if (error) return <ResourceError message={error} onRetry={retry} />;

  return (
    <div className="space-y-6">
      {/* Header & Compact Stats */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-[#121820] border border-[#232D3B] p-5 rounded-none">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#C5A880]">
            <span>The Tropical · BS-07 — BS-10</span>
          </div>
          <h2 className="text-xl font-bold text-white mt-1">
            {isEn ? 'Building Device Management' : 'Quản Lý Thiết Bị Tòa Nhà'}
          </h2>
          <p className="text-xs text-[#94A3B8] mt-1">
            {isEn
              ? 'Monitor operational status, real equipment photos, and create technical maintenance tickets.'
              : 'Theo dõi trạng thái vận hành, hình ảnh thực tế và lập phiếu bảo trì kỹ thuật.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-4 px-4 py-2 bg-[#0E131B] border border-[#232D3B] text-xs rounded-none">
            <span className="text-[#94A3B8]">
              {isEn ? 'Total:' : 'Tổng:'} <strong className="text-white">{counts.total}</strong>
            </span>
            <span className="text-emerald-400">
              {isEn ? 'Good:' : 'Tốt:'} <strong>{counts.ok}</strong>
            </span>
            <span className="text-amber-400">
              {isEn ? 'Inspect:' : 'Kiểm tra:'} <strong>{counts.warn}</strong>
            </span>
            <span className="text-rose-400">
              {isEn ? 'Alert:' : 'Cảnh báo:'} <strong>{counts.danger}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold uppercase tracking-wider transition-colors rounded-none cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Add Device' : 'Thêm thiết bị'}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isEn ? 'Search by device name, location, ID...' : 'Tìm theo tên thiết bị, vị trí, mã...'}
            className="w-full pl-9 pr-3 py-2.5 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white placeholder-[#64748B] outline-none rounded-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2.5 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-xs text-white outline-none rounded-none"
          >
            <option value="ALL">{isEn ? 'All Categories' : 'Tất cả nhóm thiết bị'}</option>
            {DEVICE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {catLabel(cat)}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | Device['status'])}
            className="px-3 py-2.5 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-xs text-white outline-none rounded-none"
          >
            <option value="ALL">{isEn ? 'All Statuses' : 'Tất cả trạng thái'}</option>
            {DEVICE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {statusLabel(st)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Device Grid */}
      {filteredDevices.length === 0 ? (
        <div className="bg-[#121820] border border-[#232D3B] p-12 text-center rounded-none">
          <p className="text-sm text-[#94A3B8]">
            {isEn ? 'No devices match the current filters.' : 'Không có thiết bị nào phù hợp bộ lọc hiện tại.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredDevices.map((device) => {
            const badge = getStatusBadge(device.status);
            const fallbackImg = CATEGORY_IMAGES[device.category] || '/devices/transformer.jpg';

            return (
              <div
                key={device.id}
                className="group bg-[#121820] border border-[#232D3B] hover:border-[#C5A880]/60 transition-colors flex flex-col rounded-none overflow-hidden"
              >
                {/* 16:9 Real Equipment Photo */}
                <div className="relative aspect-video bg-[#0A0E14] border-b border-[#232D3B] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={getDeviceImage(device)}
                    alt={device.name}
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = fallbackImg;
                      }
                    }}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0A0E14]/85 via-transparent to-[#0A0E14]/30 pointer-events-none" />

                  {/* Top-left ID badge */}
                  <span className="absolute top-3 left-3 inline-flex items-center whitespace-nowrap px-2 py-0.5 bg-[#0A0E14]/85 backdrop-blur-md border border-[#232D3B] text-[10px] font-mono text-[#C5A880] rounded-none">
                    #{device.id}
                  </span>

                  {/* Top-right Status badge */}
                  <span
                    className={`absolute top-3 right-3 inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md border rounded-none ${badge.wrapper}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                    {statusLabel(device.status)}
                  </span>

                  {/* Bottom-left Category */}
                  <span className="absolute bottom-3 left-3 inline-flex items-center whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.16em] text-[#E2C9A5]">
                    {catLabel(device.category)}
                  </span>
                </div>

                {/* Body */}
                <div className="p-4 flex-1 flex flex-col gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white leading-snug line-clamp-2">
                      {device.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[#94A3B8] mt-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                      <span className="truncate">{device.location}</span>
                    </div>
                  </div>

                  <div className="mt-auto grid grid-cols-2 gap-2 bg-[#0E131B] border border-[#232D3B] p-2.5 text-xs rounded-none">
                    <div>
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#64748B]">
                        <Clock className="w-3 h-3" />
                        <span>{isEn ? 'Last Maint.' : 'Bảo trì gần nhất'}</span>
                      </div>
                      <p className="text-white font-mono mt-0.5">
                        {device.last_maintenance || '—'}
                      </p>
                    </div>
                    <div className="border-l border-[#232D3B] pl-2.5">
                      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#64748B]">
                        <Calendar className="w-3 h-3" />
                        <span>{isEn ? 'Next Planned' : 'Kế hoạch tới'}</span>
                      </div>
                      <p className="text-[#C5A880] font-mono mt-0.5">
                        {device.predict_date || '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="px-4 py-3 bg-[#0E131B] border-t border-[#232D3B] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openTicketModal(device)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#141B24] hover:bg-[#C5A880] text-[#E2C9A5] hover:text-[#0A0E14] border border-[#232D3B] hover:border-[#C5A880] text-xs font-bold uppercase tracking-wider transition-colors rounded-none cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    {isEn ? 'Schedule Maint.' : 'Lập Bảo Trì'}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(device)}
                    title={isEn ? 'Edit device' : 'Chỉnh sửa thiết bị'}
                    className="p-2 bg-[#141B24] hover:bg-[#1C2530] text-[#94A3B8] hover:text-white border border-[#232D3B] transition-colors rounded-none cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(device)}
                    title={isEn ? 'Delete device' : 'Xóa thiết bị'}
                    className="p-2 bg-[#141B24] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-400 border border-[#232D3B] hover:border-rose-500/40 transition-colors rounded-none cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Device Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0E131B] border border-[#C5A880]/40 rounded-none overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#232D3B] bg-[#121820]">
              <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                {formState.id
                  ? (isEn ? 'Update Device' : 'Cập nhật thiết bị')
                  : (isEn ? 'Add New Device' : 'Thêm thiết bị mới')}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-[#94A3B8] hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDevice} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  {isEn ? 'Device Name *' : 'Tên thiết bị *'}
                </label>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder={isEn ? 'e.g. Mitsubishi Elevator BS-07 #1' : 'VD: Thang máy Mitsubishi BS-07 #1'}
                  className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    {isEn ? 'Category' : 'Nhóm thiết bị'}
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setFormState((s) => {
                        const prevDefault = CATEGORY_IMAGES[s.category];
                        const shouldUpdateImg = !s.image_url || s.image_url === prevDefault;
                        return {
                          ...s,
                          category: nextCat,
                          image_url: shouldUpdateImg
                            ? CATEGORY_IMAGES[nextCat] || '/devices/transformer.jpg'
                            : s.image_url,
                        };
                      });
                    }}
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  >
                    {DEVICE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {catLabel(cat)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    {isEn ? 'Status' : 'Trạng thái'}
                  </label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        status: e.target.value as Device['status'],
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  >
                    {DEVICE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {statusLabel(st)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  Vị trí lắp đặt
                </label>
                <input
                  type="text"
                  value={formState.location}
                  onChange={(e) => setFormState((s) => ({ ...s, location: e.target.value }))}
                  placeholder="VD: Tòa BS-07 · Tầng hầm B1"
                  className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    Bảo trì gần nhất
                  </label>
                  <input
                    type="date"
                    value={formState.last_maintenance}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, last_maintenance: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    Kế hoạch bảo trì tới
                  </label>
                  <input
                    type="date"
                    value={formState.predict_date}
                    onChange={(e) => setFormState((s) => ({ ...s, predict_date: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                    <ImageIcon className="w-3.5 h-3.5 text-[#C5A880]" />
                    Ảnh thiết bị (URL)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFormState((s) => ({
                        ...s,
                        image_url: CATEGORY_IMAGES[s.category] || '/devices/transformer.jpg',
                      }))
                    }
                    className="text-[11px] text-[#C5A880] hover:text-[#E2C9A5] underline cursor-pointer"
                  >
                    Dùng ảnh mặc định
                  </button>
                </div>
                <input
                  type="text"
                  value={formState.image_url}
                  onChange={(e) => setFormState((s) => ({ ...s, image_url: e.target.value }))}
                  placeholder="/devices/elevator.jpg hoặc https://..."
                  className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#232D3B]">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 bg-[#121820] hover:bg-[#1C2530] text-[#94A3B8] border border-[#232D3B] text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Hủy'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] disabled:opacity-50 text-[#0A0E14] text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer"
                >
                  {saving ? (isEn ? 'Saving...' : 'Đang lưu...') : formState.id ? (isEn ? 'Save Changes' : 'Lưu thay đổi') : (isEn ? 'Create Device' : 'Tạo thiết bị')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Maintenance Ticket Modal */}
      {ticketDevice && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0E131B] border border-[#C5A880]/40 rounded-none overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#232D3B] bg-[#121820]">
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                  {isEn ? 'Create Technical Maintenance Ticket' : 'Lập Phiếu Bảo Trì Kỹ Thuật'}
                </h3>
                <p className="text-xs text-[#C5A880] mt-0.5">
                  {ticketDevice.name} · {ticketDevice.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTicketDevice(null)}
                className="text-[#94A3B8] hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  {isEn ? 'Ticket Title' : 'Tiêu đề phiếu'}
                </label>
                <input
                  type="text"
                  required
                  value={ticketTitle}
                  onChange={(e) => setTicketTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    {isEn ? 'Priority' : 'Mức độ ưu tiên'}
                  </label>
                  <select
                    value={ticketPriority}
                    onChange={(e) =>
                      setTicketPriority(
                        e.target.value as 'Thấp' | 'Trung bình' | 'Cao' | 'Khẩn cấp'
                      )
                    }
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  >
                    <option value="Thấp">{isEn ? 'Low' : 'Thấp'}</option>
                    <option value="Trung bình">{isEn ? 'Medium' : 'Trung bình'}</option>
                    <option value="Cao">{isEn ? 'High' : 'Cao'}</option>
                    <option value="Khẩn cấp">{isEn ? 'Urgent' : 'Khẩn cấp'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                    {isEn ? 'Assigned Technician' : 'Kỹ thuật viên phụ trách'}
                  </label>
                  <select
                    value={ticketTechId}
                    onChange={(e) => setTicketTechId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                  >
                    <option value="">{isEn ? '-- Unassigned --' : '-- Chưa phân công --'}</option>
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.specialty})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  {isEn ? 'Inspection Details' : 'Nội dung kiểm tra'}
                </label>
                <textarea
                  rows={3}
                  value={ticketDesc}
                  onChange={(e) => setTicketDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-[#121820] border border-[#232D3B] focus:border-[#C5A880] text-sm text-white outline-none rounded-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#232D3B]">
                <button
                  type="button"
                  onClick={() => setTicketDevice(null)}
                  className="px-4 py-2 bg-[#121820] hover:bg-[#1C2530] text-[#94A3B8] border border-[#232D3B] text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer"
                >
                  {isEn ? 'Close' : 'Đóng'}
                </button>
                <button
                  type="submit"
                  disabled={creatingTicket}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] disabled:opacity-50 text-[#0A0E14] text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {creatingTicket ? (isEn ? 'Creating...' : 'Đang tạo...') : (isEn ? 'Create Ticket & Export PDF' : 'Tạo phiếu & Xuất PDF')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={isEn ? 'Confirm Device Deletion' : 'Xác nhận xóa thiết bị'}
        message={
          deleteTarget
            ? (isEn
                ? `Are you sure you want to remove "${deleteTarget.name}" from the system?`
                : `Bạn có chắc muốn xóa thiết bị "${deleteTarget.name}" khỏi hệ thống?`)
            : ''
        }
        itemCode={deleteTarget?.id}
        itemName={deleteTarget?.name}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
