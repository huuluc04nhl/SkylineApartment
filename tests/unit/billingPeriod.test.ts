import { describe, it, expect } from 'vitest';
import {
  getRecentBillingWindow,
  parseBillingMonthKey,
  isBillInRecentWindow,
  compareBillsNewestFirst,
} from '@/lib/billingPeriod';

describe('billingPeriod (3-month recent window & old invoice archive)', () => {
  it('computes 3 most recent months counting backwards from current Vietnam month', () => {
    const winDec = getRecentBillingWindow(3, new Date('2026-12-29T09:00:00Z'));
    expect(winDec.currentMonthLabel).toBe('Tháng 12/2026');
    expect(winDec.recentMonthLabels).toEqual([
      'Tháng 12/2026',
      'Tháng 11/2026',
      'Tháng 10/2026',
    ]);

    // Year rollover (Jan 2027 -> Jan 2027, Dec 2026, Nov 2026)
    const winJan = getRecentBillingWindow(3, new Date('2027-01-10T09:00:00Z'));
    expect(winJan.recentMonthLabels).toEqual([
      'Tháng 01/2027',
      'Tháng 12/2026',
      'Tháng 11/2026',
    ]);
  });

  it('partitions recent 3 months vs older archive invoices accurately', () => {
    const refDate = new Date('2026-12-29T09:00:00Z');
    expect(isBillInRecentWindow({ billing_month: 'Tháng 12/2026' }, 3, refDate)).toBe(true);
    expect(isBillInRecentWindow({ billing_month: 'Tháng 11/2026' }, 3, refDate)).toBe(true);
    expect(isBillInRecentWindow({ billing_month: 'Tháng 10/2026' }, 3, refDate)).toBe(true);

    // Older months belong to Kho Hóa Đơn Cũ (Archive)
    expect(isBillInRecentWindow({ billing_month: 'Tháng 09/2026' }, 3, refDate)).toBe(false);
    expect(isBillInRecentWindow({ billing_month: 'Tháng 08/2026' }, 3, refDate)).toBe(false);
    expect(isBillInRecentWindow({ billing_month: 'Tháng 07/2026' }, 3, refDate)).toBe(false);
  });

  it('parses various billing_month formats and sorts newest month first regardless of created_at', () => {
    expect(parseBillingMonthKey('Tháng 08/2026')?.label).toBe('Tháng 08/2026');
    expect(parseBillingMonthKey('2026-11')?.label).toBe('Tháng 11/2026');

    const mixed = [
      { billing_month: 'Tháng 07/2026', created_at: '2026-12-29T00:00:00Z' },
      { billing_month: 'Tháng 11/2026', created_at: '2026-11-25T00:00:00Z' },
      { billing_month: 'Tháng 12/2026', created_at: '2026-12-16T00:00:00Z' },
      { billing_month: 'Tháng 10/2026', created_at: '2026-12-28T00:00:00Z' },
    ];
    const sorted = [...mixed].sort(compareBillsNewestFirst).map((b) => b.billing_month);
    expect(sorted).toEqual([
      'Tháng 12/2026',
      'Tháng 11/2026',
      'Tháng 10/2026',
      'Tháng 07/2026',
    ]);
  });
});
