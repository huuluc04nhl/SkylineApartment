import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sanitizePostgrestValue } from '@/lib/server/postgrestSafe';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { findUserByIdentifierDb } from '@/lib/server/userDb';
import { checkRateLimit, resetRateLimit, getClientIp } from '@/lib/server/rateLimit';
import { normalizePhone, toLocalVnPhone } from '@/lib/server/phone';
import { consumeFaceChallengeDb } from '@/lib/server/faceChallenge';
import { buildSessionMetaCookieOptions } from '@/lib/server/sessionPolicy';
import {
  DESCRIPTOR_MODEL,
  euclideanDistance,
  getAmbiguityMinMargin,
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

    if (!challengeToken || !vectors || typeof vectors !== 'object') {
      logFailedAttempt(ip, 'MISSING_REQUIRED_FIELDS');
      return NextResponse.json(
        { success: false, message: 'Thiếu mã thử thách hoặc vector sinh trắc học.' },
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

    // 1. Rate limit theo IP (và theo tài khoản nếu có identifier)
    const ipLimitKey = `face_login_ip:${ip}`;
    const ipAllowed = await checkRateLimit(ipLimitKey, identifier ? RATE_LIMIT_MAX_ATTEMPTS : 10, RATE_LIMIT_WINDOW_SECONDS);
    let acctAllowed = true;
    const normalizedAcct = identifier ? identifier.toLowerCase().replace(/[\s.-]/g, '') : '';
    const acctLimitKey = normalizedAcct ? `face_login_acct:${normalizedAcct}` : '';
    if (acctLimitKey) {
      acctAllowed = await checkRateLimit(acctLimitKey, RATE_LIMIT_MAX_ATTEMPTS, RATE_LIMIT_WINDOW_SECONDS);
    }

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

    let profileRow: Awaited<ReturnType<typeof findProfileByIdentifier>> = null;
    let bestMatch: ReturnType<typeof matchEnrollment> | null = null;

    if (identifier) {
      // Chế độ 1:1 khi có identifier
      profileRow = await findProfileByIdentifier(identifier);
      if (!profileRow || !profileRow.email) {
        logFailedAttempt(ip, 'PROFILE_NOT_FOUND');
        return NextResponse.json(
          { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
          { status: 401 }
        );
      }

      if (profileRow.role !== 'OWNER' && profileRow.role !== 'TENANT') {
        logFailedAttempt(ip, 'ROLE_FORBIDDEN', { role: profileRow.role });
        return NextResponse.json(
          { success: false, message: 'Vai trò này phải đăng nhập bằng mật khẩu/OTP' },
          { status: 403 }
        );
      }

      const safeId = sanitizePostgrestValue(profileRow.id);
      const safeLegacy = profileRow.legacy_user_id ? sanitizePostgrestValue(profileRow.legacy_user_id) : '';
      const safePhone = profileRow.phone ? sanitizePostgrestValue(profileRow.phone) : '';
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeId);
      const orParts = [`user_id.eq.${safeId}`];
      if (isUuid) orParts.push(`auth_user_id.eq.${safeId}`);
      if (safeLegacy) orParts.push(`user_id.eq.${safeLegacy}`);
      if (safePhone) orParts.push(`phone.eq.${safePhone}`);

      const { data: candidateRow, error: fetchError } = await supabaseAdmin
        .from('face_enrollments')
        .select('user_id, auth_user_id, avatar_url, status, descriptor, descriptor_model, metadata')
        .or(orParts.join(','))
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

      const metadataObj = (userEnrollment.metadata ?? null) as {
        descriptorsByAngle?: Partial<Record<'front' | 'left' | 'right' | 'smile', unknown>>;
      } | null;

      bestMatch = matchEnrollment(
        [frontCheck.vector, turnCheck.vector],
        {
          descriptor: userEnrollment.descriptor,
          descriptorsByAngle: metadataObj?.descriptorsByAngle ?? null,
        },
        { mode: '1:1' }
      );
    } else {
      // Chế độ 1:N trực tiếp: quét toàn bộ hồ sơ FaceID đã APPROVED và chọn hồ sơ khớp nhất
      const { data: enrollments, error: listErr } = await supabaseAdmin
        .from('face_enrollments')
        .select('user_id, auth_user_id, phone, email, status, descriptor, descriptor_model, metadata')
        .eq('status', 'APPROVED')
        .eq('descriptor_model', DESCRIPTOR_MODEL);

      if (listErr) {
        throw new Error(`Lỗi truy vấn danh sách face_enrollments: ${listErr.message}`);
      }

      let winningEnrollment: NonNullable<typeof enrollments>[number] | null = null;
      let winningMatch: ReturnType<typeof matchEnrollment> | null = null;
      let secondBestMatch: ReturnType<typeof matchEnrollment> | null = null;

      const getRowIdentityKey = (r: NonNullable<typeof enrollments>[number]) =>
        (r.auth_user_id || r.user_id || r.email || r.phone || '').toString().trim().toLowerCase();

      for (const row of enrollments ?? []) {
        const metadataObj = (row.metadata ?? null) as {
          descriptorsByAngle?: Partial<Record<'front' | 'left' | 'right' | 'smile', unknown>>;
        } | null;
        const m = matchEnrollment(
          [frontCheck.vector, turnCheck.vector],
          {
            descriptor: row.descriptor,
            descriptorsByAngle: metadataObj?.descriptorsByAngle ?? null,
          },
          { mode: '1N' }
        );
        if (m.passed) {
          if (!winningMatch || m.minDistance < winningMatch.minDistance) {
            if (
              winningEnrollment &&
              winningMatch &&
              getRowIdentityKey(winningEnrollment) !== getRowIdentityKey(row)
            ) {
              secondBestMatch = winningMatch;
            }
            winningMatch = m;
            winningEnrollment = row;
          } else if (
            winningEnrollment &&
            getRowIdentityKey(winningEnrollment) !== getRowIdentityKey(row) &&
            (!secondBestMatch || m.minDistance < secondBestMatch.minDistance)
          ) {
            secondBestMatch = m;
          }
        }
      }

      if (!winningEnrollment || !winningMatch) {
        logFailedAttempt(ip, 'FACE_1N_NO_MATCH', { candidates: enrollments?.length ?? 0 });
        return NextResponse.json(
          { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
          { status: 401 }
        );
      }

      // Chặn xung đột danh tính (Ambiguity Guard): nếu >= 2 tài khoản khác nhau khớp sát nhau (< 0.08),
      // không tự đoán bừa mà yêu cầu xác thực 1:1 (nhập Email/SĐT) hoặc Mật khẩu/OTP.
      const ambiguityMargin = getAmbiguityMinMargin();
      if (
        secondBestMatch &&
        secondBestMatch.minDistance - winningMatch.minDistance < ambiguityMargin
      ) {
        logFailedAttempt(ip, 'FACE_1N_AMBIGUOUS_MATCH', {
          bestDistance: winningMatch.minDistance,
          secondBestDistance: secondBestMatch.minDistance,
          margin: secondBestMatch.minDistance - winningMatch.minDistance,
        });
        return NextResponse.json(
          {
            success: false,
            code: 'AMBIGUOUS_FACE_MATCH',
            requireIdentifier: true,
            message:
              'Phát hiện nhiều tài khoản có khuôn mặt tương đồng gần nhau. Vui lòng nhập Email hoặc SĐT để xác thực 1:1, hoặc đăng nhập bằng Mật khẩu/OTP.',
          },
          { status: 409 }
        );
      }

      bestMatch = winningMatch;

      // Tra cứu profile tương ứng với hồ sơ khuôn mặt khớp nhất
      const pConds: string[] = [];
      if (winningEnrollment.auth_user_id) {
        pConds.push(`id.eq.${sanitizePostgrestValue(winningEnrollment.auth_user_id)}`);
      }
      if (winningEnrollment.user_id) {
        const uid = sanitizePostgrestValue(winningEnrollment.user_id);
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) {
          pConds.push(`id.eq.${uid}`);
        } else {
          pConds.push(`legacy_user_id.eq.${uid}`);
        }
      }
      if (winningEnrollment.email) {
        pConds.push(`email.eq.${sanitizePostgrestValue(winningEnrollment.email.toLowerCase())}`);
      }
      if (winningEnrollment.phone) {
        pConds.push(`phone.eq.${sanitizePostgrestValue(winningEnrollment.phone)}`);
      }

      if (pConds.length > 0) {
        const { data: matchedProfile } = await supabaseAdmin
          .from('profiles')
          .select('*')
          .or(pConds.join(','))
          .limit(1)
          .maybeSingle();
        profileRow = matchedProfile;
      }

      if (!profileRow || !profileRow.email) {
        logFailedAttempt(ip, 'PROFILE_NOT_FOUND_FOR_FACE');
        return NextResponse.json(
          { success: false, message: GENERIC_AUTH_FAILURE_MESSAGE },
          { status: 401 }
        );
      }

      if (profileRow.role !== 'OWNER' && profileRow.role !== 'TENANT') {
        logFailedAttempt(ip, 'ROLE_FORBIDDEN', { role: profileRow.role });
        return NextResponse.json(
          { success: false, message: 'Vai trò này phải đăng nhập bằng mật khẩu/OTP' },
          { status: 403 }
        );
      }
    }

    const match = bestMatch;
    if (!match || !match.passed) {
      logFailedAttempt(ip, 'FACE_MISMATCH', {
        minDistance: match?.minDistance,
        maxDistance: match?.maxDistance,
      });
      return NextResponse.json(
        {
          success: false,
          matchScore: match?.displayScore ?? 0,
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

    await Promise.all([
      resetRateLimit(ipLimitKey),
      ...(acctLimitKey ? [resetRateLimit(acctLimitKey)] : []),
    ]);

    const legacyUser =
      (profileRow.legacy_user_id && (await findUserByIdentifierDb(profileRow.legacy_user_id))) ||
      (await findUserByIdentifierDb(profileRow.email)) ||
      undefined;

    const avatarUrl = profileRow.avatar_url || '';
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

    const res = NextResponse.json({
      success: true,
      user: formattedUser,
      matchScore: match.displayScore,
      minDistance: match.minDistance,
      message: `Xác thực FaceID thành công (${match.displayScore}%).`,
    });
    const metaCookie = buildSessionMetaCookieOptions();
    res.cookies.set(metaCookie.name, metaCookie.value, metaCookie.options);
    return res;
  } catch (error: unknown) {
    console.error('Lỗi FaceID Login API:', error);
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi xử lý nhận diện sinh trắc học.' },
      { status: 500 }
    );
  }
}
