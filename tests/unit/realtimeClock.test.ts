import { describe, it, expect } from 'vitest';
import { getVietnamNow, buildAiRealtimeContextBlock } from '@/lib/realtimeClock';

describe('Vietnam realtime clock & AI schedule context', () => {
  it('formats Vietnam time (GMT+7), billing period, and open facilities accurately for daytime weekday', () => {
    // 2026-04-15T02:30:00Z = Wednesday 09:30:00 GMT+7
    const info = getVietnamNow(new Date('2026-04-15T02:30:00.000Z'));
    expect(info.dateVi).toBe('15/04/2026');
    expect(info.dateIso).toBe('2026-04-15');
    expect(info.timeVi).toBe('09:30');
    expect(info.weekdayVi).toBe('Thứ Tư');
    expect(info.billingPeriodKey).toBe('2026-04');
    expect(info.billingMonthVi).toBe('Tháng 04/2026');
    expect(info.endOfMonthVi).toBe('30/04/2026');
    expect(info.greetingVi).toBe('Chào buổi sáng');
    expect(info.isConstructionAllowedNow).toBe(true);
    expect(info.openFacilitiesNowVi.some((f) => f.includes('Hồ Bơi'))).toBe(true);
    expect(info.openFacilitiesNowVi.some((f) => f.includes('BBQ'))).toBe(false);
  });

  it('disallows construction on Sunday and opens BBQ in the evening', () => {
    // 2026-04-19T11:30:00Z = Sunday 18:30:00 GMT+7
    const info = getVietnamNow(new Date('2026-04-19T11:30:00.000Z'));
    expect(info.isSunday).toBe(true);
    expect(info.weekdayVi).toBe('Chủ Nhật');
    expect(info.greetingVi).toBe('Chào buổi tối');
    expect(info.isConstructionAllowedNow).toBe(false);
    expect(info.openFacilitiesNowVi.some((f) => f.includes('BBQ'))).toBe(true);

    const block = buildAiRealtimeContextBlock(new Date('2026-04-19T11:30:00.000Z'));
    expect(block).toContain('18:30');
    expect(block).toContain('Chủ Nhật, ngày 19/04/2026');
    expect(block).toContain('NGOÀI GIỜ THI CÔNG');
  });
});
