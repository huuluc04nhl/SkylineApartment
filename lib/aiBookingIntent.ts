import { getVietnamNow } from './realtimeClock';
import { RESIDENT_SERVICES_CATALOG, type ResidentServiceItem, type ServicePackageOption } from './residentServiceStore';
import { FACILITY_LIMIT_RULES } from './facilityStore';
import {
  FACILITY_OPERATING_HOURS,
  parseOperatingHoursRange,
  validateBookingDateAndSlot,
  type OperatingHoursRange,
} from './bookingValidation';

export interface AiFacilityOption {
  id: string;
  name: string;
  nameEn: string;
  pricePerUnit: number;
  unitLabelVi: string;
  unitLabelEn: string;
  isPrivate: boolean;
  hasDuration: boolean;
  defaultGuests: number;
  maxGuests: number;
  guestPresets: number[];
  slots: string[];
}

export const AI_BOOKABLE_FACILITIES: AiFacilityOption[] = [
  {
    id: 'fac-bbq',
    name: 'Vườn Tiệc Nướng BBQ Panoramic (Tầng 25)',
    nameEn: 'Panoramic Rooftop BBQ Garden (25F)',
    pricePerUnit: 600000,
    unitLabelVi: 'ca (2.5 giờ)',
    unitLabelEn: 'slot (2.5h)',
    isPrivate: false,
    hasDuration: false,
    defaultGuests: 4,
    maxGuests: 20,
    guestPresets: [2, 4, 6, 8, 12],
    slots: ['17:00 - 19:30', '19:30 - 22:00'],
  },
  {
    id: 'fac-sauna',
    name: 'Phòng Xông Hơi Đá Muối Himalaya VIP (Tầng 3)',
    nameEn: 'Himalayan Rock Salt Sauna VIP (3F)',
    pricePerUnit: 500000,
    unitLabelVi: 'giờ',
    unitLabelEn: 'hour',
    isPrivate: true,
    hasDuration: true,
    defaultGuests: 2,
    maxGuests: 6,
    guestPresets: [1, 2, 3, 4],
    slots: ['09:00 - 11:00', '11:00 - 13:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00', '20:00 - 21:00'],
  },
  {
    id: 'fac-sports-malibu',
    name: 'Sân Thể Thao Malibu (Tennis & Bóng Rổ)',
    nameEn: 'Malibu Sports Court (Tennis & Basketball)',
    pricePerUnit: 0,
    unitLabelVi: 'Miễn phí Cư Dân',
    unitLabelEn: 'Free for Residents',
    isPrivate: false,
    hasDuration: false,
    defaultGuests: 4,
    maxGuests: 12,
    guestPresets: [2, 4, 6, 8],
    slots: ['06:00 - 08:00', '08:00 - 10:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00', '20:00 - 21:30'],
  },
  {
    id: 'fac-yoga',
    name: 'Sân Yoga Ngoài Trời & Thiền Tĩnh BS-07',
    nameEn: 'Outdoor Yoga & Meditation Lawn BS-07',
    pricePerUnit: 0,
    unitLabelVi: 'Miễn phí Cư Dân',
    unitLabelEn: 'Free for Residents',
    isPrivate: false,
    hasDuration: false,
    defaultGuests: 2,
    maxGuests: 6,
    guestPresets: [1, 2, 4, 6],
    slots: ['06:00 - 08:00', '08:00 - 10:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00'],
  },
  {
    id: 'fac-cabana',
    name: 'Chòi Nghỉ Cabana Ven Hồ Bơi Resort BS-09',
    nameEn: 'Resort Poolside Cabana Lounge BS-09',
    pricePerUnit: 0,
    unitLabelVi: 'Miễn phí Cư Dân',
    unitLabelEn: 'Free for Residents',
    isPrivate: false,
    hasDuration: false,
    defaultGuests: 4,
    maxGuests: 8,
    guestPresets: [2, 4, 6, 8],
    slots: ['08:00 - 10:00', '10:00 - 12:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00', '20:00 - 21:00'],
  },
  {
    id: 'fac-multipurpose-lawn',
    name: 'Sân Cỏ Đa Năng Y-01 Malibu',
    nameEn: 'Multipurpose Lawn Y-01 Malibu',
    pricePerUnit: 0,
    unitLabelVi: 'Miễn phí Cư Dân',
    unitLabelEn: 'Free for Residents',
    isPrivate: true,
    hasDuration: false,
    defaultGuests: 8,
    maxGuests: 20,
    guestPresets: [4, 6, 8, 12, 16],
    slots: ['06:00 - 08:00', '08:00 - 10:00', '14:00 - 16:00', '16:00 - 18:00', '18:00 - 20:00', '20:00 - 21:30'],
  },
];

