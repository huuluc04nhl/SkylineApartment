import 'server-only';
import crypto from 'crypto';

function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error('Missing or weak OTP_SECRET environment variable (minimum 16 characters required).');
  }
  return secret;
}

/**
 * Tạo mã OTP 6 chữ số ngẫu nhiên an toàn mật mã: crypto.randomInt(0, 1_000_000) đệm 6 số.
 */
export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

/**
 * Băm HMAC-SHA256(OTP_SECRET, phoneE164 + code) lưu vào login_otps.code_hash.
 */
export function hashOtpCode(phoneE164: string, code: string): string {
  const secret = getOtpSecret();
  return crypto.createHmac('sha256', secret).update(`${phoneE164}${code}`, 'utf8').digest('hex');
}

/**
 * So sánh hằng thời gian bằng crypto.timingSafeEqual giữa mã người dùng nhập và code_hash đã lưu.
 */
export function verifyOtpCodeHash(phoneE164: string, code: string, storedHexHash: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(storedHexHash)) {
    return false;
  }
  const expectedHex = hashOtpCode(phoneE164, code);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const storedBuf = Buffer.from(storedHexHash, 'hex');
  if (expectedBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, storedBuf);
}
