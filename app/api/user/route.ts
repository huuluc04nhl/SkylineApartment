import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { formatSessionUser } from '@/lib/server/formatSessionUser';

async function resolveCurrentUserResponse() {
  const sessionUser = await getAuthenticatedUser();
  if (!sessionUser) {
    return NextResponse.json(
      { success: false, user: null, message: 'Chưa đăng nhập hoặc phiên không hợp lệ.' },
      { status: 401 }
    );
  }

  return NextResponse.json({ success: true, user: formatSessionUser(sessionUser) });
}

export async function POST() {
  try {
    return await resolveCurrentUserResponse();
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xác thực người dùng.' },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    return await resolveCurrentUserResponse();
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xác thực người dùng.' },
      { status: 500 }
    );
  }
}
