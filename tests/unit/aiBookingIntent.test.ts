import { describe, it, expect } from 'vitest';
import { AI_BOOKABLE_FACILITIES, detectAiBookingIntent } from '@/lib/aiBookingIntent';
import { FACILITY_OPERATING_HOURS, validateBookingDateAndSlot } from '@/lib/bookingValidation';

// Fixed reference: 2026-04-15 09:00 GMT+7 (Wednesday morning)
const REF_NOW = new Date('2026-04-15T02:00:00.000Z');
// Late night reference: 2026-04-15 21:30 GMT+7 (all slots today have passed)
const REF_LATE_NIGHT = new Date('2026-04-15T14:30:00.000Z');

describe('detectAiBookingIntent (Natural-language AI Booking)', () => {
  it('parses natural BBQ booking with guests, evening time & date aligned with operating hours', () => {
    const p = detectAiBookingIntent('Đặt giúp mình BBQ tối nay 6 người', REF_NOW);
    expect(p).not.toBeNull();
    expect(p!.kind).toBe('FACILITY');
    expect(p!.facilityId).toBe('fac-bbq');
    expect(p!.dateIso).toBe('2026-04-15');
    expect(p!.timeSlot).toBe('19:30 - 22:00');
    expect(p!.guestCount).toBe(6);
    expect(p!.autoExecute).toBe(false);

    const earlyBbq = detectAiBookingIntent('Đặt BBQ 17h hôm nay', REF_NOW);
    expect(earlyBbq?.timeSlot).toBe('17:00 - 19:30');
  });

  it('auto-executes immediately when user confirms explicitly with complete slot details', () => {
    const p = detectAiBookingIntent('Đặt luôn BBQ tối mai 20h cho 8 người', REF_NOW);
    expect(p).not.toBeNull();
    expect(p!.kind).toBe('FACILITY');
    expect(p!.facilityId).toBe('fac-bbq');
    expect(p!.dateIso).toBe('2026-04-16');
    expect(p!.timeSlot).toBe('19:30 - 22:00');
    expect(p!.guestCount).toBe(8);
    expect(p!.autoExecute).toBe(true);
  });

  it('skips passed slots today and rolls forward to tomorrow when all slots today have passed', () => {
    // At 09:00 GMT+7, 06:00-08:00 and 08:00-10:00 have already passed for Malibu court -> picks 14:00 - 16:00
    const morningMalibu = detectAiBookingIntent('Đặt sân tennis hôm nay sáng', REF_NOW);
    expect(morningMalibu?.dateIso).toBe('2026-04-15');
    expect(morningMalibu?.timeSlot).toBe('14:00 - 16:00');

    // At 21:30 GMT+7, all BBQ slots today have passed -> rolls to tomorrow 2026-04-16
    const lateBbq = detectAiBookingIntent('Đặt BBQ hôm nay giúp tôi', REF_LATE_NIGHT);
    expect(lateBbq?.dateIso).toBe('2026-04-16');
    expect(lateBbq?.timeSlot).toBe('17:00 - 19:30');
  });

  it('ensures every AI bookable facility slot passes server operating-hours validation', () => {
    for (const fac of AI_BOOKABLE_FACILITIES) {
      for (const slot of fac.slots) {
        const check = validateBookingDateAndSlot({
          bookingDate: '2026-04-16',
          timeSlot: slot,
          operatingHours: FACILITY_OPERATING_HOURS[fac.id] || null,
          now: REF_NOW,
        });
        expect(check.ok, `${fac.id} slot ${slot} failed: ${check.error}`).toBe(true);
      }
    }
  });

  it('parses natural resident service requests and matches specific package within operating hours', () => {
    const clean = detectAiBookingIntent('Đặt dọn dẹp nhà 3 tiếng chiều mai', REF_NOW);
    expect(clean?.kind).toBe('SERVICE');
    expect(clean?.serviceId).toBe('srv-cleaning');
    expect(clean?.packageId).toBe('pkg-clean-3h');
    expect(clean?.dateIso).toBe('2026-04-16');
    expect(clean?.timeSlot).toBe('14:00 - 15:30');

    // Cleaning operates 08:00 - 20:00, so asking for evening 20h must NOT pick 19:00 - 20:30 (outside hours)
    const lateClean = detectAiBookingIntent('Đặt dọn dẹp tối mai 20h', REF_NOW);
    expect(lateClean?.timeSlot).toBe('17:30 - 19:00');

    const suv = detectAiBookingIntent('Đặt xe đi sân bay 7 chỗ sáng mai', REF_NOW);
    expect(suv?.kind).toBe('SERVICE');
    expect(suv?.serviceId).toBe('srv-transport');
    expect(suv?.packageId).toBe('pkg-trans-airport-suv');
    expect(suv?.dateIso).toBe('2026-04-16');
  });

  it('opens in-chat picker when user asks generically to book an amenity or service', () => {
    const fac = detectAiBookingIntent('Tôi muốn đặt tiện ích', REF_NOW);
    expect(fac?.kind).toBe('FACILITY');
    expect(fac?.showItemPicker).toBe(true);

    const srv = detectAiBookingIntent('Đặt dịch vụ giúp tôi', REF_NOW);
    expect(srv?.kind).toBe('SERVICE');
    expect(srv?.showItemPicker).toBe(true);
  });

  it('returns null for pure informational questions without booking intent', () => {
    expect(detectAiBookingIntent('Giá đặt BBQ tầng 25 bao nhiêu?', REF_NOW)).toBeNull();
    expect(detectAiBookingIntent('Bây giờ hồ bơi còn mở cửa không?', REF_NOW)).toBeNull();
    expect(detectAiBookingIntent('Hủy lịch BBQ giúp tôi', REF_NOW)).toBeNull();
  });
});
