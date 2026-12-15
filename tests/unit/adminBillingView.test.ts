import { describe, expect, it } from 'vitest';
import { sortAdminBills } from '@/lib/adminBillingView';

describe('sortAdminBills', () => {
  it('puts the newest billing period first instead of trusting API order', () => {
    const result = sortAdminBills([
      { id: 'old', billing_month: '2026-01' },
      { id: 'new', billing_month: '2026-12' },
    ]);

    expect(result.map((bill) => bill.id)).toEqual(['new', 'old']);
  });
});
