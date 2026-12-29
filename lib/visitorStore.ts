/**
 * Visitor QR Management System - Pure Types & Formatting Helpers
 *
 * Tất cả dữ liệu thẻ khách & nhật ký cổng (passes, gateLogs) được lưu trữ
 * và xác thực hoàn toàn trên Supabase PostgreSQL qua `/api/visitor`.
 */

export type PassEntryType = 'SINGLE' | 'MULTI';
export type VisitorPassStatus = 'ACTIVE' | 'CHECKED_IN' | 'COMPLETED' | 'EXPIRED';

export interface GeneratedVisitorPass {
  id: string;
  apartmentCode: string;
  hostName: string;
  hostPhone: string;
  towerName?: string;
  visitorName: string;
  phoneNumber?: string;
  visitorIdCard?: string;
  visitorIdCardMasked?: string;
  idVerified?: boolean;
  licensePlate?: string;
  entryType: PassEntryType;
  purpose?: string;
  purposeLabel: string;
  validHours: number;
  createdAt: string;
  validUntil: string;
  qrData: string;
  pinCode: string;
  note?: string;
  status: VisitorPassStatus;
  checkedInAt?: string;
  checkedOutAt?: string;
}

export interface VerificationScanResult {
  scanResult: 'VALID' | 'INVALID' | 'EXPIRED';
  title: string;
  message: string;
  canEnter: boolean;
  scannedAt: string;
  checkpoint?: string;
  host?: {
    apartmentCode: string;
    hostName: string;
    hostPhone: string;
    towerName: string;
  };
  visitor?: {
    passId: string;
    visitorName: string;
    phoneNumber?: string;
    visitorIdCard?: string;
    idVerified?: boolean;
    licensePlate?: string;
    entryType?: PassEntryType;
    validHours: number;
    createdAt: string;
    validUntil: string;
    status: VisitorPassStatus;
    checkedInAt?: string;
    checkedOutAt?: string;
    pinCode: string;
  };
}

export interface GateAuditLog {
  id: string;
  passId?: string;
  timestamp: string;
  apartmentCode: string;
  hostName?: string;
  visitorName?: string;
  licensePlate?: string;
  action: 'SCAN' | 'CHECK_IN' | 'CHECK_OUT';
  result: 'VALID' | 'INVALID' | 'EXPIRED';
  note: string;
  checkpoint?: string;
  notes?: string;
}

/**
 * Che bớt số CCCD chỉ giữ 4 số cuối để hiển thị an toàn (VD: ••••••••5566).
 */
