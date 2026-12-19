import { describe, it, expect } from 'vitest';
import { detectAiBookingIntent } from '@/lib/aiBookingIntent';

// Fixed reference: 2026-04-15 09:00 GMT+7 (Wednesday morning)
const REF_NOW = new Date('2026-04-15T02:00:00.000Z');

describe('detectAiBookingIntent (Natural-language AI Booking)', () => {
  it('parses natural BBQ booking with guests, evening time & date', () => {
    const p = detectAiBookingIntent('Đặt giúp mình BBQ tối nay 6 người', REF_NOW);
    expect(p).not.toBeNull();
    expect(p!.kind).toBe('FACILITY');
    expect(p!.facilityId).toBe('fac-bbq');
    expect(p!.dateIso).toBe('2026-04-15');
    expect(p!.timeSlot).toBe('17:00 - 20:00');
    expect(p!.guestCount).toBe(6);
    expect(p!.autoExecute).toBe(false);
  });

  it('auto-executes immediately when user confirms explicitly with complete slot details', () => {
    const p = detectAiBookingIntent('Đặt luôn BBQ tối mai 20h cho 8 người', REF_NOW);
    expect(p).not.toBeNull();
    expect(p!.kind).toBe('FACILITY');
    expect(p!.facilityId).toBe('fac-bbq');
    expect(p!.dateIso).toBe('2026-04-16');
    expect(p!.timeSlot).toBe('20:00 - 23:00');
    expect(p!.guestCount).toBe(8);
    expect(p!.autoExecute).toBe(true);
  });

  it('parses natural resident service requests and matches specific package', () => {
    const clean = detectAiBookingIntent('Đặt dọn dẹp nhà 3 tiếng chiều mai', REF_NOW);
    expect(clean?.kind).toBe('SERVICE');
    expect(clean?.serviceId).toBe('srv-cleaning');
    expect(clean?.packageId).toBe('pkg-clean-3h');
    expect(clean?.dateIso).toBe('2026-04-16');
    expect(clean?.timeSlot).toBe('14:00 - 15:30');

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
