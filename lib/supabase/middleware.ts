import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import type { Database } from './database.types';
import {
  SESSION_META_COOKIE,
  capAuthCookieOptions,
  encodeSessionMeta,
  evaluateSessionExpiry,
  getSessionIdleTimeoutSec,
} from '@/lib/server/sessionPolicy';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function clearAllAuthCookies(request: NextRequest, response: NextResponse) {
  response.cookies.set(SESSION_META_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  for (const c of request.cookies.getAll()) {
    if (c.name.startsWith('sb-')) {
      response.cookies.set(c.name, '', { path: '/', maxAge: 0 });
    }
  }
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const pathname = request.nextUrl.pathname;
  const isProtectedRoute =
    pathname.startsWith('/portal') || pathname.startsWith('/admin');

  if (!supabaseUrl || !supabaseKey) {
    if (isProtectedRoute) {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, capAuthCookieOptions(value, options))
        );
      },
    },
  });

  // Làm mới token phiên Supabase Auth qua @supabase/ssr và kiểm tra thời hạn phiên (idle + max age)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const nowSec = Math.floor(Date.now() / 1000);
    const metaRaw = request.cookies.get(SESSION_META_COOKIE)?.value;
    const expiry = evaluateSessionExpiry(metaRaw, nowSec);

    if (expiry.expired) {
      await supabase.auth.signOut().catch(() => {});
      if (isProtectedRoute) {
        const redirectRes = NextResponse.redirect(new URL('/?session_expired=1', request.url));
        clearAllAuthCookies(request, redirectRes);
        return redirectRes;
      }
      clearAllAuthCookies(request, supabaseResponse);
      return supabaseResponse;
    }

    // Chỉ gia hạn mốc hoạt động gần nhất (sliding idle) cho thao tác thật (điều hướng trang hoặc POST/PUT/DELETE)
    // Không gia hạn trên các GET /api/* polling nền để tab mở quên vẫn tự hết hạn sau 30 phút.
    const isRealUserActivity = !pathname.startsWith('/api/') || request.method !== 'GET';
    if (isRealUserActivity && expiry.meta && nowSec - expiry.meta.lastActivitySec >= 30) {
      const idleSec = getSessionIdleTimeoutSec();
      supabaseResponse.cookies.set(
        SESSION_META_COOKIE,
        encodeSessionMeta(expiry.meta.loginAtSec, nowSec),
        {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: idleSec,
        }
      );
    }
  } else if (isProtectedRoute) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return supabaseResponse;
}