export function maskIdCard(cccd?: string | null): string {
  const digits = (cccd || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return digits;
  return `${'•'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

/**
 * Tạo URL ngắn gọn để mã hóa vào QR (chỉ ~33x33 modules, camera điện thoại / Zalo / Lễ tân quét nhạy tức thì <0.2s,
 * và mở trực tiếp trang Thẻ Đón Khách Điện Tử đầy đủ giao diện).
 */
export function buildVisitorPassQrUrl(id: string, pinCode: string, baseUrl?: string): string {
  const origin =
    baseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const path = `/visitor-pass?id=${encodeURIComponent(id)}&pin=${encodeURIComponent(pinCode)}`;
  return origin ? `${origin}${path}` : path;
}

/**
 * Định dạng nội dung hiển thị sang trọng, lịch sự, dễ đọc khi chia sẻ tin nhắn hoặc xem chi tiết thẻ
 */
export function formatVisitorPassQrText(params: {
  id: string;
  apartmentCode: string;
  towerName?: string;
  hostName?: string;
  hostPhone?: string;
  visitorName: string;
  phoneNumber?: string;
  visitorIdCard?: string;
  entryType?: PassEntryType;
  licensePlate?: string;
  validHours?: number;
  validUntil?: string;
  pinCode: string;
  baseUrl?: string;
}): string {
  const exp = params.validUntil ? new Date(params.validUntil) : new Date(Date.now() + 4 * 3600 * 1000);
  const expTime = exp.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const expDate = exp.toLocaleDateString('vi-VN');
  const tower = params.towerName || 'The Tropical BS-07';
  const hours = params.validHours || 4;
  const origin =
    params.baseUrl?.replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : '');
  const onlinePassUrl = origin
    ? `${origin}/visitor-pass?id=${encodeURIComponent(params.id)}&pin=${encodeURIComponent(params.pinCode)}`
    : `/visitor-pass?id=${encodeURIComponent(params.id)}&pin=${encodeURIComponent(params.pinCode)}`;

  const lines = [
    'SKYLINE SMART RESIDENCE - THẺ ĐÓN KHÁCH ĐIỆN TỬ',
    '────────────────────',
    `Khách thăm: ${params.visitorName || 'Quý Khách'}`,
  ];

  if (params.phoneNumber) {
    lines.push(`Số điện thoại: ${params.phoneNumber}`);
  }
  if (params.visitorIdCard) {
    lines.push(`CCCD đối chiếu: ${maskIdCard(params.visitorIdCard)}`);
  }
  if (params.licensePlate) {
    lines.push(`Biển số xe: ${params.licensePlate}`);
  }
  lines.push(`Loại thẻ: ${params.entryType === 'MULTI' ? 'Ra vào nhiều lần trong hạn' : 'Vào 1 lần'}`);

  lines.push(`Điểm đến: Căn hộ ${params.apartmentCode} (${tower})`);
  lines.push(`Chủ hộ bảo lãnh: ${params.hostName || 'Chủ hộ'}${params.hostPhone ? ` (${params.hostPhone})` : ''}`);
  lines.push('────────────────────');
  lines.push(`MÃ PIN LỄ TÂN: ${params.pinCode}`);
  lines.push(`Hiệu lực đến: ${expTime} ngày ${expDate} (${hours} giờ)`);
  lines.push(`Mã thẻ vé: ${params.id}`);
  if (origin) {
    lines.push(`Thẻ online: ${onlinePassUrl}`);
  }
  lines.push('────────────────────');
  lines.push('Xuất trình thẻ này hoặc đọc mã PIN tại Sảnh Lễ Tân / Bốt An Ninh để lên căn hộ.');

  return lines.join('\n');
}

/**
 * Trích xuất mã thẻ (SKY-PASS-...) hoặc mã PIN 6 chữ số từ chuỗi QR thô, JSON hoặc văn bản mời.
 */
export function extractPassLookupKey(rawInput: string): string {
  const clean = (rawInput || '').trim();
  if (!clean) return '';

  if (clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean) as { passId?: string; id?: string; pin?: string };
      if (parsed.passId) return String(parsed.passId).trim();
      if (parsed.id) return String(parsed.id).trim();
      if (parsed.pin) return String(parsed.pin).trim();
    } catch {
      // Fallback sang regex bên dưới
    }
  }

  const passMatch = clean.match(/SKY-PASS-[A-Z2-7]{8}\b|SKY-PASS-[A-Za-z0-9-]+/i);
  if (passMatch) return passMatch[0].toUpperCase();

  try {
    if (/^https?:\/\//i.test(clean) || clean.includes('/visitor-pass')) {
      const u = new URL(clean, 'http://localhost');
      const urlId = u.searchParams.get('id') || u.searchParams.get('passId');
      if (urlId) return urlId.trim().toUpperCase();
      const urlPin = u.searchParams.get('pin');
      if (urlPin) return urlPin.trim();
    }
  } catch {
    // Fallback sang regex PIN
  }

  const pinMatch = clean.match(/MÃ PIN LỄ TÂN:\s*(\d{6})/i) || clean.match(/\b(\d{6})\b/);
  if (pinMatch) return pinMatch[1];

  return clean;
}

/**
 * Chống quét lặp cùng một mã QR trong khoảng thời gian cooldownMs (mặc định 4000ms).
 */
export function shouldProcessQrScan(
  lastScan: { data: string; at: number } | null,
  qrData: string,
  now: number,
  cooldownMs = 4000
): boolean {
  const clean = (qrData || '').trim();
  if (!clean) return false;
  if (lastScan && lastScan.data === clean && now - lastScan.at < cooldownMs) {
    return false;
  }
  return true;
}
