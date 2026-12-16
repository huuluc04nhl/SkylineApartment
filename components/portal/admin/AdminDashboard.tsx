'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Receipt,
  Building,
  Wrench,
  Users,
  Clock,
  ArrowRight,
  CheckCircle2,
  UserCheck,
  Car,
} from 'lucide-react';
import { getApartmentUnits } from '@/lib/apartmentStore';
import type { GeneratedVisitorPass } from '@/lib/visitorStore';
import { getBills } from '@/lib/billingStore';
import { useLanguage } from '@/lib/languageContext';
import AiAutomationLogsPanel from './AiAutomationLogsPanel';

interface AdminDashboardProps {
  onNavigate?: (moduleId: string) => void;
}

export default function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const { t, isEn } = useLanguage();
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTimeStr(
        now.toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour12: false }) +
          ' • ' +
          now.toLocaleDateString(isEn ? 'en-US' : 'vi-VN')
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isEn]);

  const [apartments, setApartments] = useState<any[]>(() => {
    try {
      return getApartmentUnits('');
    } catch {
      return [];
    }
  });
  const [bills, setBills] = useState<any[]>(() => {
    try {
      return getBills();
    } catch {
      return [];
    }
  });
  const [visitorPasses, setVisitorPasses] = useState<GeneratedVisitorPass[]>([]);
  const [parkingSlots, setParkingSlots] = useState<any[]>([]);
  const [ticketsList, setTicketsList] = useState<any[]>([]);
  const [ekycList, setEkycList] = useState<any[]>([]);

  useEffect(() => {
    let active = true;

    fetch('/api/apartments', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.apartments) && j.apartments.length > 0) setApartments(j.apartments);
      })
      .catch(() => {});

    fetch('/api/billing', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.bills)) setBills(j.bills);
      })
      .catch(() => {});

    fetch('/api/visitor', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.passes)) setVisitorPasses(j.passes);
      })
      .catch(() => {});

    fetch('/api/parking', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.slots)) setParkingSlots(j.slots);
      })
      .catch(() => {});

    fetch('/api/tickets', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.tickets)) setTicketsList(j.tickets);
      })
      .catch(() => {});

    fetch('/api/ekyc', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && Array.isArray(j?.requests)) setEkycList(j.requests);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const goTo = (moduleId: string) => {
    if (onNavigate) {
      onNavigate(moduleId);
      return;
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', moduleId);
      window.location.href = url.pathname + url.search;
    }
  };

  // 1. Căn hộ
  const totalUnits = apartments.length;
  const occupiedUnits = useMemo(() => apartments.filter((u) => u.status === 'OCCUPIED').length, [apartments]);
  const vacantUnits = useMemo(() => apartments.filter((u) => u.status === 'VACANT').length, [apartments]);
  const occupiedPct = totalUnits > 0 ? ((occupiedUnits / totalUnits) * 100).toFixed(1) : '0';

  // 2. Hóa đơn
  const activeBills = useMemo(() => bills.filter((b) => b.status !== 'Draft'), [bills]);
  const paidBillsCount = useMemo(() => activeBills.filter((b) => b.status === 'Paid').length, [activeBills]);
  const unpaidBillsCount = useMemo(
    () => activeBills.filter((b) => b.status === 'Unpaid' || b.status === 'Overdue' || b.status === 'Partial').length,
    [activeBills]
  );
  const pendingVerifyBills = useMemo(
    () => activeBills.filter((b) => b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid'),
    [activeBills]
  );
  const totalPaidRevenue = useMemo(
    () => activeBills.filter((b) => b.status === 'Paid').reduce((s, b) => s + (b.total_amount || 0), 0),
    [activeBills]
  );

  // 3. Yêu cầu cư dân & e-KYC
  const openTicketsCount = useMemo(() => ticketsList.filter((tk) => tk.status === 'Open').length, [ticketsList]);
  const activeTicketsCount = useMemo(
    () => ticketsList.filter((tk) => tk.status === 'Assigned' || tk.status === 'In_Progress').length,
    [ticketsList]
  );
  const pendingEkycCount = useMemo(
    () => ekycList.filter((r) => r.status === 'PENDING' || r.status === 'PENDING_OWNER').length,
    [ekycList]
  );

  // 4. Khách & Xe
  const activeVisitors = useMemo(
    () => visitorPasses.filter((p) => p.status === 'CHECKED_IN' || p.status === 'ACTIVE'),
    [visitorPasses]
  );
  const totalVehicles = useMemo(() => {
    const plates = new Set<string>();
    parkingSlots.forEach((s: any) => {
      const p = String(s.assigned_license_plate || s.licensePlate || '').trim().toUpperCase().replace(/[-.\s]/g, '');
      if (p && (s.apartment_code || s.apartmentCode)) plates.add(p);
    });
    apartments.forEach((a: any) => {
      if (Array.isArray(a.vehicles)) {
        a.vehicles.forEach((v: any) => {
          const p = String(v.plate || '').trim().toUpperCase().replace(/[-.\s]/g, '');
          if (p) plates.add(p);
        });
      }
    });
    return plates.size;
  }, [parkingSlots, apartments]);

  return (
    <div className="space-y-6 animate-fadeIn select-none text-white">
      {/* Header gọn gàng */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.22em] text-[#C5A880] font-semibold">
            {t('CHUNG CƯ THE TROPICAL • BS-07, BS-08, BS-09, BS-10', 'THE TROPICAL RESIDENCES • BS-07..BS-10')}
          </div>
          <h1 className="font-serif text-2xl font-bold text-white mt-0.5">
            {t('Tổng Quan Quản Lý Tòa Nhà', 'Building Management Overview')}
          </h1>
        </div>

        <div className="px-3 py-1.5 bg-[#121820] border border-[#222B35] text-gray-300 text-xs font-mono flex items-center gap-2 self-start sm:self-auto">
          <Clock className="w-3.5 h-3.5 text-[#C5A880]" />
          <span>{currentTimeStr || '--:--:--'}</span>
        </div>
      </div>

      {/* 4 Thẻ Số Liệu Thực Tế (Bấm chuyển thẳng tới phân hệ) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => goTo('admin-billing')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] transition-colors text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Phí Dịch Vụ Đã Thu', 'Collected Revenue')}</span>
            <Receipt className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl text-white font-bold">
            {totalPaidRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')}{' '}
            <span className="text-xs font-sans text-gray-400 font-normal">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] font-mono flex items-center justify-between pt-1.5 border-t border-[#1C2533]">
            <span className="text-emerald-400">
              {paidBillsCount}/{activeBills.length} {t('đã đóng', 'paid')}
            </span>
            <span className="text-amber-300">
              {unpaidBillsCount} {t('chưa đóng', 'unpaid')}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => goTo('admin-apartments')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] transition-colors text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Căn Hộ Đang Sinh Sống', 'Apartment Occupancy')}</span>
            <Building className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold flex items-baseline gap-2">
            <span>{occupiedUnits}</span>
            <span className="text-xs font-sans text-gray-400 font-normal">
              / {totalUnits} {t('căn', 'units')} ({occupiedPct}%)
            </span>
          </div>
          <div className="text-[11px] font-mono flex items-center justify-between pt-1.5 border-t border-[#1C2533] text-gray-400">
            <span className="text-emerald-400">
              {occupiedUnits} {t('có cư dân', 'occupied')}
            </span>
            <span>
              {vacantUnits} {t('còn trống', 'vacant')}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => goTo('admin-kanban')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] transition-colors text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Yêu Cầu Sửa Chữa & Góp Ý', 'Service Requests')}</span>
            <Wrench className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold flex items-baseline gap-2">
            <span>{openTicketsCount}</span>
            <span className="text-xs font-sans text-gray-400 font-normal">
              {t('phiếu chờ tiếp nhận', 'waiting')}
            </span>
          </div>
          <div className="text-[11px] font-mono flex items-center justify-between pt-1.5 border-t border-[#1C2533]">
            <span className="text-amber-300">
              {activeTicketsCount} {t('đang xử lý', 'in progress')}
            </span>
            <span className="text-gray-400">
              {t('Tổng:', 'Total:')} {ticketsList.length}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => goTo(pendingEkycCount > 0 ? 'admin-ekyc' : 'admin-visitors')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] transition-colors text-left space-y-2 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Khách Mời & Bãi Xe', 'Visitors & Vehicles')}</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold flex items-baseline gap-2">
            <span>{activeVisitors.length}</span>
            <span className="text-xs font-sans text-gray-400 font-normal">
              {t('thẻ khách hiệu lực', 'active passes')}
            </span>
          </div>
          <div className="text-[11px] font-mono flex items-center justify-between pt-1.5 border-t border-[#1C2533]">
            <span className="text-[#C5A880]">
              {totalVehicles} {t('xe cư dân', 'vehicles')}
            </span>
            <span className={pendingEkycCount > 0 ? 'text-amber-300' : 'text-gray-400'}>
              {pendingEkycCount} {t('chờ duyệt e-KYC', 'pending e-KYC')}
            </span>
          </div>
        </button>
      </div>

      {/* 2 Bảng Công Việc Thực Tế Gọn Rõ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cột Trái: Yêu cầu cư dân mới nhất */}
        <div className="lg:col-span-7 bg-[#121820] border border-[#222B35] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
            <h2 className="font-serif text-base font-bold text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#C5A880]" />
              {t('Yêu Cầu Cư Dân Gần Đây', 'Recent Resident Requests')}
            </h2>
            <button
              type="button"
              onClick={() => goTo('admin-kanban')}
              className="text-xs text-[#C5A880] hover:text-white flex items-center gap-1 cursor-pointer"
            >
              <span>{t('Mở bảng điều phối', 'Open board')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {ticketsList.length === 0 ? (
            <div className="py-10 text-center text-xs text-gray-500">
              {t('Hiện chưa có yêu cầu kỹ thuật hoặc phản ánh nào.', 'No service requests recorded yet.')}
            </div>
          ) : (
            <div className="divide-y divide-[#1E2633]">
              {ticketsList.slice(0, 5).map((tk: any) => {
                const apt = tk.apt_code || tk.apartment_code || '';
                const isOpen = tk.status === 'Open';
                const isResolved = tk.status === 'Resolved';
                return (
                  <div
                    key={tk.id}
                    onClick={() => goTo('admin-kanban')}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-[#161E29] px-2 -mx-2 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#C5A880]">
                          {apt ? `${t('Căn', 'Unit')} ${apt}` : tk.id}
                        </span>
                        <span className="text-gray-400">•</span>
                        <span className="text-gray-300 truncate">{tk.resident_name || 'Cư dân'}</span>
                      </div>
                      <div className="text-gray-400 truncate mt-0.5">{tk.content}</div>
                    </div>

                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold border shrink-0 ${
                        isResolved
                          ? 'bg-emerald-950/60 text-emerald-300 border-emerald-600/50'
                          : isOpen
                          ? 'bg-rose-950/60 text-rose-300 border-rose-500/50'
                          : 'bg-amber-950/60 text-amber-300 border-amber-500/50'
                      } inline-flex items-center whitespace-nowrap`}
                    >
                      {isResolved
                        ? t('Đã xong', 'Resolved')
                        : isOpen
                        ? t('Chờ xử lý', 'Open')
                        : t('Đang sửa', 'Active')}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cột Phải: Việc cần duyệt nhanh & Khách mời hôm nay */}
        <div className="lg:col-span-5 bg-[#121820] border border-[#222B35] p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <h2 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#C5A880]" />
                {t('Mục Cần Duyệt & Theo Dõi', 'Approvals & Quick Access')}
              </h2>
            </div>

            <div className="space-y-2 text-xs">
              <button
                type="button"
                onClick={() => goTo('admin-ekyc')}
                className="w-full p-3 bg-[#161D26] hover:bg-[#1C2532] border border-[#222B35] hover:border-[#C5A880]/60 flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-gray-200 font-medium">
                  <UserCheck className="w-4 h-4 text-[#C5A880]" />
                  {t('Hồ sơ định danh e-KYC & FaceID', 'e-KYC & FaceID Profiles')}
                </span>
                <span className="font-mono font-bold text-amber-300">
                  {pendingEkycCount} {t('chờ duyệt', 'pending')} →
                </span>
              </button>

              <button
                type="button"
                onClick={() => goTo('admin-billing')}
                className="w-full p-3 bg-[#161D26] hover:bg-[#1C2532] border border-[#222B35] hover:border-[#C5A880]/60 flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-gray-200 font-medium">
                  <Receipt className="w-4 h-4 text-[#C5A880]" />
                  {t('Chuyển khoản chờ xác nhận gạch nợ', 'Bank Transfers to Verify')}
                </span>
                <span className="font-mono font-bold text-[#C5A880]">
                  {pendingVerifyBills.length} {t('hóa đơn', 'bills')} →
                </span>
              </button>

              <button
                type="button"
                onClick={() => goTo('admin-visitors')}
                className="w-full p-3 bg-[#161D26] hover:bg-[#1C2532] border border-[#222B35] hover:border-[#C5A880]/60 flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-gray-200 font-medium">
                  <Users className="w-4 h-4 text-cyan-400" />
                  {t('Danh sách khách mời cư dân', 'Resident Visitor List')}
                </span>
                <span className="font-mono font-bold text-cyan-300">
                  {activeVisitors.length} {t('đang hiệu lực', 'active')} →
                </span>
              </button>

              <button
                type="button"
                onClick={() => goTo('admin-parking')}
                className="w-full p-3 bg-[#161D26] hover:bg-[#1C2532] border border-[#222B35] hover:border-[#C5A880]/60 flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-gray-200 font-medium">
                  <Car className="w-4 h-4 text-emerald-400" />
                  {t('Quản lý bãi đỗ xe hầm B1 & B2', 'Basement B1 & B2 Parking')}
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  {totalVehicles} {t('xe đăng ký', 'vehicles')} →
                </span>
              </button>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#222B35] text-[11px] text-gray-500 flex items-center justify-between">
            <span>{t('Hotline trực kỹ thuật 24/7:', '24/7 Technical Hotline:')}</span>
            <span className="font-mono text-[#C5A880] font-bold">1900 8899</span>
          </div>
        </div>
      </div>

      {/* Nhật Ký Tự Động Hóa AI từ Supabase (ai_action_logs) */}
      <AiAutomationLogsPanel />
    </div>
  );
}
