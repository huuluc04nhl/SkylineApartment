import 'server-only';
import { toLocalVnPhone } from '@/lib/server/phone';

export type SmsProviderName = 'console' | 'esms' | 'twilio_verify';

export const GENERIC_SMS_ERROR_MESSAGE = 'Không gửi được tin nhắn, vui lòng thử lại';
const SMS_TIMEOUT_MS = 8000;
const ESMS_SEND_ENDPOINT = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_get';

export function getSmsProvider(): SmsProviderName | null {
  const raw = (process.env.SMS_PROVIDER || 'console').trim().toLowerCase();
  if (raw === 'console' || raw === 'esms' || raw === 'twilio_verify') {
    return raw;
  }
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = SMS_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function renderEsmsTemplate(template: string, code: string): string | null {
  if (!/\{\{?CODE\}\}?/.test(template)) {
    return null;
  }
  return template.replace(/\{\{?CODE\}\}?/g, code);
}

/**
 * Gửi mã OTP qua nhà cung cấp cấu hình trong SMS_PROVIDER:
 * - 'console': ghi nhận phía server (không gọi mạng ngoài)
 * - 'esms': GET SendMultipleMessage_V4_get (SmsType=2, Phone dạng 0xxxxxxxxx, CodeResult === '100', hỗ trợ ESMS_SANDBOX=1)
 * - 'twilio_verify': gọi Twilio Verify Verifications (To dạng E.164, Twilio tự sinh và quản lý mã)
 */
export async function sendOtpSms(params: {
  phoneE164: string;
  code?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const provider = getSmsProvider();
  if (!provider) {
    console.error('[SMS] Invalid SMS_PROVIDER configuration');
    return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
  }

  if (provider === 'console') {
    if (!params.code) {
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }
    if (process.env.NODE_ENV !== 'production') {
      console.info(`[SMS:console] OTP ready for ${params.phoneE164}`);
    }
    return { ok: true };
  }

  if (provider === 'esms') {
    const apiKey = process.env.ESMS_API_KEY?.trim();
    const secretKey = process.env.ESMS_SECRET_KEY?.trim();
    const brandname = process.env.ESMS_BRANDNAME?.trim();
    const template = process.env.ESMS_TEMPLATE?.trim();

    if (!params.code || !apiKey || !secretKey || !brandname || !template) {
      console.error('[SMS:esms] Missing required eSMS configuration or OTP code');
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }

    const content = renderEsmsTemplate(template, params.code);
    if (!content) {
      console.error('[SMS:esms] ESMS_TEMPLATE must contain {CODE} placeholder');
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }

    const query = new URLSearchParams({
      Phone: toLocalVnPhone(params.phoneE164),
      Content: content,
      ApiKey: apiKey,
      SecretKey: secretKey,
      Brandname: brandname,
      SmsType: '2',
      IsUnicode: process.env.ESMS_IS_UNICODE === '1' ? '1' : '0',
      SandBox: process.env.ESMS_SANDBOX === '1' ? '1' : '0',
    });

    try {
      const res = await fetchWithTimeout(`${ESMS_SEND_ENDPOINT}?${query.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        console.error('[SMS:esms] HTTP non-200 status:', res.status);
        return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
      }

      const data = (await res.json()) as { CodeResult?: string | number };
      if (String(data?.CodeResult ?? '') !== '100') {
        console.error('[SMS:esms] Rejected CodeResult:', String(data?.CodeResult ?? 'UNKNOWN'));
        return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
      }

      return { ok: true };
    } catch (err: unknown) {
      console.error('[SMS:esms] Request failed:', err instanceof Error ? err.name : 'UnknownError');
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }
  }

  // provider === 'twilio_verify' (chỉ dùng cho demo)
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();

  if (!accountSid || !authToken || !serviceSid) {
    console.error('[SMS:twilio_verify] Missing Twilio Verify configuration');
    return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
  }

  const url = `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`;
  const basicAuth = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');

  try {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        To: params.phoneE164,
        Channel: 'sms',
      }).toString(),
    });

    if (!res.ok) {
      console.error('[SMS:twilio_verify] HTTP non-200 status:', res.status);
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }

    return { ok: true };
  } catch (err: unknown) {
    console.error('[SMS:twilio_verify] Request failed:', err instanceof Error ? err.name : 'UnknownError');
    return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
  }
}

/**
 * Kiểm tra mã OTP qua Twilio Verify VerificationCheck (khi SMS_PROVIDER='twilio_verify').
 */
export async function checkTwilioVerifyOtp(params: {
  phoneE164: string;
  code: string;
}): Promise<{ ok: true; approved: boolean } | { ok: false; message: string }> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID?.trim();

  if (!accountSid || !authToken || !serviceSid) {
    console.error('[SMS:twilio_verify] Missing Twilio Verify configuration');
    return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
  }

  const url = `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`;
  const basicAuth = Buffer.from(`${accountSid}:${authToken}`, 'utf8').toString('base64');

  try {
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        To: params.phoneE164,
        Code: params.code,
      }).toString(),
    });

    if (res.status === 404) {
      return { ok: true, approved: false };
    }

    if (!res.ok) {
      console.error('[SMS:twilio_verify] VerificationCheck HTTP status:', res.status);
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }

    const data = (await res.json()) as { status?: string; valid?: boolean };
    const approved = data?.status === 'approved' && data?.valid !== false;
    return { ok: true, approved };
  } catch (err: unknown) {
    console.error('[SMS:twilio_verify] VerificationCheck failed:', err instanceof Error ? err.name : 'UnknownError');
    return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
  }
}
