/**
 * Skyline Smart Residence - Vietnam Real-Time Clock & Schedule Helper
 * Uses native Intl.DateTimeFormat with Asia/Ho_Chi_Minh timezone (zero external deps).
 */

export const SKYLINE_TIMEZONE = 'Asia/Ho_Chi_Minh';

export interface VietnamNowInfo {
  iso: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  dateVi: string; // DD/MM/YYYY
  dateIso: string; // YYYY-MM-DD
  timeVi: string; // HH:mm
  timeFullVi: string; // HH:mm:ss
  weekdayVi: string;
  weekdayEn: string;
  billingPeriodKey: string; // YYYY-MM
  billingMonthVi: string; // Tháng MM/YYYY
  endOfMonthVi: string; // DD/MM/YYYY
  greetingVi: string;
  greetingEn: string;
  isSunday: boolean;
  isConstructionAllowedNow: boolean;
  openFacilitiesNowVi: string[];
  openFacilitiesNowEn: string[];
}

const WEEKDAYS_VI = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getVietnamNow(date: Date = new Date()): VietnamNowInfo {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SKYLINE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '0';
  const year = Number(pick('year'));
  const month = Number(pick('month'));
  const day = Number(pick('day'));
  const rawHour = Number(pick('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(pick('minute'));
  const second = Number(pick('second'));

  const wdShort = pick('weekday').toLowerCase();
  const wdMap: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  const dayOfWeek = wdMap[wdShort.slice(0, 3)] ?? date.getDay();

  const mm = pad2(month);
  const dd = pad2(day);
  const hh = pad2(hour);
  const mi = pad2(minute);
  const ss = pad2(second);

  const lastDay = new Date(year, month, 0).getDate();
  const totalMinutes = hour * 60 + minute;

  const greetingVi =
    hour >= 5 && hour < 11
      ? 'Chào buổi sáng'
      : hour >= 11 && hour < 13
      ? 'Chào buổi trưa'
      : hour >= 13 && hour < 18
      ? 'Chào buổi chiều'
      : 'Chào buổi tối';

  const greetingEn =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 18
      ? 'Good afternoon'
      : 'Good evening';

  const isSunday = dayOfWeek === 0;
  // Quy định thi công: Thứ 2 - Thứ 7, 08:00-12:00 & 13:30-17:30 (nghỉ Chủ Nhật)
  const isConstructionAllowedNow =
    !isSunday &&
    ((totalMinutes >= 8 * 60 && totalMinutes < 12 * 60) ||
      (totalMinutes >= 13 * 60 + 30 && totalMinutes < 17 * 60 + 30));

  const openFacilitiesNowVi: string[] = ['Phòng Gym Technogym Tầng 3 (24/7)', 'Quầy Lễ Tân & Hotline 1900 8899 (24/7)'];
  const openFacilitiesNowEn: string[] = ['Technogym 3F (24/7)', 'Grand Lobby Reception & Hotline 1900 8899 (24/7)'];

  if (totalMinutes >= 6 * 60 && totalMinutes < 22 * 60) {
    openFacilitiesNowVi.push('Hồ Bơi Nhiệt Đới Resort & Hồ Bơi Vô Cực (06:00–22:00)');
    openFacilitiesNowEn.push('Tropical Resort & Infinity Pools (06:00–22:00)');
  }
  if (totalMinutes >= 6 * 60 + 30 && totalMinutes < 22 * 60) {
    openFacilitiesNowVi.push('Nhà Hàng Skyline Kitchen Tầng 1 (06:30–22:00)');
    openFacilitiesNowEn.push('Skyline Kitchen 1F (06:30–22:00)');
  }
  if (totalMinutes >= 7 * 60 && totalMinutes < 21 * 60) {
    openFacilitiesNowVi.push('Khu Vui Chơi Trẻ Em Sky Kids Zone (07:00–21:00)');
    openFacilitiesNowEn.push('Sky Kids Zone (07:00–21:00)');
  }
  if (totalMinutes >= 8 * 60 && totalMinutes < 22 * 60) {
    openFacilitiesNowVi.push('Phòng Xông Hơi Đá Muối Himalaya VIP (08:00–22:00, cần đặt lịch)');
    openFacilitiesNowEn.push('Himalayan Salt Sauna VIP (08:00–22:00, booking required)');
  }
  if (!isSunday && totalMinutes >= 8 * 60 && totalMinutes < 17 * 60 + 30) {
    openFacilitiesNowVi.push('Văn Phòng Ban Quản Lý Tầng 2 (T2–T7, 08:00–17:30)');
    openFacilitiesNowEn.push('Management Office 2F (Mon–Sat, 08:00–17:30)');
  }
  if (totalMinutes >= 17 * 60 && totalMinutes < 23 * 60) {
    openFacilitiesNowVi.push('Vườn Tiệc Nướng BBQ Panoramic Tầng 25 (17:00–23:00, cần đặt lịch)');
    openFacilitiesNowEn.push('Panoramic Rooftop BBQ Garden 25F (17:00–23:00, booking required)');
  }

  return {
    iso: date.toISOString(),
    year,
    month,
    day,
    hour,
    minute,
    second,
    dayOfWeek,
    dateVi: `${dd}/${mm}/${year}`,
    dateIso: `${year}-${mm}-${dd}`,
    timeVi: `${hh}:${mi}`,
    timeFullVi: `${hh}:${mi}:${ss}`,
    weekdayVi: WEEKDAYS_VI[dayOfWeek] || 'Thứ Hai',
    weekdayEn: WEEKDAYS_EN[dayOfWeek] || 'Monday',
    billingPeriodKey: `${year}-${mm}`,
    billingMonthVi: `Tháng ${mm}/${year}`,
    endOfMonthVi: `${pad2(lastDay)}/${mm}/${year}`,
    greetingVi,
    greetingEn,
    isSunday,
    isConstructionAllowedNow,
    openFacilitiesNowVi,
    openFacilitiesNowEn,
  };
}

export function buildAiRealtimeContextBlock(date: Date = new Date()): string {
  const now = getVietnamNow(date);
  return [
    `THỜI GIAN THỰC TẠI VIỆT NAM (GMT+7): ${now.timeVi} • ${now.weekdayVi}, ngày ${now.dateVi} (Kỳ hiện tại: ${now.billingMonthVi}).`,
    `Tiện ích đang mở cửa ngay lúc này: ${now.openFacilitiesNowVi.join('; ')}.`,
    `Quy định thi công / khoan tường ngay lúc này: ${
      now.isConstructionAllowedNow
        ? 'ĐANG TRONG GIỜ CHO PHÉP (T2–T7: 08:00–12:00 & 13:30–17:30, cần đăng ký BQL).'
        : 'ĐANG NGOÀI GIỜ THI CÔNG (chỉ cho phép T2–T7: 08:00–12:00 & 13:30–17:30; nghỉ Chủ Nhật & ngày lễ).'
    }`,
  ].join('\n');
}
