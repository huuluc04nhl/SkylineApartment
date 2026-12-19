import { getVietnamNow } from '@/lib/realtimeClock';
import { parseStrictDate } from '@/lib/validationUtils';

export interface OperatingHoursRange {
  openMin: number;
  closeMin: number;
  label: string;
}

export const FACILITY_OPERATING_HOURS: Record<string, OperatingHoursRange> = {
  'fac-sauna': { openMin: 9 * 60, closeMin: 21 * 60, label: '09:00 - 21:00' },
  'fac-bbq': { openMin: 8 * 60, closeMin: 22 * 60, label: '08:00 - 22:00' },
  'fac-sports-malibu': { openMin: 6 * 60, closeMin: 21 * 60 + 30, label: '06:00 - 21:30' },
  'fac-yoga': { openMin: 6 * 60, closeMin: 20 * 60, label: '06:00 - 20:00' },
  'fac-cabana': { openMin: 8 * 60, closeMin: 21 * 60, label: '08:00 - 21:00' },
  'fac-multipurpose-lawn': { openMin: 6 * 60, closeMin: 21 * 60 + 30, label: '06:00 - 21:30' },
};

export function formatMinutesToHHMM(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Parses operating hours string such as "08:00 - 20:00 Hàng Ngày" or "24/7".
 */
export function parseOperatingHoursRange(hoursText?: string): OperatingHoursRange | null {
  if (!hoursText) return null;
  if (/24\/7|cả ngày|00:00\s*-\s*24:00/i.test(hoursText)) {
    return { openMin: 0, closeMin: 24 * 60, label: '00:00 - 24:00' };
  }
  const match = hoursText.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const openH = Number(match[1]);
  const openM = Number(match[2]);
  const closeH = Number(match[3]);
  const closeM = Number(match[4]);
  if (openH > 23 || openM > 59 || closeH > 24 || closeM > 59) return null;
  const openMin = openH * 60 + openM;
  const closeMin = closeH * 60 + closeM;
  if (closeMin <= openMin) return null;
  return {
    openMin,
    closeMin,
    label: `${formatMinutesToHHMM(openMin)} - ${formatMinutesToHHMM(closeMin)}`,
  };
}

/**
 * Parses a time slot string "HH:MM - HH:MM" strictly (rejects impossible hours/minutes and end <= start).
 */
export function parseStrictTimeSlot(slotStr: string): { startMin: number; endMin: number } | null {
  if (!slotStr) return null;
  const match = slotStr.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const sh = Number(match[1]);
  const sm = Number(match[2]);
  const eh = Number(match[3]);
  const em = Number(match[4]);
  if (sh < 0 || sh > 23 || sm < 0 || sm > 59 || eh < 0 || eh > 24 || em < 0 || em > 59) {
    return null;
  }
  if (eh === 24 && em > 0) return null;
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (endMin <= startMin) return null;
  return { startMin, endMin };
}

export function isTimeSlotOverlapping(slotA: string, slotB: string): boolean {
  const a = parseStrictTimeSlot(slotA);
  const b = parseStrictTimeSlot(slotB);
  if (!a || !b) {
    return slotA.trim().toLowerCase() === slotB.trim().toLowerCase();
  }
  return Math.max(a.startMin, b.startMin) < Math.min(a.endMin, b.endMin);
}

export function getMaxBookingDateISO(maxAdvanceDays: number = 30, now: Date = new Date()): string {
  const future = new Date(now.getTime() + maxAdvanceDays * 24 * 60 * 60 * 1000);
  return getVietnamNow(future).dateIso;
}

export function validateBookingDateAndSlot(params: {
  bookingDate: string;
  timeSlot: string;
  operatingHours?: OperatingHoursRange | null;
  maxAdvanceDays?: number;
  now?: Date;
  isEn?: boolean;
}): { ok: boolean; reason?: 'INVALID_DATE' | 'PAST_DATE' | 'TOO_FAR_DATE' | 'INVALID_SLOT' | 'OUTSIDE_HOURS' | 'PAST_SLOT'; error?: string } {
  const { bookingDate, timeSlot, operatingHours, maxAdvanceDays = 30, now = new Date(), isEn = false } = params;
  const vnNow = getVietnamNow(now);

  const cleanDate = (bookingDate || '').trim().slice(0, 10);
  const parsedDate = parseStrictDate(cleanDate);
  if (!parsedDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      ok: false,
      reason: 'INVALID_DATE',
      error: isEn ? 'Invalid booking date format (YYYY-MM-DD).' : 'Ngày đặt lịch không hợp lệ.',
    };
  }

  const todayStr = vnNow.dateIso;
  if (cleanDate < todayStr) {
    return {
      ok: false,
      reason: 'PAST_DATE',
      error: isEn
        ? 'Cannot book a date in the past. Please choose today or a future date.'
        : 'Không thể đặt lịch cho ngày trong quá khứ. Vui lòng chọn từ hôm nay trở đi.',
    };
  }

  const maxDateStr = getMaxBookingDateISO(maxAdvanceDays, now);
  if (cleanDate > maxDateStr) {
    return {
      ok: false,
      reason: 'TOO_FAR_DATE',
      error: isEn
        ? `Reservations can only be made up to ${maxAdvanceDays} days in advance.`
        : `Hệ thống chỉ hỗ trợ đặt lịch trước tối đa ${maxAdvanceDays} ngày (đến ${maxDateStr}).`,
    };
  }

  const range = parseStrictTimeSlot(timeSlot);
  if (!range) {
    return {
      ok: false,
      reason: 'INVALID_SLOT',
      error: isEn
        ? 'Invalid time slot format (expected HH:MM - HH:MM with end after start).'
        : 'Khung giờ đặt không hợp lệ (giờ kết thúc phải lớn hơn giờ bắt đầu, định dạng HH:MM - HH:MM).',
    };
  }

  if (operatingHours && (range.startMin < operatingHours.openMin || range.endMin > operatingHours.closeMin)) {
    return {
      ok: false,
      reason: 'OUTSIDE_HOURS',
      error: isEn
        ? `Selected time is outside operating hours (${operatingHours.label}).`
        : `Khung giờ đã chọn nằm ngoài giờ hoạt động (${operatingHours.label}).`,
    };
  }

  if (cleanDate === todayStr) {
    const nowMin = vnNow.hour * 60 + vnNow.minute;
    if (range.startMin <= nowMin) {
      return {
        ok: false,
        reason: 'PAST_SLOT',
        error: isEn
          ? 'This time slot has already passed today. Please pick a later slot or tomorrow.'
          : 'Khung giờ này đã qua hoặc đã bắt đầu. Vui lòng chọn khung giờ muộn hơn hoặc sang ngày mai.',
      };
    }
  }

  return { ok: true };
}

/**
 * In-process async mutex keyed by slot/resource to prevent race-condition double bookings.
 */
const activeSlotLocks = new Map<string, Promise<unknown>>();

export async function withSlotLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
  const prev = activeSlotLocks.get(lockKey) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate);
  activeSlotLocks.set(lockKey, chained);

  await prev;
  try {
    return await task();
  } finally {
    release();
    if (activeSlotLocks.get(lockKey) === chained) {
      activeSlotLocks.delete(lockKey);
    }
  }
}
