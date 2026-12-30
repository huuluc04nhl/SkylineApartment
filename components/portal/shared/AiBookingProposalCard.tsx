'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Sparkles,
  Calendar,
  Clock,
  Users,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  Receipt,
  CreditCard,
  ArrowRight,
  RotateCcw,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import QrImage from '@/components/ui/QrImage';
import {
  AI_BOOKABLE_FACILITIES,
  AI_SERVICE_TIME_SLOTS,
  getDateChoices,
  type AiBookingProposal,
} from '@/lib/aiBookingIntent';
import {
  syncFacilityBookingsFromDb,
  cancelFacilityBookingWithRefund,
  getFacilitySlotStatus,
  FACILITY_LIMIT_RULES,
  isTimeSlotOverlap,
  type FacilityBooking,
} from '@/lib/facilityStore';
import {
  RESIDENT_SERVICES_CATALOG,
  getResidentBookings,
  syncResidentBookingsFromDb,
  cancelResidentBooking,
  type ServiceBooking,
} from '@/lib/residentServiceStore';
import {
  FACILITY_OPERATING_HOURS,
  isTimeSlotOverlapping,
  parseOperatingHoursRange,
  validateBookingDateAndSlot,
} from '@/lib/bookingValidation';
import { getVietnamNow } from '@/lib/realtimeClock';
import { useLanguage } from '@/lib/languageContext';

interface AiBookingProposalCardProps {
  proposal: AiBookingProposal;
  aptCode: string;
  residentName: string;
  residentPhone: string;
  isEn: boolean;
  onNavigateModule?: (moduleId: string) => void;
}

