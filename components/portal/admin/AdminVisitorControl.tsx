'use client';

import React, { useState, useEffect } from 'react';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError } from '@/components/ui/ResourceState';
import { toast } from '@/components/ui/Toast';
import QRCode from 'qrcode';
import {
  Search,
  RefreshCw,
  LogIn,
  LogOut,
  ShieldCheck,
  Users,
  Plus,
  Trash2,
  Clock,
  X,
  CheckCircle2,
} from 'lucide-react';
import {
  buildVisitorPassQrUrl,
  type GeneratedVisitorPass,
  type GateAuditLog,
} from '@/lib/visitorStore';
import { getApartmentUnits, syncApartmentsFromApi, type ApartmentUnit } from '@/lib/apartmentStore';
import { cleanPhoneNumber, isValidPhoneNumber, getPhoneValidationError } from '@/lib/validationUtils';
import { useLanguage } from '@/lib/languageContext';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';

export type VisitorTab = 'LIST' | 'AUDIT_LOGS';

export default function AdminVisitorControl() {
  const { t, isEn } = useLanguage();
  const [activeTab, setActiveTab] = useState<VisitorTab>('LIST');
  const [passesList, setPassesList] = useState<GeneratedVisitorPass[]>([]);
  const [auditLogs, setAuditLogs] = useState<GateAuditLog[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [tableSearch, setTableSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // Modals
  const [isQuickPassModalOpen, setIsQuickPassModalOpen] = useState(false);
  const [selectedPassForDetail, setSelectedPassForDetail] = useState<GeneratedVisitorPass | null>(null);
  const [detailQrDataUrl, setDetailQrDataUrl] = useState<string>('');
  const [deleteModalConfig, setDeleteModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    itemCode?: string;
    itemName?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Quick Pass Form
  const [newPassApt, setNewPassApt] = useState('CH-06');
  const [newPassVisitorName, setNewPassVisitorName] = useState('');
  const [newPassVisitorPhone, setNewPassVisitorPhone] = useState('');
  const [newPassPlate, setNewPassPlate] = useState('');
  const [newPassHours, setNewPassHours] = useState('4');
  const [newPassNote, setNewPassNote] = useState('');
  const [createdQuickPass, setCreatedQuickPass] = useState<GeneratedVisitorPass | null>(null);

  const [apartments, setApartments] = useState<ApartmentUnit[]>(() => {
    try {
      return getApartmentUnits('');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    syncApartmentsFromApi('')
      .then((units) => {
        if (units.length > 0) {
          setApartments(units);
          setNewPassApt((prev) => (units.some((u) => u.code === prev) ? prev : units[0].code));
        }
      })
      .catch(() => {});
  }, []);

  const visitorResource = useAsyncResource<{ passes: GeneratedVisitorPass[]; gateLogs: GateAuditLog[] }>(async () => {
    const res = await fetch('/api/visitor', { credentials: 'include' });
    if (!res.ok) throw new Error(`Không thể tải danh sách khách mời (HTTP ${res.status})`);
    const json = await res.json();
    return {
      passes: Array.isArray(json?.passes) ? json.passes : [],
      gateLogs: Array.isArray(json?.gateLogs) ? json.gateLogs : [],
    };
  }, []);

  useEffect(() => {
    if (visitorResource.data) {
      setPassesList(visitorResource.data.passes);
      setAuditLogs(visitorResource.data.gateLogs);
    }
  }, [visitorResource.data]);

  const refreshData = () => visitorResource.retry();

  const handleCheckIn = async (passId: string) => {
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CHECK_IN',
          passId,
          checkpoint: 'Quầy Lễ Tân Sảnh Chính',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        toast.error(json?.message || t('Không thể xác nhận khách vào.', 'Cannot check in visitor.'));
        return;
      }
      const updated: GeneratedVisitorPass = json.pass;
      toast.success(
        isEn
          ? `Checked in ${updated.visitorName} (Unit ${updated.apartmentCode})`
          : `Đã xác nhận khách ${updated.visitorName} vào Căn ${updated.apartmentCode}`
      );
      if (selectedPassForDetail?.id === passId) setSelectedPassForDetail(updated);
      refreshData();
    } catch {
      toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    }
  };

  const handleCheckOut = async (passId: string) => {
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CHECK_OUT',
          passId,
          checkpoint: 'Quầy Lễ Tân Sảnh Chính',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        toast.error(json?.message || t('Không thể xác nhận khách ra về.', 'Cannot check out visitor.'));
        return;
      }
      const updated: GeneratedVisitorPass = json.pass;
      toast.info(
        isEn
          ? `Checked out ${updated.visitorName}`
          : `Đã ghi nhận khách ${updated.visitorName} ra về`
      );
      if (selectedPassForDetail?.id === passId) setSelectedPassForDetail(updated);
      refreshData();
    } catch {
      toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    }
  };

  const handleDeletePass = (pass: GeneratedVisitorPass) => {
    setDeleteModalConfig({
      isOpen: true,
      title: t('Hủy Lượt Mời Khách', 'Cancel Visitor Pass'),
      message: t(
        `Xác nhận hủy thẻ mời khách "${pass.visitorName}" của Căn ${pass.apartmentCode}?`,
        `Cancel visitor pass for "${pass.visitorName}" (Unit ${pass.apartmentCode})?`
      ),
      itemCode: pass.pinCode,
      itemName: `${pass.visitorName} (Căn ${pass.apartmentCode})`,
      onConfirm: async () => {
        try {
          const res = await fetch('/api/visitor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ action: 'DELETE', passId: pass.id }),
          });
          if (!res.ok) {
            toast.error(t('Không thể xóa thẻ khách.', 'Failed to delete visitor pass.'));
            return;
          }
          toast.info(t('Đã xóa thẻ mời khách.', 'Visitor pass deleted.'));
          if (selectedPassForDetail?.id === pass.id) setSelectedPassForDetail(null);
          refreshData();
        } catch {
          toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
        }
      },
    });
  };

  const handlePurgeExpired = () => {
    setDeleteModalConfig({
      isOpen: true,
      title: t('Dọn Thẻ Khách Đã Quá Hạn', 'Purge Expired Passes'),
      message: t('Xóa toàn bộ các thẻ khách đã hết hạn khỏi danh sách?', 'Delete all expired visitor passes?'),
      itemCode: 'EXPIRED',
      itemName: t('Các thẻ đã quá hạn', 'Expired passes'),
      onConfirm: async () => {
        try {
          const res = await fetch('/api/visitor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ action: 'PURGE_EXPIRED' }),
          });
          if (res.ok) {
            toast.info(t('Đã dọn các thẻ khách quá hạn.', 'Purged expired visitor passes.'));
            refreshData();
          }
        } catch {
          toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
        }
      },
    });
  };

  const openPassDetail = async (pass: GeneratedVisitorPass) => {
    setSelectedPassForDetail(pass);
    setDetailQrDataUrl('');
    try {
      const raw = (pass.qrData || '').trim();
      const qrTarget = /^https?:\/\//i.test(raw) ? raw : buildVisitorPassQrUrl(pass.id, pass.pinCode);
      const url = await QRCode.toDataURL(qrTarget, {
        width: 220,
        margin: 2,
        color: { dark: '#0A0E14', light: '#FFFFFF' },
      });
      setDetailQrDataUrl(url);
    } catch {
      setDetailQrDataUrl('');
    }
  };

  const resetQuickPassForm = () => {
    setNewPassVisitorName('');
    setNewPassVisitorPhone('');
    setNewPassPlate('');
    setNewPassHours('4');
    setNewPassNote('');
    setCreatedQuickPass(null);
    setIsQuickPassModalOpen(false);
  };

  const handleCreateQuickPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassVisitorName.trim()) {
      toast.warning(t('Vui lòng nhập họ tên khách.', 'Please enter visitor name.'));
      return;
    }
    if (newPassVisitorPhone.trim() && !isValidPhoneNumber(newPassVisitorPhone)) {
      toast.warning(getPhoneValidationError(newPassVisitorPhone, isEn) || t('Số điện thoại không hợp lệ.', 'Invalid phone number.'));
      return;
    }

    const selectedUnit = apartments.find((u) => u.code === newPassApt);
    const hostName = selectedUnit?.owner?.name || `Chủ hộ Căn ${newPassApt}`;
    const hostPhone = selectedUnit?.owner?.phone || '';

    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CREATE',
          apartmentCode: newPassApt,
          hostName,
          hostPhone,
          visitorName: newPassVisitorName.trim(),
          phoneNumber: newPassVisitorPhone.trim(),
          licensePlate: newPassPlate.trim().toUpperCase(),
          validHours: parseInt(newPassHours, 10) || 4,
          note: newPassNote.trim() || 'Đăng ký trực tiếp tại quầy lễ tân',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        toast.error(json?.message || t('Không thể tạo thẻ khách.', 'Failed to create visitor pass.'));
        return;
      }
      setCreatedQuickPass(json.pass);
      refreshData();
      toast.success(`${t('Đã đăng ký khách! Mã PIN:', 'Visitor registered! PIN:')} ${json.pass.pinCode}`);
    } catch {
      toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    }
  };

  const totalPasses = passesList.length;
  const inBuildingCount = passesList.filter((p) => p.status === 'CHECKED_IN').length;
  const pendingCount = passesList.filter((p) => p.status === 'ACTIVE').length;
  const completedCount = passesList.filter((p) => p.status === 'COMPLETED').length;
  const expiredCount = passesList.filter((p) => p.status === 'EXPIRED').length;

  const filteredPasses = passesList.filter((p) => {
    if (filterStatus !== 'ALL' && p.status !== filterStatus) return false;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase().trim();
      return (
        p.visitorName.toLowerCase().includes(q) ||
        p.apartmentCode.toLowerCase().includes(q) ||
        p.hostName.toLowerCase().includes(q) ||
        (p.licensePlate || '').toLowerCase().includes(q) ||
        (p.phoneNumber || '').toLowerCase().includes(q) ||
        p.pinCode.includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredLogs = auditLogs.filter((log) => {
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase().trim();
    return (
      (log.visitorName || '').toLowerCase().includes(q) ||
      (log.apartmentCode || '').toLowerCase().includes(q) ||
      (log.hostName || '').toLowerCase().includes(q) ||
      (log.note || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5 animate-fadeIn select-none">
      {/* Header gọn gàng */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.22em] text-[#C5A880] font-semibold">
            {t('LỄ TÂN & AN NINH SẢNH • CHUNG CƯ THE TROPICAL', 'RECEPTION & LOBBY • THE TROPICAL')}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-0.5">
            {t('Kiểm Soát Khách Mời Cư Dân', 'Visitor Management')}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCreatedQuickPass(null);
              setIsQuickPassModalOpen(true);
            }}
            className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Đăng Ký Khách Tại Quầy', 'Register Walk-in Guest')}</span>
          </button>

          <button
            type="button"
            onClick={refreshData}
            className="p-2 bg-[#121820] hover:bg-[#1C2533] text-gray-300 hover:text-[#C5A880] border border-[#2D3748] transition-colors cursor-pointer"
            title={t('Làm mới', 'Refresh')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Thẻ Lọc Nhanh */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          {
            id: 'ALL',
            label: t('Tất Cả Lượt Mời', 'All Passes'),
            count: totalPasses,
            color: 'text-white',
            activeBorder: 'border-[#C5A880] bg-[#161E29]',
          },
          {
            id: 'ACTIVE',
            label: t('Chờ Khách Đến', 'Expected'),
            count: pendingCount,
            color: 'text-amber-300',
            activeBorder: 'border-amber-400 bg-amber-950/30',
          },
          {
            id: 'CHECKED_IN',
            label: t('Đang Ở Trong Tòa Nhà', 'Inside Building'),
            count: inBuildingCount,
            color: 'text-emerald-300',
            activeBorder: 'border-emerald-400 bg-emerald-950/30',
          },
          {
            id: 'COMPLETED',
            label: t('Đã Ra Về', 'Departed'),
            count: completedCount,
            color: 'text-gray-300',
            activeBorder: 'border-gray-400 bg-[#1A222E]',
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => {
              setFilterStatus(card.id);
              setActiveTab('LIST');
            }}
            className={`p-3.5 text-left border transition-all cursor-pointer ${
              filterStatus === card.id && activeTab === 'LIST'
                ? card.activeBorder
                : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
            }`}
          >
            <div className="text-xs text-gray-400">{card.label}</div>
            <div className={`text-2xl font-bold font-mono mt-1 ${card.color}`}>{card.count}</div>
          </button>
        ))}
      </div>

      {/* Thanh Tab gọn: Danh sách vs Lịch sử */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222B35]">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('LIST')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'LIST'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            {t('Danh Sách Khách Mời', 'Visitor List')} ({filteredPasses.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('AUDIT_LOGS')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'AUDIT_LOGS'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            {t('Lịch Sử Ra Vào', 'Entry/Exit Logs')} ({auditLogs.length})
          </button>
        </div>

        {activeTab === 'LIST' && expiredCount > 0 && (
          <button
            type="button"
            onClick={handlePurgeExpired}
            className="text-[11px] text-rose-300 hover:text-rose-200 underline pb-1 cursor-pointer"
          >
            {t(`Xóa ${expiredCount} thẻ đã hết hạn`, `Purge ${expiredCount} expired`)}
          </button>
        )}
      </div>

      {visitorResource.loading && passesList.length === 0 && (
        <ResourceSkeleton label={t('Đang tải danh sách khách mời...', 'Loading visitor list...')} />
      )}
      {!visitorResource.loading && visitorResource.error && (
        <ResourceError message={visitorResource.error} onRetry={visitorResource.retry} />
      )}

      {/* TAB 1: BẢNG DANH SÁCH KHÁCH MỜI */}
      {activeTab === 'LIST' && (
        <div className="bg-[#121820] border border-[#222B35] p-4 space-y-3">
          {/* Thanh tìm kiếm PIN / Tên / Căn hộ */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'ALL', label: `${t('Tất cả', 'All')} (${totalPasses})` },
                { id: 'ACTIVE', label: `${t('Chờ đến', 'Expected')} (${pendingCount})` },
                { id: 'CHECKED_IN', label: `${t('Đang ở trong', 'Inside')} (${inBuildingCount})` },
                { id: 'COMPLETED', label: `${t('Đã về', 'Departed')} (${completedCount})` },
                { id: 'EXPIRED', label: `${t('Quá hạn', 'Expired')} (${expiredCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterStatus(f.id)}
                  className={`px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                    filterStatus === f.id
                      ? 'bg-[#C5A880] text-[#0A0E14] font-bold'
                      : 'bg-[#161D26] text-gray-400 hover:text-white border border-[#222B35]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-[#C5A880] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder={t('Nhập mã PIN 6 số, tên khách, căn hộ, biển số...', 'Search 6-digit PIN, guest name, unit, plate...')}
                className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] pl-9 pr-8 py-1.5 text-xs text-white placeholder-gray-500 outline-none"
              />
              {tableSearch && (
                <button
                  type="button"
                  onClick={() => setTableSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-[#161D26] text-gray-400 uppercase text-[10px] tracking-wider border-y border-[#222B35]">
                <tr>
                  <th className="py-3 px-3">{t('Mã PIN', 'PIN Code')}</th>
                  <th className="py-3 px-3">{t('Khách Mời', 'Visitor')}</th>
                  <th className="py-3 px-3">{t('Căn Hộ & Chủ Hộ', 'Apartment & Host')}</th>
                  <th className="py-3 px-3">{t('Thời Gian', 'Time')}</th>
                  <th className="py-3 px-3">{t('Trạng Thái', 'Status')}</th>
                  <th className="py-3 px-3 text-right">{t('Thao Tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222B35]">
                {filteredPasses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-gray-400">
                      <Users className="w-7 h-7 text-gray-600 mx-auto mb-1.5" />
                      <div>{t('Không có khách mời nào trong danh sách này.', 'No visitor passes found.')}</div>
                    </td>
                  </tr>
                ) : (
                  filteredPasses.map((pass) => (
                    <tr key={pass.id} className="hover:bg-[#161D26]/70 transition-colors">
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 bg-[#0E131B] border border-[#C5A880]/50 text-[#C5A880] font-mono font-bold tracking-widest inline-flex items-center whitespace-nowrap">
                          {pass.pinCode}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-bold text-white">{pass.visitorName}</div>
                        <div className="text-[11px] text-gray-400">
                          {pass.phoneNumber || t('Không SĐT', 'No phone')}
                          {pass.licensePlate ? ` • ${pass.licensePlate}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-[#C5A880]">
                          {t('Căn', 'Unit')} {pass.apartmentCode}
                        </div>
                        <div className="text-[11px] text-gray-400">{pass.hostName}</div>
                      </td>

                      <td className="py-3 px-3 text-[11px]">
                        {pass.status === 'CHECKED_IN' && pass.checkedInAt ? (
                          <span className="text-emerald-300">
                            {t('Vào lúc', 'In at')}{' '}
                            {new Date(pass.checkedInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        ) : pass.status === 'COMPLETED' && pass.checkedOutAt ? (
                          <span className="text-gray-400">
                            {t('Về lúc', 'Out at')}{' '}
                            {new Date(pass.checkedOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        ) : (
                          <span>
                            {t('Hạn đến', 'Until')}{' '}
                            {new Date(pass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}{' '}
                            ({new Date(pass.validUntil).toLocaleDateString('vi-VN')})
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        {pass.status === 'CHECKED_IN' ? (
                          <span className="px-2 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-500/60 text-[10.5px] font-bold inline-flex items-center whitespace-nowrap">
                            {t('Đang ở trong', 'Inside')}
                          </span>
                        ) : pass.status === 'ACTIVE' ? (
                          <span className="px-2 py-0.5 bg-amber-950 text-amber-300 border border-amber-500/60 text-[10.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3 h-3" /> {t('Chờ đến', 'Expected')}
                          </span>
                        ) : pass.status === 'COMPLETED' ? (
                          <span className="px-2 py-0.5 bg-gray-800 text-gray-300 border border-gray-600 text-[10.5px] inline-flex items-center whitespace-nowrap">
                            {t('Đã ra về', 'Departed')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-600 text-[10.5px] inline-flex items-center whitespace-nowrap">
                            {t('Quá hạn', 'Expired')}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {pass.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => handleCheckIn(pass.id)}
                              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <LogIn className="w-3.5 h-3.5" /> {t('Xác Nhận Vào', 'Check In')}
                            </button>
                          )}

                          {pass.status === 'CHECKED_IN' && (
                            <button
                              type="button"
                              onClick={() => handleCheckOut(pass.id)}
                              className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" /> {t('Khách Ra Về', 'Check Out')}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openPassDetail(pass)}
                            className="px-2.5 py-1 bg-[#161B22] hover:bg-[#1E2633] text-gray-300 hover:text-white border border-[#2D3748] text-[11px] cursor-pointer"
                          >
                            {t('Chi tiết', 'Details')}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeletePass(pass)}
                            className="p-1 text-gray-500 hover:text-rose-400 cursor-pointer"
                            title={t('Xóa', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: LỊCH SỬ RA VÀO */}
      {activeTab === 'AUDIT_LOGS' && (
        <div className="bg-[#121820] border border-[#222B35] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222B35] pb-3">
            <div className="font-serif text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#C5A880]" />
              {t('Nhật Ký Khách Ra Vào Sảnh', 'Visitor Entry & Exit Logs')}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder={t('Tìm tên khách, căn hộ...', 'Search visitor, unit...')}
                className="w-full bg-[#161B22] border border-[#2D3748] pl-9 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none focus:border-[#C5A880]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-[#161D26] text-gray-400 uppercase text-[10px] border-y border-[#222B35]">
                <tr>
                  <th className="py-2.5 px-3">{t('Thời Gian', 'Time')}</th>
                  <th className="py-2.5 px-3">{t('Căn Hộ', 'Apartment')}</th>
                  <th className="py-2.5 px-3">{t('Khách Mời', 'Visitor')}</th>
                  <th className="py-2.5 px-3">{t('Trạng Thái', 'Action')}</th>
                  <th className="py-2.5 px-3">{t('Ghi Chú', 'Notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222B35]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-gray-500">
                      {t('Chưa có lịch sử ra vào.', 'No logs recorded yet.')}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-[#161B22]/60">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-gray-400 whitespace-nowrap">{log.timestamp}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#C5A880]">
                        {t('Căn', 'Unit')} {log.apartmentCode}
                      </td>
                      <td className="py-2.5 px-3 text-white font-medium">{log.visitorName || '---'}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold border ${
                            log.action === 'CHECK_IN'
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-600/60'
                              : log.action === 'CHECK_OUT'
                              ? 'bg-amber-950 text-amber-300 border-amber-600/60'
                              : 'bg-sky-950 text-sky-300 border-sky-600/60'
                          } inline-flex items-center whitespace-nowrap`}
                        >
                          {log.action === 'CHECK_IN'
                            ? t('KHÁCH VÀO', 'CHECK IN')
                            : log.action === 'CHECK_OUT'
                            ? t('KHÁCH VỀ', 'CHECK OUT')
                            : t('TRA CỨU', 'VERIFIED')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-gray-400 truncate max-w-xs">{log.note}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: ĐĂNG KÝ KHÁCH TẠI QUẦY */}
      {isQuickPassModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0E131B] border border-[#C5A880] text-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <h3 className="font-serif text-lg font-bold text-white">
                {t('Đăng Ký Khách Thăm Tại Quầy', 'Register Walk-in Visitor')}
              </h3>
              <button type="button" onClick={resetQuickPassForm} className="text-gray-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!createdQuickPass ? (
              <form onSubmit={handleCreateQuickPass} className="space-y-3.5 text-xs">
                <div>
                  <label className="text-gray-300 font-medium block mb-1">{t('Căn Hộ Khách Đến Thăm:', 'Destination Unit:')}</label>
                  <select
                    value={newPassApt}
                    onChange={(e) => setNewPassApt(e.target.value)}
                    className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-[#C5A880] font-bold p-2.5 outline-none font-mono"
                  >
                    {apartments.length > 0 ? (
                      apartments.map((u) => (
                        <option key={u.code} value={u.code}>
                          {t('Căn', 'Unit')} {u.code} — {u.towerName} ({t('Tầng', 'Fl')} {u.floor})
                          {u.owner?.name ? ` • ${u.owner.name}` : ''}
                        </option>
                      ))
                    ) : (
                      <option value="CH-06">{t('Căn', 'Unit')} CH-06 — The Tropical BS-07</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="text-gray-300 font-medium block mb-1">
                    {t('Họ Tên Khách:', 'Visitor Name:')} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newPassVisitorName}
                    onChange={(e) => setNewPassVisitorName(e.target.value)}
                    placeholder={t('VD: Nguyễn Văn An', 'e.g. Nguyen Van An')}
                    className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-white p-2.5 outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Số Điện Thoại:', 'Phone:')}</label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={newPassVisitorPhone}
                      onChange={(e) => setNewPassVisitorPhone(cleanPhoneNumber(e.target.value))}
                      placeholder="0912345678"
                      className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-white p-2.5 outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Biển Số Xe (nếu có):', 'License Plate:')}</label>
                    <input
                      type="text"
                      value={newPassPlate}
                      onChange={(e) => setNewPassPlate(e.target.value)}
                      placeholder="51G-123.45"
                      className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-[#C5A880] font-mono uppercase p-2.5 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Thời Hạn Lưu Trú:', 'Duration:')}</label>
                    <select
                      value={newPassHours}
                      onChange={(e) => setNewPassHours(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#2D3748] text-white p-2.5 outline-none"
                    >
                      <option value="2">2 {t('giờ', 'hours')}</option>
                      <option value="4">4 {t('giờ', 'hours')}</option>
                      <option value="8">8 {t('giờ', 'hours')}</option>
                      <option value="24">24 {t('giờ', 'hours')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Ghi Chú:', 'Note:')}</label>
                    <input
                      type="text"
                      value={newPassNote}
                      onChange={(e) => setNewPassNote(e.target.value)}
                      placeholder={t('Thăm người thân...', 'Visiting host...')}
                      className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-white p-2.5 outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[#222B35]">
                  <button
                    type="button"
                    onClick={resetQuickPassForm}
                    className="px-4 py-2 bg-[#161B22] text-gray-300 border border-[#2D3748] cursor-pointer"
                  >
                    {t('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] font-bold cursor-pointer"
                  >
                    {t('Cấp Mã Khách', 'Issue Pass')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 text-center">
                <div className="p-3 bg-emerald-950/70 border border-emerald-500 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('Đã đăng ký khách thành công!', 'Visitor pass created!')}</span>
                </div>

                <div className="p-4 bg-[#141B24] border border-[#222B35] space-y-2">
                  <div className="text-xs text-gray-400">{t('MÃ PIN CẤP CHO KHÁCH:', 'VISITOR PIN CODE:')}</div>
                  <div className="text-2xl font-mono font-bold text-[#C5A880] tracking-widest">
                    {createdQuickPass.pinCode}
                  </div>
                  <div className="text-xs text-gray-300">
                    {createdQuickPass.visitorName} • {t('Căn', 'Unit')} {createdQuickPass.apartmentCode}
                  </div>
                </div>

                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleCheckIn(createdQuickPass.id);
                      resetQuickPassForm();
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" /> {t('Xác Nhận Khách Vào Luôn', 'Check In Now')}
                  </button>
                  <button
                    type="button"
                    onClick={resetQuickPassForm}
                    className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-200 text-xs font-semibold cursor-pointer"
                  >
                    {t('Đóng', 'Close')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: CHI TIẾT THẺ KHÁCH */}
      {selectedPassForDetail && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0E131B] border border-[#C5A880] text-white p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <h3 className="font-serif text-base font-bold text-white">
                {t('Thông Tin Thẻ Khách Mời', 'Visitor Pass Details')}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPassForDetail(null)}
                className="text-gray-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 bg-[#141B24] border border-[#222B35] text-center space-y-2">
              {detailQrDataUrl && (
                <img
                  src={detailQrDataUrl}
                  alt="Visitor QR"
                  className="w-36 h-36 mx-auto border-4 border-white"
                />
              )}
              <div className="text-[10px] text-gray-400 uppercase font-mono">{t('Mã PIN đối chiếu', 'PIN Code')}</div>
              <div className="text-2xl font-mono font-bold text-[#C5A880] tracking-widest">
                {selectedPassForDetail.pinCode}
              </div>
            </div>

            <div className="space-y-1.5 text-xs bg-[#121820] border border-[#222B35] p-3">
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Khách mời:', 'Visitor:')}</span>
                <strong className="text-white">{selectedPassForDetail.visitorName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Căn hộ:', 'Apartment:')}</span>
                <strong className="text-[#C5A880] font-mono">
                  {t('Căn', 'Unit')} {selectedPassForDetail.apartmentCode}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Chủ hộ:', 'Host:')}</span>
                <span className="text-gray-200">{selectedPassForDetail.hostName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Số ĐT / Xe:', 'Phone / Plate:')}</span>
                <span className="font-mono text-gray-300">
                  {selectedPassForDetail.phoneNumber || '---'}
                  {selectedPassForDetail.licensePlate ? ` • ${selectedPassForDetail.licensePlate}` : ''}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              {selectedPassForDetail.status === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => handleCheckIn(selectedPassForDetail.id)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  {t('Xác Nhận Vào', 'Check In')}
                </button>
              )}
              {selectedPassForDetail.status === 'CHECKED_IN' && (
                <button
                  type="button"
                  onClick={() => handleCheckOut(selectedPassForDetail.id)}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
                >
                  {t('Khách Ra Về', 'Check Out')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPassForDetail(null)}
                className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-300 text-xs cursor-pointer"
              >
                {t('Đóng', 'Close')}
              </button>
            </div>
          </div>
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
