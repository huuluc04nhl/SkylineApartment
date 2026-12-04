import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/database.types';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export const AMBIGUOUS_PHONE_MESSAGE =
  'Số điện thoại đang gắn với nhiều hồ sơ. Vui lòng liên hệ Ban Quản Lý để được hỗ trợ.';

/**
 * Chuẩn hóa SĐT Việt Nam về định dạng E.164 (+84xxxxxxxxx).
 * Chấp nhận 0xxxxxxxxx (10 chữ số) và +84xxxxxxxxx.
 * Trả về null nếu sai định dạng.
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const compact = raw.trim().replace(/[\s\-().]/g, '');
  if (/^0[1-9]\d{8}$/.test(compact)) {
    return `+84${compact.slice(1)}`;
  }
  if (/^\+84[1-9]\d{8}$/.test(compact)) {
    return compact;
  }
  return null;
}

/**
 * Chuyển SĐT E.164 (+84xxxxxxxxx) sang dạng nội địa 0xxxxxxxxx (dùng cho eSMS hoặc so khớp DB).
 */
export function toLocalVnPhone(phoneE164: string): string {
  if (phoneE164.startsWith('+84') && phoneE164.length === 12) {
    return `0${phoneE164.slice(3)}`;
  }
  return phoneE164;
}

export type PhoneProfileLookupResult =
  | { status: 'INVALID_PHONE' }
  | { status: 'NOT_FOUND'; phoneE164: string; phoneLocal: string }
  | { status: 'AMBIGUOUS'; phoneE164: string; phoneLocal: string; message: string }
  | { status: 'FOUND'; phoneE164: string; phoneLocal: string; profile: ProfileRow };

/**
 * Tra cứu public.profiles bằng cả hai dạng SĐT (+84xxxxxxxxx và 0xxxxxxxxx).
 * Nếu khớp nhiều hơn 1 hồ sơ thì từ chối và yêu cầu liên hệ Ban Quản Lý.
 */
export async function findProfileByPhone(rawPhone: unknown): Promise<PhoneProfileLookupResult> {
  const phoneE164 = normalizePhone(rawPhone);
  if (!phoneE164) {
    return { status: 'INVALID_PHONE' };
  }

  const phoneLocal = toLocalVnPhone(phoneE164);

  const { data: rows, error } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .in('phone', [phoneE164, phoneLocal]);

  if (error) {
    throw new Error(`Không thể tra cứu hồ sơ theo SĐT: ${error.message}`);
  }

  if (!rows || rows.length === 0) {
    return { status: 'NOT_FOUND', phoneE164, phoneLocal };
  }

  if (rows.length > 1) {
    return {
      status: 'AMBIGUOUS',
      phoneE164,
      phoneLocal,
      message: AMBIGUOUS_PHONE_MESSAGE,
    };
  }

  return {
    status: 'FOUND',
    phoneE164,
    phoneLocal,
    profile: rows[0],
  };
}
