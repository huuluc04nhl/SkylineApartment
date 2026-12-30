'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import QrImage from '@/components/ui/QrImage';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  CreditCard, 
  QrCode, 
  ScanFace, 
  CheckCircle2, 
  Sparkles, 
  Star, 
  Users, 
  Clock, 
  ShieldCheck, 
  Waves, 
  Dumbbell, 
  Flame, 
  Smile, 
  UtensilsCrossed, 
  History,
  DoorOpen,
  CalendarCheck,
  Calendar,
  XCircle,
  Plus,
  ArrowRight,
  Check,
  Wifi,
  Eye,
  X,
  Radio,
  SlidersHorizontal,
  Info,
  AlertTriangle,
  RotateCcw,
  Receipt,
  Coins,
  Trees
} from 'lucide-react';
import { User } from '@/lib/dataStore';
import SkylineLogo from '@/components/shared/SkylineLogo';
import ResidentSmartCard from './ResidentSmartCard';
import { useLanguage } from '@/lib/languageContext';
import { toast } from '@/components/ui/Toast';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { 
  getFacilityCheckinLogs, 
  addFacilityCheckinLog, 
  getFacilityBookings, 
  syncFacilityBookingsFromDb,
  createFacilityBooking, 
  cancelFacilityBooking,
  cancelFacilityBookingWithRefund,
  calculateRefundEstimate,
  getFacilityMonthlyQuota,
  getFacilitySlotStatus,
  FACILITY_LIMIT_RULES,
  FacilityCheckinLog,
  FacilityBooking
} from '@/lib/facilityStore';

import type { FacilityContext } from './smartFacilityTypes';

