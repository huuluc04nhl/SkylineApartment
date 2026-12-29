import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Lightweight sliding-session keep-alive endpoint.
 * Called ONLY by AuthProvider when real user interaction occurs (throttled every ~2 minutes).
 * Middleware intercepts this POST request first, validates idle/max-age policy, and renews
 * both skyline_session_meta and Supabase sb-* auth cookies.
 */
export async function POST() {
  try {
    const supabase = createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return NextResponse.json(
        { success: false, expired: true, message: 'Phiên đăng nhập đã hết hạn.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      success: true,
      active: true,
      serverTime: Date.now(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Không thể gia hạn phiên đăng nhập.',
      },
      { status: 500 }
    );
  }
}
