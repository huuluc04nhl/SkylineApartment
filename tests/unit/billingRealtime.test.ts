import { describe, expect, it } from 'vitest';
import { BILLING_REFRESH_INTERVAL_MS } from '@/lib/billingRealtime';

describe('billing realtime refresh', () => {
  it('uses a short polling interval for invoices published in another tab', () => {
    expect(BILLING_REFRESH_INTERVAL_MS).toBe(5000);
  });
});
