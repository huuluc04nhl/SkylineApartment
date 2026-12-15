import crypto from 'crypto';
import { getServerEnv } from '@/lib/env';

export const DEFAULT_PRODUCTION_HOST = 'https://skyline-apartment-two.vercel.app';

/**
 * Xác định domain gốc cho VNPAY ReturnURL & IPN trên Vercel / Production / Local.
 * Ưu tiên:
 * 1) NEXT_PUBLIC_BASE_URL (trừ khi đang trên Vercel mà biến này bị để nhầm localhost)
 * 2) Origin thực tế từ request (khi thuộc domain chính thức hoặc localhost dev)
 * 3) VERCEL_PROJECT_PRODUCTION_URL / VERCEL_URL
 * 4) Mặc định host chính thức https://skyline-apartment-two.vercel.app
 */
export function resolveAppBaseUrl(req?: Request): string {
  const configured = (process.env.NEXT_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const configuredIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);

  if (configured && !(isVercel && configuredIsLocal)) {
    return configured;
  }

  if (req) {
    try {
      const reqUrl = new URL(req.url);
      const proto = (req.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https').split(',')[0].trim();
      const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || reqUrl.host || '').split(',')[0].trim();
      if (
        host &&
        (host === 'skyline-apartment-two.vercel.app' ||
          host.endsWith('.vercel.app') ||
          (!isVercel && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)))
      ) {
        return `${proto}://${host}`;
      }
    } catch {
      // ignore invalid request url
    }
  }

  const vercelProdHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (vercelProdHost) {
    return `https://${vercelProdHost}`;
  }

  return isVercel ? DEFAULT_PRODUCTION_HOST : configured || DEFAULT_PRODUCTION_HOST;
}

export function getVnpayConfig(req?: Request) {
  const env = getServerEnv();
  const baseUrl = resolveAppBaseUrl(req);
  return {
    tmnCode: env.VNP_TMN_CODE,
    hashSecret: env.VNP_HASH_SECRET,
    vnpUrl: env.VNP_URL,
    baseUrl,
    returnUrl: `${baseUrl}/api/billing/vnpay-return`,
    ipnUrl: `${baseUrl}/api/billing/vnpay-ipn`,
  };
}

// Thông tin thẻ test NCB chính thức được VNPAY cấp trong Sandbox
export const VNPAY_NCB_TEST_CARD = {
  bank: 'NCB',
  cardNumber: '9704198526191432198',
  cardHolder: 'NGUYEN VAN A',
  issueDate: '07/15',
  otp: '123456',
};

/**
 * Định dạng ngày theo chuẩn VNPay YYYYMMDDHHmmss theo múi giờ Việt Nam (UTC+7)
 */
export function getVnpayDate(d = new Date()): string {
  const utc = d.getTime() + (d.getTimezoneOffset() * 60000);
  const vnTime = new Date(utc + (3600000 * 7));
  const YYYY = vnTime.getFullYear();
  const MM = String(vnTime.getMonth() + 1).padStart(2, '0');
  const DD = String(vnTime.getDate()).padStart(2, '0');
  const HH = String(vnTime.getHours()).padStart(2, '0');
  const mm = String(vnTime.getMinutes()).padStart(2, '0');
  const ss = String(vnTime.getSeconds()).padStart(2, '0');
  return `${YYYY}${MM}${DD}${HH}${mm}${ss}`;
}

/**
 * Sắp xếp các tham số theo thứ tự alphabet và encode URI đúng chuẩn VNPAY
 */
export function sortObject(obj: Record<string, any>): Record<string, string> {
  const sorted: Record<string, string> = {};
  const str: string[] = [];
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      str.push(encodeURIComponent(key));
    }
  }
  str.sort();
  for (let key = 0; key < str.length; key++) {
    const rawKey = decodeURIComponent(str[key]);
    sorted[str[key]] = encodeURIComponent(String(obj[rawKey])).replace(/%20/g, '+');
  }
  return sorted;
}

export interface CreatePaymentUrlParams {
  billId: string;
  amount: number;
  orderInfo?: string;
  ipAddr?: string;
  bankCode?: string;
  returnUrl?: string;
  txnRef?: string;
}

/**
 * Tạo URL thanh toán VNPAY Sandbox có kèm mã checksum HMAC-SHA512
 */
export function buildVnpayPaymentUrl(params: CreatePaymentUrlParams): string {
  const now = Date.now();
  const createDate = getVnpayDate(new Date(now));
  const expireDate = getVnpayDate(new Date(now + 15 * 60 * 1000));
  const cfg = getVnpayConfig();
  const tmnCode = cfg.tmnCode;
  const secretKey = cfg.hashSecret;
  const vnpUrl = cfg.vnpUrl;
  const returnUrl = params.returnUrl || cfg.returnUrl;
  if (!returnUrl) {
    throw new Error('Thiếu NEXT_PUBLIC_BASE_URL hoặc returnUrl cho VNPay.');
  }
  
  // vnp_TxnRef duy nhất cho mỗi lượt thanh toán
  const txnRef = params.txnRef || `${params.billId}_${now}`;
  const amount = Math.round(params.amount) * 100; // VNPAY quy định nhân 100
  const orderInfo = params.orderInfo || `Thanh toan hoa don ${params.billId}`;
  const ipAddr = params.ipAddr || '127.0.0.1';

  const vnp_Params: Record<string, any> = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: tmnCode,
    vnp_Locale: 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: 'billpayment',
    vnp_Amount: amount,
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: ipAddr,
    vnp_CreateDate: createDate,
    vnp_ExpireDate: expireDate,
  };

  if (params.bankCode && params.bankCode.trim() !== '') {
    vnp_Params['vnp_BankCode'] = params.bankCode.trim();
  }

  const sortedParams = sortObject(vnp_Params);
  const signData = Object.entries(sortedParams)
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const hmac = crypto.createHmac('sha512', secretKey);
  const signed = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

  const finalQuery = `${signData}&vnp_SecureHash=${signed}`;
  return `${vnpUrl}?${finalQuery}`;
}

/**
 * Xác minh tính toàn vẹn chữ ký HMAC-SHA512 từ VNPAY Return URL hoặc IPN Webhook
 */
export function verifyVnpayChecksum(queryParams: Record<string, string>): {
  isValid: boolean;
  secureHash: string;
  calculatedHash: string;
  params: Record<string, string>;
} {
  const secretKey = getVnpayConfig().hashSecret;
  const secureHash = queryParams['vnp_SecureHash'] || '';

  const cleanParams: Record<string, string> = {};
  for (const [key, val] of Object.entries(queryParams)) {
    if (key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType') {
      cleanParams[key] = val;
    }
  }

  const sortedParams = sortObject(cleanParams);
  const signData = Object.entries(sortedParams)
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const hmac = crypto.createHmac('sha512', secretKey);
  const calculatedHash = hmac.update(Buffer.from(signData, 'utf-8')).digest('hex');

  const actualBuf = Buffer.from(secureHash.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(calculatedHash.toLowerCase(), 'utf8');
  const isValid =
    actualBuf.length > 0 &&
    actualBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(actualBuf, expectedBuf);

  return {
    isValid,
    secureHash,
    calculatedHash,
    params: cleanParams,
  };
}
