import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { findProfileByPhone, normalizePhone } from '@/lib/server/phone';
import { verifyOtpCodeHash } from '@/lib/server/otpCrypto';
import {
  checkTwilioVerifyOtp,
  GENERIC_SMS_ERROR_MESSAGE,
  getSmsProvider,
} from '@/lib/server/sms';
import { findUserByIdentifierDb } from '@/lib/server/userDb';
import { checkRateLimit, getClientIp } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

const GENERIC_VERIFY_FAILURE_MESSAGE = 'Mã xác thực không hợp lệ hoặc đã hết hạn.';
const MAX_OTP_ATTEMPTS = 5;

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ipAllowed = await checkRateLimit(`otp_verify_ip:${ip}`, 30, 900);
    if (!ipAllowed) {
      return NextResponse.json(
        { success: false, message: 'Quá nhiều lần thử xác thực OTP. Vui lòng thử lại sau ít phút.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.trim() : '';

    const phoneE164 = normalizePhone(rawPhone);
    if (!phoneE164 || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 400 }
      );
    }

    const lookup = await findProfileByPhone(phoneE164);
    if (lookup.status === 'AMBIGUOUS') {
      return NextResponse.json(
        { success: false, message: lookup.message },
        { status: 409 }
      );
    }

    const nowIso = new Date().toISOString();
    const { data: otpRow, error: otpError } = await supabaseAdmin
      .from('login_otps')
      .select('*')
      .eq('phone_e164', phoneE164)
      .is('consumed_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (otpError) {
      console.error('[OTP:verify] Failed to query login_otps:', otpError.message);
      return NextResponse.json(
        { success: false, message: 'Lỗi máy chủ khi kiểm tra mã xác thực.' },
        { status: 500 }
      );
    }

    if (!otpRow) {
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    if (otpRow.attempts >= MAX_OTP_ATTEMPTS) {
      await supabaseAdmin
        .from('login_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', otpRow.id)
        .is('consumed_at', null);

      return NextResponse.json(
        { success: false, message: 'Đã nhập sai mã quá số lần cho phép. Vui lòng yêu cầu mã mới.' },
        { status: 429 }
      );
    }

    const provider = getSmsProvider();
    if (!provider) {
      return NextResponse.json(
        { success: false, message: GENERIC_SMS_ERROR_MESSAGE },
        { status: 502 }
      );
    }

    let isCodeValid = false;
    if (provider === 'twilio_verify') {
      const checkRes = await checkTwilioVerifyOtp({ phoneE164, code });
      if (!checkRes.ok) {
        return NextResponse.json(
          { success: false, message: GENERIC_SMS_ERROR_MESSAGE },
          { status: 502 }
        );
      }
      isCodeValid = checkRes.approved;
    } else {
      isCodeValid = verifyOtpCodeHash(phoneE164, code, otpRow.code_hash);
    }

    if (!isCodeValid) {
      const nextAttempts = (otpRow.attempts || 0) + 1;
      await supabaseAdmin
        .from('login_otps')
        .update({ attempts: nextAttempts })
        .eq('id', otpRow.id)
        .is('consumed_at', null);

      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    if (
      lookup.status !== 'FOUND' ||
      !lookup.profile.role ||
      lookup.profile.role === 'ADMIN' ||
      !lookup.profile.email
    ) {
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    // Atomic conditional UPDATE: đảm bảo mỗi mã OTP chỉ được tiêu thụ đúng 1 lần
    const consumeIso = new Date().toISOString();
    const { data: consumedRow, error: consumeError } = await supabaseAdmin
      .from('login_otps')
      .update({ consumed_at: consumeIso })
      .eq('id', otpRow.id)
      .is('consumed_at', null)
      .gt('expires_at', consumeIso)
      .select('id')
      .maybeSingle();

    if (consumeError || !consumedRow) {
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    const profileRow = lookup.profile;

    // Cấp phiên Supabase thật bằng Admin generateLink(magiclink) + verifyOtp như face-login
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: profileRow.email!,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      console.error('[OTP:verify] generateLink failed:', linkError?.message);
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    const supabase = createSupabaseServerClient();
    const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: 'magiclink',
    });

    if (verifyError || !verifyData.user) {
      console.error('[OTP:verify] verifyOtp failed:', verifyError?.message);
      return NextResponse.json(
        { success: false, message: GENERIC_VERIFY_FAILURE_MESSAGE },
        { status: 401 }
      );
    }

    const legacyUser =
      (profileRow.legacy_user_id && (await findUserByIdentifierDb(profileRow.legacy_user_id))) ||
      (await findUserByIdentifierDb(profileRow.email!)) ||
      undefined;

    const avatarUrl = profileRow.avatar_url || legacyUser?.avatar_url || '';
    const formattedUser = {
      id: legacyUser?.id || profileRow.id,
      username: legacyUser?.username || profileRow.email!,
      firstname: legacyUser?.firstname || profileRow.full_name.split(' ').slice(-1)[0] || '',
      lastname: legacyUser?.lastname || profileRow.full_name.split(' ').slice(0, -1).join(' ') || '',
      fullname: profileRow.full_name,
      full_name: profileRow.full_name,
      email: profileRow.email!,
      phone: profileRow.phone || phoneE164,
      role: profileRow.role,
      relationship: profileRow.relationship || 'Tenant',
      apartment_code: profileRow.apartment_code || '',
      avatar_url: avatarUrl,
      avatar: avatarUrl,
    };

    return NextResponse.json({
      success: true,
      user: formattedUser,
    });
  } catch (err: unknown) {
    console.error('[OTP:verify] Unexpected error:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi xác thực mã OTP.' },
      { status: 500 }
    );
  }
}
