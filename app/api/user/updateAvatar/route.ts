import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { updateUserProfileDb } from '@/lib/server/userDb';
import { validateSafeImageInput } from '@/lib/server/postgrestSafe';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Chưa đăng nhập' }, { status: 401 });
    }
    const body = await req.json();
    const check = validateSafeImageInput(body?.avatar);
    if (!check.ok) {
      return NextResponse.json({ success: false, message: check.message }, { status: 400 });
    }
    const safeAvatar = check.value;

    const updated = await updateUserProfileDb(session.authUserId, {
      avatar_url: safeAvatar,
    });

    return NextResponse.json({
      success: true,
      message: 'Cập nhật ảnh đại diện thành công',
      avatar_url: safeAvatar,
      user: {
        ...updated,
        avatar_url: safeAvatar,
        avatar: safeAvatar,
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Lỗi cập nhật ảnh đại diện' }, { status: 500 });
  }
}
