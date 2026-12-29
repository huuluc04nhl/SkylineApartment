import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  SESSION_META_COOKIE,
  capAuthCookieOptions,
  encodeSessionMeta,
  evaluateSessionExpiry,
  getSessionIdleTimeoutSec,
  getSessionMaxAgeSec,
  isActiveUserRequest,
  parseSessionMeta,
  shouldSlideSessionActivity,
} from '@/lib/server/sessionPolicy';

const mockGetUser = vi.fn();
const mockSignOut = vi.fn().mockResolvedValue({});

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
      signOut: mockSignOut,
    },
  })),
}));

import { updateSession } from '@/lib/supabase/middleware';

describe('Session Lifetime Policy (sliding idle timeout + max age + cookie refresh)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('caps @supabase/ssr 400-day cookies down to idle timeout while preserving deletions', () => {
    const idleSec = getSessionIdleTimeoutSec();
    expect(idleSec).toBe(30 * 60);
    expect(getSessionMaxAgeSec()).toBe(720 * 60);

    const capped = capAuthCookieOptions('some-jwt-token', {
      maxAge: 34560000, // 400 days
      httpOnly: true,
      path: '/',
    });
    expect(capped.maxAge).toBe(idleSec);

    const deleted = capAuthCookieOptions('', { maxAge: 0, path: '/' });
    expect(deleted.maxAge).toBe(0);
  });

  it('expires sessions on missing meta, idle timeout (>30m), or absolute max age (>12h)', () => {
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

    // Active 1 min ago, but logged in > 12 hours ago -> MAX_AGE_EXCEEDED
    const maxAgeRaw = encodeSessionMeta(now - 43201, now - 60);
    expect(evaluateSessionExpiry(maxAgeRaw, now)).toMatchObject({
      expired: true,
      reason: 'MAX_AGE_EXCEEDED',
    });
  });

  it('distinguishes real user activity from background GET /api polling', () => {
    expect(isActiveUserRequest('/portal', 'GET')).toBe(true);
    expect(isActiveUserRequest('/api/user/heartbeat', 'POST')).toBe(true);
    expect(isActiveUserRequest('/api/billing', 'POST')).toBe(true);
    expect(isActiveUserRequest('/api/billing', 'GET')).toBe(false);
    expect(isActiveUserRequest('/api/tickets', 'GET')).toBe(false);

    const now = 1_750_000_000;
    expect(shouldSlideSessionActivity(now - 29, now)).toBe(false);
    expect(shouldSlideSessionActivity(now - 30, now)).toBe(true);
  });

  it('middleware slides BOTH skyline_session_meta and sb-* auth cookies on active POST heartbeat, but not on background GET /api', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'auth-u1' } }, error: null });

    const nowSec = Math.floor(Date.now() / 1000);
    const oldActivitySec = nowSec - 120;
    const metaVal = encodeSessionMeta(nowSec - 600, oldActivitySec);

    // 1. Active POST /api/user/heartbeat -> renews BOTH meta cookie and sb-* auth cookie
    const heartbeatReq = new NextRequest('http://localhost/api/user/heartbeat', {
      method: 'POST',
      headers: {
        cookie: `${SESSION_META_COOKIE}=${metaVal}; sb-project-auth-token=base64-demo-token`,
      },
    });
    const heartbeatRes = await updateSession(heartbeatReq);
    expect(heartbeatRes.status).toBe(200);
    const renewedMeta = heartbeatRes.cookies.get(SESSION_META_COOKIE);
    const renewedSb = heartbeatRes.cookies.get('sb-project-auth-token');
    expect(renewedMeta?.maxAge).toBe(getSessionIdleTimeoutSec());
    expect(parseSessionMeta(renewedMeta?.value)?.lastActivitySec).toBeGreaterThanOrEqual(nowSec);
    expect(renewedSb?.value).toBe('base64-demo-token');
    expect(renewedSb?.maxAge).toBe(getSessionIdleTimeoutSec());

    // 2. Background GET /api/tickets -> does NOT slide session cookies
    const pollingReq = new NextRequest('http://localhost/api/tickets', {
      method: 'GET',
      headers: {
        cookie: `${SESSION_META_COOKIE}=${metaVal}; sb-project-auth-token=base64-demo-token`,
      },
    });
    const pollingRes = await updateSession(pollingReq);
    expect(pollingRes.cookies.get(SESSION_META_COOKIE)).toBeUndefined();
    expect(pollingRes.cookies.get('sb-project-auth-token')).toBeUndefined();
  });

  it('middleware returns 401 and clears cookies when POST /api/user/heartbeat hits an expired idle session', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'auth-u1' } }, error: null });

    const nowSec = Math.floor(Date.now() / 1000);
    const expiredMeta = encodeSessionMeta(nowSec - 3600, nowSec - 2000); // > 30m idle

    const req = new NextRequest('http://localhost/api/user/heartbeat', {
      method: 'POST',
      headers: {
        cookie: `${SESSION_META_COOKIE}=${expiredMeta}; sb-project-auth-token=base64-demo-token`,
      },
    });
    const res = await updateSession(req);
    expect(res.status).toBe(401);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(res.cookies.get(SESSION_META_COOKIE)?.maxAge).toBe(0);
    expect(res.cookies.get('sb-project-auth-token')?.maxAge).toBe(0);
  });
});