export const AI_SERVICE_TIME_SLOTS = [
  '08:00 - 09:30',
  '09:30 - 11:00',
  '14:00 - 15:30',
  '16:00 - 17:30',
  '17:30 - 19:00',
  '19:00 - 20:30',
];

export interface AiBookingProposal {
  kind: 'FACILITY' | 'SERVICE';
  facilityId?: string;
  serviceId?: string;
  packageId?: string;
  dateIso: string; // YYYY-MM-DD
  timeSlot: string;
  guestCount: number;
  durationHours: number;
  quantity: number;
  paymentChoice: 'ADD_TO_BILL' | 'PAY_NOW';
  notes: string;
  showItemPicker: boolean;
  autoExecute: boolean;
  replyTextVi: string;
  replyTextEn: string;
}

function addDaysIso(baseDate: Date, offsetDays: number): string {
  const shifted = new Date(baseDate.getTime() + offsetDays * 86400000);
  return getVietnamNow(shifted).dateIso;
}

export function getDateChoices(baseDate: Date = new Date()): Array<{ iso: string; labelVi: string; labelEn: string }> {
  return [0, 1, 2].map((offset) => {
    const shifted = new Date(baseDate.getTime() + offset * 86400000);
    const info = getVietnamNow(shifted);
    const shortDate = info.dateVi.slice(0, 5);
    return {
      iso: info.dateIso,
      labelVi: offset === 0 ? `Hôm nay (${shortDate})` : offset === 1 ? `Ngày mai (${shortDate})` : `Ngày kia (${shortDate})`,
      labelEn: offset === 0 ? `Today (${shortDate})` : offset === 1 ? `Tomorrow (${shortDate})` : `${info.weekdayEn.slice(0, 3)} (${shortDate})`,
    };
  });
}

function parseSlotStartMinutes(slot: string): number {
  const m = slot.match(/(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function pickBestSlot(
  slots: string[],
  dateIso: string,
  text: string,
  nowDate: Date,
  operatingHours?: OperatingHoursRange | null
): { dateIso: string; slot: string; explicitTimeFound: boolean } {
  const vnNow = getVietnamNow(nowDate);

  // Detect explicit hour like "18h", "19:00", "9 giờ", "7h30"
  let targetMinutes: number | null = null;
  let explicitTimeFound = false;
  const hourMatch = text.match(/\b(\d{1,2})\s*(?:h|giờ|:)\s*(\d{2})?\b/i);
  if (hourMatch) {
    let h = Number(hourMatch[1]);
    const mi = hourMatch[2] ? Number(hourMatch[2]) : 0;
    if (h >= 1 && h <= 11 && (text.includes('tối') || text.includes('chiều') || text.includes('pm'))) {
      h += 12;
    }
    if (h >= 0 && h <= 23) {
      targetMinutes = h * 60 + mi;
      explicitTimeFound = true;
    }
  } else if (text.includes('sáng') || text.includes('morning')) {
    targetMinutes = 8 * 60 + 30;
    explicitTimeFound = true;
  } else if (text.includes('trưa') || text.includes('noon')) {
    targetMinutes = 11 * 60;
    explicitTimeFound = true;
  } else if (text.includes('chiều') || text.includes('afternoon')) {
    targetMinutes = 15 * 60;
    explicitTimeFound = true;
  } else if (text.includes('tối') || text.includes('đêm') || text.includes('evening') || text.includes('night')) {
    targetMinutes = 18 * 60 + 30;
    explicitTimeFound = true;
  }

  let effectiveDateIso = dateIso < vnNow.dateIso ? vnNow.dateIso : dateIso;
  const filterValidForDate = (targetDate: string) =>
    slots.filter(
      (s) =>
        validateBookingDateAndSlot({
          bookingDate: targetDate,
          timeSlot: s,
          operatingHours: operatingHours ?? null,
          maxAdvanceDays: 30,
          now: nowDate,
        }).ok
    );

  let available = filterValidForDate(effectiveDateIso);
  if (available.length === 0 && effectiveDateIso === vnNow.dateIso) {
    // Hôm nay đã hết khung giờ còn mở -> tự động chuyển sang ngày mai
    effectiveDateIso = addDaysIso(nowDate, 1);
    available = filterValidForDate(effectiveDateIso);
  }
  if (available.length === 0) {
    available = slots;
  }

  if (targetMinutes !== null) {
    let best = available[0];
    let bestDiff = Infinity;
    for (const s of available) {
      const diff = Math.abs(parseSlotStartMinutes(s) - targetMinutes);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = s;
      }
    }
    return { dateIso: effectiveDateIso, slot: best, explicitTimeFound };
  }

  return { dateIso: effectiveDateIso, slot: available[0], explicitTimeFound };
}

function parseDateFromText(text: string, nowDate: Date): { dateIso: string; explicitDateFound: boolean } {
  const vnNow = getVietnamNow(nowDate);
  if (text.includes('ngày kia') || text.includes('ngày mốt') || text.includes('day after tomorrow')) {
    return { dateIso: addDaysIso(nowDate, 2), explicitDateFound: true };
  }
  if (text.includes('ngày mai') || text.includes('sáng mai') || text.includes('chiều mai') || text.includes('tối mai') || text.includes('tomorrow') || /\bmai\b/.test(text)) {
    return { dateIso: addDaysIso(nowDate, 1), explicitDateFound: true };
  }
  if (text.includes('hôm nay') || text.includes('tối nay') || text.includes('chiều nay') || text.includes('sáng nay') || text.includes('today') || text.includes('tonight')) {
    return { dateIso: vnNow.dateIso, explicitDateFound: true };
  }
  const dateMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{4}))?\b/);
  if (dateMatch) {
    const d = Number(dateMatch[1]);
    const m = Number(dateMatch[2]);
    const y = dateMatch[3] ? Number(dateMatch[3]) : vnNow.year;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return {
        dateIso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        explicitDateFound: true,
      };
    }
  }
  return { dateIso: vnNow.dateIso, explicitDateFound: false };
}

