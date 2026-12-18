'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { 
  Sun, 
  Utensils, 
  KeyRound, 
  Moon, 
  Sparkles, 
  ArrowRight, 
  ShieldCheck, 
  Eye, 
  Activity, 
  Zap, 
  Car, 
  Clock, 
  CheckCircle2, 
  Layers, 
  ScanFace,
  QrCode,
  Droplets,
  Building2
} from 'lucide-react';
import { useTheme } from '@/lib/themeContext';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';

interface DayMilestone {
  id: string;
  timeSlot: string;
  timeLabel: string;
  periodName: string;
  headline: string;
  story: string;
  icon: any;
  techSpecs: { label: string; value: string }[];
  portalTab: string;
  actionText: string;
  visualWidget: {
    badge: string;
    title: string;
    subtitle: string;
    statusColor: string;
    details: { icon: any; text: string }[];
  };
}

export default function SmartTechSection() {
  const { theme } = useTheme();
  const { currentUser, isAuthenticated } = useAuth();
  const { t, isEn, language } = useLanguage();
  const isDark = theme === 'dark';

  const [activeSlot, setActiveSlot] = useState<string>('morning');

  const milestones: DayMilestone[] = [
    {
      id: 'morning',
      timeSlot: '06:30',
      timeLabel: '06:30 AM',
      periodName: isEn ? 'Fresh Start & Touchless Access' : 'Khởi Đầu & Ra Vào Không Chạm',
      headline: isEn ? 'FaceID 1:N Login & Smart Home' : 'Đăng Nhập FaceID & Nhà Thông Minh',
      story: isEn 
        ? 'Trigger one-touch Smart Home scenes (Home, Eco, Movie) synced directly with the apartment database. Log into the resident portal in seconds with passwordless FaceID 1:N, and flip the digital resident card for a dynamic QR code that refreshes every 60 seconds.'
        : 'Kích hoạt nhanh các ngữ cảnh Nhà Thông Minh 1 chạm (Về Nhà, Tiết Kiệm, Xem Phim) đồng bộ trạng thái thật về cơ sở dữ liệu. Cư dân đăng nhập cổng trực tuyến bằng FaceID 1:N không cần mật khẩu và sử dụng thẻ cư dân điện tử kèm mã QR động tự đổi mới mỗi 60 giây.',
      icon: Sun,
      techSpecs: [
        { label: isEn ? 'FaceID 1:N Login' : 'Đăng Nhập FaceID 1:N', value: isEn ? 'Passwordless AI' : 'Không Cần Mật Khẩu' },
        { label: isEn ? 'Dynamic Resident QR' : 'Thẻ QR Cư Dân Động', value: isEn ? 'Refreshes Every 60s' : 'Đổi Mới Mỗi 60 Giây' },
        { label: isEn ? 'Smart Home Scene' : 'Ngữ Cảnh Smart Home', value: isEn ? '1-Touch Sync' : 'Đồng Bộ 1 Chạm' }
      ],
      portalTab: 'resident-smarthome',
      actionText: isEn ? 'Experience Smart Home Living' : 'Trải Nghiệm Smart Home Căn Hộ',
      visualWidget: {
        badge: isEn ? 'BIOMETRIC & SMART ACCESS' : 'ĐỊNH DANH & RA VÀO THÔNG MINH',
        title: isEn ? 'FaceID AI & Digital Resident Card' : 'FaceID AI & Thẻ Cư Dân Điện Tử',
        subtitle: isEn ? '4 Towers The Tropical (BS-07 – BS-10) • Beverly Solari' : '4 tòa nhà The Tropical (BS-07 – BS-10) • Beverly Solari',
        statusColor: 'emerald',
        details: [
          { icon: ScanFace, text: isEn ? 'FaceID 1:N: 4-angle e-KYC verified by Management' : 'FaceID 1:N: Xác thực 4 góc & Ban Quản Lý phê duyệt' },
          { icon: QrCode, text: isEn ? 'Dynamic QR Card: Auto-refreshes every 60 seconds' : 'Thẻ QR động: Tự động làm mới mỗi 60 giây chống sao chụp' },
          { icon: Car, text: isEn ? 'Parking B1–B2: Synced license plates & 4 CCTV views' : 'Bãi đỗ xe B1–B2: Đồng bộ biển số & 4 góc camera giám sát' }
        ]
      }
    },
    {
      id: 'noon',
      timeSlot: '12:00',
      timeLabel: '12:00 PM',
      periodName: isEn ? 'Resort Amenities & AI Assistant' : 'Tiện Ích 5 Sao & Trợ Lý AI',
      headline: isEn ? '14 Resort Amenities & AI Concierge' : '14 Tiện Ích Nội Khu & AI Concierge',
      story: isEn 
        ? 'Browse and filter 14 resort-style amenities including the tropical pool, Sky BBQ, sports courts, and VIP sauna. Pick an open time slot and receive a digital QR pass instantly, or ask Skyline AI Concierge to look up real apartment bills and navigate directly to payment.'
        : 'Khám phá và lọc nhanh 14 tiện ích nội khu chuẩn resort như bể bơi nhiệt đới, vườn nướng BBQ, sân thể thao và xông hơi VIP. Cư dân chọn khung giờ trống để nhận vé QR điện tử, hoặc hỏi trực tiếp trợ lý AI Concierge tra cứu hóa đơn thật và chuyển thẳng sang trang thanh toán.',
      icon: Utensils,
      techSpecs: [
        { label: isEn ? 'Resort Amenities' : 'Hệ Thống Tiện Ích', value: isEn ? '14 On-Site Zones' : '14 Tiện Ích Nội Khu' },
        { label: isEn ? 'Booking & Entry' : 'Đặt Chỗ & Vào Cổng', value: isEn ? 'Instant QR Pass' : 'Vé QR Điện Tử' },
        { label: isEn ? 'AI Concierge 24/7' : 'Trợ Lý AI 24/7', value: isEn ? 'Live Data & Actions' : 'Dữ Liệu Thật & Điều Hướng' }
      ],
      portalTab: 'resident-facilities',
      actionText: isEn ? 'Explore Amenity Booking' : 'Khám Phá Đặt Chỗ Tiện Ích',
      visualWidget: {
        badge: isEn ? 'DIGITAL AMENITY PASS SYSTEM' : 'HỆ THỐNG VÉ ĐIỆN TỬ TIỆN ÍCH',
        title: isEn ? 'Amenity Booking & AI Concierge' : 'Đặt Chỗ Tiện Ích & Trợ Lý AI',
        subtitle: isEn ? 'The Tropical • Beverly Solari' : 'The Tropical • Phân khu Beverly Solari',
        statusColor: 'amber',
        details: [
          { icon: QrCode, text: isEn ? 'QR Check-in Pass: Generated immediately after booking' : 'Vé QR Check-in: Xuất tự động ngay sau khi đặt chỗ' },
          { icon: Clock, text: isEn ? 'Flexible Slots: Pool, BBQ, Sports & VIP Sauna' : 'Khung giờ linh hoạt: Hồ bơi, BBQ, Thể thao & Xông hơi VIP' },
          { icon: CheckCircle2, text: isEn ? 'AI Concierge: Queries live bills & opens payment directly' : 'AI Concierge: Tra cứu hóa đơn thật & mở trang thanh toán' }
        ]
      }
    },
    {
      id: 'evening',
      timeSlot: '18:30',
      timeLabel: '06:30 PM',
      periodName: isEn ? 'Guest Passes & Transparent Billing' : 'Đón Khách QR & Hóa Đơn Minh Bạch',
      headline: isEn ? 'Visitor QR Pass & Temp Door PIN' : 'Tạo Mã QR Đón Khách & PIN Tạm Thời',
      story: isEn 
        ? 'When hosting guests, generate an official visitor QR pass paired with a 6-digit lookup PIN valid from 1 to 24 hours. Share it via Zalo, Messenger, link, or downloadable PNG card for fast reception check-in, and issue a temporary door PIN right inside Smart Home.'
        : 'Khi có khách đến thăm, chủ hộ tạo nhanh thẻ QR đón khách kèm mã PIN 6 số với thời hạn linh hoạt từ 1 đến 24 giờ. Dễ dàng chia sẻ qua Zalo, Messenger, liên kết hoặc tải ảnh thẻ PNG để khách quét tại bàn lễ tân, đồng thời cấp mã PIN mở cửa tạm thời ngay trong mục Nhà Thông Minh.',
      icon: KeyRound,
      techSpecs: [
        { label: isEn ? 'Visitor Pass' : 'Thẻ Mời Khách', value: isEn ? 'QR + 6-Digit PIN' : 'QR + Mã PIN 6 Số' },
        { label: isEn ? 'Flexible Validity' : 'Thời Hạn Linh Hoạt', value: isEn ? '1 – 24 Hours' : '1 – 24 Giờ' },
        { label: isEn ? 'Quick Sharing' : 'Chia Sẻ Nhanh', value: isEn ? 'Zalo / Link / PNG' : 'Zalo / Link / Ảnh PNG' }
      ],
      portalTab: 'resident-home',
      actionText: isEn ? 'Open Resident Portal' : 'Mở Cổng Cư Dân',
      visualWidget: {
        badge: isEn ? 'VISITOR & RECEPTION CONTROL' : 'KIỂM SOÁT KHÁCH TẠI LỄ TÂN',
        title: isEn ? 'Digital Visitor Pass & PIN' : 'Thẻ Đón Khách Điện Tử & PIN',
        subtitle: isEn ? 'Reception Lobby • The Tropical (BS-07 – BS-10)' : 'Sảnh lễ tân • 4 tòa nhà The Tropical',
        statusColor: 'emerald',
        details: [
          { icon: QrCode, text: isEn ? 'Guest Pass: Scan QR or read 6-digit PIN at reception' : 'Thẻ Khách: Quét mã QR hoặc đọc PIN 6 số tại lễ tân' },
          { icon: KeyRound, text: isEn ? 'Temporary Door PIN: Created inside Smart Home tab' : 'Mã PIN cửa tạm thời: Cấp trực tiếp trong Nhà Thông Minh' },
          { icon: Eye, text: isEn ? 'Privacy First: No unnecessary visitor profile stored' : 'Bảo mật: Không lưu trữ hồ sơ cá nhân thừa của khách' }
        ]
      }
    },
    {
      id: 'night',
      timeSlot: '23:00',
      timeLabel: '11:00 PM',
      periodName: isEn ? 'AI Billing & Automated Maintenance' : 'Hóa Đơn AI & Sửa Chữa Tự Động',
      headline: isEn ? 'AI OCR, VietQR SePay & Auto-Dispatch' : 'AI OCR, VietQR SePay & Điều Phối KTV',
      story: isEn 
        ? 'Monthly fees are transparently split into 3 funds with VietQR linked to SePay for automatic settlement. AI Vision OCR reads electric & water meter photos, while repair tickets with photos are automatically triaged, dispatched to available technicians, and verified by AI before closing.'
        : 'Hóa đơn hàng tháng tách minh bạch 3 quỹ, tích hợp VietQR liên kết SePay tự động gạch nợ khi có biến động số dư. AI Vision OCR hỗ trợ đọc ảnh chỉ số đồng hồ điện nước; khi cư dân gửi ảnh báo hỏng, AI tự phân loại, điều phối kỹ thuật viên 24/7 và thẩm định ảnh nghiệm thu trước khi đóng phiếu.',
      icon: Moon,
      techSpecs: [
        { label: isEn ? 'AI Vision OCR' : 'AI Vision OCR', value: isEn ? 'Meter Reading & Verify' : 'Đọc Số & Thẩm Định Ảnh' },
        { label: isEn ? 'Auto Settlement' : 'Gạch Nợ Tự Động', value: 'VietQR × SePay' },
        { label: isEn ? 'Technical Hotline' : 'Hotline Kỹ Thuật', value: '1900 8899 (24/7)' }
      ],
      portalTab: 'resident-tickets',
      actionText: isEn ? 'Request Technical Service' : 'Gửi Yêu Cầu Sửa Chữa',
      visualWidget: {
        badge: isEn ? 'AI OPERATIONS AUTOMATION' : 'TỰ ĐỘNG HÓA VẬN HÀNH BẰNG AI',
        title: isEn ? 'Billing & Maintenance AI Core' : 'Lõi AI Hóa Đơn & Điều Phối Sự Cố',
        subtitle: isEn ? 'Unified operations across 4 towers of The Tropical' : 'Vận hành đồng bộ 4 tòa nhà The Tropical',
        statusColor: 'emerald',
        details: [
          { icon: Zap, text: isEn ? 'AI Vision OCR: Reads meter photos & flags anomalies' : 'AI Vision OCR: Đọc ảnh đồng hồ điện nước & soát bất thường' },
          { icon: Droplets, text: isEn ? 'Auto-Dispatch 24/7: AI assigns technician & verifies fix' : 'AI Phân Công 24/7: Tự gán KTV & thẩm định ảnh sau sửa' },
          { icon: ShieldCheck, text: isEn ? 'Audit Log: Records every automated AI decision' : 'Nhật ký AI: Ghi nhận minh bạch mọi phiên tự động hóa' }
        ]
      }
    }
  ];

  const current = milestones.find((m) => m.id === activeSlot) || milestones[0];
  const CurrentIcon = current.icon;

  const handlePortalRedirect = (tab: string) => {
    if (isAuthenticated) {
      return `/portal?tab=${tab}`;
    }
    return '/portal';
  };

  return (
    <section id="smart-tech" key={language} className={`py-20 sm:py-24 border-b scroll-mt-20 relative overflow-hidden transition-colors duration-300 ${
      isDark ? 'bg-[#0A0E14] text-white border-[#1E293B]' : 'bg-[#F8FAFC] text-gray-900 border-gray-200'
    }`}>
      {/* Background Subtle Gradient */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-[#C5A880]/5 rounded-none blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
        {/* Section Header */}
        <div className="max-w-3xl mb-12 sm:mb-16 space-y-3">
          <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-none text-[11px] font-mono uppercase tracking-[0.2em] ${
            isDark 
              ? 'bg-[#161F2E] border border-[#C5A880]/40 text-[#C5A880]' 
              : 'bg-white border border-[#C5A880]/60 text-amber-800 shadow-sm'
          }`}>
            <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>{t('Chu Trình Tự Động Hóa 24/7', '24/7 Automation Lifecycle')}</span>
          </div>
          <h2 className={`text-3xl sm:text-4xl lg:text-5xl font-serif font-bold tracking-tight ${
            isDark ? 'text-[#FAFAFA]' : 'text-[#0D1117]'
          }`}>
            {t('Một Ngày Trải Nghiệm Chuẩn Sống Đẳng Cấp Cùng Lõi AI', 'A Day of Luxury Living Powered by AI Core')}
          </h2>
          <p className={`text-sm sm:text-base font-light leading-relaxed ${
            isDark ? 'text-gray-300' : 'text-gray-600'
          }`}>
            {t(
              'Không chỉ là những thiết bị công nghệ rời rạc, Skyline liên kết toàn diện từ căn hộ thông minh, tiện ích cư dân đến hệ thống quản trị vận hành 4 tòa nhà The Tropical trong từng khoảnh khắc nhịp sống.',
              'Beyond isolated smart gadgets, Skyline seamlessly integrates infrastructure from smart apartments to the 4-tower management system of The Tropical throughout every resident moment.'
            )}
          </p>
        </div>

        {/* 1. TIMELINE INTERACTIVE SELECTOR TABS */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 mb-8 sm:mb-10">
          {milestones.map((m) => {
            const Icon = m.icon;
            const isActive = m.id === activeSlot;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveSlot(m.id)}
                className={`p-3.5 sm:p-4 text-left transition-all duration-300 rounded-none border flex flex-col justify-between group cursor-pointer ${
                  isActive
                    ? isDark
                      ? 'bg-[#141B24] border-[#C5A880] shadow-[0_10px_25px_rgba(0,0,0,0.6)] text-white'
                      : 'bg-white border-[#C5A880] ring-1 ring-[#C5A880] shadow-[0_10px_25px_rgba(124,94,54,0.14)] text-[#141920]'
                    : isDark
                      ? 'bg-[#0E131B]/80 border-[#222B35] hover:border-[#C5A880]/50 text-gray-400 hover:text-white'
                      : 'bg-white border-gray-200 hover:border-[#C5A880] text-gray-600 hover:text-gray-900 shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-none border ${
                    isActive
                      ? 'bg-[#C5A880] text-[#0A0E14] border-[#C5A880]'
                      : isDark
                        ? 'bg-[#0A0E14]/50 border-white/10 text-[#C5A880]'
                        : 'bg-amber-50 border-[#C5A880]/40 text-[#9A7B4F]'
                  } inline-flex items-center whitespace-nowrap`}>
                    {m.timeSlot}
                  </span>
                  <Icon className={`w-4 h-4 transition-colors ${
                    isActive
                      ? isDark ? 'text-[#C5A880]' : 'text-[#7C5E36]'
                      : 'text-gray-500 group-hover:text-[#C5A880]'
                  }`} />
                </div>
                <div>
                  <div className={`text-xs sm:text-sm font-serif font-bold line-clamp-2 leading-tight min-h-[2.25rem] flex items-center ${
                    isActive
                      ? isDark ? 'text-white' : 'text-[#141920]'
                      : isDark ? 'text-gray-300' : 'text-gray-800'
                  }`} title={m.periodName}>
                    {m.periodName}
                  </div>
                  <div className="text-[11px] text-gray-500 font-light truncate mt-0.5">
                    {m.timeLabel}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* 2. ACTIVE STAGE SHOWCASE (2 Columns: Story & High-Tech Widget) */}
        <div 
          key={`${language}-${activeSlot}`}
          className={`border p-6 sm:p-8 lg:p-10 rounded-none shadow-2xl transition-all duration-500 ${
            isDark 
              ? 'border-[#C5A880]/30 bg-[#0E131B] text-white' 
              : 'border-gray-200 bg-white shadow-xl'
          }`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left: Narrative & Specifications */}
            <div className="lg:col-span-7 space-y-6">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 border flex items-center justify-center rounded-none shadow shrink-0 ${
                  isDark
                    ? 'bg-[#16202D] border-[#C5A880]/40 text-[#C5A880]'
                    : 'bg-[#EFECE5] border-[#C5A880]/60 text-[#7C5E36]'
                }`}>
                  <CurrentIcon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-widest text-[#C5A880] font-bold">
                    {t('Khung Giờ', 'Timeslot')} {current.timeLabel} • {current.periodName}
                  </div>
                  <h3 className={`text-xl sm:text-2xl lg:text-3xl font-serif font-bold leading-snug ${isDark ? 'text-white' : 'text-gray-900'}`}>
                    {current.headline}
                  </h3>
                </div>
              </div>

              <p className={`text-sm sm:text-base font-light leading-relaxed ${isDark ? 'text-gray-300' : 'text-gray-600'}`}>
                {current.story}
              </p>

              {/* Technical Spec Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {current.techSpecs.map((spec, sIdx) => (
                  <div 
                    key={sIdx}
                    className={`p-3 border rounded-none space-y-1 min-w-0 ${isDark ? 'bg-[#141B24] border-white/5' : 'bg-slate-50 border-gray-200'}`}
                  >
                    <div className={`text-[10px] uppercase font-mono tracking-wider break-words leading-tight ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                      {spec.label}
                    </div>
                    <div className={`text-sm sm:text-base font-serif font-bold break-words leading-snug ${isDark ? 'text-[#C5A880]' : 'text-[#8C6D46]'}`}>
                      {spec.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* CTA Link */}
              <div className="pt-2 flex items-center gap-4">
                <Link
                  href={handlePortalRedirect(current.portalTab)}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs uppercase font-bold tracking-wider transition-all rounded-none shadow hover:shadow-lg active:scale-95 whitespace-nowrap ${
                    isDark ? 'bg-[#C5A880] hover:bg-white text-[#0A0E14]' : 'bg-[#0A0E14] hover:bg-[#C5A880] text-white hover:text-[#0A0E14]'
                  }`}
                >
                  <span>{current.actionText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <span className={`text-[11px] font-mono hidden sm:inline ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                  {t('Tích hợp 4 tòa nhà The Tropical', 'Integrated across 4 towers of The Tropical')}
                </span>
              </div>
            </div>

            {/* Right: High-Tech Telemetry Mockup Frame */}
            <div className="lg:col-span-5">
              <div className={`border p-5 sm:p-6 rounded-none shadow-2xl space-y-5 relative overflow-hidden ${
                isDark ? 'border-[#C5A880]/35 bg-[#141B24]' : 'border-[#C5A880]/40 bg-slate-50'
              }`}>
                {/* Ambient glow */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#C5A880]/10 rounded-none blur-2xl pointer-events-none" />

                {/* Widget Header */}
                <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-white/10' : 'border-gray-200'}`}>
                  <div>
                    <div className={`text-[9px] font-mono font-bold uppercase tracking-widest ${isDark ? 'text-[#C5A880]' : 'text-[#9A7B4F]'}`}>
                      {current.visualWidget.badge}
                    </div>
                    <div className={`text-sm font-serif font-bold mt-0.5 ${isDark ? 'text-white' : 'text-gray-900'}`}>
                      {current.visualWidget.title}
                    </div>
                  </div>
                  <div className={`flex items-center gap-1.5 px-2 py-0.5 border text-[10px] font-mono font-bold rounded-none shrink-0 ${
                    isDark
                      ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-400'
                      : 'bg-emerald-50 border-emerald-600/30 text-emerald-700'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-none animate-pulse ${isDark ? 'bg-emerald-400' : 'bg-emerald-600'}`}></span>
                    <span>{t('TRỰC TUYẾN', 'ONLINE')}</span>
                  </div>
                </div>

                <div className={`text-xs font-light break-words ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                  {current.visualWidget.subtitle}
                </div>

                {/* Detail Status Rows */}
                <div className="space-y-2.5">
                  {current.visualWidget.details.map((item, dIdx) => {
                    const ItemIcon = item.icon;
                    return (
                      <div 
                        key={dIdx}
                        className={`flex items-start gap-2.5 p-3 border rounded-none text-xs ${
                          isDark ? 'bg-[#0E131B] border-white/5 text-gray-300' : 'bg-white border-gray-200 text-gray-700'
                        }`}
                      >
                        <ItemIcon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${isDark ? 'text-[#C5A880]' : 'text-[#9A7B4F]'}`} />
                        <span className="leading-relaxed break-words">{item.text}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Footer Security Badge */}
                <div className={`pt-2 border-t flex items-center justify-between text-[10px] font-mono ${
                  isDark ? 'border-white/5 text-gray-400' : 'border-gray-200 text-gray-500'
                }`}>
                  <span className="flex items-center gap-1">
                    <ShieldCheck className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
                    {t('Đồng bộ dữ liệu thời gian thực', 'Real-time Data Sync')}
                  </span>
                  <span>{t('Skyline Smart Residence', 'Skyline Smart Residence')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
