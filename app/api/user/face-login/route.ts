import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sanitizePostgrestValue } from '@/lib/server/postgrestSafe';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { findUserByIdentifierDb } from '@/lib/server/userDb';
import { checkRateLimit, resetRateLimit, getClientIp } from '@/lib/server/rateLimit';
import { normalizePhone, toLocalVnPhone } from '@/lib/server/phone';
import { consumeFaceChallengeDb } from '@/lib/server/faceChallenge';
import {
  DESCRIPTOR_MODEL,
  euclideanDistance,
  matchEnrollment,
  validateDescriptor,
} from '@/lib/server/faceMatch';

export const dynamic = 'force-dynamic';

const GENERIC_AUTH_FAILURE_MESSAGE = 'Xác thực khuôn mặt không thành công.';
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 phút
const MIN_LIVENESS_TURN_DISTANCE = 0.02;

function logFailedAttempt(ip: string, reason: string, extra?: Record<string, unknown>) {
  console.warn('[FACE_LOGIN_FAILED]', {
    ip,
    reason,
    timestamp: new Date().toISOString(),
    ...extra,
  });
}

async function findProfileByIdentifier(rawIdentifier: string) {
  const clean = rawIdentifier.trim();
  if (!clean) return null;

  if (clean.includes('@')) {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('email', clean.toLowerCase())
      .maybeSingle();
    if (error) throw new Error(`Lỗi truy vấn profiles: ${error.message}`);
    return data;
  }

  const cleanPhone = clean.replace(/[\s.-]/g, '');
  const normalizedE164 = normalizePhone(cleanPhone);
  const phoneCandidates = Array.from(
    new Set(
      [cleanPhone, normalizedE164, normalizedE164 ? toLocalVnPhone(normalizedE164) : null].filter(
        Boolean
      ) as string[]
    )
  );
  for (const phoneVariant of phoneCandidates) {
    const { data: byPhone, error: phoneErr } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .eq('phone', phoneVariant)
      .maybeSingle();
    if (phoneErr) throw new Error(`Lỗi truy vấn profiles: ${phoneErr.message}`);
    if (byPhone) return byPhone;
  }

  const { data: byLegacy, error: legacyErr } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('legacy_user_id', clean)
    .maybeSingle();
  if (legacyErr) throw new Error(`Lỗi truy vấn profiles: ${legacyErr.message}`);
  return byLegacy;
}