function matchFacilityId(text: string): string | null {
  if (text.includes('bbq') || text.includes('nướng') || text.includes('tiệc nướng')) return 'fac-bbq';
  if (text.includes('xông hơi') || text.includes('sauna') || text.includes('đá muối')) return 'fac-sauna';
  if (text.includes('tennis') || text.includes('bóng rổ') || text.includes('sân thể thao') || text.includes('malibu')) return 'fac-sports-malibu';
  if (text.includes('yoga') || text.includes('thiền')) return 'fac-yoga';
  if (text.includes('cabana') || text.includes('chòi nghỉ') || text.includes('chòi ven hồ')) return 'fac-cabana';
  if (text.includes('sân cỏ') || text.includes('pickleball') || text.includes('bóng đá') || text.includes('y-01')) return 'fac-multipurpose-lawn';
  return null;
}

function matchServiceAndPackage(text: string): { service: ResidentServiceItem; pkg: ServicePackageOption } | null {
  const find = (id: string) => RESIDENT_SERVICES_CATALOG.find((s) => s.id === id);

  if (text.includes('giặt') || text.includes('ủi') || text.includes('laundry') || text.includes('vest')) {
    const srv = find('srv-laundry')!;
    const pkg =
      text.includes('vest') || text.includes('giặt khô') || text.includes('hấp')
        ? srv.packages[1]
        : text.includes('chăn') || text.includes('ga') || text.includes('gối') || text.includes('topper')
        ? srv.packages[2]
        : srv.packages[0];
    return { service: srv, pkg };
  }

  if (text.includes('dọn dẹp') || text.includes('dọn nhà') || text.includes('giúp việc') || text.includes('vệ sinh') || text.includes('sofa') || text.includes('housekeeping') || text.includes('clean')) {
    const srv = find('srv-cleaning')!;
    const pkg =
      text.includes('sofa') || text.includes('nệm')
        ? srv.packages[3]
        : text.includes('sau tiệc') || text.includes('tổng vệ sinh')
        ? srv.packages[2]
        : text.includes('3 giờ') || text.includes('3 tiếng') || text.includes('chuyên sâu')
        ? srv.packages[1]
        : srv.packages[0];
    return { service: srv, pkg };
  }

  if (text.includes('thuê pt') || text.includes('huấn luyện viên') || text.includes('pt bơi') || text.includes('pt gym') || text.includes('học bơi') || text.includes('personal trainer')) {
    const srv = find('srv-pt-sports')!;
    const is10 = text.includes('10 buổi') || text.includes('khóa');
    const isGym = text.includes('gym') || text.includes('tăng cơ') || text.includes('giảm mỡ');
    const pkg = isGym ? (is10 ? srv.packages[3] : srv.packages[2]) : is10 ? srv.packages[1] : srv.packages[0];
    return { service: srv, pkg };
  }

  if (text.includes('rửa xe') || text.includes('chăm sóc xe') || text.includes('car wash') || text.includes('car care')) {
    const srv = find('srv-car-detailing')!;
    const pkg =
      text.includes('xe máy') || text.includes('moto')
        ? srv.packages[0]
        : text.includes('suv') || text.includes('7 chỗ')
        ? srv.packages[2]
        : srv.packages[1];
    return { service: srv, pkg };
  }

  if (text.includes('spa') || text.includes('massage') || text.includes('mát xa') || text.includes('facial') || text.includes('da mặt')) {
    const srv = find('srv-spa-wellness')!;
    const pkg =
      text.includes('da mặt') || text.includes('facial')
        ? srv.packages[3]
        : text.includes('đá nóng') || text.includes('90 phút')
        ? srv.packages[1]
        : srv.packages[0];
    return { service: srv, pkg };
  }

  if (text.includes('nhà hàng') || text.includes('suất ăn') || text.includes('cơm trưa') || text.includes('đặt bàn') || text.includes('dim sum') || text.includes('giỏ quà') || text.includes('đồ ăn')) {
    const srv = find('srv-restaurant')!;
    const pkg =
      text.includes('dim sum')
        ? srv.packages[1]
        : text.includes('đặt bàn') || text.includes('bàn nhà hàng')
        ? srv.packages[2]
        : text.includes('giỏ quà') || text.includes('trái cây')
        ? srv.packages[3]
        : srv.packages[0];
    return { service: srv, pkg };
  }

  if (text.includes('sân bay') || text.includes('buggy') || text.includes('buggey') || text.includes('xe điện') || text.includes('vinbus') || text.includes('đưa đón') || text.includes('airport')) {
    const srv = find('srv-transport')!;
    const pkg =
      text.includes('vinbus')
        ? srv.packages[3]
        : text.includes('7 chỗ') || text.includes('suv')
        ? srv.packages[2]
        : text.includes('sân bay') || text.includes('airport')
        ? srv.packages[1]
        : srv.packages[0];
    return { service: srv, pkg };
  }

  return null;
}

