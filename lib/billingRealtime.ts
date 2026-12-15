export const BILLING_REFRESH_INTERVAL_MS = 5000;
export const BILLING_UPDATE_EVENT = 'skyline_billing_updated';
const BILLING_UPDATE_STORAGE_KEY = 'skyline_billing_updated_at';

export function notifyBillingRefresh(): void {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(new CustomEvent(BILLING_UPDATE_EVENT));
  window.localStorage.setItem(BILLING_UPDATE_STORAGE_KEY, String(Date.now()));

  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel(BILLING_UPDATE_EVENT);
    channel.postMessage({ updatedAt: Date.now() });
    channel.close();
  }
}