export default function AiBookingProposalCard({
  proposal,
  aptCode,
  residentName,
  residentPhone,
  isEn,
  onNavigateModule,
}: AiBookingProposalCardProps) {
  const { t } = useLanguage();
  const [facilityId, setFacilityId] = useState(proposal.facilityId || AI_BOOKABLE_FACILITIES[0].id);
  const [serviceId, setServiceId] = useState(proposal.serviceId || RESIDENT_SERVICES_CATALOG[0].id);
  const [packageId, setPackageId] = useState(proposal.packageId || RESIDENT_SERVICES_CATALOG[0].packages[0].id);
  const [dateIso, setDateIso] = useState(proposal.dateIso);
  const [timeSlot, setTimeSlot] = useState(proposal.timeSlot);
  const [guestCount, setGuestCount] = useState(proposal.guestCount);
  const [durationHours, setDurationHours] = useState(proposal.durationHours || 1);
  const [quantity, setQuantity] = useState(proposal.quantity || 1);
  const [paymentChoice, setPaymentChoice] = useState<'ADD_TO_BILL' | 'PAY_NOW'>(proposal.paymentChoice);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedFacility, setConfirmedFacility] = useState<FacilityBooking | null>(null);
  const [confirmedService, setConfirmedService] = useState<ServiceBooking | null>(null);
  const [cancelledMsg, setCancelledMsg] = useState<string | null>(null);
  const [serverFacilitySlots, setServerFacilitySlots] = useState<
    Array<{ id: string; timeSlot: string; isOwnApartment: boolean }>
  >([]);
  const [residentServiceOrders, setResidentServiceOrders] = useState<ServiceBooking[]>(() =>
    aptCode ? getResidentBookings(aptCode) : []
  );
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const autoRanRef = useRef(false);

  // Cập nhật đồng hồ thực mỗi 30 giây để khung giờ vừa trôi qua tự động gạch ngang & khóa
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const vnNow = useMemo(() => getVietnamNow(nowTick), [nowTick]);

  const dateChoices = useMemo(() => {
    const base = getDateChoices(nowTick);
    if (!base.some((d) => d.iso === dateIso)) {
      const [y, m, d] = dateIso.split('-');
      return [{ iso: dateIso, labelVi: `${d}/${m}/${y}`, labelEn: `${d}/${m}/${y}` }, ...base.slice(0, 2)];
    }
    return base;
  }, [dateIso, nowTick]);

  const currentFacility = useMemo(
    () => AI_BOOKABLE_FACILITIES.find((f) => f.id === facilityId) || AI_BOOKABLE_FACILITIES[0],
    [facilityId]
  );

  const currentService = useMemo(
    () => RESIDENT_SERVICES_CATALOG.find((s) => s.id === serviceId) || RESIDENT_SERVICES_CATALOG[0],
    [serviceId]
  );

  const currentPackage = useMemo(
    () => currentService.packages.find((p) => p.id === packageId) || currentService.packages[0],
    [currentService, packageId]
  );

  // Đồng bộ các khung giờ đã khóa thực tế từ Supabase
  useEffect(() => {
    let active = true;
    if (proposal.kind === 'FACILITY') {
      const q = new URLSearchParams({
        scope: 'slots',
        facilityId: currentFacility.id,
        bookingDate: dateIso,
      });
      fetch(`/api/facilities/bookings?${q.toString()}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (active && Array.isArray(json?.slots)) {
            setServerFacilitySlots(json.slots);
          }
        })
        .catch(() => {});
    } else if (aptCode) {
      syncResidentBookingsFromDb(aptCode)
        .then((list) => {
          if (active) setResidentServiceOrders(list);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [proposal.kind, currentFacility.id, dateIso, aptCode]);

  const getSlotLockInfo = useCallback(
    (slot: string): { disabled: boolean; badge?: string; reason?: string } => {
      if (proposal.kind === 'FACILITY') {
        const check = validateBookingDateAndSlot({
          bookingDate: dateIso,
          timeSlot: slot,
          operatingHours: FACILITY_OPERATING_HOURS[currentFacility.id] || null,
          maxAdvanceDays: 30,
          now: nowTick,
          isEn,
        });
        if (!check.ok) {
          if (check.reason === 'OUTSIDE_HOURS') {
            return { disabled: true, badge: isEn ? 'Closed' : 'Ngoài giờ', reason: check.error };
          }
          return { disabled: true, badge: isEn ? 'Passed' : 'Đã qua', reason: check.error };
        }
        const base = getFacilitySlotStatus(currentFacility.id, dateIso, slot, aptCode, isEn);
        const overlapping = serverFacilitySlots.filter((s) => isTimeSlotOverlap(s.timeSlot, slot));
        const maxSlots = FACILITY_LIMIT_RULES[currentFacility.id]?.maxSlotsPerTime ?? 2;
        const isUserBooked = base.isUserBooked || overlapping.some((s) => s.isOwnApartment);
        const isFull = Math.max(base.bookedCount, overlapping.length) >= maxSlots;
        if (isUserBooked) {
          return {
            disabled: true,
            badge: isEn ? 'Booked' : 'Đã đặt',
            reason: isEn ? `Unit ${aptCode} already booked this slot.` : `Căn ${aptCode} đã đặt khung giờ này rồi.`,
          };
        }
        if (isFull) {
          return {
            disabled: true,
            badge: isEn ? 'Full' : 'Hết chỗ',
            reason: isEn ? 'This slot is full.' : 'Khung giờ này đã kín chỗ.',
          };
        }
        return { disabled: false };
      }

      // SERVICE slot check
      const opRange = parseOperatingHoursRange(currentService.operatingHours);
      const check = validateBookingDateAndSlot({
        bookingDate: dateIso,
        timeSlot: slot,
        operatingHours: opRange,
        maxAdvanceDays: 30,
        now: nowTick,
        isEn,
      });
      if (!check.ok) {
        if (check.reason === 'OUTSIDE_HOURS') {
          return { disabled: true, badge: isEn ? 'Closed' : 'Ngoài giờ', reason: check.error };
        }
        return { disabled: true, badge: isEn ? 'Passed' : 'Đã qua', reason: check.error };
      }
      const alreadyBooked = residentServiceOrders.some((b) => {
        if (b.serviceId !== currentService.id) return false;
        if (b.status === 'CANCELLED' || b.status === 'COMPLETED') return false;
        const bDate = (b.scheduledDate || '').slice(0, 10);
        if (bDate !== dateIso) return false;
        const bSlot = (b.scheduledTimeSlot || '').replace(bDate, '').trim();
        return isTimeSlotOverlapping(bSlot, slot);
      });
      if (alreadyBooked) {
        return {
          disabled: true,
          badge: isEn ? 'Booked' : 'Đã đặt',
          reason: isEn ? 'You already booked this service at this time.' : 'Bạn đã có lịch dịch vụ này ở khung giờ này.',
        };
      }
      return { disabled: false };
    },
    [proposal.kind, dateIso, currentFacility.id, currentService.id, currentService.operatingHours, aptCode, isEn, nowTick, serverFacilitySlots, residentServiceOrders]
  );

  const slotList = proposal.kind === 'FACILITY' ? currentFacility.slots : AI_SERVICE_TIME_SLOTS;

  // Tự động chọn khung giờ khả dụng kế tiếp khi đổi ngày/tiện ích/dịch vụ hoặc giờ hiện tại vừa trôi qua
  useEffect(() => {
    const isInList = slotList.includes(timeSlot);
    const currentLock = isInList ? getSlotLockInfo(timeSlot) : { disabled: true };
    if (!isInList || currentLock.disabled) {
      const firstOpen = slotList.find((s) => !getSlotLockInfo(s).disabled);
      if (firstOpen && firstOpen !== timeSlot) {
        setTimeSlot(firstOpen);
      } else if (!isInList && slotList[0]) {
        setTimeSlot(slotList[0]);
      }
    }
  }, [slotList, timeSlot, getSlotLockInfo]);

  // Giữ gói hợp lệ khi đổi dịch vụ
  useEffect(() => {
    if (proposal.kind === 'SERVICE' && !currentService.packages.some((p) => p.id === packageId)) {
      setPackageId(currentService.packages[0].id);
    }
  }, [proposal.kind, currentService, packageId]);

  const selectedSlotLock = getSlotLockInfo(timeSlot);

  const executeBooking = async () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    if (!aptCode) {
      setErrorMsg(isEn ? 'No apartment attached to this account.' : 'Tài khoản chưa gắn mã căn hộ.');
      return;
    }

    const latestLock = getSlotLockInfo(timeSlot);
    if (latestLock.disabled) {
      setErrorMsg(
        latestLock.reason ||
          (isEn ? 'Selected time slot is no longer available. Please pick another slot.' : 'Khung giờ đã qua hoặc không còn trống. Vui lòng chọn giờ khác.')
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (proposal.kind === 'FACILITY') {
        const depositAmount = currentFacility.hasDuration
          ? currentFacility.pricePerUnit * durationHours
          : currentFacility.pricePerUnit;
        const pricingText =
          depositAmount > 0
            ? currentFacility.hasDuration
              ? isEn
                ? `${depositAmount.toLocaleString('en-US')} VND (${durationHours}h)`
                : `${depositAmount.toLocaleString('vi-VN')} đ (${durationHours} giờ)`
              : isEn
                ? `${depositAmount.toLocaleString('en-US')} VND / ${currentFacility.unitLabelEn}`
                : `${depositAmount.toLocaleString('vi-VN')} đ / ${currentFacility.unitLabelVi}`
            : isEn
              ? 'Free for Residents'
              : 'Miễn phí Cư Dân';
        const paymentMethod =
          paymentChoice === 'ADD_TO_BILL'
            ? 'Trừ vào hóa đơn sinh hoạt tháng tới'
            : 'Quét mã QR chuyển khoản ngân hàng';

        const res = await fetch('/api/facilities/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            aptCode,
            facilityId: currentFacility.id,
            bookingDate: dateIso,
            timeSlot,
            guestCount,
            durationHours: currentFacility.hasDuration ? durationHours : 1,
            paymentMethod,
            notes: proposal.notes || 'Đặt tự động qua Skyline AI',
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.success || !json?.booking) {
          setErrorMsg(
            json?.message
              ? t(json.message)
              : isEn
                ? 'Could not complete booking. Please pick another slot.'
                : 'Khung giờ không khả dụng, bạn chọn giờ khác nhé.'
          );
          return;
        }

        const dbBk = json.booking;
        const synced = await syncFacilityBookingsFromDb(aptCode).catch(() => []);
        const matched = synced.find((b) => b.id === dbBk.id || b.ticketCode === (dbBk.ticketCode || dbBk.ticket_code));
        const finalBooking: FacilityBooking = matched || {
          id: dbBk.id,
          aptCode,
          facilityId: currentFacility.id,
          facilityName: currentFacility.name,
          bookingDate: dateIso,
          timeSlot,
          bookerName: residentName,
          status: 'CONFIRMED',
          ticketCode: dbBk.ticketCode || dbBk.ticket_code || `SKY-PASS-${Date.now().toString().slice(-6)}`,
          pricing: pricingText,
          guestCount,
          durationHours: currentFacility.hasDuration ? durationHours : 1,
          depositAmount,
          isPrivate: currentFacility.isPrivate,
          paymentMethod,
          createdAt: dbBk.createdAt || new Date().toISOString(),
        };
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('skyline_facility_booked', { detail: finalBooking }));
        }
        setConfirmedFacility(finalBooking);
        return;
      }

      // SERVICE booking via real API
      const bookingCode = `SKY-SRV-${String(Date.now()).slice(-6)}`;
      const res = await fetch('/api/resident-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          bookingCode,
          aptCode,
          serviceId: currentService.id,
          packageId: currentPackage.id,
          packageName: currentPackage.name,
          quantity,
          scheduledDate: dateIso,
          scheduledTimeSlot: timeSlot,
          notes: proposal.notes || 'Đặt qua Skyline AI Concierge',
          paymentChoice,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.booking) {
        setErrorMsg(
          json?.message
            ? t(json.message)
            : isEn
              ? 'Failed to create service order. Please choose another time slot.'
              : 'Chưa thể tạo đơn dịch vụ. Vui lòng chọn khung giờ khác.'
        );
        return;
      }

      const synced = await syncResidentBookingsFromDb(aptCode).catch(() => []);
      setResidentServiceOrders(synced);
      const dbOrder = json.booking;
      const finalOrder: ServiceBooking = {
        id: dbOrder.id,
        bookingCode: dbOrder.booking_code || bookingCode,
        aptCode,
        residentName,
        residentPhone: residentPhone || '0901234567',
        serviceId: currentService.id,
        serviceName: currentService.name,
        category: currentService.category,
        packageName: currentPackage.name,
        quantity,
        unit: currentPackage.unit,
        unitPrice: currentPackage.unitPrice,
        totalPrice: Number(dbOrder.total_price ?? currentPackage.unitPrice * quantity),
        scheduledDate: dateIso,
        scheduledTimeSlot: timeSlot,
        notes: proposal.notes || 'Đặt qua Skyline AI Concierge',
        paymentChoice,
        paymentStatus: paymentChoice === 'ADD_TO_BILL' ? 'PENDING_BILL' : 'PAID',
        status: 'CONFIRMED',
        assignedStaff: dbOrder.assigned_staff || 'Đội Dịch Vụ Cư Dân Skyline',
        staffPhone: dbOrder.staff_phone || '1900 8899',
        createdAt: dbOrder.created_at || new Date().toISOString(),
      };
      setConfirmedService(finalOrder);
    } catch {
      setErrorMsg(
        isEn
          ? 'Server connection error while submitting reservation.'
          : 'Lỗi kết nối máy chủ khi đặt lịch. Vui lòng thử lại.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Tự động thực thi đặt thay ngay nếu cư dân ra lệnh chốt đủ thông tin ("đặt luôn...")
  useEffect(() => {
    if (proposal.autoExecute && !autoRanRef.current) {
      autoRanRef.current = true;
      void executeBooking();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal.autoExecute]);

  const handleQuickCancel = async () => {
    if (confirmedFacility) {
      const res = cancelFacilityBookingWithRefund(aptCode, confirmedFacility.id, 'Cư dân hủy nhanh trong khung chat AI');
      setCancelledMsg(t(res.message));
      setConfirmedFacility(null);
      return;
    }
    if (confirmedService) {
      cancelResidentBooking(confirmedService.id);
      setCancelledMsg(
        isEn
          ? `Cancelled order #${confirmedService.bookingCode}.`
          : `Đã hủy nhanh đơn dịch vụ #${confirmedService.bookingCode}.`
      );
      setConfirmedService(null);
    }
  };

  if (cancelledMsg) {
    return (
      <div className="mt-2.5 p-3 bg-[#0D1117] border border-amber-500/40 rounded-none text-[11px] text-amber-200 flex items-center gap-2">
        <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span>{cancelledMsg}</span>
      </div>
    );
  }

  const goToFacilityPasses = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('subtab', 'BOOKING');
      window.history.replaceState(null, '', url.pathname + url.search);
      window.dispatchEvent(new CustomEvent('skyline_focus_subtab', { detail: { moduleId: 'resident-facilities', subtab: 'BOOKING' } }));
    }
    onNavigateModule?.('resident-facilities');
  };

  const goToServiceHistory = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('subtab', 'HISTORY');
      window.history.replaceState(null, '', url.pathname + url.search);
      window.dispatchEvent(new CustomEvent('skyline_focus_subtab', { detail: { moduleId: 'resident-services', subtab: 'HISTORY' } }));
    }
    onNavigateModule?.('resident-services');
  };

  // ĐÃ ĐẶT THÀNH CÔNG — TIỆN ÍCH
  if (confirmedFacility) {
    return (
      <div className="mt-2.5 p-3 bg-[#0D1117] border border-emerald-500/50 hover:border-emerald-400 rounded-none space-y-2.5 shadow-lg transition-colors">
        <div
          role={onNavigateModule ? 'button' : undefined}
          tabIndex={onNavigateModule ? 0 : undefined}
          onClick={() => onNavigateModule && goToFacilityPasses()}
          onKeyDown={(e) => { if (e.key === 'Enter' && onNavigateModule) goToFacilityPasses(); }}
          className={onNavigateModule ? 'cursor-pointer space-y-2.5' : 'space-y-2.5'}
        >
          <div className="flex items-center justify-between border-b border-[#222B35] pb-2 gap-2">
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-[11px] uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Booked • QR Pass Ready' : 'Đã Đặt Hộ • Vé QR Sẵn Sàng'}</span>
            </div>
            <span className="font-mono text-[10px] text-[#C5A880] font-bold">{confirmedFacility.ticketCode}</span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1 text-[11px] text-gray-200 min-w-0">
              <div className="font-bold text-white leading-snug">{t(confirmedFacility.facilityName)}</div>
              <div className="text-gray-300 font-mono text-[10.5px]">
                {confirmedFacility.bookingDate} • {confirmedFacility.timeSlot}
              </div>
              <div className="text-gray-400 text-[10.5px]">
                {confirmedFacility.guestCount || guestCount} {isEn ? 'guests' : 'người'} •{' '}
                <strong className="text-[#C5A880]">{t(confirmedFacility.pricing)}</strong>
              </div>
            </div>
            <div className="p-1 bg-white rounded-none shrink-0">
              <QrImage value={confirmedFacility.ticketCode} size={56} alt="Ticket QR" className="w-12 h-12 object-contain" />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#222B35]">
          <button
            type="button"
            onClick={() => void handleQuickCancel()}
            className="px-2.5 py-1 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-[10px] font-semibold rounded-none transition-colors"
          >
            {isEn ? 'Cancel' : 'Hủy nhanh'}
          </button>
          {onNavigateModule && (
            <button
              type="button"
              onClick={goToFacilityPasses}
              className="px-2.5 py-1 bg-[#161D26] hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0D1117] border border-[#C5A880]/50 text-[10px] font-bold uppercase tracking-wider rounded-none transition-colors flex items-center gap-1"
            >
              <QrCode className="w-3 h-3" />
              <span>{isEn ? 'Open Passes' : 'Xem Vé Vào Cổng'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // ĐÃ ĐẶT THÀNH CÔNG — DỊCH VỤ
  if (confirmedService) {
    return (
      <div className="mt-2.5 p-3 bg-[#0D1117] border border-emerald-500/50 hover:border-emerald-400 rounded-none space-y-2.5 shadow-lg transition-colors">
        <div
          role={onNavigateModule ? 'button' : undefined}
          tabIndex={onNavigateModule ? 0 : undefined}
          onClick={() => onNavigateModule && goToServiceHistory()}
          onKeyDown={(e) => { if (e.key === 'Enter' && onNavigateModule) goToServiceHistory(); }}
          className={onNavigateModule ? 'cursor-pointer space-y-2.5' : 'space-y-2.5'}
        >
          <div className="flex items-center justify-between border-b border-[#222B35] pb-2 gap-2">
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-[11px] uppercase tracking-wider">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isEn ? 'Service Booked' : 'Đã Đặt Dịch Vụ Hộ'}</span>
            </div>
            <span className="font-mono text-[10px] text-[#C5A880] font-bold">#{confirmedService.bookingCode}</span>
          </div>

          <div className="space-y-1 text-[11px] text-gray-200">
            <div className="font-bold text-white">{t(confirmedService.serviceName)}</div>
            <div className="text-gray-300">{t(confirmedService.packageName)}</div>
            <div className="text-gray-300 font-mono text-[10.5px]">
              {confirmedService.scheduledDate} • {confirmedService.scheduledTimeSlot}
            </div>
            <div className="flex items-center justify-between pt-1 text-[11px]">
              <span className="text-gray-400">
                {confirmedService.quantity} {t(confirmedService.unit)} •{' '}
                {confirmedService.paymentChoice === 'ADD_TO_BILL'
                  ? isEn ? 'Added to bill' : 'Gộp hóa đơn tháng'
                  : isEn ? 'Pay on service' : 'Trả trực tiếp'}
              </span>
              <strong className="text-[#C5A880] font-mono">
                {confirmedService.totalPrice.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
              </strong>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#222B35]">
          <button
            type="button"
            onClick={() => void handleQuickCancel()}
            className="px-2.5 py-1 bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-[10px] font-semibold rounded-none transition-colors"
          >
            {isEn ? 'Cancel Order' : 'Hủy đơn'}
          </button>
          {onNavigateModule && (
            <button
              type="button"
              onClick={goToServiceHistory}
              className="px-2.5 py-1 bg-[#161D26] hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0D1117] border border-[#C5A880]/50 text-[10px] font-bold uppercase tracking-wider rounded-none transition-colors flex items-center gap-1"
            >
              <span>{isEn ? 'My Orders' : 'Xem Đơn Dịch Vụ'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // CHỌN NHANH TRONG CHAT
  const estimatedPrice =
    proposal.kind === 'FACILITY'
      ? currentFacility.hasDuration
        ? currentFacility.pricePerUnit * durationHours
        : currentFacility.pricePerUnit
      : currentPackage.unitPrice * quantity;

  return (
    <div className="mt-2.5 p-3 bg-[#0D1117] border border-[#C5A880]/50 rounded-none space-y-3 text-xs shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#222B35] pb-2">
        <div className="flex items-center gap-1.5 text-[#C5A880] font-bold text-[10.5px] uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            {proposal.kind === 'FACILITY'
              ? isEn ? 'Quick Amenity Booking' : 'Chọn Nhanh — Đặt Tiện Ích Hộ'
              : isEn ? 'Quick Service Booking' : 'Chọn Nhanh — Đặt Dịch Vụ Hộ'}
          </span>
        </div>
        <span className="font-mono text-[10px] text-gray-400">{aptCode}</span>
      </div>

      {/* Chọn Tiện ích hoặc Dịch vụ */}
      {proposal.kind === 'FACILITY' ? (
        <div className="space-y-1">
          <div className="text-[10px] text-gray-400 uppercase font-mono">
            {isEn ? 'Amenity' : 'Tiện ích'}
          </div>
          {proposal.showItemPicker ? (
            <div className="flex flex-wrap gap-1.5">
              {AI_BOOKABLE_FACILITIES.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFacilityId(f.id);
                    setGuestCount(f.defaultGuests);
                    setErrorMsg(null);
                  }}
                  className={`px-2 py-1 text-[10.5px] border rounded-none transition-colors text-left ${
                    facilityId === f.id
                      ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                      : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                  }`}
                >
                  {isEn ? f.nameEn : f.name}
                </button>
              ))}
            </div>
          ) : (
            <div className="font-bold text-white text-xs">
              {isEn ? currentFacility.nameEn : currentFacility.name}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {proposal.showItemPicker ? (
            <div className="space-y-1">
              <div className="text-[10px] text-gray-400 uppercase font-mono">
                {isEn ? 'Service' : 'Dịch vụ'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RESIDENT_SERVICES_CATALOG.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setServiceId(s.id);
                      setPackageId(s.packages[0].id);
                      setErrorMsg(null);
                    }}
                    className={`px-2 py-1 text-[10.5px] border rounded-none transition-colors ${
                      serviceId === s.id
                        ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                        : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                    }`}
                  >
                    {t(s.name)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="font-bold text-white text-xs">{t(currentService.name)}</div>
          )}

          {/* Chọn Gói Dịch Vụ */}
          <div className="space-y-1">
            <div className="text-[10px] text-gray-400 uppercase font-mono">
              {isEn ? 'Package' : 'Chọn gói'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentService.packages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPackageId(p.id)}
                  className={`px-2 py-1 text-[10.5px] border rounded-none transition-colors text-left ${
                    currentPackage.id === p.id
                      ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                      : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                  }`}
                >
                  {t(p.name)} • {p.unitPrice.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}/{t(p.unit)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Chọn Thời lượng nếu Sauna VIP */}
      {proposal.kind === 'FACILITY' && currentFacility.hasDuration && (
        <div className="space-y-1">
          <div className="text-[10px] text-gray-400 uppercase font-mono">
            {isEn ? 'Duration' : 'Thời lượng'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setDurationHours(h)}
                className={`px-2.5 py-1 text-[10.5px] font-mono border rounded-none transition-colors ${
                  durationHours === h
                    ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                    : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                }`}
              >
                {h} {isEn ? 'hr' : 'giờ'} ({(h * 500000).toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Chọn Ngày */}
      <div className="space-y-1">
        <div className="text-[10px] text-gray-400 uppercase font-mono flex items-center gap-1">
          <Calendar className="w-3 h-3 text-[#C5A880]" />
          <span>{isEn ? 'Date' : 'Chọn ngày'}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {dateChoices.map((d) => (
            <button
              key={d.iso}
              type="button"
              onClick={() => {
                setDateIso(d.iso);
                setErrorMsg(null);
              }}
              className={`px-2.5 py-1 text-[10.5px] border rounded-none transition-colors ${
                dateIso === d.iso
                  ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                  : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
              }`}
            >
              {isEn ? d.labelEn : d.labelVi}
            </button>
          ))}
        </div>
      </div>

      {/* Chọn Khung Giờ (tự gạch ngang & khóa các khung giờ đã qua theo giờ thực) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-gray-400 uppercase flex items-center gap-1">
            <Clock className="w-3 h-3 text-[#C5A880]" />
            <span>{isEn ? 'Time slot' : 'Chọn khung giờ'}</span>
          </span>
          <span className="text-[#C5A880]">
            {isEn ? `Now: ${vnNow.timeVi}` : `Hiện tại: ${vnNow.timeVi}`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {slotList.map((slot) => {
            const lock = getSlotLockInfo(slot);
            return (
              <button
                key={slot}
                type="button"
                disabled={lock.disabled}
                title={lock.reason}
                onClick={() => {
                  setTimeSlot(slot);
                  setErrorMsg(null);
                }}
                className={`px-2 py-1 text-[10.5px] font-mono border rounded-none transition-colors flex items-center gap-1.5 ${
                  lock.disabled
                    ? 'bg-[#121820]/40 text-gray-600 border-[#1F2937] cursor-not-allowed opacity-70'
                    : timeSlot === slot
                    ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                    : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60 cursor-pointer'
                }`}
              >
                <span className={lock.disabled ? 'line-through' : ''}>{slot}</span>
                {lock.disabled && lock.badge && (
                  <span className="text-[9px] text-rose-400/90 font-sans">({lock.badge})</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chọn Số Người (Tiện ích) hoặc Số Lượng (Dịch vụ) */}
      {proposal.kind === 'FACILITY' ? (
        <div className="space-y-1">
          <div className="text-[10px] text-gray-400 uppercase font-mono flex items-center gap-1">
            <Users className="w-3 h-3 text-[#C5A880]" />
            <span>{isEn ? 'Guests' : 'Số người'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {currentFacility.guestPresets.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setGuestCount(n)}
                className={`px-2.5 py-1 text-[10.5px] font-mono border rounded-none transition-colors ${
                  guestCount === n
                    ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                    : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                }`}
              >
                {n} {isEn ? 'guests' : 'người'}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-gray-400 uppercase font-mono">
            {isEn ? `Quantity (${t(currentPackage.unit)})` : `Số lượng (${currentPackage.unit})`}
          </span>
          <div className="flex items-center border border-[#2D3748] bg-[#121820]">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="px-2 py-1 text-gray-300 hover:text-white border-r border-[#2D3748]"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-3 text-white font-mono font-bold text-xs">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              className="px-2 py-1 text-gray-300 hover:text-white border-l border-[#2D3748]"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Cách thanh toán (nếu có phí) */}
      {estimatedPrice > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setPaymentChoice('ADD_TO_BILL')}
            className={`px-2 py-1.5 text-[10px] border rounded-none flex items-center justify-center gap-1 transition-colors ${
              paymentChoice === 'ADD_TO_BILL'
                ? 'bg-[#161D26] border-[#C5A880] text-[#C5A880] font-bold'
                : 'bg-[#121820] border-[#222B35] text-gray-400 hover:text-gray-200'
            }`}
          >
            <Receipt className="w-3 h-3 shrink-0" />
            <span className="truncate">{isEn ? 'Monthly Bill' : 'Gộp hóa đơn'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPaymentChoice('PAY_NOW')}
            className={`px-2 py-1.5 text-[10px] border rounded-none flex items-center justify-center gap-1 transition-colors ${
              paymentChoice === 'PAY_NOW'
                ? 'bg-[#161D26] border-[#C5A880] text-[#C5A880] font-bold'
                : 'bg-[#121820] border-[#222B35] text-gray-400 hover:text-gray-200'
            }`}
          >
            <CreditCard className="w-3 h-3 shrink-0" />
            <span className="truncate">{isEn ? 'Pay Directly' : 'Trả trực tiếp'}</span>
          </button>
        </div>
      )}

      {/* Lỗi nếu trùng lịch / kín chỗ */}
      {errorMsg && (
        <div className="p-2 bg-rose-950/60 border border-rose-500/50 text-rose-200 text-[10.5px] flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Footer tổng tiền + nút xác nhận */}
      <div className="pt-2 border-t border-[#222B35] flex items-center justify-between gap-2">
        <div>
          <div className="text-[9.5px] text-gray-400">{isEn ? 'Total fee' : 'Chi phí'}</div>
          <div className="font-mono font-bold text-xs text-[#C5A880]">
            {estimatedPrice > 0
              ? `${estimatedPrice.toLocaleString(isEn ? 'en-US' : 'vi-VN')} ${isEn ? 'VND' : 'đ'}`
              : isEn ? 'Free for Residents' : 'Miễn phí Cư Dân'}
          </div>
        </div>
        <button
          type="button"
          disabled={isSubmitting || selectedSlotLock.disabled}
          onClick={() => void executeBooking()}
          className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 ${
            isSubmitting || selectedSlotLock.disabled
              ? 'bg-gray-800 text-gray-500 border border-gray-700 cursor-not-allowed'
              : 'bg-[#C5A880] hover:bg-white text-[#0D1117] shadow cursor-pointer active:scale-95'
          }`}
        >
          {isSubmitting ? (
            <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {isSubmitting
              ? isEn ? 'Booking...' : 'Đang Đặt...'
              : selectedSlotLock.disabled
              ? isEn ? 'Pick another slot' : 'Chọn giờ khác'
              : isEn ? 'Book for Me' : 'Đặt Hộ Ngay'}
          </span>
        </button>
      </div>
    </div>
  );
}