/**
 * POST /api/user/face-login
 * Xác thực sinh trắc học 1:1 gắn với tài khoản (identifier) + thử thách sống dùng một lần (challengeToken)
 * và 2 vector ResNet-128 (front + turn). Không chấp nhận ảnh thô hay pixel descriptor.
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);

  try {
    const body = await req.json().catch(() => ({}));
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';
    const vectors = body.vectors as { front?: unknown; turn?: unknown } | undefined;

    if (!identifier || !challengeToken || !vectors || typeof vectors !== 'object') {
      logFailedAttempt(ip, 'MISSING_REQUIRED_FIELDS');
      return NextResponse.json(
        { success: false, message: 'Thiếu thông tin định danh, mã thử thách hoặc vector sinh trắc học.' },
        { status: 400 }
      );
    }

    const frontCheck = validateDescriptor(vectors.front);
    const turnCheck = validateDescriptor(vectors.turn);
    if (!frontCheck.valid || !turnCheck.valid) {
      logFailedAttempt(ip, 'INVALID_DESCRIPTOR', {
        frontReason: frontCheck.valid ? 'OK' : frontCheck.reason,
        turnReason: turnCheck.valid ? 'OK' : turnCheck.reason,
      });
      return NextResponse.json(
        { success: false, message: 'Vector đặc trưng khuôn mặt không hợp lệ.' },
        { status: 400 }
      );
    }

    const poseDelta = euclideanDistance(frontCheck.vector, turnCheck.vector);
    if (poseDelta <= MIN_LIVENESS_TURN_DISTANCE) {
      logFailedAttempt(ip, 'DUPLICATE_POSE_VECTORS', { poseDelta });
      return NextResponse.json(
        { success: false, message: 'Dữ liệu xác thực sống không hợp lệ (hai góc mặt trùng lặp).' },
        { status: 400 }
      );
    }

    // 1. Rate limit theo IP và theo tài khoản (5 lần / 15 phút)
    const normalizedAcct = identifier.toLowerCase().replace(/[\s.-]/g, '');
    const ipLimitKey = `face_login_ip:${ip}`;
    const acctLimitKey = `face_login_acct:${normalizedAcct}`;

    const [ipAllowed, acctAllowed] = await Promise.all([
      checkRateLimit(ipLimitKey, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_SECONDS),
      checkRateLimit(acctLimitKey, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_SECONDS),
    ]);

    if (!ipAllowed || !acctAllowed) {
      logFailedAttempt(ip, 'RATE_LIMIT_EXCEEDED', { ipAllowed, acctAllowed });
      return NextResponse.json(
        { success: false, message: 'Quá nhiều lần thử đăng nhập FaceID. Vui lòng thử lại sau 15 phút.' },
        { status: 429 }
      );
    }

    // 2. Xác minh và tiêu thụ một lần challengeToken
    const challengeRes = await consumeFaceChallengeDb(challengeToken);
    if (!challengeRes.ok) {
      logFailedAttempt(ip, `CHALLENGE_${challengeRes.reason}`);
      return NextResponse.json(
        { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    // 3. Tra cứu profile theo identifier (không tiết lộ tài khoản có tồn tại hay không)
    const profileRow = await findProfileByIdentifier(identifier);
    if (!profileRow || !profileRow.email) {
      logFailedAttempt(ip, 'PROFILE_NOT_FOUND');
      return NextResponse.json(
        { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    // 4. Chỉ cho phép OWNER và TENANT đăng nhập bằng FaceID
    if (profileRow.role !== 'OWNER' && profileRow.role !== 'TENANT') {
      logFailedAttempt(ip, 'ROLE_FORBIDDEN', { role: profileRow.role });
      return NextResponse.json(
        { success: false, message: 'Vai trò này phải đăng nhập bằng mật khẩu/OTP' },
        { status: 403 }
      );
    }

    // 5. Chỉ lấy hồ sơ APPROVED của đúng user và đúng descriptor_model chuẩn neural (không tải cột samples nặng)
    const safeId = sanitizePostgrestValue(profileRow.id);
    const safeLegacy = profileRow.legacy_user_id ? sanitizePostgrestValue(profileRow.legacy_user_id) : '';
    const safePhone = profileRow.phone ? sanitizePostgrestValue(profileRow.phone) : '';
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeId);
    const orParts = [`user_id.eq.${safeId}`];
    if (isUuid) orParts.push(`auth_user_id.eq.${safeId}`);
    if (safeLegacy) orParts.push(`user_id.eq.${safeLegacy}`);
    if (safePhone) orParts.push(`phone.eq.${safePhone}`);
    const orExpr = orParts.join(',');

    const { data: candidateRow, error: fetchError } = await supabaseAdmin
      .from('face_enrollments')
      .select('user_id, auth_user_id, avatar_url, status, descriptor, descriptor_model, metadata')
      .or(orExpr)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Lỗi truy vấn face_enrollments: ${fetchError.message}`);
    }

    const userEnrollment = candidateRow?.status === 'APPROVED' ? candidateRow : null;

    if (!userEnrollment || userEnrollment.descriptor_model !== DESCRIPTOR_MODEL) {
      logFailedAttempt(ip, 'ENROLLMENT_MISSING_OR_LEGACY_MODEL', {
        hasEnrollment: Boolean(userEnrollment),
        model: userEnrollment?.descriptor_model ?? null,
      });
      return NextResponse.json(
        { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    // 6. Đối soát cả 2 vector (front & turn) với hồ sơ của đúng user
    const metadataObj = (userEnrollment.metadata ?? null) as {
      descriptorsByAngle?: Partial<Record<'front' | 'left' | 'right' | 'smile', unknown>>;
    } | null;

    const match = matchEnrollment([frontCheck.vector, turnCheck.vector], {
      descriptor: userEnrollment.descriptor,
      descriptorsByAngle: metadataObj?.descriptorsByAngle ?? null,
    });

    if (!match.passed) {
      logFailedAttempt(ip, 'FACE_MISMATCH', {
        minDistance: match.minDistance,
        maxDistance: match.maxDistance,
      });
      return NextResponse.json(
        {
          success: false,
          matchScore: match.displayScore,
          message: GENERIC_AUTH_FAILURE_MESSAGE,
        },
        { status: 401 }
      );
    }

    // 7. Cấp phiên Supabase thật bằng Admin generateLink(magiclink) + verifyOtp
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: profileRow.email,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      logFailedAttempt(ip, 'GENERATE_LINK_FAILED', { error: linkError?.message });
      return NextResponse.json(
        { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    const supabase = createSupabaseServerClient();
    const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: 'magiclink',
    });

    if (verifyError || !verifyData.user) {
      logFailedAttempt(ip, 'VERIFY_OTP_FAILED', { error: verifyError?.message });
      return NextResponse.json(
        { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    await Promise.all([resetRateLimit(ipLimitKey), resetRateLimit(acctLimitKey)]);

    const legacyUser =
      (profileRow.legacy_user_id && (await findUserByIdentifierDb(profileRow.legacy_user_id))) ||
      (await findUserByIdentifierDb(profileRow.email)) ||
      undefined;

    const avatarUrl = profileRow.avatar_url || userEnrollment.avatar_url || '';
    const formattedUser = {
      id: legacyUser?.id || profileRow.id,
      username: legacyUser?.username || profileRow.email,
      firstname: legacyUser?.firstname || profileRow.full_name.split(' ').slice(-1)[0] || '',
      lastname: legacyUser?.lastname || profileRow.full_name.split(' ').slice(0, -1).join(' ') || '',
      fullname: profileRow.full_name,
      full_name: profileRow.full_name,
      email: profileRow.email,
      phone: profileRow.phone || '',
      role: profileRow.role,
      relationship: profileRow.relationship || 'Tenant',
      apartment_code: profileRow.apartment_code || '',
      avatar_url: avatarUrl,
      avatar: avatarUrl,
    };

    return NextResponse.json({
      success: true,
      user: formattedUser,
      matchScore: match.displayScore,
      minDistance: match.minDistance,
      message: `Xác thực FaceID thành công (${match.displayScore}%).`,
    });
  } catch (error: unknown) {
    console.error('Lỗi FaceID Login API:', error);
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi xử lý nhận diện sinh trắc học.' },
      { status: 500 }
    );
  }
}
