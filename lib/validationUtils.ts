/**
 * Skyline Smart Residence — Validation Utilities
 * Centralized formatting and traps for phone numbers & citizen identity cards (CCCD).
 */

/**
 * Traps and cleans phone number input:
 * - Strips all non-digit characters.
 * - Converts international +84 / 84 prefix to standard 0.
 * - Restricts to max 10 digits.
 */
export function cleanPhoneNumber(value: string): string {
  if (!value) return '';
  let cleaned = value.trim().replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+84')) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('84') && cleaned.length > 9) {
    cleaned = '0' + cleaned.slice(2);
  }
  // Strip any remaining non-digit
  cleaned = cleaned.replace(/\D/g, '');
  return cleaned.slice(0, 10);
}

/**
 * Validates Vietnamese mobile phone numbers:
 * Must be exactly 10 digits and start with standard VN telco prefixes (03, 05, 07, 08, 09).
 */
export function isValidPhoneNumber(value: string): boolean {
  if (!value) return false;
  const cleaned = cleanPhoneNumber(value);
  return /^0[35789]\d{8}$/.test(cleaned);
}

/**
 * Returns user-friendly validation error for phone number (bilingual: VI / EN).
 */
export function getPhoneValidationError(value: string, isEn: boolean = false): string | null {
  if (!value || !value.trim()) {
    return isEn ? 'Please enter a contact phone number.' : 'Vui lòng nhập số điện thoại liên hệ.';
  }
  const cleaned = cleanPhoneNumber(value);
  if (cleaned.length < 10) {
    return isEn
      ? `Phone number must be exactly 10 digits (currently ${cleaned.length} digits).`
      : `Số điện thoại phải đủ 10 chữ số (hiện có ${cleaned.length} số).`;
  }
  if (!isValidPhoneNumber(cleaned)) {
    return isEn
      ? 'Invalid phone number (must start with prefix 03, 05, 07, 08 or 09).'
      : 'Số điện thoại không hợp lệ (phải bắt đầu bằng đầu số 03, 05, 07, 08 hoặc 09).';
  }
  return null;
}

/**
 * Traps and cleans CCCD / Citizen Identity Card input:
 * - Strips all non-digit characters.
 * - Restricts to max 12 digits.
 */
export function cleanCccdNumber(value: string): string {
  if (!value) return '';
  return value.replace(/\D/g, '').slice(0, 12);
}

/**
 * Validates Vietnamese 12-digit Citizen Identity Card (CCCD):
 * - Exactly 12 numeric digits
 * - First 3 digits must be a valid Vietnamese province/city code (001 - 096)
 * - 4th digit (century & gender code) must be 0 - 5
 * - Rejects all-identical digit sequences (e.g. 000000000000, 111111111111)
 */
export function isValidCccdNumber(value: string): boolean {
  if (!value) return false;
  const cleaned = cleanCccdNumber(value);
  if (!/^\d{12}$/.test(cleaned)) return false;
  if (/^(\d)\1{11}$/.test(cleaned)) return false;
  const provinceCode = Number(cleaned.slice(0, 3));
  if (provinceCode < 1 || provinceCode > 96) return false;
  const centuryGenderCode = Number(cleaned[3]);
  if (centuryGenderCode > 5) return false;
  return true;
}

/**
 * Returns user-friendly validation error for CCCD (bilingual: VI / EN).
 */
export function getCccdValidationError(value: string, isEn: boolean = false): string | null {
  if (!value || !value.trim()) {
    return isEn ? 'Please enter a 12-digit Citizen Identity Card (CCCD).' : 'Vui lòng nhập số Căn Cước Công Dân (CCCD).';
  }
  const cleaned = cleanCccdNumber(value);
  if (cleaned.length !== 12) {
    return isEn
      ? `Citizen ID number must be exactly 12 digits (currently ${cleaned.length} digits).`
      : `Số CCCD phải gồm đúng 12 chữ số theo quy định (hiện có ${cleaned.length} số).`;
  }
  if (/^(\d)\1{11}$/.test(cleaned)) {
    return isEn
      ? 'Invalid Citizen ID number (cannot consist of repeated identical digits).'
      : 'Số CCCD không hợp lệ (không được gồm 12 chữ số giống nhau).';
  }
  const provinceCode = Number(cleaned.slice(0, 3));
  if (provinceCode < 1 || provinceCode > 96) {
    return isEn
      ? `Invalid Citizen ID province prefix "${cleaned.slice(0, 3)}" (must be 001–096).`
      : `Mã tỉnh/thành phố "${cleaned.slice(0, 3)}" trên số CCCD không hợp lệ (phải từ 001 đến 096).`;
  }
  const centuryGenderCode = Number(cleaned[3]);
  if (centuryGenderCode > 5) {
    return isEn
      ? 'Invalid Citizen ID format (4th digit century/gender code must be 0–5).'
      : 'Số CCCD sai cấu trúc chuẩn (chữ số thứ 4 mã thế kỷ/giới tính phải từ 0 đến 5).';
  }
  return null;
}

