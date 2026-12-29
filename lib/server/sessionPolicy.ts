/**
 * Skyline Smart Residence — Centralized Session Lifetime Policy
 * Edge-runtime compatible (no Node-only modules).
 *
 * Replaces @supabase/ssr's 400-day persistent cookies with sliding idle + workday cap:
 *  - Idle timeout: 30 minutes by default (configurable via NEXT_PUBLIC_SESSION_IDLE_MINUTES)
 *    -> Resets automatically whenever the logged-in user performs real actions (sliding window).
 *  - Absolute max session age: 720 minutes (12 hours) by default (configurable via SESSION_MAX_AGE_MINUTES)
 */

export const SESSION_META_COOKIE = 'skyline_session_meta';

const DEFAULT_IDLE_MINUTES = 30;
const DEFAULT_MAX_AGE_MINUTES = 720;

export function getSessionIdleTimeoutSec(): number {
  const raw = Number.parseFloat(
    process.env.NEXT_PUBLIC_SESSION_IDLE_MINUTES ||
      process.env.SESSION_IDLE_MINUTES ||
      String(DEFAULT_IDLE_MINUTES)
  );
  const mins = Number.isFinite(raw) && raw >= 5 ? raw : DEFAULT_IDLE_MINUTES;
  return Math.round(mins * 60);
}

export function getSessionMaxAgeSec(): number {
  const raw = Number.parseFloat(
    process.env.SESSION_MAX_AGE_MINUTES || String(DEFAULT_MAX_AGE_MINUTES)
  );
  const mins = Number.isFinite(raw) && raw >= 15 ? raw : DEFAULT_MAX_AGE_MINUTES;
  return Math.max(getSessionIdleTimeoutSec(), Math.round(mins * 60));
}

export interface SessionMeta {
  loginAtSec: number;
  lastActivitySec: number;
}

export function encodeSessionMeta(loginAtSec: number, lastActivitySec: number): string {
  return `${Math.floor(loginAtSec)}.${Math.floor(lastActivitySec)}`;
}

export function parseSessionMeta(raw?: string | null): SessionMeta | null {
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.trim().split('.');
  if (parts.length !== 2) return null;
  const loginAtSec = Number.parseInt(parts[0], 10);
  const lastActivitySec = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(loginAtSec) || !Number.isFinite(lastActivitySec) || loginAtSec <= 0 || lastActivitySec <= 0) {
    return null;
  }
  return { loginAtSec, lastActivitySec };
}

export function evaluateSessionExpiry(
  rawCookieValue: string | null | undefined,
  nowSec: number = Math.floor(Date.now() / 1000)
): {
  expired: boolean;
  reason?: 'MISSING_META' | 'IDLE_TIMEOUT' | 'MAX_AGE_EXCEEDED';
  meta?: SessionMeta;
} {
  const meta = parseSessionMeta(rawCookieValue);
  if (!meta) {
    return { expired: true, reason: 'MISSING_META' };
  }
  const idleSec = getSessionIdleTimeoutSec();
  const maxAgeSec = getSessionMaxAgeSec();

  if (nowSec - meta.lastActivitySec > idleSec) {
    return { expired: true, reason: 'IDLE_TIMEOUT', meta };
  }
  if (nowSec - meta.loginAtSec > maxAgeSec) {
    return { expired: true, reason: 'MAX_AGE_EXCEEDED', meta };
  }
  return { expired: false, meta };
}

/**
 * Caps cookie maxAge on Supabase auth cookies so they never persist for 400 days.
 * Preserves cookie deletion (maxAge === 0 or empty value).
 */
export function capAuthCookieOptions<T extends { maxAge?: number; expires?: Date }>(
  value: string,
  options?: T
): T {
  const next = { ...(options || {}) } as T;
  const isDeletion = !value || next.maxAge === 0;
  if (isDeletion) {
    return next;
  }
  const idleSec = getSessionIdleTimeoutSec();
  const capped =
    typeof next.maxAge === 'number' && next.maxAge > 0
      ? Math.min(next.maxAge, idleSec)
      : idleSec;
  next.maxAge = capped;
  if (next.expires) {
    const maxExp = new Date(Date.now() + capped * 1000);
    if (next.expires > maxExp) {
      next.expires = maxExp;
    }
  }
  return next;
}

export function buildSessionMetaCookieOptions(nowSec: number = Math.floor(Date.now() / 1000)) {
  const idleSec = getSessionIdleTimeoutSec();
  return {
    name: SESSION_META_COOKIE,
    value: encodeSessionMeta(nowSec, nowSec),
    options: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: idleSec,
    },
  };
}

/**
 * Determines whether an active request should slide (renew) the session cookies.
 * Background GET /api/* polling does not renew idle time so forgotten tabs still expire.
 */
export function isActiveUserRequest(pathname: string, method: string): boolean {
  if (!pathname.startsWith('/api/')) return true;
  return method.toUpperCase() !== 'GET';
}

export function shouldSlideSessionActivity(
  lastActivitySec: number,
  nowSec: number = Math.floor(Date.now() / 1000),
  minIntervalSec: number = 30
): boolean {
  return nowSec - lastActivitySec >= minIntervalSec;
}
