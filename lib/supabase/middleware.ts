import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import type { Database } from './database.types';
import {
  SESSION_META_COOKIE,
  capAuthCookieOptions,
  encodeSessionMeta,
  evaluateSessionExpiry,
  getSessionIdleTimeoutSec,
  isActiveUserRequest,
  shouldSlideSessionActivity,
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

  const updatedCookieNames = new Set<string>();

  const supabase = createServerClient<Database>(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
          updatedCookieNames.add(name);
        });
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
      if (pathname === '/api/user/heartbeat') {
        const expiredRes = NextResponse.json(
          { success: false, expired: true, reason: expiry.reason },
          { status: 401 }
        );
        clearAllAuthCookies(request, expiredRes);
        return expiredRes;
      }
      clearAllAuthCookies(request, supabaseResponse);
      return supabaseResponse;
    }

    // Gia hạn mốc hoạt động gần nhất (sliding idle) cho thao tác thật (điều hướng trang, POST/PUT/DELETE, hoặc heartbeat hoạt động)
    // Đồng thời gia hạn maxAge cho cả skyline_session_meta lẫn các cookie sb-* để trình duyệt không tự xóa phiên khi người dùng đang thao tác.
    // Không gia hạn trên các GET /api/* polling nền để tab mở quên vẫn tự hết hạn sau 30 phút.
    const isRealUserActivity = isActiveUserRequest(pathname, request.method);
    if (isRealUserActivity && expiry.meta && shouldSlideSessionActivity(expiry.meta.lastActivitySec, nowSec)) {
      const idleSec = getSessionIdleTimeoutSec();
      const secureFlag = process.env.NODE_ENV === 'production';

      supabaseResponse.cookies.set(
        SESSION_META_COOKIE,
        encodeSessionMeta(expiry.meta.loginAtSec, nowSec),
        {
          httpOnly: true,
          sameSite: 'lax',
          secure: secureFlag,
          path: '/',
          maxAge: idleSec,
        }
      );

      for (const c of request.cookies.getAll()) {
        if (c.name.startsWith('sb-') && c.value && !updatedCookieNames.has(c.name)) {
          supabaseResponse.cookies.set(c.name, c.value, {
            path: '/',
            sameSite: 'lax',
            secure: secureFlag,
            maxAge: idleSec,
          });
        }
      }
    }
  } else if (isProtectedRoute) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return supabaseResponse;
}
