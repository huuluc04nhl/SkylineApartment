import 'server-only';
import { toLocalVnPhone } from '@/lib/server/phone';

export type SmsProviderName = 'console' | 'esms';

export const GENERIC_SMS_ERROR_MESSAGE = 'Không gửi được tin nhắn, vui lòng thử lại';
const SMS_TIMEOUT_MS = 8000;
const ESMS_SEND_ENDPOINT = 'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_get';

export function getSmsProvider(): SmsProviderName | null {
  const raw = (process.env.SMS_PROVIDER || 'console').trim().toLowerCase();
  if (raw === 'console' || raw === 'esms') {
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

    const isSandbox = process.env.ESMS_SANDBOX === '1';
    const query = new URLSearchParams({
      Phone: toLocalVnPhone(params.phoneE164),
      Content: content,
      ApiKey: apiKey,
      SecretKey: secretKey,
      Brandname: brandname,
      SmsType: '2',
      IsUnicode: process.env.ESMS_IS_UNICODE === '1' ? '1' : '0',
      SandBox: isSandbox ? '1' : '0',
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

      const data = (await res.json()) as {
        CodeResult?: string | number;
        ErrorMessage?: string;
        SMSID?: string;
      };
      if (String(data?.CodeResult ?? '') !== '100') {
        console.error(
          '[SMS:esms] Rejected CodeResult:',
          String(data?.CodeResult ?? 'UNKNOWN'),
          data?.ErrorMessage ? `(${data.ErrorMessage})` : '',
          `[sandbox=${isSandbox}, brandname=${brandname}]`
        );
        return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
      }

      console.info(
        `[SMS:esms] Accepted CodeResult=100 [sandbox=${isSandbox}, brandname=${brandname}, smsId=${data?.SMSID || 'none'}]`
      );
      return { ok: true };
    } catch (err: unknown) {
      console.error('[SMS:esms] Request failed:', err instanceof Error ? err.name : 'UnknownError');
      return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
    }
  }

  return { ok: false, message: GENERIC_SMS_ERROR_MESSAGE };
}