/**
 * Validates Vietnamese/Latin full name (at least 2 words, no digits or special symbols).
 */
export function getFullNameValidationError(
  value: string,
  isEn: boolean = false,
  options?: { required?: boolean }
): string | null {
  const trimmed = (value || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    if (options?.required === false) return null;
    return isEn ? 'Please enter your full name as shown on your ID card.' : 'Vui lòng nhập đầy đủ họ và tên theo CCCD.';
  }
  if (trimmed.length < 4 || trimmed.length > 80) {
    return isEn
      ? 'Full name must be between 4 and 80 characters.'
      : 'Họ và tên phải có độ dài từ 4 đến 80 ký tự.';
  }
  if (/\d/.test(trimmed)) {
    return isEn
      ? 'Full name must not contain numbers.'
      : 'Họ và tên không được chứa chữ số.';
  }
  if (!/^[A-Za-zÀ-ỹĐđ\s'.-]+$/.test(trimmed)) {
    return isEn
      ? 'Full name contains invalid special characters.'
      : 'Họ và tên chứa ký tự đặc biệt không hợp lệ.';
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 2) {
    return isEn
      ? 'Please enter both surname and given name (at least 2 words).'
      : 'Vui lòng nhập đầy đủ cả họ và tên (tối thiểu 2 từ).';
  }
  return null;
}

/**
 * Validates email format (strict domain + TLD check).
 */
export function isValidEmail(value: string): boolean {
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function getEmailValidationError(
  value: string,
  isEn: boolean = false,
  options?: { required?: boolean }
): string | null {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    if (options?.required === false) return null;
    return isEn ? 'Please enter your email address.' : 'Vui lòng nhập địa chỉ email.';
  }
  if (!isValidEmail(trimmed)) {
    return isEn
      ? 'Invalid email format (e.g. resident@domain.com).'
      : 'Địa chỉ email không đúng định dạng (VD: ten@domain.com).';
  }
  return null;
}

/**
 * Cleans and normalizes Vietnamese vehicle license plate (optional field).
 */
export function cleanLicensePlate(value: string): string {
  if (!value) return '';
  return value.toUpperCase().replace(/[^A-Z0-9.\-\s]/g, '').slice(0, 15);
}

export function isValidLicensePlate(value: string): boolean {
  const trimmed = (value || '').trim().toUpperCase();
  if (!trimmed) return true;
  return /^[1-9]\d[A-Z]{1,2}\d?[\s-]?(?:\d{3}\.\d{2}|\d{4,5})$/.test(trimmed);
}

export function getLicensePlateValidationError(value: string, isEn: boolean = false): string | null {
  const trimmed = (value || '').trim().toUpperCase();
  if (!trimmed) return null;
  if (!isValidLicensePlate(trimmed)) {
    return isEn
      ? 'Invalid license plate format (e.g. 51K-889.99 or 59P1-886.79).'
      : 'Biển số xe sai định dạng Việt Nam (VD: 51K-889.99 hoặc 59P1-886.79).';
  }
  return null;
}

/**
 * Validates optional visitor note (max 250 chars, blocks angle brackets).
 */
export function getVisitorNoteValidationError(value: string, isEn: boolean = false): string | null {
  const trimmed = (value || '').trim();
  if (!trimmed) return null;
  if (trimmed.length > 250) {
    return isEn
      ? `Note is too long (${trimmed.length}/250 characters).`
      : `Ghi chú quá dài (${trimmed.length}/250 ký tự).`;
  }
  if (/[<>]/.test(trimmed)) {
    return isEn
      ? 'Note must not contain < or > characters.'
      : 'Ghi chú không được chứa ký tự đặc biệt < hoặc >.';
  }
  return null;
}

export type VisitorPassStatusLike = 'ACTIVE' | 'CHECKED_IN' | 'COMPLETED' | 'EXPIRED';

/**
 * Computes effective visitor pass status using realtime clock:
 * - An ACTIVE pass whose validUntil is in the past becomes EXPIRED.
 * - A CHECKED_IN pass stays CHECKED_IN (so reception sees overstaying guests).
 */
export function getEffectiveVisitorPassStatus(
  pass: { status: string; validUntil: string },
  nowMs: number = Date.now()
): VisitorPassStatusLike {
  const raw = (pass.status || 'ACTIVE') as VisitorPassStatusLike;
  if (raw === 'ACTIVE') {
    const expiryMs = new Date(pass.validUntil).getTime();
    if (Number.isFinite(expiryMs) && expiryMs < nowMs) {
      return 'EXPIRED';
    }
  }
  return raw;
}

/**
 * True when a guest is currently CHECKED_IN inside the building past their pass expiry time.
 */
export function isVisitorPassOverstay(
  pass: { status: string; validUntil: string },
  nowMs: number = Date.now()
): boolean {
  if (pass.status !== 'CHECKED_IN') return false;
  const expiryMs = new Date(pass.validUntil).getTime();
  return Number.isFinite(expiryMs) && expiryMs < nowMs;
}

/**
 * Parses YYYY-MM-DD or DD/MM/YYYY into a validated Date (rejects impossible calendar dates like 31/02).
 */
export function parseStrictDate(value?: string): Date | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const vnMatch = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (vnMatch) {
    day = Number(vnMatch[1]);
    month = Number(vnMatch[2]);
    year = Number(vnMatch[3]);
  } else {
    return null;
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

/**
 * Normalizes a YYYY-MM-DD or DD/MM/YYYY date string into Postgres ISO DATE (YYYY-MM-DD).
 * Returns fallback when empty or invalid.
 */
export function formatToIsoDate(value?: string | null, fallback: string | null = null): string | null {
  if (!value || !value.trim()) return fallback;
  const dt = parseStrictDate(value);
  if (!dt) return fallback;
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Validates date of birth (real calendar date, 1915..today).
 */
export function getDobValidationError(
  value: string,
  isEn: boolean = false,
  options?: { required?: boolean }
): string | null {
  if (!value || !value.trim()) {
    if (options?.required === false) return null;
    return isEn ? 'Please select or enter date of birth.' : 'Vui lòng nhập ngày tháng năm sinh.';
  }
  const dt = parseStrictDate(value);
  if (!dt) {
    return isEn
      ? 'Invalid date of birth format (use YYYY-MM-DD or DD/MM/YYYY).'
      : 'Ngày sinh không đúng định dạng hoặc không tồn tại trên lịch.';
  }
  const today = getTodayUtc();
  if (dt > today) {
    return isEn
      ? 'Date of birth cannot be in the future.'
      : 'Ngày sinh không được lớn hơn ngày hiện tại.';
  }
  if (dt.getUTCFullYear() < 1915) {
    return isEn
      ? 'Year of birth must be 1915 or later.'
      : 'Năm sinh không hợp lệ (phải từ năm 1915 trở về sau).';
  }
  return null;
}

/**
 * Validates CCCD issue date (real calendar date, >= 2016-01-01, <= today, >= dob).
 */
export function getIdDateValidationError(
  idDate: string,
  dob?: string,
  isEn: boolean = false,
  options?: { required?: boolean }
): string | null {
  if (!idDate || !idDate.trim()) {
    if (options?.required === false) return null;
    return isEn ? 'Please enter the ID card issue date.' : 'Vui lòng nhập ngày cấp thẻ CCCD.';
  }
  const dt = parseStrictDate(idDate);
  if (!dt) {
    return isEn
      ? 'Invalid ID card issue date.'
      : 'Ngày cấp thẻ CCCD không đúng định dạng hoặc không tồn tại.';
  }
  const today = getTodayUtc();
  if (dt > today) {
    return isEn
      ? 'ID card issue date cannot be in the future.'
      : 'Ngày cấp thẻ CCCD không được lớn hơn ngày hiện tại.';
  }
  const minCccdDate = new Date(Date.UTC(2016, 0, 1));
  if (dt < minCccdDate) {
    return isEn
      ? '12-digit Vietnamese CCCD issue date must be from 01/01/2016 onwards.'
      : 'Ngày cấp CCCD 12 số phải từ ngày 01/01/2016 trở về sau.';
  }
  const dobDt = parseStrictDate(dob);
  if (dobDt && dt <= dobDt) {
    return isEn
      ? 'ID card issue date must be after date of birth.'
      : 'Ngày cấp thẻ CCCD phải sau ngày sinh.';
  }
  return null;
}

/**
 * Validates text fields like Issue Place (Nơi cấp) and Hometown (Quê quán).
 */
export function getPlaceTextValidationError(
  value: string,
  labelVi: string,
  labelEn: string,
  isEn: boolean = false,
  options?: { required?: boolean }
): string | null {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    if (options?.required === false) return null;
    return isEn ? `Please enter ${labelEn}.` : `Vui lòng nhập ${labelVi}.`;
  }
  if (trimmed.length < 3 || trimmed.length > 160) {
    return isEn
      ? `${labelEn} must be between 3 and 160 characters.`
      : `${labelVi} phải có độ dài từ 3 đến 160 ký tự.`;
  }
  if (/[<>{}[\]=`~@#$%^*\\|]/.test(trimmed)) {
    return isEn
      ? `${labelEn} contains invalid special characters.`
      : `${labelVi} chứa ký tự đặc biệt không hợp lệ.`;
  }
  return null;
}

const ALLOWED_CCCD_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

/**
 * Client-side pre-check for uploaded CCCD photo file & dimensions before OCR.
 * Accepts portrait capture of a horizontal card (will be auto-rotated 90deg) by checking longSide/shortSide ratio.
 */
export function validateCccdClientFile(file: File, isEn: boolean = false): string | null {
  if (!ALLOWED_CCCD_MIMES.has((file.type || '').toLowerCase())) {
    return isEn
      ? 'Unsupported file format. Please select a JPG, PNG, or WEBP photo of your ID card.'
      : 'Định dạng tệp không hợp lệ. Vui lòng chọn ảnh thẻ CCCD định dạng JPG, PNG hoặc WEBP.';
  }
  if (file.size < 15000) {
    return isEn
      ? 'Image file is too small (< 15KB) or blurry. Please upload a clear photo of all 4 corners of the ID card.'
      : 'Ảnh tải lên quá nhỏ hoặc mờ (dưới 15KB). Vui lòng chụp rõ nét đủ 4 góc thẻ CCCD.';
  }
  if (file.size > 10 * 1024 * 1024) {
    return isEn
      ? 'Image file exceeds the 10MB limit.'
      : 'Dung lượng ảnh vượt quá giới hạn tối đa 10MB.';
  }
  return null;
}

export function validateCccdClientDimensions(
  width: number,
  height: number,
  isEn: boolean = false
): string | null {
  const longSide = Math.max(width, height);
  const shortSide = Math.min(width, height);
  if (longSide < 380 || shortSide < 240) {
    return isEn
      ? `Image resolution too low (${width}×${height}px). Minimum required is 400×250px.`
      : `Độ phân giải ảnh quá thấp (${width}×${height}px). Yêu cầu tối thiểu 400×250px để đọc rõ thẻ CCCD.`;
  }
  const ratio = longSide / shortSide;
  if (ratio < 1.22) {
    return isEn
      ? `Invalid card proportions (ratio ${ratio.toFixed(2)}:1). Please upload a rectangular ID card photo (~1.58:1), not a square avatar.`
      : `Tỷ lệ khung hình không giống thẻ CCCD (${ratio.toFixed(2)}:1 — ảnh vuông). Vui lòng chụp đầy đủ 4 góc thẻ chữ nhật (~1.58:1).`;
  }
  if (ratio > 2.15) {
    return isEn
      ? `Image is overly cropped or stretched (ratio ${ratio.toFixed(2)}:1). Please capture the full ID card.`
      : `Ảnh quá dài hoặc bị cắt xén bất thường (tỷ lệ ${ratio.toFixed(2)}:1). Vui lòng chụp trọn vẹn thẻ CCCD.`;
  }
  return null;
}
