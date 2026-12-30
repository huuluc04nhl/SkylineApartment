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
import { User, SUPABASE_ASSETS_BASE } from '@/lib/dataStore';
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
  syncFacilityAccessStateFromDb,
  createFacilityBooking,
  cancelFacilityBooking,
  cancelFacilityBookingWithRefund,
  calculateRefundEstimate,
  getFacilityMonthlyQuota,
  getFacilitySlotStatus,
  FACILITY_LIMIT_RULES,
  isTimeSlotOverlap,
  FacilityCheckinLog,
  FacilityBooking
} from '@/lib/facilityStore';
import {
  FACILITY_OPERATING_HOURS,
  getMaxBookingDateISO,
  validateBookingDateAndSlot,
} from '@/lib/bookingValidation';
import { getVietnamNow } from '@/lib/realtimeClock';

interface SmartFacilityPassProps {
  currentUser: User;
  onNavigateModule?: (moduleId: string) => void;
}

import type { FacilityAmenityItem, FacilityContext } from './smartFacilityTypes';
import SmartFacilityBookingTabView from './SmartFacilityBookingTabView';
import SmartFacilityLogsAndModals from './SmartFacilityLogsAndModals';
export default function SmartFacilityPass({ currentUser, onNavigateModule }: SmartFacilityPassProps) {
  const { t, isEn } = useLanguage();
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const isOwner = currentUser.role === 'OWNER';
  const userName = currentUser?.full_name || 'Cư Dân';

  // 3 Chức năng rõ ràng (hỗ trợ trỏ thẳng từ chatbot AI qua ?subtab=BOOKING)
  const [activeTab, setActiveTab] = useState<'DISCOVER' | 'BOOKING' | 'LOGS'>(() => {
    if (typeof window !== 'undefined') {
      const sub = new URLSearchParams(window.location.search).get('subtab');
      if (sub === 'BOOKING' || sub === 'LOGS' || sub === 'DISCOVER') return sub;
    }
    return 'DISCOVER';
  });

  useEffect(() => {
    const handleSubtab = (ev: Event) => {
      const detail = (ev as CustomEvent<{ moduleId?: string; subtab?: string }>).detail;
      if (detail?.moduleId === 'resident-facilities' && (detail.subtab === 'BOOKING' || detail.subtab === 'LOGS' || detail.subtab === 'DISCOVER')) {
        setActiveTab(detail.subtab);
      }
    };
    window.addEventListener('skyline_focus_subtab', handleSubtab);
    return () => window.removeEventListener('skyline_focus_subtab', handleSubtab);
  }, []);
  const [filterCategory, setFilterCategory] = useState<'ALL' | 'SPORTS' | 'WELLNESS' | 'PARTY' | 'PARK'>('ALL');
  const [logFilter, setLogFilter] = useState<string>('ALL');

  // Modal State
  const [showSmartCardModal, setShowSmartCardModal] = useState(false);
  const [turnstileModalFac, setTurnstileModalFac] = useState<FacilityAmenityItem | null>(null);
  const [turnstileMethod, setTurnstileMethod] = useState<'NFC' | 'FACE_ID'>('NFC');
  const [isTurnstileScanning, setIsTurnstileScanning] = useState(false);
  const [turnstileSuccessMsg, setTurnstileSuccessMsg] = useState<string | null>(null);
  const [turnstileErrorMsg, setTurnstileErrorMsg] = useState<string | null>(null);
  const [hasApprovedFaceId, setHasApprovedFaceId] = useState(false);
  const [quotaByFacility, setQuotaByFacility] = useState<Record<string, { used: number; remaining: number; max: number; name: string }>>({});
  const [dbFacilityImages, setDbFacilityImages] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    try {
      const sb = createSupabaseBrowserClient();
      sb.from('facilities')
        .select('id, hero_image_url')
        .then(({ data }) => {
          if (!active || !Array.isArray(data)) return;
          const map: Record<string, string> = {};
          for (const row of data) {
            if (row.id && row.hero_image_url) {
              map[row.id] = row.hero_image_url;
            }
          }
          setDbFacilityImages(map);
        });
    } catch {
      // Fallback to SUPABASE_ASSETS_BASE URLs
    }
    return () => {
      active = false;
    };
  }, []);

  // 14 tiện ích chuẩn phân khu The Tropical Vinhomes Grand Park (đồng bộ ảnh Supabase Storage)
  const amenitiesList = [
    // ===== SPORTS =====
    {
      id: 'fac-pool-resort',
      name: 'Bể Bơi Nhiệt Đới Resort',
      category: 'SPORTS',
      location: 'Trung Tâm Phân Khu (Giữa BS-08/BS-09)',
      hours: '06:00 - 22:00',
      density: 'Ozone xử lý • 29°C',
      temp: 'Chuẩn Resort 5★',
      image: dbFacilityImages['fac-pool-resort'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-pool-resort.jpg`,
      icon: Waves,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Vào Tự Do (NFC / FaceID)',
      price: 'Miễn phí theo Thẻ Cư Dân'
    },
    {
      id: 'fac-pool-malibu',
      name: 'Bể Bơi Malibu California',
      category: 'SPORTS',
      location: 'Cụm Phía Tây (Cạnh Sân Thể Thao BS-10)',
      hours: '06:00 - 21:30',
      density: 'Phong cách Bờ Tây nước Mỹ',
      temp: 'Ozone lọc 3 cấp',
      image: dbFacilityImages['fac-pool-malibu'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-pool-malibu.jpg`,
      icon: Waves,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Vào Tự Do (NFC / FaceID)',
      price: 'Miễn phí theo Thẻ Cư Dân'
    },
    {
      id: 'fac-gym',
      name: 'Phòng Gym Technogym',
      category: 'SPORTS',
      location: 'Tầng 3 (Khu Thể Thao)',
      hours: 'Mở cửa 24/7',
      density: '38% (Bình thường)',
      temp: '22°C • Điều hòa ion',
      image: dbFacilityImages['fac-gym'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-gym.jpg`,
      icon: Dumbbell,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Vào Tự Do 24/7',
      price: 'Miễn phí theo Thẻ Cư Dân'
    },
    {
      id: 'fac-gym-outdoor',
      name: 'Sân Gym Ngoài Trời',
      category: 'SPORTS',
      location: 'Cạnh BS-09 (Phía Đông Hồ Bơi)',
      hours: '06:00 - 21:30',
      density: 'Máy tập đa năng ngoài trời',
      temp: 'Trời thoáng mát',
      image: dbFacilityImages['fac-gym-outdoor'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-gym-outdoor.jpg`,
      icon: Dumbbell,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Vào Tự Do (Không cần thẻ)',
      price: 'Hoàn toàn miễn phí'
    },
    {
      id: 'fac-sports-malibu',
      name: 'Sân Thể Thao Malibu (Tennis & Bóng Rổ)',
      category: 'SPORTS',
      location: 'Cụm Malibu Phía Tây (BS-10)',
      hours: '06:00 - 21:30',
      density: 'Sân Tennis ATP + Sân Bóng Rổ FIBA',
      temp: 'Đèn chiếu sáng ban đêm',
      image: dbFacilityImages['fac-sports-malibu'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-sports-malibu.jpg`,
      icon: Flame,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đặt Sân Giữ Chỗ (Tab Đặt Chỗ)',
      price: '150.000 đ / giờ'
    },
    {
      id: 'fac-yoga',
      name: 'Sân Yoga Ngoài Trời & Thiền',
      category: 'WELLNESS',
      location: 'Cạnh BS-07 (Liền kề Phố Cọ Rodeo)',
      hours: '06:00 - 20:00',
      density: 'Thảm tập ngoài trời, yên tĩnh',
      temp: 'Cây xanh thoáng mát',
      image: dbFacilityImages['fac-yoga'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-yoga.jpg`,
      icon: Smile,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đăng Ký Khung Giờ (Tab Đặt Chỗ)',
      price: 'Miễn phí theo Thẻ Cư Dân'
    },
    {
      id: 'fac-sauna',
      name: 'Phòng Xông Hơi Đá Muối VIP',
      category: 'WELLNESS',
      location: 'Tầng 3 (Khu Chăm Sóc Sức Khỏe)',
      hours: '09:00 - 21:00 (Theo giờ đặt)',
      density: 'Phòng riêng gia đình',
      temp: '48°C • Tinh dầu Himalaya',
      image: dbFacilityImages['fac-sauna'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-sauna.jpg`,
      icon: Flame,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đặt Phòng VIP (Tối Đa 2 Người)',
      price: '500.000 đ / giờ (phòng riêng)'
    },
    {
      id: 'fac-kids',
      name: 'Khu Vui Chơi Trẻ Em',
      category: 'WELLNESS',
      location: 'Tầng 1 (Sảnh Chung Cư BS-07) & Ngoài Trời',
      hours: '07:00 - 21:00',
      density: '30% (Vừa)',
      temp: '24°C • Sàn kháng khuẩn nhập khẩu',
      image: dbFacilityImages['fac-kids'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-kids.jpg`,
      icon: Smile,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Vào Tự Do (Trẻ Em & Gia Đình)',
      price: 'Miễn phí theo Thẻ Cư Dân'
    },
    // ===== PARK & GARDEN =====
    {
      id: 'fac-rodeo-street',
      name: 'Phố Cọ Rodeo & Dạo Bộ',
      category: 'PARK',
      location: 'Liền Kề BS-07 (Trục Phía Tây)',
      hours: '00:00 - 24:00 (Mở cửa cả ngày)',
      density: 'Shophouse & Cà phê nhiệt đới',
      temp: 'Bóng cọ tự nhiên thoáng mát',
      image: dbFacilityImages['fac-rodeo-street'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-rodeo-street.jpg`,
      icon: UtensilsCrossed,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Không Gian Công Cộng',
      price: 'Tự do ra vào cả ngày'
    },
    {
      id: 'fac-california-garden',
      name: 'Vườn California & Dạo Bộ',
      category: 'PARK',
      location: 'Giữa BS-07 & BS-08 (Trung Tâm)',
      hours: '06:00 - 22:00',
      density: 'Cảnh quan cây xanh Bờ Tây',
      temp: 'Hệ thống tưới nhỏ giọt tự động',
      image: dbFacilityImages['fac-california-garden'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-california-garden.jpg`,
      icon: Trees,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Không Gian Xanh Công Cộng',
      price: 'Tự do ra vào cả ngày'
    },
    {
      id: 'fac-stream-waterfall',
      name: 'Suối Bậc Thang & Thác Cảnh Quan',
      category: 'PARK',
      location: 'Trung Tâm Phân Khu (Ven Hồ Bơi)',
      hours: '06:00 - 23:00',
      density: 'Hệ thống thác nước tự động',
      temp: 'Âm thanh suối tự nhiên',
      image: dbFacilityImages['fac-stream-waterfall'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-stream-waterfall.jpg`,
      icon: Waves,
      accessType: 'FREE_ENTRY',
      accessBadge: 'Không Gian Công Cộng',
      price: 'Tự do ngắm cảnh & chụp ảnh'
    },
    {
      id: 'fac-cabana',
      name: 'Chòi Nghỉ Cabana Ven Hồ',
      category: 'PARK',
      location: 'Ven Hồ Bơi Resort BS-09',
      hours: '08:00 - 21:00 (Đặt trước)',
      density: 'Chòi riêng tư, view hồ bơi',
      temp: 'Mái lá tự nhiên chống nắng',
      image: dbFacilityImages['fac-cabana'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-cabana.jpg`,
      icon: Smile,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đặt Chòi Riêng (Tối Đa 4 Người)',
      price: 'Miễn phí • Đặt trước'
    },
    // ===== PARTY =====
    {
      id: 'fac-bbq',
      name: 'Vườn Tiệc Nướng BBQ Sân Thượng',
      category: 'PARTY',
      location: 'Tầng 25 (Khu Vườn Nướng Ngoài Trời)',
      hours: '17:00 - 23:00 (Theo ca)',
      density: 'Sẵn sàng 4/6 khu bếp Weber',
      temp: 'View Panorama 360° toàn khu',
      image: dbFacilityImages['fac-bbq'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-bbq.jpg`,
      icon: UtensilsCrossed,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đăng Ký Theo Ca Tiệc',
      price: '600.000 đ / ca 3 giờ (gồm bếp Weber)'
    },
    {
      id: 'fac-multipurpose-lawn',
      name: 'Sân Cỏ Đa Năng Y-01 (Malibu)',
      category: 'PARTY',
      location: 'Cụm Malibu Phía Tây (Cạnh BS-10)',
      hours: '07:00 - 21:00',
      density: '800m² cỏ nhân tạo thế hệ 4',
      temp: 'Hệ thống thoát nước tự động',
      image: dbFacilityImages['fac-multipurpose-lawn'] || `${SUPABASE_ASSETS_BASE}/facilities/fac-multipurpose-lawn.jpg`,
      icon: Flame,
      accessType: 'BOOKING_REQUIRED',
      accessBadge: 'Đặt Sân Nhóm (≤ 20 Người)',
      price: '200.000 đ / giờ'
    },
  ];

  // Dữ liệu thực tế từ Store (Không dữ liệu ảo)
  const [accessLogs, setAccessLogs] = useState<FacilityCheckinLog[]>(() => getFacilityCheckinLogs(aptCode));
  const [bookings, setBookings] = useState<FacilityBooking[]>(() => getFacilityBookings(aptCode));
  const [quota, setQuota] = useState(() => getFacilityMonthlyQuota(aptCode));

  // State Form đặt chỗ (dùng giờ Việt Nam thực cập nhật mỗi 30 giây)
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const vnNowInfo = getVietnamNow(nowTick);
  const todayStr = vnNowInfo.dateIso;
  const nowTimeVi = vnNowInfo.timeVi;
  const maxBookingDateStr = getMaxBookingDateISO(30, nowTick);
  const [bookingFacilityId, setBookingFacilityId] = useState('fac-sauna');
  const [bookingDate, setBookingDate] = useState(todayStr);
  const [bookingTimeSlot, setBookingTimeSlot] = useState('18:00 - 20:00 (Buổi tối VIP - Giờ đẹp)');
  const [bookingGuestCount, setBookingGuestCount] = useState(2);
  const [bookingDurationHours, setBookingDurationHours] = useState(2);
  const [bookingPaymentMethod, setBookingPaymentMethod] = useState('Trừ vào hóa đơn sinh hoạt tháng tới');
  const [bookingNotes, setBookingNotes] = useState('');
  const [bookingSuccessMsg, setBookingSuccessMsg] = useState<string | null>(null);
  const [bookingErrorMsg, setBookingErrorMsg] = useState<string | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [serverDaySlots, setServerDaySlots] = useState<Array<{ id: string; timeSlot: string; isOwnApartment: boolean }>>([]);

  // Danh sách khung giờ chuẩn khớp 100% giờ hoạt động từng tiện ích (Hỗ trợ VI / EN)
  const facilityTimeSlots = useMemo(() => {
    if (bookingFacilityId === 'fac-bbq') {
      return isEn ? [
        '17:00 - 19:30 (Sunset Rooftop BBQ Session)',
        '19:30 - 22:00 (Starlight Night BBQ Session)',
      ] : [
        '17:00 - 19:30 (Ca Tiệc Hoàng Hôn Sân Thượng)',
        '19:30 - 22:00 (Ca Tiệc Đêm Ánh Sao Sân Thượng)',
      ];
    }
    if (bookingFacilityId === 'fac-sauna') {
      return isEn ? [
        '09:00 - 11:00 (Morning Detox)',
        '11:00 - 13:00 (Noon Relaxation)',
        '14:00 - 16:00 (Early Afternoon)',
        '16:00 - 18:00 (Sunset Recovery)',
        '18:00 - 20:00 (Evening VIP - Prime Time)',
        '20:00 - 21:00 (Night Serenity)',
      ] : [
        '09:00 - 11:00 (Buổi sáng thanh lọc)',
        '11:00 - 13:00 (Trưa thư giãn)',
        '14:00 - 16:00 (Đầu giờ chiều)',
        '16:00 - 18:00 (Hoàng hôn phục hồi)',
        '18:00 - 20:00 (Buổi tối VIP - Giờ đẹp)',
        '20:00 - 21:00 (Đêm thư thái)',
      ];
    }
    if (bookingFacilityId === 'fac-yoga') {
      return isEn ? [
        '06:00 - 08:00 (Sunrise Dawn)',
        '08:00 - 10:00 (Morning Refresh)',
        '14:00 - 16:00 (Early Afternoon)',
        '16:00 - 18:00 (Golden Sunset)',
        '18:00 - 20:00 (Evening Meditation)',
      ] : [
        '06:00 - 08:00 (Sáng sớm bình minh)',
        '08:00 - 10:00 (Buổi sáng thư giãn)',
        '14:00 - 16:00 (Đầu giờ chiều)',
        '16:00 - 18:00 (Hoàng hôn)',
        '18:00 - 20:00 (Thiền tĩnh buổi tối)',
      ];
    }
    if (bookingFacilityId === 'fac-cabana') {
      return isEn ? [
        '08:00 - 10:00 (Morning Refresh)',
        '10:00 - 12:00 (Noon Serenity)',
        '14:00 - 16:00 (Early Afternoon)',
        '16:00 - 18:00 (Golden Sunset)',
        '18:00 - 20:00 (Evening Poolside)',
        '20:00 - 21:00 (Late Chill)',
      ] : [
        '08:00 - 10:00 (Buổi sáng thư giãn)',
        '10:00 - 12:00 (Trưa thanh tịnh)',
        '14:00 - 16:00 (Đầu giờ chiều)',
        '16:00 - 18:00 (Hoàng hôn ven hồ)',
        '18:00 - 20:00 (Buổi tối - Giờ đẹp)',
        '20:00 - 21:00 (Thư giãn đêm)',
      ];
    }
    return isEn ? [
      '06:00 - 08:00 (Sunrise Dawn)',
      '08:00 - 10:00 (Morning Refresh)',
      '10:00 - 12:00 (Noon Serenity)',
      '14:00 - 16:00 (Early Afternoon)',
      '16:00 - 18:00 (Golden Sunset)',
      '18:00 - 20:00 (Evening Prime Time)',
      '20:00 - 21:30 (Night Workout)',
    ] : [
      '06:00 - 08:00 (Sáng sớm bình minh)',
      '08:00 - 10:00 (Buổi sáng thư giãn)',
      '10:00 - 12:00 (Trưa thanh tịnh)',
      '14:00 - 16:00 (Đầu giờ chiều)',
      '16:00 - 18:00 (Hoàng hôn)',
      '18:00 - 20:00 (Buổi tối - Giờ đẹp)',
      '20:00 - 21:30 (Thể thao buổi tối)',
    ];
  }, [bookingFacilityId, isEn]);

  // Đồng bộ khung giờ ĐÃ KHÓA từ toàn tòa nhà theo DB thật (ẩn PII căn khác)
  const refreshServerDaySlots = React.useCallback(async () => {
    if (!bookingFacilityId || !bookingDate) return;
    try {
      const res = await fetch(
        `/api/facilities/bookings?scope=slots&facilityId=${encodeURIComponent(bookingFacilityId)}&date=${encodeURIComponent(bookingDate)}`,
        { credentials: 'include' }
      );
      if (!res.ok) return;
      const json = await res.json().catch(() => null);
      if (Array.isArray(json?.slots)) {
        setServerDaySlots(json.slots);
      }
    } catch {
      // ignore transient network error
    }
  }, [bookingFacilityId, bookingDate]);

  useEffect(() => {
    void refreshServerDaySlots();
  }, [refreshServerDaySlots]);

  const currentLimitRule = FACILITY_LIMIT_RULES[bookingFacilityId] || {
    facilityId: bookingFacilityId,
    facilityName: 'Tiện ích',
    facilityNameEn: 'Facility',
    maxSlotsPerTime: 2,
    maxGuests: 10,
    isPrivate: false,
    description: 'Tiện ích chung cư (Tối đa 2 lượt / khung giờ)',
    descriptionEn: 'Apartment facility (Max 2 slots / time slot)'
  };

  // Tính trạng thái LOCK giờ kết hợp giờ VN thực + dữ liệu thật toàn tòa từ Supabase
  const getLiveSlotStatus = React.useCallback((slot: string) => {
    const base = getFacilitySlotStatus(bookingFacilityId, bookingDate, slot, aptCode, isEn);
    const check = validateBookingDateAndSlot({
      bookingDate,
      timeSlot: slot,
      operatingHours: FACILITY_OPERATING_HOURS[bookingFacilityId] || null,
      maxAdvanceDays: 30,
      now: nowTick,
      isEn,
    });
    const isPastOrInvalid = !check.ok && (check.reason === 'PAST_SLOT' || check.reason === 'PAST_DATE' || check.reason === 'OUTSIDE_HOURS');
    const overlapping = serverDaySlots.filter((s) => isTimeSlotOverlap(s.timeSlot, slot));
    const bookedCount = Math.max(base.bookedCount, overlapping.length);
    const maxSlots = currentLimitRule.maxSlotsPerTime;
    const isUserBooked = base.isUserBooked || overlapping.some((s) => s.isOwnApartment);
    const isFull = bookedCount >= maxSlots;
    const remaining = Math.max(0, maxSlots - bookedCount);

    let statusBadge = isEn ? `${remaining}/${maxSlots} left` : `Còn ${remaining}/${maxSlots} chỗ`;
    if (check.reason === 'OUTSIDE_HOURS') {
      statusBadge = isEn ? 'CLOSED' : 'NGOÀI GIỜ';
    } else if (isPastOrInvalid) {
      statusBadge = isEn ? 'PASSED' : 'ĐÃ QUA GIỜ';
    } else if (isUserBooked) {
      statusBadge = isEn ? 'LOCKED • BOOKED' : 'ĐÃ KHÓA • ĐÃ ĐẶT';
    } else if (isFull) {
      statusBadge = isEn ? 'LOCKED • FULL' : 'ĐÃ KHÓA • HẾT CHỖ';
    }

    return {
      ...base,
      bookedCount,
      maxSlots,
      remainingSlots: remaining,
      isFull,
      isUserBooked,
      isPast: isPastOrInvalid,
      statusBadge,
    };
  }, [bookingFacilityId, bookingDate, aptCode, isEn, serverDaySlots, currentLimitRule.maxSlotsPerTime, nowTick]);

  // Tự động chuyển sang khung giờ khả dụng đầu tiên khi đổi tiện ích/ngày hoặc khung giờ hiện tại đã trôi qua/hết chỗ
  useEffect(() => {
    const inList = facilityTimeSlots.includes(bookingTimeSlot);
    const curStatus = inList ? getLiveSlotStatus(bookingTimeSlot) : null;
    const curBlocked = !inList || Boolean(curStatus && (curStatus.isPast || curStatus.isFull || curStatus.isUserBooked));
    if (curBlocked) {
      const firstOpen = facilityTimeSlots.find((s) => {
        const st = getLiveSlotStatus(s);
        return !st.isPast && !st.isFull && !st.isUserBooked;
      });
      if (firstOpen && firstOpen !== bookingTimeSlot) {
        setBookingTimeSlot(firstOpen);
      } else if (!inList && facilityTimeSlots[0]) {
        setBookingTimeSlot(facilityTimeSlots[0]);
      }
    }
  }, [facilityTimeSlots, bookingTimeSlot, getLiveSlotStatus]);

  // Tra cứu trạng thái số chỗ khả dụng trong thời gian thực (Bilingual)
  const currentSlotStatus = getLiveSlotStatus(bookingTimeSlot);

  // State Modal Hoàn Tiền Khi Bận Đột Xuất
  const [refundModalBooking, setRefundModalBooking] = useState<FacilityBooking | null>(null);
  const [refundReason, setRefundReason] = useState('Bận đột xuất không thể sắp xếp tham gia');
  const [isProcessingRefund, setIsProcessingRefund] = useState(false);
  const [refundResultAlert, setRefundResultAlert] = useState<{ type: 'success' | 'warning' | 'error'; message: string } | null>(null);

  const refreshAccessState = React.useCallback(async () => {
    if (!aptCode) return;
    const synced = await syncFacilityAccessStateFromDb(aptCode).catch(() => null);
    if (synced) {
      setAccessLogs(synced.logs);
      setQuota(synced.quota.bbq);
      setQuotaByFacility(synced.quota.byFacility || {});
      setHasApprovedFaceId(Boolean(synced.accessRights?.hasApprovedFaceId));
    }
  }, [aptCode]);

  useEffect(() => {
    syncFacilityBookingsFromDb(aptCode)
      .then((list) => {
        setBookings(list);
        setQuota(getFacilityMonthlyQuota(aptCode));
      })
      .catch((err) => console.error('Lỗi đồng bộ lịch sử đặt tiện ích:', err));

    void refreshAccessState();

    const handleLogAdded = () => {
      setAccessLogs(getFacilityCheckinLogs(aptCode));
      void refreshAccessState();
    };
    const handleBooked = () => {
      setBookings(getFacilityBookings(aptCode));
      setQuota(getFacilityMonthlyQuota(aptCode));
      void refreshAccessState();
    };

    window.addEventListener('skyline_facility_log_added', handleLogAdded);
    window.addEventListener('skyline_facility_booked', handleBooked);

    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`facility_bookings_${aptCode}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'facility_bookings', filter: `apartment_code=eq.${aptCode}` },
        () => {
          syncFacilityBookingsFromDb(aptCode)
            .then((list) => {
              setBookings(list);
              setQuota(getFacilityMonthlyQuota(aptCode));
              void refreshAccessState();
            })
            .catch(() => { });
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('skyline_facility_log_added', handleLogAdded);
      window.removeEventListener('skyline_facility_booked', handleBooked);
      supabase.removeChannel(channel);
    };
  }, [aptCode, refreshAccessState]);

  // Xử lý xác thực check-in THẬT qua máy chủ /api/facilities/access (kiểm tra giờ mở cửa, FaceID/Thẻ, hạn mức & lưu DB)
  const handleExecuteTurnstileCheckin = async () => {
    if (!turnstileModalFac || isTurnstileScanning) return;
    setIsTurnstileScanning(true);
    setTurnstileErrorMsg(null);
    setTurnstileSuccessMsg(null);

    try {
      let cardToken: string | undefined;
      if (turnstileMethod === 'NFC') {
        const tokRes = await fetch('/api/user/card-token', { credentials: 'include' }).catch(() => null);
        if (tokRes?.ok) {
          const tokJson = await tokRes.json().catch(() => null);
          if (typeof tokJson?.token === 'string') cardToken = tokJson.token;
        }
      }

      const res = await fetch('/api/facilities/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          facilityId: turnstileModalFac.id,
          method: turnstileMethod === 'NFC' ? 'NFC_CARD' : 'FACE_ID',
          cardToken,
        }),
      });
      const json = await res.json().catch(() => ({}));

      // Luôn đồng bộ lại nhật ký & hạn mức thật từ Supabase (cả SUCCESS lẫn DENIED)
      await refreshAccessState();

      if (res.ok && json?.success) {
        setTurnstileSuccessMsg(
          json.message
            ? t(json.message)
            : (isEn
                ? `Verified and unlocked ${t(turnstileModalFac.name)} gate successfully!`
                : `Đã xác thực và mở cổng ${turnstileModalFac.name} thành công!`)
        );
        setTimeout(() => {
          setTurnstileSuccessMsg(null);
          setTurnstileModalFac(null);
        }, 2500);
      } else {
        setTurnstileErrorMsg(
          json?.message
            ? t(json.message)
            : (isEn
                ? 'Access denied. Please check operating hours or your card/FaceID status.'
                : 'Cổng từ chối truy cập. Vui lòng kiểm tra giờ hoạt động hoặc quyền thẻ/FaceID.')
        );
      }
    } catch {
      setTurnstileErrorMsg(
        isEn
          ? 'Could not reach gate control server. Please try again.'
          : 'Không thể kết nối máy chủ kiểm soát cổng. Vui lòng thử lại.'
      );
    } finally {
      setIsTurnstileScanning(false);
    }
  };

  // Quẹt vé điện tử QR để vào cửa qua server
  const handleCheckinTicket = async (ticketCode: string) => {
    try {
      const res = await fetch('/api/facilities/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'CHECK_IN_FACILITY_TICKET', ticketCode }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        toast.success(
          json.message
            ? t(json.message)
            : (isEn ? 'Facility pass checked in successfully.' : 'Check-in vé tiện ích thành công.')
        );
        const synced = await syncFacilityBookingsFromDb(aptCode);
        setBookings(synced);
        await refreshAccessState();
      } else {
        toast.error(
          json?.message
            ? t(json.message)
            : (isEn ? 'Unable to check in facility pass.' : 'Không thể check-in vé tiện ích.')
        );
      }
    } catch {
      toast.error(
        isEn
          ? 'Server connection error while checking in pass.'
          : 'Lỗi kết nối máy chủ khi check-in vé tiện ích.'
      );
    }
  };

  // Tạo đặt chỗ mới — xác thực thật qua API /api/facilities/bookings (khóa slot chống đúp & kiểm tra giờ)
  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingBooking) return;
    setBookingErrorMsg(null);
    setBookingSuccessMsg(null);

    const slotCheck = validateBookingDateAndSlot({
      bookingDate,
      timeSlot: bookingTimeSlot,
      operatingHours: FACILITY_OPERATING_HOURS[bookingFacilityId] || null,
      maxAdvanceDays: 30,
      isEn,
    });
    if (!slotCheck.ok) {
      setBookingErrorMsg(slotCheck.error || (isEn ? 'Invalid booking time.' : 'Khung giờ đặt không hợp lệ.'));
      return;
    }

    const maxGuests = currentLimitRule.maxGuests ?? 20;
    if (!Number.isFinite(bookingGuestCount) || bookingGuestCount < 1 || bookingGuestCount > maxGuests) {
      setBookingErrorMsg(
        isEn
          ? `Number of guests must be between 1 and ${maxGuests}.`
          : `Số người tham gia phải từ 1 đến ${maxGuests} người.`
      );
      return;
    }

    if (currentSlotStatus.isUserBooked || currentSlotStatus.isFull || currentSlotStatus.isPast) {
      setBookingErrorMsg(
        currentSlotStatus.isPast
          ? (isEn ? 'Selected slot has passed. Please pick a later slot.' : 'Khung giờ đã qua. Vui lòng chọn khung giờ khác.')
          : currentSlotStatus.isUserBooked
          ? (isEn ? `Unit ${aptCode} already booked this slot.` : `Căn hộ ${aptCode} đã đặt khung giờ này rồi.`)
          : (isEn ? 'This slot is full and locked. Please choose another time.' : 'Khung giờ này đã kín chỗ và bị khóa. Vui lòng chọn giờ khác.')
      );
      return;
    }

    const fac = amenitiesList.find(f => f.id === bookingFacilityId) || amenitiesList[0];
    const isPrivate = fac.id === 'fac-sauna';
    const isBbq = fac.id === 'fac-bbq';
    const depositAmount = isPrivate ? bookingDurationHours * 500000 : (isBbq ? 600000 : 0);

    setIsSubmittingBooking(true);
    try {
      const res = await fetch('/api/facilities/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          aptCode,
          facilityId: fac.id,
          bookingDate,
          timeSlot: bookingTimeSlot,
          guestCount: bookingGuestCount,
          durationHours: isPrivate ? bookingDurationHours : 1,
          paymentMethod: bookingPaymentMethod,
          notes: bookingNotes.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.booking) {
        setBookingErrorMsg(
          json?.message
            ? t(json.message)
            : (isEn ? 'Could not complete booking. Slot may have just been locked.' : 'Không thể hoàn tất đặt chỗ. Khung giờ có thể vừa bị khóa hoặc hết hạn mức.')
        );
        await refreshServerDaySlots();
        return;
      }

      const ticketCode = json.booking.ticketCode || json.booking.ticket_code || '';
      const synced = await syncFacilityBookingsFromDb(aptCode).catch(() => bookings);
      setBookings(synced);
      setQuota(getFacilityMonthlyQuota(aptCode));
      await Promise.all([refreshAccessState(), refreshServerDaySlots()]);
      setBookingNotes('');
      setBookingSuccessMsg(
        isEn
          ? `Booked! Your QR pass [${ticketCode}] is ready.${depositAmount > 0 ? ` Fee: ${depositAmount.toLocaleString('en-US')} VND.` : ''} Show it at the gate or cancel anytime if plans change.`
          : `Đặt chỗ thành công! Mã vé QR [${ticketCode}] đã sẵn sàng.${depositAmount > 0 ? ` Chi phí: ${depositAmount.toLocaleString('vi-VN')} đ.` : ''} Bạn có thể quét vé tại cổng hoặc hủy hoàn tiền nếu bận.`
      );
      setTimeout(() => setBookingSuccessMsg(null), 8000);
    } catch {
      setBookingErrorMsg(isEn ? 'Server connection error while booking.' : 'Lỗi kết nối máy chủ khi đặt chỗ. Vui lòng thử lại.');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  // Mở modal hoàn tiền khi bận đột xuất
  const handleOpenRefundModal = (booking: FacilityBooking) => {
    setRefundModalBooking(booking);
    setRefundReason('Bận việc gia đình đột xuất không thể tham gia');
  };

  // Xác nhận xử lý hoàn tiền
  const handleConfirmRefund = () => {
    if (!refundModalBooking) return;
    setIsProcessingRefund(true);

    setTimeout(() => {
      const res = cancelFacilityBookingWithRefund(aptCode, refundModalBooking.id, refundReason);
      setBookings(res.bookings);
      setQuota(getFacilityMonthlyQuota(aptCode));
      setIsProcessingRefund(false);
      setRefundModalBooking(null);
      setRefundResultAlert({
        type: res.refundRate > 0 ? 'success' : 'warning',
        message: res.message
      });
      setTimeout(() => setRefundResultAlert(null), 8000);
    }, 600);
  };

  const filteredAmenities = amenitiesList.filter(item => {
    if (filterCategory === 'ALL') return true;
    return item.category === filterCategory;
  });

  const filteredLogs = accessLogs.filter(log => {
    if (logFilter === 'ALL') return true;
    if (logFilter === 'fac-pool') return log.facilityId.startsWith('fac-pool');
    if (logFilter === 'fac-gym') return log.facilityId.startsWith('fac-gym');
    return log.facilityId === logFilter;
  });

  const facilityCtx: FacilityContext = {
    t, isEn, currentUser, onNavigateModule, aptCode, missingApartment, isOwner, userName,
    activeTab, setActiveTab, filterCategory, setFilterCategory, logFilter, setLogFilter,
    showSmartCardModal, setShowSmartCardModal, turnstileModalFac, setTurnstileModalFac,
    turnstileMethod, setTurnstileMethod, isTurnstileScanning, setIsTurnstileScanning,
    turnstileSuccessMsg, setTurnstileSuccessMsg, turnstileErrorMsg, setTurnstileErrorMsg,
    hasApprovedFaceId, quotaByFacility, accessLogs, setAccessLogs,
    bookings, setBookings, quota, setQuota, bookingFacilityId, setBookingFacilityId,
    bookingDate, setBookingDate, bookingTimeSlot, setBookingTimeSlot,
    bookingGuestCount, setBookingGuestCount, bookingDurationHours, setBookingDurationHours,
    bookingPaymentMethod, setBookingPaymentMethod, bookingNotes, setBookingNotes,
    bookingSuccessMsg, setBookingSuccessMsg, bookingErrorMsg, setBookingErrorMsg,
    refundModalBooking, setRefundModalBooking, refundReason, setRefundReason,
    isProcessingRefund, setIsProcessingRefund, refundResultAlert, setRefundResultAlert,
    amenitiesList, todayStr, nowTimeVi, maxBookingDateStr, isSubmittingBooking, facilityTimeSlots, getLiveSlotStatus, currentSlotStatus, currentLimitRule,
    handleExecuteTurnstileCheckin, handleCheckinTicket, handleCreateBooking,
    handleOpenRefundModal, handleConfirmRefund, filteredAmenities, filteredLogs,
  };

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className="space-y-6 w-full animate-fadeIn">
      {/* ============================================================= */}
      {/* 1. HEADER CHÍNH: ĐỊNH DANH & THỐNG KÊ QUYỀN LỢI THỰC TẾ       */}
      {/* ============================================================= */}
      <div className="p-5 bg-gradient-to-r from-[#121820] via-[#161F2C] to-[#121820] border border-[#2A374A] rounded-none shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[#C5A880] font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#C5A880]" />
            <span>{isEn ? 'Resident Amenities • Unit' : 'Tiện Ích Cư Dân • Căn'} {aptCode}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-white flex items-center gap-2">
            <span>{isEn ? 'Internal Amenities' : 'Tiện Ích Nội Khu'}</span>
          </h2>
          <p className="text-xs text-gray-400 flex flex-wrap items-center gap-2">
            <span>{isEn ? 'Resident:' : 'Cư dân:'} <strong className="text-white">{userName}</strong></span>
            <span className="text-gray-600">•</span>
            <span className="text-emerald-400">{isEn ? 'Pool, Gym & Malibu Court: Free for Residents' : 'Hồ bơi, Gym & Sân Malibu: Miễn phí'}</span>
          </p>
        </div>

        {/* Quick Actions & Metrics */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          <div className="h-11 px-3 bg-[#0D1117] border border-[#2A374A] rounded-none text-xs flex items-center justify-center gap-2 sm:gap-2.5 truncate">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="leading-tight truncate">
              <div className="text-[9px] uppercase tracking-wider text-gray-400 font-mono truncate">{isEn ? 'Monthly BBQ Quota' : 'Hạn Mức BBQ Tháng'}</div>
              <div className="font-mono font-bold text-[#C5A880] text-xs truncate">{quota.remaining} / {quota.max} {isEn ? 'turns' : 'lượt'}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSmartCardModal(true)}
            className="h-11 px-3 sm:px-4 bg-[#1A2332] hover:bg-[#253247] border border-[#C5A880]/50 hover:border-[#C5A880] text-white text-xs font-bold uppercase rounded-none transition-all flex items-center justify-center gap-2 shadow-md active:scale-95 truncate"
          >
            <CreditCard className="w-4 h-4 text-[#C5A880] shrink-0" />
            <span className="truncate">{isEn ? '3D Resident Card' : 'Thẻ Cư Dân 3D'}</span>
          </button>
        </div>
      </div>

      {/* ============================================================= */}
      {/* 2. THANH ĐIỀU HƯỚNG 3 CHỨC NĂNG (WORKFLOW TABS)               */}
      {/* ============================================================= */}
      <div className="flex items-center gap-2 border-b border-[#222B35] pb-2 overflow-x-auto no-scrollbar whitespace-nowrap">
        {/* Chức năng 1 */}
        <button
          type="button"
          onClick={() => setActiveTab('DISCOVER')}
          className={`px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 shrink-0 active:scale-95 ${activeTab === 'DISCOVER'
            ? 'bg-[#C5A880] text-[#0D1117] shadow-lg'
            : 'bg-[#121820] text-gray-400 hover:text-white border border-[#222B35]'
            }`}
        >
          <DoorOpen className="w-4 h-4" />
          <span><span className="sm:hidden">{isEn ? 'Amenities' : 'Tiện Ích'}</span><span className="hidden sm:inline">{isEn ? '1. Amenities Catalog' : '1. Danh Mục Tiện Ích'}</span> ({amenitiesList.length})</span>
        </button>

        {/* Chức năng 2 */}
        <button
          type="button"
          onClick={() => setActiveTab('BOOKING')}
          className={`px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 shrink-0 active:scale-95 ${activeTab === 'BOOKING'
            ? 'bg-[#C5A880] text-[#0D1117] shadow-lg'
            : 'bg-[#121820] text-gray-400 hover:text-white border border-[#222B35]'
            }`}
        >
          <CalendarCheck className="w-4 h-4" />
          <span><span className="sm:hidden">{isEn ? 'Bookings' : 'Đặt Chỗ'}</span><span className="hidden sm:inline">{isEn ? '2. Bookings & Passes' : '2. Đặt Chỗ & Vé Vào'}</span> ({bookings.filter(b => b.status === 'CONFIRMED').length})</span>
        </button>

        {/* Chức năng 3 */}
        <button
          type="button"
          onClick={() => setActiveTab('LOGS')}
          className={`px-3 sm:px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 shrink-0 active:scale-95 ${activeTab === 'LOGS'
            ? 'bg-[#C5A880] text-[#0D1117] shadow-lg'
            : 'bg-[#121820] text-gray-400 hover:text-white border border-[#222B35]'
            }`}
        >
          <History className="w-4 h-4" />
          <span><span className="sm:hidden">{isEn ? 'History' : 'Lịch Sử'}</span><span className="hidden sm:inline">{isEn ? '3. Access Log' : '3. Nhật Ký Ra Vào'}</span> ({accessLogs.length})</span>
        </button>
      </div>

      {/* ============================================================= */}
      {/* CHỨC NĂNG 1: KHÁM PHÁ TIỆN ÍCH & CHECK-IN CỔNG TURNSTILE      */}
      {/* ============================================================= */}
      {activeTab === 'DISCOVER' && (
        <div className="space-y-4">
          {/* Bộ lọc loại tiện ích */}
          <div className="flex items-center gap-1.5 bg-[#121820] p-2 border border-[#222B35] rounded-none overflow-x-auto no-scrollbar whitespace-nowrap">
            <button
              type="button"
              onClick={() => setFilterCategory('ALL')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-none transition-colors shrink-0 ${filterCategory === 'ALL' ? 'bg-[#C5A880] text-[#0D1117]' : 'bg-[#161D26] text-gray-400 hover:text-white'
                }`}
            >
              {isEn ? `All (${amenitiesList.length})` : `Tất Cả (${amenitiesList.length})`}
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('SPORTS')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-none transition-colors shrink-0 ${filterCategory === 'SPORTS' ? 'bg-[#C5A880] text-[#0D1117]' : 'bg-[#161D26] text-gray-400 hover:text-white'
                }`}
            >
              <span className="sm:hidden">{isEn ? 'Sports' : 'Thể Thao'}</span>
              <span className="hidden sm:inline">{isEn ? 'Sports & Swimming Pool' : 'Thể Thao & Hồ Bơi'}</span> ({amenitiesList.filter(a => a.category === 'SPORTS').length})
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('WELLNESS')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-none transition-colors shrink-0 ${filterCategory === 'WELLNESS' ? 'bg-[#C5A880] text-[#0D1117]' : 'bg-[#161D26] text-gray-400 hover:text-white'
                }`}
            >
              <span className="sm:hidden">{isEn ? 'Wellness' : 'Sức Khỏe'}</span>
              <span className="hidden sm:inline">{isEn ? 'Wellness & Children' : 'Sức Khỏe & Trẻ Em'}</span> ({amenitiesList.filter(a => a.category === 'WELLNESS').length})
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('PARK')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-none transition-colors shrink-0 ${filterCategory === 'PARK' ? 'bg-[#C5A880] text-[#0D1117]' : 'bg-[#161D26] text-gray-400 hover:text-white'
                }`}
            >
              <span className="sm:hidden">{isEn ? 'Parks' : 'Công Viên'}</span>
              <span className="hidden sm:inline">{isEn ? 'Parks & Landscape' : 'Công Viên & Cảnh Quan'}</span> ({amenitiesList.filter(a => a.category === 'PARK').length})
            </button>
            <button
              type="button"
              onClick={() => setFilterCategory('PARTY')}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-none transition-colors shrink-0 ${filterCategory === 'PARTY' ? 'bg-[#C5A880] text-[#0D1117]' : 'bg-[#161D26] text-gray-400 hover:text-white'
                }`}
            >
              <span className="sm:hidden">{isEn ? 'BBQ' : 'Tiệc BBQ'}</span>
              <span className="hidden sm:inline">{isEn ? 'BBQ Party & Social Area' : 'Tiệc BBQ & Sân Nhóm'}</span> ({amenitiesList.filter(a => a.category === 'PARTY').length})
            </button>
          </div>

          {/* Lưới hiển thị các tiện ích */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAmenities.map((fac, facIdx) => {
              const Icon = fac.icon;
              const isFreeEntry = fac.accessType === 'FREE_ENTRY';

              return (
                <div
                  key={fac.id}
                  className="bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/60 transition-all rounded-none overflow-hidden flex flex-col justify-between group shadow-lg"
                >
                  {/* Image & Badges */}
                  <div className="relative h-44 overflow-hidden bg-gradient-to-br from-[#161F2C] via-[#101620] to-[#0A0E14]">
                    <Image
                      src={fac.image}
                      alt={fac.name}
                      fill
                      priority={facIdx < 3}
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#121820] via-[#121820]/30 to-transparent" />

                    {/* Badge Giờ Hoạt Động */}
                    <div className="absolute top-3 left-3 bg-[#0A0E14]/80 backdrop-blur-sm border border-[#222B35] px-2.5 py-1 text-[10px] text-white flex items-center gap-1.5 font-mono rounded-none">
                      <Clock className="w-3 h-3 text-[#C5A880]" />
                      <span>{t(fac.hours)}</span>
                    </div>

                    {/* Badge Quyền Truy Cập */}
                    <div className="absolute top-3 right-3">
                      <span className={`px-2 py-0.5 text-[9px] font-mono font-bold uppercase rounded-none border ${isFreeEntry
                        ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/50'
                        : 'bg-amber-950/90 text-amber-300 border-amber-500/50'
                        } inline-flex items-center whitespace-nowrap`}>
                        {isFreeEntry ? t('CỔNG TỰ ĐỘNG') : t('CẦN ĐẶT LỊCH')}
                      </span>
                    </div>

                    {/* Tên & Vị trí */}
                    <div className="absolute bottom-2.5 left-3.5 right-3 text-white">
                      <div className="text-sm font-bold font-serif flex items-center gap-1.5">
                        <Icon className="w-4 h-4 text-[#C5A880] shrink-0" />
                        <span className="line-clamp-1">{t(fac.name)}</span>
                      </div>
                      <div className="text-[10.5px] text-gray-300 font-mono mt-0.5">
                        {t(fac.location)}
                      </div>
                    </div>
                  </div>

                  {/* Body Thông số chi tiết */}
                  <div className="p-4 space-y-3.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-2.5 flex-1 flex flex-col justify-between">
                      <div className="grid grid-cols-2 gap-3 text-[11px] bg-[#0D1117] p-3 rounded-none border border-[#1F2937] min-h-[64px] items-start">
                        <div className="pr-2.5 border-r border-[#1F2937] h-full flex flex-col justify-between gap-1 min-w-0">
                          <div className="text-[9.5px] text-gray-400 uppercase tracking-wide">{t('Mật độ hiện tại:')}</div>
                          <div className="font-semibold text-emerald-400 flex items-start gap-1.5 leading-snug">
                            <Users className="w-3 h-3 shrink-0 mt-0.5" />
                            <span className="break-words">{t(fac.density)}</span>
                          </div>
                        </div>
                        <div className="h-full flex flex-col justify-between gap-1 min-w-0">
                          <div className="text-[9.5px] text-gray-400 uppercase tracking-wide">{t('Môi trường:')}</div>
                          <div className="font-semibold text-gray-200 leading-snug break-words">{t(fac.temp)}</div>
                        </div>
                      </div>

                      <div className="text-[11px] text-gray-400 flex items-center justify-between gap-2 pt-1">
                        <span>{t('Biểu phí:')}</span>
                        <strong className="text-[#C5A880] text-right">{t(fac.price)}</strong>
                      </div>
                      {quotaByFacility[fac.id] && (
                        <div className="text-[10.5px] text-gray-400 flex items-center justify-between gap-2 font-mono">
                          <span>{isEn ? 'Monthly quota:' : 'Hạn mức tháng:'}</span>
                          <span className={quotaByFacility[fac.id].remaining > 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                            {isEn
                              ? `${quotaByFacility[fac.id].remaining}/${quotaByFacility[fac.id].max} left`
                              : `Còn ${quotaByFacility[fac.id].remaining}/${quotaByFacility[fac.id].max} lượt`}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Nút hành động rõ ràng theo loại tiện ích */}
                    <div className="pt-2 border-t border-[#1F2937]">
                      {isFreeEntry ? (
                        <button
                          type="button"
                          onClick={() => {
                            setTurnstileModalFac(fac);
                            setTurnstileSuccessMsg(null);
                            setTurnstileErrorMsg(null);
                          }}
                          className="w-full h-10 px-3 bg-gradient-to-r from-[#C5A880] to-[#E2D4BF] hover:from-[#d5b991] hover:to-white text-[#0D1117] text-xs font-bold uppercase rounded-none transition-all flex items-center justify-center gap-2 shadow-md active:scale-95"
                        >
                          <DoorOpen className="w-4 h-4 shrink-0" />
                          <span className="truncate">{isEn ? 'Check In' : 'Vào Cửa Nhanh'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingFacilityId(fac.id);
                            setActiveTab('BOOKING');
                          }}
                          className="w-full h-10 px-3 bg-[#1A2332] hover:bg-[#253247] border border-amber-500/50 hover:border-amber-400 text-amber-300 text-xs font-bold uppercase rounded-none transition-all flex items-center justify-center gap-2 shadow-md active:scale-95"
                        >
                          <CalendarCheck className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="truncate">{isEn ? 'Book Slot' : 'Đặt Lịch Ngay'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <SmartFacilityBookingTabView ctx={facilityCtx} />
      <SmartFacilityLogsAndModals ctx={facilityCtx} />
    </div>
  );
}
