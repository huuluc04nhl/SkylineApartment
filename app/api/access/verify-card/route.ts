import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { verifyResidentCardToken } from '@/lib/server/cardToken';

export async function POST(request: Request) {
  const guard = await requireAuth(['ADMIN', 'RECEPTIONIST']);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => ({}));
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) {
    return NextResponse.json({ success: false, status: 'INVALID_FORMAT', message: 'Thiếu mã QR thẻ cư dân.' }, { status: 400 });
  }

  let verified;
  try {
    verified = verifyResidentCardToken(token);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi cấu hình khóa ký thẻ cư dân.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }

  if (!verified.valid) {
    const message =
      verified.reason === 'EXPIRED'
        ? 'Mã QR thẻ cư dân đã hết hạn (60 giây). Vui lòng làm mới thẻ.'
        : 'Chữ ký thẻ cư dân không hợp lệ hoặc bị giả mạo.';
    return NextResponse.json({ success: false, status: verified.reason, message }, { status: 401 });
  }

  const { payload } = verified;
  const { data: profile, error } = await supabaseAdmin
    .from('profiles')
    .select('id, role, apartment_code, full_name, phone')
    .eq('id', payload.sub)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ success: false, message: `Lỗi kiểm tra hồ sơ cư dân: ${(error instanceof Error ? error.message : String(error))}` }, { status: 500 });
  }

  const staffActor =
    (typeof guard.session.profile?.full_name === 'string' && guard.session.profile.full_name.trim()) ||
    guard.session.email ||
    guard.session.authUserId;

  const profileApt = (profile?.apartment_code || '').trim();
  const tokenApt = (payload.apt || '').trim();

  if (!profile) {
    if (tokenApt) {
      await supabaseAdmin.from('smart_door_access_logs').insert({
        id: `CARD-LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        apartment_code: tokenApt,
        user_name: payload.sub,
        role: payload.role,
        method: 'QR_CODE',
        status: 'DENIED',
        detail: `Tài khoản không tồn tại hoặc đã bị thu hồi (Staff: ${staffActor})`,
        timestamp: new Date().toISOString(),
      });
    }
    return NextResponse.json({ success: false, status: 'ACCOUNT_NOT_FOUND', message: 'Tài khoản cư dân không còn hoạt động.' }, { status: 404 });
  }

  if (
    profile.role !== 'ADMIN' &&
    (!profileApt || (tokenApt && profileApt.toUpperCase() !== tokenApt.toUpperCase()))
  ) {
    const logApt = profileApt || tokenApt;
    if (logApt) {
      await supabaseAdmin.from('smart_door_access_logs').insert({
        id: `CARD-LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        apartment_code: logApt,
        user_name: profile.full_name || payload.sub,
        role: profile.role || payload.role,
        method: 'QR_CODE',
        status: 'DENIED',
        detail: `Quyền căn hộ đã thu hồi hoặc không khớp mã thẻ (Staff: ${staffActor})`,
        timestamp: new Date().toISOString(),
      });
    }
    return NextResponse.json(
      { success: false, status: 'APARTMENT_REVOKED', message: 'Thẻ cư dân không còn gắn với căn hộ hợp lệ.' },
      { status: 403 }
    );
  }

  const aptCode = profileApt;

  // Dọn các jti đã hết hạn theo lô (LIMIT 200) và ghi nhận jti một lần (chống replay)
  const nowIso = new Date().toISOString();
  try {
    const { error: rpcErr } = await supabaseAdmin.rpc('cleanup_expired_card_token_uses', {
      p_limit: 200,
    });
    if (rpcErr) {
      const { data: expiredRows } = await supabaseAdmin
        .from('card_token_uses')
        .select('jti')
        .lt('expires_at', nowIso)
        .limit(200);
      const expiredJtis = (expiredRows || []).map((r) => r.jti).filter(Boolean);
      if (expiredJtis.length > 0) {
        await supabaseAdmin.from('card_token_uses').delete().in('jti', expiredJtis);
      }
    }
  } catch {
    // Không chặn luồng verify-card nếu bước dọn dẹp gặp lỗi tạm thời
  }

  const { error: jtiErr } = await supabaseAdmin.from('card_token_uses').insert({
    jti: payload.jti,
    used_at: nowIso,
    expires_at: new Date(payload.exp * 1000).toISOString(),
  });

  if (jtiErr) {
    const isDuplicate =
      (jtiErr as { code?: string }).code === '23505' ||
      /duplicate key|unique constraint/i.test(jtiErr.message || '');
    if (isDuplicate) {
      return NextResponse.json(
        { success: false, status: 'ALREADY_USED', message: 'Mã đã dùng' },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: false, message: `Lỗi xác thực jti: ${jtiErr.message}` }, { status: 500 });
  }

  if (aptCode) {
    await supabaseAdmin.from('smart_door_access_logs').insert({
      id: `CARD-LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
      apartment_code: aptCode,
      user_name: profile.full_name || payload.sub,
      role: profile.role || payload.role,
      method: 'QR_CODE',
      status: 'SUCCESS',
      detail: `Xác thực thẻ cư dân động tại sảnh (Staff: ${staffActor})`,
      timestamp: nowIso,
    });
  }

  return NextResponse.json({
    success: true,
    status: 'VALID',
    message: `Thẻ cư dân hợp lệ: ${profile.full_name || 'Cư dân'} (${aptCode || profile.role}).`,
    resident: {
      userId: profile.id,
      fullName: profile.full_name || 'Cư dân Skyline',
      apartmentCode: aptCode || '',
      role: profile.role || payload.role,
    },
  });
}
