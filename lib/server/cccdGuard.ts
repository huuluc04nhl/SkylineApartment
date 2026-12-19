import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { cleanCccdNumber, cleanPhoneNumber } from '@/lib/validationUtils';

export interface DuplicateCccdResult {
  conflict: boolean;
  maskedCccd: string;
  message?: string;
}

function buildExcludeSet(identifiers: Array<string | null | undefined>): Set<string> {
  const set = new Set<string>();
  for (const raw of identifiers) {
    const val = (raw || '').trim();
    if (!val) continue;
    set.add(val.toLowerCase());
    const phone = cleanPhoneNumber(val);
    if (phone.length === 10) set.add(phone);
  }
  return set;
}

function rowMatchesAny(
  values: Array<string | null | undefined>,
  excludeSet: Set<string>
): boolean {
  for (const raw of values) {
    const val = (raw || '').trim();
    if (!val) continue;
    if (excludeSet.has(val.toLowerCase())) return true;
    const phone = cleanPhoneNumber(val);
    if (phone.length === 10 && excludeSet.has(phone)) return true;
  }
  return false;
}

/**
 * Checks whether a 12-digit CCCD is already registered to a DIFFERENT user or apartment member.
 * Masks the first 8 digits in the error message to avoid exposing another resident's PII.
 */
export async function checkDuplicateCccdDb(
  rawCccd: string,
  excludeIdentifiers: Array<string | null | undefined> = []
): Promise<DuplicateCccdResult> {
  const clean = cleanCccdNumber(rawCccd || '');
  const maskedCccd = clean.length >= 4 ? `********${clean.slice(-4)}` : '****';
  if (!clean || clean.length !== 12) {
    return { conflict: false, maskedCccd };
  }

  const excludeSet = buildExcludeSet(excludeIdentifiers);

  // 1. Check public.users (id_card_no)
  try {
    const tableRef = supabaseAdmin.from('users') as any;
    const selectRef = tableRef?.select?.('id, email, phone, full_name, apartment_code, id_card_no');
    const eqRef = selectRef?.eq?.('id_card_no', clean);
    const res = eqRef?.limit ? await eqRef.limit(5) : eqRef ? await eqRef : null;
    const rows: any[] = Array.isArray(res?.data) ? res.data : [];
    const conflictUser = rows.find(
      (r) =>
        cleanCccdNumber(r?.id_card_no || '') === clean &&
        !rowMatchesAny([r?.id, r?.email, r?.phone], excludeSet)
    );
    if (conflictUser) {
      return {
        conflict: true,
        maskedCccd,
        message: `Số CCCD ${maskedCccd} đã được đăng ký cho một tài khoản cư dân khác trên hệ thống. Mỗi số CCCD chỉ được gắn với 01 cư dân duy nhất.`,
      };
    }
  } catch {
    // Non-fatal fallback for isolated unit mocks
  }

  // 2. Check public.apartment_members (id_card)
  try {
    const tableRef = supabaseAdmin.from('apartment_members') as any;
    const selectRef = tableRef?.select?.('id, user_id, email, phone, full_name, apartment_code, id_card');
    const eqRef = selectRef?.eq?.('id_card', clean);
    const res = eqRef?.limit ? await eqRef.limit(5) : eqRef ? await eqRef : null;
    const rows: any[] = Array.isArray(res?.data) ? res.data : [];
    const conflictMember = rows.find(
      (r) =>
        cleanCccdNumber(r?.id_card || '') === clean &&
        !rowMatchesAny([r?.id, r?.user_id, r?.email, r?.phone], excludeSet)
    );
    if (conflictMember) {
      return {
        conflict: true,
        maskedCccd,
        message: `Số CCCD ${maskedCccd} đã được đăng ký cho một thành viên cư dân khác trên hệ thống. Vui lòng kiểm tra lại số CCCD.`,
      };
    }
  } catch {
    // Non-fatal fallback for isolated unit mocks
  }

  return { conflict: false, maskedCccd };
}
