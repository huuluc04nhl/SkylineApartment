/**
 * Billing Period Window Helpers (3 most recent months counting backwards from current month)
 * Used consistently across API (/api/billing), DB queries, Resident Finance, and Admin Billing Studio.
 */

export const DEFAULT_RECENT_BILLING_MONTHS = 3;

export interface ParsedBillingMonth {
  year: number;
  month: number; // 1..12
  ymKey: number; // year * 12 + (month - 1)
  label: string; // e.g. "Tháng 12/2026"
}

export interface RecentBillingWindow {
  currentMonthLabel: string;
  recentMonthLabels: string[]; // Newest -> oldest, e.g. ["Tháng 12/2026", "Tháng 11/2026", "Tháng 10/2026"]
  minYmKey: number; // Inclusive cutoff for recent window
}

/**
 * Get current year & month in Vietnam timezone (Asia/Ho_Chi_Minh, UTC+7).
 */
export function getVietnamYearMonth(referenceDate: Date = new Date()): { year: number; month: number } {
  const vnTime = new Date(referenceDate.getTime() + 7 * 60 * 60 * 1000);
  return {
    year: vnTime.getUTCFullYear(),
    month: vnTime.getUTCMonth() + 1,
  };
}

export function formatBillingMonthLabel(year: number, month: number): string {
  return `Tháng ${String(month).padStart(2, '0')}/${year}`;
}

/**
 * Build the sliding window of N recent months counting backwards from the current month.
 * Example (Dec 2026, N=3): ["Tháng 12/2026", "Tháng 11/2026", "Tháng 10/2026"]
 */
export function getRecentBillingWindow(
  monthsCount: number = DEFAULT_RECENT_BILLING_MONTHS,
  referenceDate: Date = new Date()
): RecentBillingWindow {
  const count = Math.max(1, Math.floor(monthsCount));
  const { year, month } = getVietnamYearMonth(referenceDate);
  const currentYmKey = year * 12 + (month - 1);
  const minYmKey = currentYmKey - (count - 1);

  const recentMonthLabels: string[] = [];
  for (let offset = 0; offset < count; offset++) {
    const key = currentYmKey - offset;
    const y = Math.floor(key / 12);
    const m = (key % 12) + 1;
    recentMonthLabels.push(formatBillingMonthLabel(y, m));
  }

  return {
    currentMonthLabel: recentMonthLabels[0],
    recentMonthLabels,
    minYmKey,
  };
}

/**
 * Parse billing_month strings such as "Tháng 12/2026", "12/2026", "2026-12", "T12/2026".
 */
export function parseBillingMonthKey(
  billingMonth?: string | null,
  fallbackIso?: string | null
): ParsedBillingMonth | null {
  const raw = String(billingMonth || '').trim();
  const slashMatch = raw.match(/(\d{1,2})\s*\/\s*(\d{4})/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const year = Number(slashMatch[2]);
    if (month >= 1 && month <= 12 && year >= 2000) {
      return {
        year,
        month,
        ymKey: year * 12 + (month - 1),
        label: formatBillingMonthLabel(year, month),
      };
    }
  }

  const isoMatch = raw.match(/(\d{4})\s*-\s*(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (month >= 1 && month <= 12 && year >= 2000) {
      return {
        year,
        month,
        ymKey: year * 12 + (month - 1),
        label: formatBillingMonthLabel(year, month),
      };
    }
  }

  if (fallbackIso) {
    const d = new Date(fallbackIso);
    if (!Number.isNaN(d.getTime())) {
      const { year, month } = getVietnamYearMonth(d);
      return {
        year,
        month,
        ymKey: year * 12 + (month - 1),
        label: formatBillingMonthLabel(year, month),
      };
    }
  }

  return null;
}

/**
 * Check whether a bill belongs to the recent N-month window (counting backwards from current month).
 */
export function isBillInRecentWindow(
  bill: { billing_month?: string | null; created_at?: string | null; due_date?: string | null },
  monthsCount: number = DEFAULT_RECENT_BILLING_MONTHS,
  referenceDate: Date = new Date()
): boolean {
  const parsed = parseBillingMonthKey(bill.billing_month, bill.created_at || bill.due_date);
  if (!parsed) return true;
  const { minYmKey } = getRecentBillingWindow(monthsCount, referenceDate);
  return parsed.ymKey >= minYmKey;
}

/**
 * Sort comparator: newest billing_month first (tie-break by created_at DESC).
 */
export function compareBillsNewestFirst(
  a: { billing_month?: string | null; created_at?: string | null; due_date?: string | null },
  b: { billing_month?: string | null; created_at?: string | null; due_date?: string | null }
): number {
  const pa = parseBillingMonthKey(a.billing_month, a.created_at || a.due_date);
  const pb = parseBillingMonthKey(b.billing_month, b.created_at || b.due_date);
  if (pa && pb && pa.ymKey !== pb.ymKey) {
    return pb.ymKey - pa.ymKey;
  }
  const ta = new Date(a.created_at || a.due_date || 0).getTime();
  const tb = new Date(b.created_at || b.due_date || 0).getTime();
  return tb - ta;
}
