'use client';

import React, { useState, useEffect } from 'react';
import { Device } from '@/lib/dataStore';
import { getTechnicians, syncTicketsWithServer, createTicketAsync, TechnicianProfile } from '@/lib/ticketStore';
import {
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Download,
  X,
  RefreshCw,
  Plus,
  Search,
  Edit,
  Trash2,
  Server,
} from 'lucide-react';
import { exportMaintenanceTicketPdf } from '@/lib/pdfExport';
import { useLanguage } from '@/lib/languageContext';
import { toast as appToast } from '@/components/ui/Toast';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError } from '@/components/ui/ResourceState';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';

export default function DeviceHealth() {
  const { t, isEn } = useLanguage();
  const [devices, setDevices] = useState<Device[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianProfile[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'GOOD' | 'ATTENTION'>('ALL');

  // Modals
  const [selectedDeviceForMaintenance, setSelectedDeviceForMaintenance] = useState<Device | null>(null);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [deleteModalConfig, setDeleteModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    itemCode?: string;
    itemName?: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  // Add / Edit Form
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<Device['category']>('Thang máy');
  const [formLocation, setFormLocation] = useState('Tòa BS-07');
  const [formPredictDate, setFormPredictDate] = useState('');
  const [formLastMaintenance, setFormLastMaintenance] = useState('');
  const [formStatus, setFormStatus] = useState<Device['status']>('Hoạt động tốt');

  // Maintenance Ticket Form
  const [selectedTechId, setSelectedTechId] = useState('');
  const [techName, setTechName] = useState('Kỹ thuật viên trực ca');
  const [priority, setPriority] = useState<'Cấp bách' | 'Cao' | 'Bình thường'>('Bình thường');
  const [scheduledDate, setScheduledDate] = useState('');
  const [notes, setNotes] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isCreatingTicket, setIsCreatingTicket] = useState(false);

  useEffect(() => {
    const loadTechs = () => {
      const techs = getTechnicians();
      setTechnicians(techs);
      if (techs.length > 0) {
        setSelectedTechId((prev) => prev || techs[0].id);
        setTechName((prev) =>
          prev && techs.some((item) => prev.includes(item.name))
            ? prev
            : `${techs[0].name} (${techs[0].specialty})`
        );
      }
    };
    loadTechs();
    syncTicketsWithServer().then(loadTechs).catch(() => {});
  }, []);

  const deviceResource = useAsyncResource(async () => {
    const res = await fetch('/api/devices', { credentials: 'include' });
    if (!res.ok) throw new Error(`Không thể tải danh sách thiết bị (HTTP ${res.status})`);
    const json = await res.json();
    const rawList: Device[] = Array.isArray(json?.devices) ? json.devices : [];
    // Lược bỏ các thiết bị IoT cổng Barrier không cần thiết khỏi màn hình quản lý kỹ thuật cơ điện
    const cleanList = rawList.filter((d) => d.category !== 'Barrier');
    setDevices(cleanList);
    return cleanList;
  }, []);

  const statusToScore = (st: Device['status']): number => {
    if (st === 'Hoạt động tốt') return 95;
    if (st === 'Cần kiểm tra') return 72;
    return 50;
  };

  const isNeedsAttention = (d: Device) => d.status !== 'Hoạt động tốt' || d.health_score < 80;

  const handleOpenAddModal = () => {
    setFormName('');
    setFormCategory('Thang máy');
    setFormLocation('Tòa BS-07');
    setFormLastMaintenance(new Date().toISOString().split('T')[0]);
    setFormPredictDate(new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0]);
    setFormStatus('Hoạt động tốt');
    setIsAddModalOpen(true);
  };

  const handleOpenEditModal = (device: Device) => {
    setEditingDevice(device);
    setFormName(device.name);
    setFormCategory(device.category);
    setFormLocation(device.location);
    setFormLastMaintenance(device.last_maintenance || '');
    setFormPredictDate(device.predict_date || '');
    setFormStatus(device.status);
  };

  const handleSaveAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      appToast.warning(t('Vui lòng nhập tên thiết bị.', 'Please enter equipment name.'));
      return;
    }

    const payload: Device = {
      id: `dev-${Date.now().toString().slice(-4)}`,
      name: formName.trim(),
      category: formCategory,
      location: formLocation.trim() || 'Tòa BS-07',
      health_score: statusToScore(formStatus),
      predict_date: formPredictDate || new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
      last_maintenance: formLastMaintenance || new Date().toISOString().split('T')[0],
      status: formStatus,
    };

    try {
      const res = await fetch('/api/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        appToast.error(json?.message || t('Không thể thêm thiết bị.', 'Failed to add equipment.'));
        return;
      }
      setDevices((prev) => [json?.device || payload, ...prev]);
      setIsAddModalOpen(false);
      appToast.success(t('Đã thêm thiết bị mới.', 'Equipment added.'));
    } catch {
      appToast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    }
  };

  const handleSaveEditDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice || !formName.trim()) return;

    const patch = {
      id: editingDevice.id,
      name: formName.trim(),
      category: formCategory,
      location: formLocation.trim(),
      health_score: statusToScore(formStatus),
      predict_date: formPredictDate,
      last_maintenance: formLastMaintenance,
      status: formStatus,
    };

    try {
      const res = await fetch('/api/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        appToast.error(json?.message || t('Không thể lưu thay đổi.', 'Failed to update equipment.'));
        return;
      }
      setDevices((prev) => prev.map((d) => (d.id === editingDevice.id ? { ...d, ...patch } : d)));
      setEditingDevice(null);
      appToast.success(t('Đã cập nhật thiết bị.', 'Equipment updated.'));
    } catch {
      appToast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    }
  };

  const handleDeleteDevice = (device: Device) => {
    setDeleteModalConfig({
      isOpen: true,
      title: t('Xóa Thiết Bị', 'Remove Equipment'),
      message: t(
        `Xác nhận xóa thiết bị "${device.name}" khỏi danh mục quản lý kỹ thuật?`,
        `Remove "${device.name}" from technical equipment list?`
      ),
      itemCode: device.id.toUpperCase(),
      itemName: `${device.name} (${device.location})`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/devices?id=${encodeURIComponent(device.id)}`, {
            method: 'DELETE',
            credentials: 'include',
          });
          if (!res.ok) {
            appToast.error(t('Không thể xóa thiết bị trên máy chủ.', 'Failed to delete equipment.'));
            return;
          }
          setDevices((prev) => prev.filter((d) => d.id !== device.id));
          appToast.info(t('Đã xóa thiết bị.', 'Equipment removed.'));
        } catch {
          appToast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
        }
      },
    });
  };

  const handleOpenMaintenanceModal = (device: Device) => {
    setSelectedDeviceForMaintenance(device);
    setScheduledDate(device.predict_date || new Date().toISOString().split('T')[0]);
    setPriority(device.status === 'Cảnh báo hỏng' ? 'Cấp bách' : 'Bình thường');
    setNotes(
      isEn
        ? `Routine inspection & maintenance for ${device.name} at ${device.location}.`
        : `Kiểm tra định kỳ và bảo dưỡng kỹ thuật cho ${device.name} (${device.location}).`
    );
  };

  const handleExportPdf = async (device: Device) => {
    setIsExportingPdf(true);
    const ok = await exportMaintenanceTicketPdf({
      device,
      assignedTechnician: techName,
      priority,
      scheduledDate: scheduledDate || device.predict_date,
      notes: notes || undefined,
    });
    setIsExportingPdf(false);
    if (ok) appToast.success(t('Đã xuất phiếu bảo trì PDF.', 'Exported maintenance PDF.'));
    else appToast.error(t('Không thể xuất file PDF.', 'Failed to generate PDF.'));
  };

  const handleCreateMaintenanceTicket = async (device: Device) => {
    setIsCreatingTicket(true);
    try {
      await createTicketAsync({
        apt_code: device.location.includes('BS-') ? device.location.split(' ')[0] : 'Khu Kỹ Thuật',
        resident_name: 'SKYLINE Manager',
        resident_phone: '1900 8899',
        content: `[Bảo trì thiết bị] ${device.name} (${device.location}) — ${notes}`,
        ticket_type: 'REPAIR',
        ticket_type_label: t('Bảo Trì Thiết Bị Tòa Nhà', 'Equipment Maintenance'),
        ai_category: device.category === 'Máy bơm' ? 'Nước' : device.category === 'Trạm biến áp' ? 'Điện' : 'Khác',
      });
      appToast.success(t('Đã tạo phiếu bảo trì sang bảng điều phối kỹ thuật.', 'Maintenance ticket sent to dispatch board.'));
      setSelectedDeviceForMaintenance(null);
    } catch {
      appToast.error(t('Không thể tạo phiếu bảo trì.', 'Failed to create maintenance ticket.'));
    } finally {
      setIsCreatingTicket(false);
    }
  };

  const totalCount = devices.length;
  const attentionCount = devices.filter(isNeedsAttention).length;
  const goodCount = totalCount - attentionCount;

  const categories = [
    { key: 'ALL', label: `${t('Tất cả', 'All')} (${totalCount})` },
    { key: 'Thang máy', label: t('Thang máy', 'Elevators') },
    { key: 'Máy bơm', label: t('Máy bơm nước', 'Water Pumps') },
    { key: 'Hệ thống PCCC', label: t('Hệ thống PCCC', 'Fire Safety') },
    { key: 'Trạm biến áp', label: t('Điện & Máy phát', 'Power & Generator') },
    { key: 'Thông gió & Hút khói', label: t('Thông gió', 'Ventilation') },
  ];

  const filteredDevices = devices.filter((d) => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const match =
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false;
    if (statusFilter === 'GOOD' && isNeedsAttention(d)) return false;
    if (statusFilter === 'ATTENTION' && !isNeedsAttention(d)) return false;
    return true;
  });

  return (
    <div className="space-y-5 animate-fadeIn select-none">
      {/* Header gọn gàng */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.22em] text-[#C5A880] font-semibold">
            {t('KỸ THUẬT & BẢO TRÌ • CHUNG CƯ THE TROPICAL', 'ENGINEERING & MAINTENANCE • THE TROPICAL')}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-0.5">
            {t('Quản Lý Thiết Bị Tòa Nhà', 'Building Equipment & Maintenance')}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Thêm Thiết Bị', 'Add Equipment')}</span>
          </button>

          <button
            type="button"
            onClick={deviceResource.retry}
            className="p-2 bg-[#121820] hover:bg-[#1C2533] text-gray-300 hover:text-[#C5A880] border border-[#2D3748] transition-colors cursor-pointer"
            title={t('Làm mới', 'Refresh')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3 Thẻ Lọc Tình Trạng Thực Tế */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`p-4 text-left border transition-colors cursor-pointer ${
            statusFilter === 'ALL' ? 'bg-[#161E29] border-[#C5A880]' : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Tổng Thiết Bị Kỹ Thuật', 'Total Equipment')}</span>
            <Server className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl font-bold text-white mt-1">{totalCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('GOOD')}
          className={`p-4 text-left border transition-colors cursor-pointer ${
            statusFilter === 'GOOD' ? 'bg-emerald-950/30 border-emerald-400' : 'bg-[#121820] border-[#222B35] hover:border-emerald-500/50'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-emerald-400">
            <span>{t('Đang Hoạt Động Tốt', 'Operating Normally')}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-serif text-2xl font-bold text-emerald-400 mt-1">{goodCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('ATTENTION')}
          className={`p-4 text-left border transition-colors cursor-pointer ${
            statusFilter === 'ATTENTION' ? 'bg-amber-950/30 border-amber-400' : 'bg-[#121820] border-[#222B35] hover:border-amber-500/50'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-amber-400">
            <span>{t('Cần Kiểm Tra / Bảo Trì', 'Needs Inspection')}</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-serif text-2xl font-bold text-amber-400 mt-1">{attentionCount}</div>
        </button>
      </div>

      {/* Thanh Lọc Nhóm & Tìm Kiếm */}
      <div className="p-3.5 bg-[#121820] border border-[#222B35] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {categories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setCategoryFilter(cat.key)}
              className={`px-3 py-1.5 border transition-colors cursor-pointer ${
                categoryFilter === cat.key
                  ? 'bg-[#C5A880] text-[#0A0E14] border-[#C5A880] font-bold'
                  : 'bg-[#161D26] border-[#222B35] text-gray-300 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('Tìm tên thiết bị, mã, tòa...', 'Search name, ID, tower...')}
            className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-xs text-white pl-9 pr-3 py-1.5 outline-none"
          />
        </div>
      </div>

      {deviceResource.loading && devices.length === 0 && (
        <ResourceSkeleton label={t('Đang tải danh sách thiết bị...', 'Loading equipment list...')} />
      )}
      {!deviceResource.loading && deviceResource.error && (
        <ResourceError message={deviceResource.error} onRetry={deviceResource.retry} />
      )}

      {/* Bảng Danh Sách Thiết Bị Trực Quan */}
      <div className="bg-[#121820] border border-[#222B35] overflow-x-auto">
        <table className="w-full text-left text-xs text-gray-300">
          <thead className="bg-[#161D26] text-[10px] uppercase tracking-wider text-gray-400 border-b border-[#222B35]">
            <tr>
              <th className="p-3">{t('Mã', 'ID')}</th>
              <th className="p-3">{t('Tên Thiết Bị', 'Equipment Name')}</th>
              <th className="p-3">{t('Hạng Mục', 'Category')}</th>
              <th className="p-3">{t('Vị Trí Lắp Đặt', 'Location')}</th>
              <th className="p-3">{t('Bảo Trì Gần Nhất', 'Last Serviced')}</th>
              <th className="p-3">{t('Lịch Bảo Trì Kế Tiếp', 'Next Due')}</th>
              <th className="p-3">{t('Trạng Thái', 'Status')}</th>
              <th className="p-3 text-right">{t('Thao Tác', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2630]">
            {filteredDevices.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-gray-500">
                  {t('Không có thiết bị nào phù hợp bộ lọc.', 'No matching equipment found.')}
                </td>
              </tr>
            ) : (
              filteredDevices.map((device) => {
                const attention = isNeedsAttention(device);
                return (
                  <tr key={device.id} className="hover:bg-[#161D26]/70 transition-colors">
                    <td className="p-3 font-mono text-gray-400">#{device.id.toUpperCase()}</td>
                    <td className="p-3 font-bold text-white">{device.name}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 bg-[#161B22] border border-[#2D3748] text-[#C5A880] text-[11px]">
                        {device.category}
                      </span>
                    </td>
                    <td className="p-3 text-gray-300">{device.location}</td>
                    <td className="p-3 font-mono text-gray-400">{device.last_maintenance || '---'}</td>
                    <td className="p-3 font-mono text-white">{device.predict_date || '---'}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 text-[10.5px] font-bold border ${
                          device.status === 'Cảnh báo hỏng'
                            ? 'bg-rose-950 text-rose-300 border-rose-500/60'
                            : attention
                            ? 'bg-amber-950 text-amber-300 border-amber-500/60'
                            : 'bg-emerald-950 text-emerald-300 border-emerald-500/60'
                        }`}
                      >
                        {device.status === 'Hoạt động tốt'
                          ? t('Hoạt động tốt', 'Normal')
                          : device.status === 'Cần kiểm tra'
                          ? t('Cần kiểm tra', 'Inspect')
                          : t('Cần sửa chữa', 'Repair Needed')}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenMaintenanceModal(device)}
                          className="px-2.5 py-1 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Wrench className="w-3 h-3" />
                          <span>{t('Lập Bảo Trì', 'Maintain')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(device)}
                          className="p-1.5 text-gray-400 hover:text-white border border-[#222B35] hover:border-[#C5A880] cursor-pointer"
                          title={t('Sửa', 'Edit')}
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDevice(device)}
                          className="p-1.5 text-gray-400 hover:text-rose-400 border border-[#222B35] hover:border-rose-500 cursor-pointer"
                          title={t('Xóa', 'Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL 1: LẬP PHIẾU BẢO TRÌ THIẾT BỊ */}
      {selectedDeviceForMaintenance && (
        <div className="fixed inset-0 bg-[#0A0E14]/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#0E131B] border border-[#C5A880] max-w-lg w-full p-6 space-y-4 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <h3 className="font-serif text-lg font-bold text-white flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#C5A880]" />
                {t('Lập Phiếu Bảo Trì Thiết Bị', 'Create Maintenance Work Order')}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDeviceForMaintenance(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#141B24] border border-[#222B35] text-xs space-y-1">
              <div className="font-bold text-white text-sm">{selectedDeviceForMaintenance.name}</div>
              <div className="text-gray-400">
                {t('Vị trí:', 'Location:')} {selectedDeviceForMaintenance.location} • #{selectedDeviceForMaintenance.id.toUpperCase()}
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-300 mb-1">{t('Kỹ thuật viên phụ trách:', 'Assigned Technician:')}</label>
                {technicians.length > 0 ? (
                  <select
                    value={selectedTechId}
                    onChange={(e) => {
                      setSelectedTechId(e.target.value);
                      const found = technicians.find((item) => item.id === e.target.value);
                      if (found) setTechName(`${found.name} (${found.specialty})`);
                    }}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                  >
                    {technicians.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} • {item.specialty} ({item.phone})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={techName}
                    onChange={(e) => setTechName(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 mb-1">{t('Mức độ ưu tiên:', 'Priority:')}</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Bình thường">{t('Định kỳ', 'Routine')}</option>
                    <option value="Cao">{t('Ưu tiên cao', 'High')}</option>
                    <option value="Cấp bách">{t('Khẩn cấp', 'Urgent')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-300 mb-1">{t('Ngày thực hiện:', 'Scheduled Date:')}</label>
                  <input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white font-mono outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-300 mb-1">{t('Nội dung công việc bảo trì:', 'Work Description:')}</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222B35]">
              <button
                type="button"
                onClick={() => handleExportPdf(selectedDeviceForMaintenance)}
                disabled={isExportingPdf}
                className="px-3 py-2 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#C5A880]" />
                <span>{isExportingPdf ? t('Đang xuất...', 'Exporting...') : t('In Phiếu PDF', 'Print PDF')}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDeviceForMaintenance(null)}
                  className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-300 text-xs cursor-pointer"
                >
                  {t('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={isCreatingTicket}
                  onClick={() => handleCreateMaintenanceTicket(selectedDeviceForMaintenance)}
                  className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreatingTicket ? t('Đang gửi...', 'Creating...') : t('Giao Việc Cho KTV', 'Assign Work Order')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: THÊM / SỬA THIẾT BỊ (CHỈ CÁC TRƯỜNG THỰC TẾ) */}
      {(isAddModalOpen || editingDevice) && (
        <div className="fixed inset-0 bg-[#0A0E14]/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={editingDevice ? handleSaveEditDevice : handleSaveAddDevice}
            className="bg-[#0E131B] border border-[#C5A880] max-w-md w-full p-6 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <h3 className="font-serif text-lg font-bold text-white">
                {editingDevice ? t('Cập Nhật Thiết Bị', 'Edit Equipment') : t('Thêm Thiết Bị Mới', 'Add Equipment')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingDevice(null);
                }}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-300 mb-1">
                  {t('Tên thiết bị:', 'Equipment Name:')} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={t('VD: Thang máy khách P01 - Tòa BS-07', 'e.g. Passenger Elevator P01 - BS-07')}
                  className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 mb-1">{t('Hạng mục:', 'Category:')}</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as Device['category'])}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Thang máy">{t('Thang máy', 'Elevator')}</option>
                    <option value="Máy bơm">{t('Máy bơm nước', 'Water Pump')}</option>
                    <option value="Hệ thống PCCC">{t('Hệ thống PCCC', 'Fire Safety')}</option>
                    <option value="Trạm biến áp">{t('Điện & Máy phát', 'Power & Generator')}</option>
                    <option value="Thông gió & Hút khói">{t('Thông gió', 'Ventilation')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 mb-1">{t('Tình trạng hiện tại:', 'Current Status:')}</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as Device['status'])}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Hoạt động tốt">{t('Hoạt động tốt', 'Operating Normally')}</option>
                    <option value="Cần kiểm tra">{t('Cần kiểm tra', 'Needs Inspection')}</option>
                    <option value="Cảnh báo hỏng">{t('Cần sửa chữa', 'Repair Needed')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-gray-300 mb-1">{t('Vị trí lắp đặt:', 'Location:')}</label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder={t('VD: Phòng máy Tòa BS-07 / Hầm B2', 'e.g. Tower BS-07 / Basement B2')}
                  className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white outline-none focus:border-[#C5A880]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 mb-1">{t('Bảo trì gần nhất:', 'Last Serviced:')}</label>
                  <input
                    type="date"
                    value={formLastMaintenance}
                    onChange={(e) => setFormLastMaintenance(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white font-mono outline-none focus:border-[#C5A880]"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 mb-1">{t('Lịch bảo trì kế tiếp:', 'Next Maintenance:')}</label>
                  <input
                    type="date"
                    value={formPredictDate}
                    onChange={(e) => setFormPredictDate(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white font-mono outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#222B35]">
              <button
                type="button"
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingDevice(null);
                }}
                className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-300 text-xs cursor-pointer"
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold cursor-pointer"
              >
                {t('Lưu Thiết Bị', 'Save Equipment')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={deleteModalConfig.isOpen}
        onClose={() => setDeleteModalConfig((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={deleteModalConfig.onConfirm}
        title={deleteModalConfig.title}
        message={deleteModalConfig.message}
        itemCode={deleteModalConfig.itemCode}
        itemName={deleteModalConfig.itemName}
      />
    </div>
  );
}