/**
 * Phân tích câu chat tự nhiên xem cư dân có muốn AI hỗ trợ đặt Tiện ích hoặc Dịch vụ không.
 * Trả về null nếu chỉ là câu hỏi thông tin thuần túy (giá, giờ mở cửa, nội quy, hủy lịch...).
 */
export function detectAiBookingIntent(rawMessage: string, nowDate: Date = new Date()): AiBookingProposal | null {
  const text = (rawMessage || '').trim().toLowerCase();
  if (!text) return null;

  // Bỏ qua các câu hỏi hủy lịch, hỏi thông tin đơn thuần hoặc nhắc hóa đơn/căn hộ khác
  const isCancelQuery = text.includes('hủy') || text.includes('cancel') || text.includes('hoàn tiền') || text.includes('refund');
  const isPureInfoQuery =
    (text.includes('bao nhiêu') ||
      text.includes('mấy giờ') ||
      text.includes('mở cửa') ||
      text.includes('ở đâu') ||
      text.includes('bảng giá') ||
      text.includes('chính sách') ||
      text.includes('quy định') ||
      text.includes('đang mở') ||
      text.includes('nào cần') ||
      text.includes('hướng dẫn')) &&
    !text.includes('đặt giúp') &&
    !text.includes('đặt hộ') &&
    !text.includes('đặt luôn') &&
    !text.includes('đặt ngay') &&
    !text.includes('muốn đặt');

  if (isCancelQuery || isPureInfoQuery) return null;

  const hasBookingVerb =
    text.includes('đặt') ||
    text.includes('đăng ký') ||
    text.includes('giữ chỗ') ||
    text.includes('thuê') ||
    text.includes('gọi giúp') ||
    text.includes('gọi cho') ||
    text.includes('muốn đặt') ||
    text.includes('đặt giúp') ||
    text.includes('đặt hộ') ||
    text.includes('đặt cho') ||
    /\b(book|reserve|schedule|order|hire)\b/i.test(text);

  if (!hasBookingVerb) return null;

  const isAutoConfirmPhrase =
    text.includes('đặt luôn') ||
    text.includes('đặt ngay luôn') ||
    text.includes('tự đặt luôn') ||
    text.includes('xác nhận luôn') ||
    text.includes('book now') ||
    text.includes('book immediately');

  const { dateIso, explicitDateFound } = parseDateFromText(text, nowDate);

  // Bóc tách số người / số lượng / số giờ
  const guestMatch = text.match(/(\d{1,2})\s*(?:người|khách|bạn|guests?|people)/i);
  const durationMatch = text.match(/(\d)\s*(?:tiếng|giờ|hours?|hrs?)\b/i);
  const qtyMatch = text.match(/(\d{1,2})\s*(?:kg|bộ|phần|suất|ca|buổi|xe|chuyến|giỏ|set)/i);

  const matchedFacId = matchFacilityId(text);
  const matchedSrv = matchServiceAndPackage(text);

  // 1. Đặt Tiện ích nội khu cụ thể
  if (matchedFacId) {
    const fac = AI_BOOKABLE_FACILITIES.find((f) => f.id === matchedFacId) || AI_BOOKABLE_FACILITIES[0];
    const { dateIso: finalDate, slot, explicitTimeFound } = pickBestSlot(
      fac.slots,
      dateIso,
      text,
      nowDate,
      FACILITY_OPERATING_HOURS[fac.id] || null
    );
    const guestCount = guestMatch
      ? Math.min(fac.maxGuests, Math.max(1, Number(guestMatch[1])))
      : fac.defaultGuests;
    const durationHours = fac.hasDuration && durationMatch ? Math.min(3, Math.max(1, Number(durationMatch[1]))) : 1;
    const autoExecute = Boolean(isAutoConfirmPhrase && (explicitDateFound || explicitTimeFound));
    const limitRule = FACILITY_LIMIT_RULES[fac.id];

    return {
      kind: 'FACILITY',
      facilityId: fac.id,
      dateIso: finalDate,
      timeSlot: slot,
      guestCount,
      durationHours,
      quantity: 1,
      paymentChoice: 'ADD_TO_BILL',
      notes: 'Đặt tự động qua Skyline AI Concierge',
      showItemPicker: false,
      autoExecute,
      replyTextVi: autoExecute
        ? `Dạ, Skyline AI đã tự động đặt **${fac.name}** theo đúng yêu cầu của bạn và xuất sẵn **Vé QR** bên dưới!`
        : `Dạ, tôi đã chuẩn bị sẵn lịch **${fac.name}**${limitRule ? ` (${limitRule.description})` : ''}. Bạn chỉ cần chạm chọn lại **Ngày / Giờ / Số người** bên dưới rồi bấm **Đặt Hộ Ngay** là xong, không cần tự vào form ạ!`,
      replyTextEn: autoExecute
        ? `Done! Skyline AI automatically reserved **${fac.nameEn}** and generated your **QR Pass** below.`
        : `I've pre-filled **${fac.nameEn}** for you. Simply tap to adjust **Date / Time / Guests** below and click **Book for Me**!`,
    };
  }

  // 2. Đặt Dịch vụ cư dân cụ thể
  if (matchedSrv) {
    const { service, pkg } = matchedSrv;
    const { dateIso: finalDate, slot, explicitTimeFound } = pickBestSlot(
      AI_SERVICE_TIME_SLOTS,
      dateIso,
      text,
      nowDate,
      parseOperatingHoursRange(service.operatingHours)
    );
    const quantity = qtyMatch ? Math.min(20, Math.max(1, Number(qtyMatch[1]))) : 1;
    const autoExecute = Boolean(isAutoConfirmPhrase && (explicitDateFound || explicitTimeFound));
    const serviceNameEnMap: Record<string, string> = {
      'srv-laundry': 'Premium Laundry & Dry Cleaning',
      'srv-cleaning': 'Housekeeping & Apartment Cleaning',
      'srv-pt-sports': 'Personal Trainer (Swimming & Gym)',
      'srv-car-detailing': 'B2 Basement Car Care & Detailing',
      'srv-spa-wellness': 'Luxury Spa & Salt Sauna',
      'srv-restaurant': 'Skyline Kitchen Dining & Room Service',
      'srv-transport': 'Green Mobility & Airport Transfer',
    };
    const serviceNameEn = serviceNameEnMap[service.id] || service.name;

    return {
      kind: 'SERVICE',
      serviceId: service.id,
      packageId: pkg.id,
      dateIso: finalDate,
      timeSlot: slot,
      guestCount: 1,
      durationHours: 1,
      quantity,
      paymentChoice: text.includes('trực tiếp') || text.includes('tiền mặt') ? 'PAY_NOW' : 'ADD_TO_BILL',
      notes: 'Đặt qua Skyline AI Concierge',
      showItemPicker: false,
      autoExecute,
      replyTextVi: autoExecute
        ? `Dạ, Skyline AI đã tự động đặt dịch vụ **${service.name}** (gói **${pkg.name}**) cho căn hộ của bạn!`
        : `Dạ, tôi đã chọn sẵn dịch vụ **${service.name}** — gói **${pkg.name}**. Bạn chạm chọn **Gói / Ngày / Khung giờ** ngay bên dưới để tôi đặt hộ luôn nhé!`,
      replyTextEn: autoExecute
        ? `Done! Skyline AI has automatically booked **${serviceNameEn}** for your unit.`
        : `I've prepared **${serviceNameEn}** for you. Pick your preferred **Package / Date / Time** below and I'll submit the order for you!`,
    };
  }

  // 3. Yêu cầu chung chung ("đặt tiện ích" / "đặt dịch vụ") -> mở thẻ chọn nhanh ngay trong chat
  if (text.includes('tiện ích') || text.includes('amenity') || text.includes('facility')) {
    const fac = AI_BOOKABLE_FACILITIES[0];
    const { dateIso: finalDate, slot } = pickBestSlot(
      fac.slots,
      dateIso,
      text,
      nowDate,
      FACILITY_OPERATING_HOURS[fac.id] || null
    );
    return {
      kind: 'FACILITY',
      facilityId: fac.id,
      dateIso: finalDate,
      timeSlot: slot,
      guestCount: fac.defaultGuests,
      durationHours: 1,
      quantity: 1,
      paymentChoice: 'ADD_TO_BILL',
      notes: 'Đặt qua Skyline AI Concierge',
      showItemPicker: true,
      autoExecute: false,
      replyTextVi: 'Dạ, bạn muốn đặt tiện ích nào ạ? Chỉ cần chạm chọn **Tiện ích, Ngày, Giờ & Số người** ngay thẻ bên dưới, tôi sẽ đặt hộ và xuất vé QR liền cho bạn!',
      replyTextEn: 'Which amenity would you like to reserve? Tap to choose **Amenity, Date, Time & Guests** below and I will book your QR pass right away!',
    };
  }

  if (text.includes('dịch vụ') || text.includes('service')) {
    const srv = RESIDENT_SERVICES_CATALOG[1]; // Giúp việc & Dọn dẹp (được đặt nhiều nhất)
    const { dateIso: finalDate, slot } = pickBestSlot(
      AI_SERVICE_TIME_SLOTS,
      dateIso,
      text,
      nowDate,
      parseOperatingHoursRange(srv.operatingHours)
    );
    return {
      kind: 'SERVICE',
      serviceId: srv.id,
      packageId: srv.packages[0].id,
      dateIso: finalDate,
      timeSlot: slot,
      guestCount: 1,
      durationHours: 1,
      quantity: 1,
      paymentChoice: 'ADD_TO_BILL',
      notes: 'Đặt qua Skyline AI Concierge',
      showItemPicker: true,
      autoExecute: false,
      replyTextVi: 'Dạ, bạn muốn đặt dịch vụ nào ạ? Hãy chọn nhanh **Dịch vụ, Gói, Ngày & Giờ** ngay bên dưới để tôi đặt thay cho bạn nhé!',
      replyTextEn: 'Which resident service would you like to book? Select **Service, Package, Date & Time** below and I will handle the booking for you!',
    };
  }

  return null;
}
