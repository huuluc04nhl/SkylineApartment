import { describe, it, expect } from 'vitest';
import {
  capAuthCookieOptions,
  encodeSessionMeta,
  evaluateSessionExpiry,
  getSessionIdleTimeoutSec,
  getSessionMaxAgeSec,
  parseSessionMeta,
} from '@/lib/server/sessionPolicy';

describe('Session Lifetime Policy (idle timeout + max age + cookie cap)', () => {
  it('caps @supabase/ssr 400-day cookies down to idle timeout while preserving deletions', () => {
    const idleSec = getSessionIdleTimeoutSec();
    expect(idleSec).toBe(30 * 60);
    expect(getSessionMaxAgeSec()).toBe(240 * 60);

    const capped = capAuthCookieOptions('some-jwt-token', {
      maxAge: 34560000, // 400 days
      httpOnly: true,
      path: '/',
    });
    expect(capped.maxAge).toBe(idleSec);

    const deleted = capAuthCookieOptions('', { maxAge: 0, path: '/' });
    expect(deleted.maxAge).toBe(0);
  });

  it('expires sessions on missing meta, idle timeout (>30m), or absolute max age (>4h)', () => {
    const now = 1_750_000_000;

    // Missing meta cookie -> expired
    expect(evaluateSessionExpiry(undefined, now)).toEqual({
      expired: true,
      reason: 'MISSING_META',
    });

    // Active within both limits -> valid
    const validRaw = encodeSessionMeta(now - 600, now - 120);
    expect(parseSessionMeta(validRaw)).toEqual({
      loginAtSec: now - 600,
      lastActivitySec: now - 120,
    });
    expect(evaluateSessionExpiry(validRaw, now).expired).toBe(false);

    // Idle > 30 min -> IDLE_TIMEOUT
    const idleRaw = encodeSessionMeta(now - 3600, now - 1801);
    expect(evaluateSessionExpiry(idleRaw, now)).toMatchObject({
      expired: true,
      reason: 'IDLE_TIMEOUT',
    });

    // Active 1 min ago, but logged in > 4 hours ago -> MAX_AGE_EXCEEDED
    const maxAgeRaw = encodeSessionMeta(now - 14401, now - 60);
    expect(evaluateSessionExpiry(maxAgeRaw, now)).toMatchObject({
      expired: true,
      reason: 'MAX_AGE_EXCEEDED',
    });
  });
});
