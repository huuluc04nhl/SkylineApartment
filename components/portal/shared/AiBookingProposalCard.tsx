'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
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
} from 'lucide-react';
import QrImage from '@/components/ui/QrImage';
import {
  AI_BOOKABLE_FACILITIES,
  AI_SERVICE_TIME_SLOTS,
  getDateChoices,
  type AiBookingProposal,
} from '@/lib/aiBookingIntent';
import {
  createFacilityBooking,
  cancelFacilityBookingWithRefund,
  getFacilitySlotStatus,
  type FacilityBooking,
} from '@/lib/facilityStore';
import {
  RESIDENT_SERVICES_CATALOG,
  createResidentBooking,
  cancelResidentBooking,
  type ServiceBooking,
} from '@/lib/residentServiceStore';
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
  const [confirmedFacility, setConfirmedFacility] = useState<FacilityBooking | null>(null);
  const [confirmedService, setConfirmedService] = useState<ServiceBooking | null>(null);
  const [cancelledMsg, setCancelledMsg] = useState<string | null>(null);
  const autoRanRef = useRef(false);

  const dateChoices = useMemo(() => {
    const base = getDateChoices();
    if (!base.some((d) => d.iso === dateIso)) {
      const [y, m, d] = dateIso.split('-');
      return [{ iso: dateIso, labelVi: `${d}/${m}/${y}`, labelEn: `${d}/${m}/${y}` }, ...base.slice(0, 2)];
    }
    return base;
  }, [dateIso]);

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

  // Giữ khung giờ hợp lệ khi đổi tiện ích
  useEffect(() => {
    if (proposal.kind === 'FACILITY' && !currentFacility.slots.includes(timeSlot)) {
      setTimeSlot(currentFacility.slots[0]);
    }
  }, [proposal.kind, currentFacility, timeSlot]);

  // Giữ gói hợp lệ khi đổi dịch vụ
  useEffect(() => {
    if (proposal.kind === 'SERVICE' && !currentService.packages.some((p) => p.id === packageId)) {
      setPackageId(currentService.packages[0].id);
    }
  }, [proposal.kind, currentService, packageId]);

  const executeBooking = () => {
    setErrorMsg(null);
    if (!aptCode) {
      setErrorMsg(isEn ? 'No apartment attached to this account.' : 'Tài khoản chưa gắn mã căn hộ.');
      return;
    }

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

      const res = createFacilityBooking(
        aptCode,
        currentFacility.id,
        currentFacility.name,
        dateIso,
        timeSlot,
        residentName,
        pricingText,
        guestCount,
        proposal.notes || 'Đặt tự động qua Skyline AI',
        durationHours,
        depositAmount,
        currentFacility.isPrivate,
        paymentMethod
      );

      if (!res.success || !res.newBooking) {
        setErrorMsg(
          res.error
            ? t(res.error)
            : (isEn ? 'Could not complete booking. Please pick another slot.' : 'Khung giờ không khả dụng, bạn chọn giờ khác nhé.')
        );
        return;
      }
      setConfirmedFacility(res.newBooking);
      return;
    }

    // SERVICE booking
    const order = createResidentBooking({
      aptCode,
      residentName,
      residentPhone: residentPhone || '0901234567',
      serviceId: currentService.id,
      packageId: currentPackage.id,
      quantity,
      scheduledDate: dateIso,
      scheduledTimeSlot: timeSlot,
      notes: proposal.notes || 'Đặt qua Skyline AI Concierge',
      paymentChoice,
    });

    if (!order) {
      setErrorMsg(isEn ? 'Failed to create service order. Please try again.' : 'Chưa thể tạo đơn dịch vụ. Vui lòng thử lại.');
      return;
    }
    setConfirmedService(order);
  };

  // Tự động thực thi đặt thay ngay nếu cư dân ra lệnh chốt đủ thông tin ("đặt luôn...")
  useEffect(() => {
    if (proposal.autoExecute && !autoRanRef.current) {
      autoRanRef.current = true;
      executeBooking();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal.autoExecute]);

  const handleQuickCancel = () => {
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

  // Trạng thái đã hủy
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

  // Trạng thái ĐÃ ĐẶT THÀNH CÔNG — TIỆN ÍCH (hiện Vé QR thật)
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
            onClick={handleQuickCancel}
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

  // Trạng thái ĐÃ ĐẶT THÀNH CÔNG — DỊCH VỤ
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
            onClick={handleQuickCancel}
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

  // Trạng thái CHỌN NHANH TRONG CHAT
  const estimatedPrice =
    proposal.kind === 'FACILITY'
      ? currentFacility.hasDuration
        ? currentFacility.pricePerUnit * durationHours
        : currentFacility.pricePerUnit
      : currentPackage.unitPrice * quantity;

  const isSelectedFacilitySlotBlocked =
    proposal.kind === 'FACILITY'
      ? (() => {
          const st = getFacilitySlotStatus(currentFacility.id, dateIso, timeSlot, aptCode, isEn);
          return st.isPast || st.isFull || st.isUserBooked;
        })()
      : false;

  return (
    <div className="mt-2.5 p-3 bg-[#0D1117] border border-[#C5A880]/50 rounded-none space-y-3 text-xs shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#222B35] pb-2">
        <div className="flex items-center gap-1.5 text-[#C5A880] font-bold text-[10.5px] uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            {proposal.kind === 'FACILITY'
              ? isEn ? 'Quick Amenity Booking' : 'Chọn Nhanh — AI Đặt Tiện Ích Hộ'
              : isEn ? 'Quick Service Booking' : 'Chọn Nhanh — AI Đặt Dịch Vụ Hộ'}
          </span>
        </div>
        <span className="font-mono text-[10px] text-gray-400">{aptCode}</span>
      </div>

      {/* Chọn Tiện ích hoặc Dịch vụ (nếu mở dạng picker hoặc cho đổi nhanh) */}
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

      {/* Chọn Khung Giờ */}
      <div className="space-y-1">
        <div className="text-[10px] text-gray-400 uppercase font-mono flex items-center gap-1">
          <Clock className="w-3 h-3 text-[#C5A880]" />
          <span>{isEn ? 'Time slot' : 'Chọn khung giờ'}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(proposal.kind === 'FACILITY' ? currentFacility.slots : AI_SERVICE_TIME_SLOTS).map((slot) => {
            const st =
              proposal.kind === 'FACILITY'
                ? getFacilitySlotStatus(currentFacility.id, dateIso, slot, aptCode, isEn)
                : null;
            const disabled = Boolean(st && (st.isPast || st.isFull || st.isUserBooked));
            return (
              <button
                key={slot}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setTimeSlot(slot);
                  setErrorMsg(null);
                }}
                className={`px-2 py-1 text-[10.5px] font-mono border rounded-none transition-colors ${
                  disabled
                    ? 'bg-[#121820]/40 text-gray-600 border-[#1F2937] cursor-not-allowed line-through'
                    : timeSlot === slot
                    ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
                    : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                }`}
              >
                {slot}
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
          disabled={isSelectedFacilitySlotBlocked}
          onClick={executeBooking}
          className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 ${
            isSelectedFacilitySlotBlocked
              ? 'bg-gray-800 text-gray-500 border border-gray-700 cursor-not-allowed'
              : 'bg-[#C5A880] hover:bg-white text-[#0D1117] shadow cursor-pointer active:scale-95'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isSelectedFacilitySlotBlocked
              ? isEn ? 'Pick another slot' : 'Chọn giờ khác'
              : isEn ? 'Book for Me' : 'Đặt Hộ Ngay'}
          </span>
        </button>
      </div>
    </div>
  );
}
