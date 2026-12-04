import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { checkRateLimit, extractClientIp } from '@/lib/server/rateLimit';
import { findProfileByPhone, normalizePhone } from '@/lib/server/phone';
import { generateSixDigitOtp, hashOtpCode } from '@/lib/server/otpCrypto';
import { GENERIC_SMS_ERROR_MESSAGE, getSmsProvider, sendOtpSms } from '@/lib/server/sms';

export const dynamic = 'force-dynamic';

const GENERIC_SEND_SUCCESS_MESSAGE = 'Nếu số điện thoại hợp lệ, mã đã được gửi';
const OTP_TTL_MS = 5 * 60 * 1000;

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';

    if (!rawPhone) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng nhập số điện thoại.' },
        { status: 400 }
      );
    }

    const ip = extractClientIp(req);
    const ipAllowed = await checkRateLimit(`otp_send_ip:${ip}`, 20, 3600);
    if (!ipAllowed) {
      return NextResponse.json(
        { success: false, message: 'Quá nhiều yêu cầu gửi mã từ mạng của bạn. Vui lòng thử lại sau.' },
        { status: 429 }
      );
    }

    const phoneE164 = normalizePhone(rawPhone);
    if (!phoneE164) {
      // Không lộ thông tin số có tồn tại hay không
      return NextResponse.json({
        success: true,
        message: GENERIC_SEND_SUCCESS_MESSAGE,
      });
    }

    // Rate limit theo SĐT: 5 lần/giờ/số và 60s/số
    const canSendHourly = await checkRateLimit(`otp_send_1h:${phoneE164}`, 5, 3600, false);
    if (!canSendHourly) {
      return NextResponse.json(
        { success: false, message: 'Số điện thoại này đã yêu cầu mã quá 5 lần trong 1 giờ. Vui lòng thử lại sau.' },
        { status: 429 }
      );
    }

    const canSendCooldown = await checkRateLimit(`otp_send_60s:${phoneE164}`, 1, 60, true);
    if (!canSendCooldown) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng đợi 60 giây trước khi yêu cầu mã mới.' },
        { status: 429 }
      );
    }

    const hourlyRecorded = await checkRateLimit(`otp_send_1h:${phoneE164}`, 5, 3600, true);
    if (!hourlyRecorded) {
      return NextResponse.json(
        { success: false, message: 'Số điện thoại này đã yêu cầu mã quá 5 lần trong 1 giờ. Vui lòng thử lại sau.' },
        { status: 429 }
      );
    }

    const lookup = await findProfileByPhone(phoneE164);
    if (lookup.status === 'AMBIGUOUS') {
      return NextResponse.json(
        { success: false, message: lookup.message },
        { status: 409 }
      );
    }

    // Chỉ tạo mã khi profile tồn tại, có email để cấp phiên và role khác ADMIN
    if (
      lookup.status !== 'FOUND' ||
      !lookup.profile.role ||
      lookup.profile.role === 'ADMIN' ||
      !lookup.profile.email
    ) {
      return NextResponse.json({
        success: true,
        message: GENERIC_SEND_SUCCESS_MESSAGE,
      });
    }

    const provider = getSmsProvider();
    if (!provider) {
      return NextResponse.json(
        { success: false, message: GENERIC_SMS_ERROR_MESSAGE },
        { status: 502 }
      );
    }

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const expiresAtIso = new Date(now + OTP_TTL_MS).toISOString();

    // Vô hiệu mọi mã cũ chưa dùng của số điện thoại này
    const { error: invalidateError } = await supabaseAdmin
      .from('login_otps')
      .update({ consumed_at: nowIso })
      .eq('phone_e164', phoneE164)
      .is('consumed_at', null);

    if (invalidateError) {
      console.error('[OTP:send] Failed to invalidate previous OTPs:', invalidateError.message);
      return NextResponse.json(
        { success: false, message: 'Lỗi máy chủ khi khởi tạo mã xác thực.' },
        { status: 500 }
      );
    }

    const code = provider === 'twilio_verify' ? undefined : generateSixDigitOtp();
    const codeHash = provider === 'twilio_verify' ? 'TWILIO_VERIFY' : hashOtpCode(phoneE164, code!);

    const { data: insertedOtp, error: insertError } = await supabaseAdmin
      .from('login_otps')
      .insert({
        phone_e164: phoneE164,
        code_hash: codeHash,
        expires_at: expiresAtIso,
        attempts: 0,
      })
      .select('id')
      .single();

    if (insertError || !insertedOtp) {
      console.error('[OTP:send] Failed to insert login_otps:', insertError?.message);
      return NextResponse.json(
        { success: false, message: 'Lỗi máy chủ khi lưu mã xác thực.' },
        { status: 500 }
      );
    }

    const smsResult = await sendOtpSms({ phoneE164, code });
    if (!smsResult.ok) {
      await supabaseAdmin
        .from('login_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', insertedOtp.id);

      return NextResponse.json(
        { success: false, message: GENERIC_SMS_ERROR_MESSAGE },
        { status: 502 }
      );
    }

    const shouldEchoDevCode =
      provider === 'console' &&
      process.env.OTP_DEV_ECHO === 'true' &&
      process.env.NODE_ENV !== 'production' &&
      Boolean(code);

    return NextResponse.json({
      success: true,
      message: GENERIC_SEND_SUCCESS_MESSAGE,
      ...(shouldEchoDevCode ? { devCode: code } : {}),
    });
  } catch (err: unknown) {
    console.error('[OTP:send] Unexpected error:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi gửi mã xác thực.' },
      { status: 500 }
    );
  }
}