export default function SmartFacilityBookingTabView({ ctx }: { ctx: FacilityContext }) {
  const { t, isEn, currentUser, onNavigateModule, aptCode, missingApartment, isOwner, userName, activeTab, setActiveTab, filterCategory, setFilterCategory, logFilter, setLogFilter, showSmartCardModal, setShowSmartCardModal, turnstileModalFac, setTurnstileModalFac, turnstileMethod, setTurnstileMethod, isTurnstileScanning, setIsTurnstileScanning, turnstileSuccessMsg, setTurnstileSuccessMsg, accessLogs, setAccessLogs, bookings, setBookings, quota, setQuota, bookingFacilityId, setBookingFacilityId, bookingDate, setBookingDate, bookingTimeSlot, setBookingTimeSlot, bookingGuestCount, setBookingGuestCount, bookingDurationHours, setBookingDurationHours, bookingPaymentMethod, setBookingPaymentMethod, bookingNotes, setBookingNotes, bookingSuccessMsg, setBookingSuccessMsg, bookingErrorMsg, setBookingErrorMsg, refundModalBooking, setRefundModalBooking, refundReason, setRefundReason, isProcessingRefund, setIsProcessingRefund, refundResultAlert, setRefundResultAlert, amenitiesList, todayStr, nowTimeVi, maxBookingDateStr, isSubmittingBooking, facilityTimeSlots, getLiveSlotStatus, currentSlotStatus, currentLimitRule, handleExecuteTurnstileCheckin, handleCheckinTicket, handleCreateBooking, handleOpenRefundModal, handleConfirmRefund, filteredAmenities, filteredLogs } = ctx;
  return (
    <>
      {activeTab === 'BOOKING' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Bên Trái: Form Đăng Ký Đặt Chỗ (6 Cột - Cân Xứng) */}
          <div className="lg:col-span-6">
            <form onSubmit={handleCreateBooking} className="p-4 sm:p-5 bg-[#121820] border border-[#2A374A] rounded-none space-y-3.5 shadow-xl">
              <div className="border-b border-[#222B35] pb-2.5">
                <div className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-bold">
                  {isEn ? `Advance Amenity Reservation • Unit ${aptCode}` : `Tiện Ích Đặt Trước • Căn ${aptCode}`}
                </div>
                <h3 className="font-serif text-lg text-white font-bold">
                  {isEn ? 'VIP Amenity Reservation' : 'Đăng Ký Đặt Chỗ Tiện Ích VIP'}
                </h3>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {isEn ? 'Choose your amenity, pick a time slot, and get your QR pass right away.' : 'Chọn tiện ích, khung giờ phù hợp và nhận vé QR ngay.'}
                </p>
              </div>

              {bookingSuccessMsg && (
                <div className="p-3 bg-emerald-950 border border-emerald-500 text-emerald-200 text-xs rounded-none leading-relaxed animate-fadeIn">
                  {bookingSuccessMsg}
                </div>
              )}

              {bookingErrorMsg && (
                <div className="p-3 bg-rose-950/80 border border-rose-500 text-rose-200 text-xs rounded-none leading-relaxed flex items-start gap-2.5 animate-fadeIn">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold text-rose-300 uppercase tracking-wide text-[11px]">
                      {isEn ? 'Cannot Complete Reservation:' : 'Không Thể Hoàn Tất Giữ Chỗ:'}
                    </div>
                    <div>{t(bookingErrorMsg)}</div>
                  </div>
                </div>
              )}

              {/* Bước 1: Tiện ích */}
              <div className="space-y-1">
                <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                  {isEn ? '1. Amenity' : '1. Chọn tiện ích'}
                </label>
                <select
                  value={bookingFacilityId}
                  onChange={(e) => setBookingFacilityId(e.target.value)}
                  className="w-full bg-[#161D26] border border-[#2A374A] p-2.5 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880]"
                >
                  <option value="fac-bbq">
                    {isEn ? 'Panoramic Rooftop BBQ Garden (25F) • 600,000 VND/slot' : 'Vườn Tiệc Nướng BBQ Panoramic (Sân Thượng Tầng 25) • 600.000 đ/ca'}
                  </option>
                  <option value="fac-sports-malibu">
                    {isEn ? 'Malibu Sports Court (Tennis & Basketball) • Free for Residents' : 'Sân Thể Thao Malibu (Tennis & Bóng Rổ) • Miễn Phí Cư Dân'}
                  </option>
                  <option value="fac-yoga">
                    {isEn ? 'Outdoor Yoga & Meditation Lawn BS-07 • Free for Residents' : 'Sân Yoga Ngoài Trời & Thiền Tĩnh BS-07 • Miễn Phí Cư Dân'}
                  </option>
                  <option value="fac-cabana">
                    {isEn ? 'Cabana Lounge by Resort Pool BS-09 • Free for Residents' : 'Chòi Nghỉ Cabana Ven Hồ Bơi Resort BS-09 • Miễn Phí Cư Dân'}
                  </option>
                  <option value="fac-multipurpose-lawn">
                    {isEn ? 'Multipurpose Lawn Y-01 Malibu (Football / Pickleball) • Free for Residents' : 'Sân Cỏ Đa Năng Y-01 Malibu (Bóng đá / Pickleball) • Miễn Phí Cư Dân'}
                  </option>
                  <option value="fac-sauna">
                    {isEn ? 'Himalayan Rock Salt Sauna (VIP 3F) • 500,000 VND/hr' : 'Phòng Xông Hơi Đá Muối Himalaya (VIP Tầng 3) • 500.000 đ/giờ'}
                  </option>
                </select>
              </div>

              {/* Thông báo ngắn gọn nếu chọn Xông hơi VIP */}
              {bookingFacilityId === 'fac-sauna' && (
                <div className="px-3 py-2 bg-[#C5A880]/10 border-l-2 border-[#C5A880] rounded-none text-[11px] text-gray-200 flex items-center gap-2 animate-fadeIn">
                  <Sparkles className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                  <span>
                    {isEn
                      ? 'Private family room — pre-heated with fresh towels & essential oils ready.'
                      : 'Phòng riêng gia đình — bật nóng sẵn, đã gồm khăn bông và tinh dầu.'}
                  </span>
                </div>
              )}

              {/* Chọn số tiếng nếu là phòng xông hơi */}
              {bookingFacilityId === 'fac-sauna' && (
                <div className="space-y-1">
                  <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                    {isEn ? 'Duration' : 'Thời lượng'}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 3].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setBookingDurationHours(h)}
                        className={`py-2 px-2 text-xs font-bold rounded-none transition-all flex flex-col items-center justify-center gap-0.5 border ${
                          bookingDurationHours === h
                            ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] shadow'
                            : 'bg-[#161D26] text-gray-300 border-[#2A374A] hover:border-[#C5A880]/60'
                        }`}
                      >
                        <span>{h} {isEn ? (h > 1 ? 'Hours' : 'Hour') : 'Giờ'}</span>
                        <span className="text-[10px] font-mono font-normal">{(h * 500000).toLocaleString('vi-VN')} {isEn ? 'VND' : 'đ'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Bước 2: Ngày & Các Tab Khung Giờ (tự gạch ngang & disable giờ đã qua so với giờ thực) */}
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                      {isEn ? '2. Date' : '2. Ngày'}
                    </label>
                    <span className="text-[10px] font-mono text-[#C5A880] flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {isEn ? `Real time: ${nowTimeVi}` : `Giờ hiện tại: ${nowTimeVi}`}
                    </span>
                  </div>
                  <input
                    type="date"
                    min={todayStr}
                    max={maxBookingDateStr}
                    value={bookingDate}
                    onChange={(e) => {
                      setBookingDate(e.target.value);
                      setBookingErrorMsg(null);
                    }}
                    className="w-full bg-[#161D26] border border-[#2A374A] p-2 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880] font-mono"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                    {isEn ? 'Time slot' : 'Khung giờ'}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {facilityTimeSlots.map((slot: string) => {
                      const st = getLiveSlotStatus(slot);
                      const disabled = st.isPast || st.isFull || st.isUserBooked;
                      const isSelected = bookingTimeSlot === slot;
                      const timeRangeLabel = slot.split(' (')[0];
                      const shortSubLabel = st.isPast
                        ? (isEn ? 'Passed' : 'Đã qua giờ')
                        : st.isUserBooked
                        ? (isEn ? 'Booked' : 'Bạn đã đặt')
                        : st.isFull
                        ? (isEn ? 'Full' : 'Hết chỗ')
                        : (isEn ? `${st.remainingSlots}/${st.maxSlots} left` : `Còn ${st.remainingSlots}/${st.maxSlots} chỗ`);

                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setBookingTimeSlot(slot);
                            setBookingErrorMsg(null);
                          }}
                          title={slot}
                          className={`p-2 border text-center transition-all rounded-none flex flex-col items-center justify-center gap-0.5 ${
                            disabled
                              ? 'bg-[#0A0E14] border-[#1F2937] text-gray-600 cursor-not-allowed opacity-70'
                              : isSelected
                              ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold shadow cursor-pointer'
                              : 'bg-[#161D26] border-[#2A374A] text-gray-200 hover:border-[#C5A880] cursor-pointer'
                          }`}
                        >
                          <span className={`font-mono text-xs ${disabled ? 'line-through text-gray-500' : ''}`}>
                            {timeRangeLabel}
                          </span>
                          <span
                            className={`text-[9.5px] leading-tight ${
                              st.isPast
                                ? 'text-gray-500'
                                : st.isUserBooked
                                ? 'text-amber-400/90'
                                : st.isFull
                                ? 'text-rose-400/90'
                                : isSelected
                                ? 'text-[#0D1117]/80 font-semibold'
                                : 'text-emerald-400/90'
                            }`}
                          >
                            {shortSubLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Tình trạng khung giờ gọn nhẹ */}
              <div className={`px-3 py-2 border text-xs rounded-none flex items-center justify-between gap-2 transition-all ${
                currentSlotStatus.isPast
                  ? 'bg-[#141B24] border-gray-700 text-gray-400'
                  : currentSlotStatus.isUserBooked
                  ? 'bg-amber-950/30 border-amber-500/50 text-amber-200'
                  : currentSlotStatus.isFull
                  ? 'bg-rose-950/30 border-rose-500/50 text-rose-200'
                  : 'bg-[#141D29] border-[#C5A880]/40 text-gray-200'
              }`}>
                <span className="text-[11px] leading-snug">
                  {currentSlotStatus.isPast
                    ? (isEn ? 'This slot has passed — pick a later time.' : 'Khung giờ đã qua — vui lòng chọn giờ khác.')
                    : currentSlotStatus.isUserBooked
                    ? (isEn ? `Unit ${aptCode} already booked this slot.` : `Căn ${aptCode} đã đặt khung giờ này rồi.`)
                    : currentSlotStatus.isFull
                    ? (isEn ? `Slot is full (${currentLimitRule.maxSlotsPerTime} max). Try another time.` : `Khung giờ đã hết chỗ (${currentLimitRule.maxSlotsPerTime} lượt).`)
                    : (isEn ? `${currentLimitRule.descriptionEn || currentLimitRule.description}` : `${currentLimitRule.description}`)}
                </span>
                <span className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded-none border shrink-0 ${
                  currentSlotStatus.isPast
                    ? 'bg-gray-800 text-gray-400 border-gray-600'
                    : currentSlotStatus.isUserBooked
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                    : currentSlotStatus.isFull
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                } inline-flex items-center whitespace-nowrap`}>
                  {currentSlotStatus.statusBadge}
                </span>
              </div>

              {/* Thanh toán (chỉ hiện với tiện ích có phí) */}
              {(bookingFacilityId === 'fac-sauna' || bookingFacilityId === 'fac-bbq') && (
                <div className="space-y-1">
                  <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                    {isEn ? 'Payment method' : 'Cách thanh toán'}
                  </label>
                  <select
                    value={bookingPaymentMethod}
                    onChange={(e) => setBookingPaymentMethod(e.target.value)}
                    className="w-full bg-[#161D26] border border-[#2A374A] p-2 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880]"
                  >
                    <option value="Trừ vào hóa đơn sinh hoạt tháng tới">
                      {isEn ? 'Add to next month\'s bill' : 'Gộp vào hóa đơn tháng tới'}
                    </option>
                    <option value="Quét mã QR chuyển khoản ngân hàng">
                      {isEn ? 'Bank transfer via QR' : 'Chuyển khoản mã QR'}
                    </option>
                    <option value="Trừ vào số dư ví cư dân">
                      {isEn ? 'Resident wallet balance' : 'Trừ ví cư dân'}
                    </option>
                  </select>
                </div>
              )}

              {/* Bước 3: Số người & Ghi chú */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                    {isEn ? '3. Guests' : '3. Số người'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={currentLimitRule.maxGuests || 20}
                    value={bookingGuestCount}
                    onChange={(e) => setBookingGuestCount(Number(e.target.value))}
                    className="w-full bg-[#161D26] border border-[#2A374A] p-2 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880]"
                    required
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[10.5px] text-gray-300 font-semibold uppercase block">
                    {isEn ? 'Notes (optional)' : 'Ghi chú (nếu có)'}
                  </label>
                <input
                  type="text"
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                  placeholder={
                    isEn
                      ? (bookingFacilityId === 'fac-sauna' 
                          ? 'e.g. Extra towels, lemongrass oil...' 
                          : bookingFacilityId === 'fac-bbq'
                          ? 'e.g. Need 2 grills, tongs...'
                          : 'e.g. Borrow racquets or balls...')
                      : (bookingFacilityId === 'fac-sauna' 
                          ? 'VD: Thêm khăn, tinh dầu sả chanh...' 
                          : bookingFacilityId === 'fac-bbq'
                          ? 'VD: Cần 2 bếp nướng, kẹp gắp...'
                          : 'VD: Mượn vợt tennis, bóng tập...')
                  }
                  className="w-full bg-[#161D26] border border-[#2A374A] p-2 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>

              {/* Tóm tắt chi phí & quy định hủy gọn trong 2 dòng */}
              <div className="p-3 bg-[#0D1117] border border-[#222B35] rounded-none space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-gray-400">{isEn ? 'Total fee' : 'Chi phí'}</span>
                  <span className="text-[#C5A880] font-bold text-sm font-mono">
                    {bookingFacilityId === 'fac-sauna'
                      ? `${(bookingDurationHours * 500000).toLocaleString('vi-VN')} ${isEn ? `VND (${bookingDurationHours}h)` : `đ (${bookingDurationHours} giờ)`}`
                      : bookingFacilityId === 'fac-bbq'
                      ? (isEn ? '600,000 VND / slot' : '600.000 đ / ca (gồm bếp & dọn dẹp)')
                      : (isEn ? 'Free for Residents' : 'Miễn phí cho Cư Dân')}
                  </span>
                </div>

                <div className="pt-1.5 border-t border-[#1F2937] text-[11px] text-gray-400 flex items-start gap-1.5 leading-snug">
                  {(bookingFacilityId === 'fac-sauna' || bookingFacilityId === 'fac-bbq') ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5 text-[#C5A880] shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? 'Cancel >30 min before: 100% refund · Within 30 min: 50% refund · After start: no refund.'
                          : 'Hủy trước 30 phút: hoàn 100% · Trong 30 phút: hoàn 50% · Quá giờ: không hoàn.'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        {isEn
                          ? 'QR pass is ready right after booking. Please cancel if your plans change.'
                          : 'Nhận vé QR ngay để quét tại cổng. Nếu bận, hãy bấm hủy để nhường chỗ nhé.'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmittingBooking || currentSlotStatus.isFull || currentSlotStatus.isUserBooked || currentSlotStatus.isPast}
                className={`w-full h-11 px-3 text-xs font-bold uppercase rounded-none transition-all flex items-center justify-center gap-2 shadow-lg truncate ${
                  isSubmittingBooking || currentSlotStatus.isFull || currentSlotStatus.isUserBooked || currentSlotStatus.isPast
                    ? 'bg-gray-800 text-gray-500 border border-gray-700 cursor-not-allowed opacity-80'
                    : 'bg-[#C5A880] hover:bg-[#d5b991] text-[#0D1117] cursor-pointer active:scale-95'
                }`}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isSubmittingBooking
                    ? (isEn ? 'Locking Slot & Booking...' : 'Đang Khóa Giờ & Đặt Chỗ...')
                    : currentSlotStatus.isPast
                    ? (isEn ? 'Slot Passed' : 'Khung Giờ Đã Qua')
                    : currentSlotStatus.isUserBooked
                    ? (isEn ? 'Already Booked' : 'Bạn Đã Đặt Giờ Này')
                    : currentSlotStatus.isFull
                    ? (isEn ? 'Slot Full' : 'Khung Giờ Đã Hết Chỗ')
                    : (isEn ? 'Book & Get QR Pass' : 'Đặt Chỗ & Nhận Vé QR')}
                </span>
              </button>
            </form>
          </div>

          {/* Bên Phải: Quản Lý Vé Điện Tử Của Căn Hộ (6 Cột - Cân Xứng) */}
          <div className="lg:col-span-6 space-y-3.5">
            {/* Thông báo kết quả hoàn tiền nếu có */}
            {refundResultAlert && (
              <div className={`p-3 rounded-none border text-xs leading-relaxed animate-fadeIn flex items-center justify-between gap-3 ${
                refundResultAlert.type === 'success'
                  ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200'
                  : 'bg-amber-950/80 border-amber-500 text-amber-200'
              }`}>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span>{t(refundResultAlert.message)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRefundResultAlert(null)}
                  className="text-gray-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="p-4 sm:p-5 bg-[#121820] border border-[#2A374A] rounded-none space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
                <div className="text-xs uppercase tracking-wider text-[#C5A880] font-bold flex items-center gap-2">
                  <QrCode className="w-4 h-4" /> 
                  <span>{isEn ? `Your QR Passes (${bookings.length})` : `Vé Đặt Chỗ Của Bạn (${bookings.length})`}</span>
                </div>
                <div className="text-[11px] text-gray-400 font-mono">
                  {isEn ? 'Scan QR at gate' : 'Quét QR tại cổng'}
                </div>
              </div>

              {bookings.length === 0 ? (
                <div className="p-8 text-center bg-[#0D1117] border border-[#222B35] rounded-none space-y-2">
                  <div className="w-10 h-10 rounded-none bg-[#161D26] border border-[#2A374A] flex items-center justify-center mx-auto text-gray-400">
                    <Calendar className="w-5 h-5 text-[#C5A880]" />
                  </div>
                  <div className="text-xs font-bold text-white">{isEn ? 'No passes yet' : 'Chưa có vé đặt chỗ nào'}</div>
                  <div className="text-[11px] text-gray-400 max-w-sm mx-auto leading-relaxed">
                    {isEn
                      ? 'Use the form on the left to book BBQ, Sauna, or sports courts.'
                      : 'Chọn tiện ích và khung giờ bên trái để nhận vé QR ngay.'}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {bookings.map((b: FacilityBooking) => {
                    const isConfirmed = b.status === 'CONFIRMED';
                    const isCheckedIn = b.status === 'CHECKED_IN';
                    const isCancelled = b.status === 'CANCELLED';

                    return (
                      <div 
                        key={b.id}
                        className={`p-3.5 bg-[#0D1117] border rounded-none space-y-2.5 transition-all ${
                          isConfirmed ? 'border-[#2A374A]' : isCheckedIn ? 'border-emerald-500/40 bg-emerald-950/10' : 'border-gray-800 opacity-70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-bold text-white flex items-center gap-2">
                              <span>{t(b.facilityName)}</span>
                              {isCheckedIn && (
                                <span className="text-[10px] text-emerald-400 font-mono font-normal">
                                  {isEn ? '(Checked in)' : '(Đã vào cổng)'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-gray-300 mt-0.5">
                              {isEn ? 'Date:' : 'Ngày:'} <strong className="text-white">{b.bookingDate}</strong> • {isEn ? 'Slot:' : 'Giờ:'} <strong className="text-white">{b.timeSlot}</strong>
                            </div>
                            <div className="text-[10px] text-gray-400">
                              {b.bookerName} • {b.guestCount || 2} {isEn ? 'guests' : 'người'} {b.notes ? `• ${b.notes}` : ''}
                            </div>

                            {/* Thông tin phòng VIP & phí giữ chỗ */}
                            {(b.isPrivate || b.facilityId === 'fac-sauna' || b.depositAmount) && (
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="px-2 py-0.5 bg-[#C5A880]/15 text-[#C5A880] text-[9.5px] font-bold rounded-none">
                                  {isEn ? `VIP • ${b.durationHours ? `${b.durationHours}H` : 'SLOT'}` : `VIP • ${b.durationHours ? `${b.durationHours} GIỜ` : 'THEO CA'}`}
                                </span>
                                <span className="text-[10px] text-gray-300 font-mono">
                                  {isEn ? 'Fee:' : 'Phí:'} <strong className="text-[#C5A880]">{(b.depositAmount ?? 0).toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</strong>
                                </span>
                              </div>
                            )}
                          </div>

                          <span className={`px-2 py-0.5 text-[9px] font-mono font-bold rounded-none uppercase border shrink-0 ${
                            isConfirmed 
                              ? 'bg-amber-950 text-amber-300 border-amber-500/40' 
                              : isCheckedIn
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
                                : 'bg-gray-800 text-gray-400 border-gray-600'
                          } inline-flex items-center whitespace-nowrap`}>
                            {isConfirmed
                              ? (isEn ? 'CONFIRMED' : 'ĐÃ ĐẶT')
                              : isCheckedIn
                              ? (isEn ? '✓ USED' : '✓ ĐÃ VÀO CỔNG')
                              : (isEn ? '✕ CANCELLED' : '✕ ĐÃ HỦY')}
                          </span>
                        </div>

                        {/* Mã QR & Code Strip */}
                        <div className="p-2.5 bg-[#161D26] border border-[#222B35] rounded-none flex items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="text-[9px] text-gray-400 uppercase font-mono">{isEn ? 'Check-in Code' : 'Mã Vé Vào Cổng'}</div>
                            <div className="text-sm font-mono font-bold text-[#C5A880]">{b.ticketCode}</div>
                            <div className="text-[10px] text-gray-400">
                              {isCancelled
                                ? (isEn ? 'This pass was cancelled' : 'Vé này đã hủy')
                                : (isEn ? 'Show this QR code at the gate' : 'Đưa mã QR này khi vào cổng')}
                            </div>
                          </div>

                          <div className={`p-1 bg-white rounded-none shrink-0 shadow ${isCancelled ? 'opacity-30' : ''}`}>
                            <QrImage
                              value={b.ticketCode}
                              size={70}
                              alt="Ticket QR"
                              className="w-14 h-14 object-contain"
                            />
                          </div>
                        </div>

                        {/* Chi tiết hoàn tiền nếu vé đã hủy */}
                        {isCancelled && (
                          <div className="p-2.5 bg-[#141B24] border border-[#222B35] rounded-none text-xs space-y-1">
                            <div className="flex items-center gap-1.5 font-semibold">
                              {b.refundRate && b.refundRate > 0 ? (
                                <span className="text-emerald-400 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isEn ? `Refunded ${b.refundRate}% (+${(b.refundAmount || 0).toLocaleString('en-US')} VND)` : `Đã hoàn ${b.refundRate}% (+${(b.refundAmount || 0).toLocaleString('vi-VN')} đ)`}</span>
                                </span>
                              ) : (
                                <span className="text-gray-400 flex items-center gap-1">
                                  <XCircle className="w-3.5 h-3.5 text-gray-500" />
                                  <span>{isEn ? 'No refund applicable' : 'Không áp dụng hoàn tiền'}</span>
                                </span>
                              )}
                            </div>
                            {b.refundNote && (
                              <div className="text-[10.5px] text-gray-400 leading-relaxed">
                                {t(b.refundNote)}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Action buttons */}
                        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          {isConfirmed ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenRefundModal(b)}
                                className="w-full sm:w-auto h-9 px-3 bg-red-950/40 hover:bg-red-900/60 border border-red-500/40 text-red-300 text-xs font-semibold rounded-none transition-colors flex items-center justify-center gap-1.5 shadow-sm active:scale-95 truncate"
                              >
                                <RotateCcw className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                <span className="truncate">{isEn ? 'Cancel & Refund' : 'Hủy & Hoàn Tiền'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleCheckinTicket(b.ticketCode)}
                                className="w-full sm:w-auto h-9 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-none transition-colors flex items-center justify-center gap-1.5 shadow active:scale-95 truncate"
                              >
                                <DoorOpen className="w-3.5 h-3.5 shrink-0" /> 
                                <span className="truncate">{isEn ? 'Check In Now' : 'Quét Vé Vào Cổng'}</span>
                              </button>
                            </>
                          ) : (
                            <span className="text-[10px] text-gray-500 italic">
                              {isCheckedIn
                                ? (isEn ? 'Pass used successfully.' : 'Vé đã sử dụng thành công.')
                                : (isEn ? 'Booking cancelled.' : 'Lịch đặt đã hủy.')}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
