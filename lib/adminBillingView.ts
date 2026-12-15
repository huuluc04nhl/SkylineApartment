export interface AdminBillingPeriodRecord {
  billing_month?: string | null;
  id?: string;
}

export function sortAdminBills<T extends AdminBillingPeriodRecord>(bills: T[]): T[] {
  return [...bills].sort((a, b) => {
    const periodA = String(a.billing_month || '');
    const periodB = String(b.billing_month || '');
    return periodB.localeCompare(periodA, undefined, { numeric: true });
  });
}
