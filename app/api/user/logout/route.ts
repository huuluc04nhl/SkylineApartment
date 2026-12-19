import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SESSION_META_COOKIE } from '@/lib/server/sessionPolicy';

async function handleLogout() {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    return NextResponse.json(
      { success: false, message: `Lỗi đăng xuất: ${(error instanceof Error ? error.message : String(error))}` },
      { status: 500 }
    );
  }
  const res = NextResponse.json({
    success: true,
    message: 'Đăng xuất thành công',
  });
  res.cookies.set(SESSION_META_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  try {
    for (const c of cookies().getAll()) {
      if (c.name.startsWith('sb-')) {
        res.cookies.set(c.name, '', { path: '/', maxAge: 0 });
      }
    }
  } catch {
    // ignore outside request cookie context
  }
  return res;
}

export async function POST() {
  return handleLogout();
}

export async function GET() {
  return handleLogout();
}
