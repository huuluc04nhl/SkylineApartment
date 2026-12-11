import 'server-only';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { findUserByIdentifierDb } from '@/lib/server/userDb';
import type { StoredUser } from '@/lib/userStore';

export interface AuthenticatedSessionUser {
  authUserId: string;
  email: string;
  role: StoredUser['role'];
  apartment_code: string | null;
  profile: StoredUser;
}

/**
 * Xác thực người dùng từ cookie phiên Supabase (luôn gọi getUser(), không dùng getSession()).
 * Lấy role & apartment_code từ bảng public.profiles trên server.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedSessionUser | null> {
  const supabase = createSupabaseServerClient();
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return null;
  }

  const { data: profileRow, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(`Không thể đọc profile người dùng: ${profileError.message}`);
  }

  if (!profileRow || !profileRow.role) {
    return null;
  }

  const role = profileRow.role as StoredUser['role'];
  const apartmentCode = profileRow.apartment_code ?? null;
  const resolvedEmail = authUser.email || profileRow.email || '';

  let legacyUser: StoredUser | null = null;
  try {
    legacyUser =
      (profileRow.legacy_user_id && (await findUserByIdentifierDb(profileRow.legacy_user_id))) ||
      (resolvedEmail ? await findUserByIdentifierDb(resolvedEmail) : null);
  } catch {
    legacyUser = null;
  }

  const mergedUser: StoredUser = {
    id: profileRow.legacy_user_id || legacyUser?.id || authUser.id,
    username: legacyUser?.username || resolvedEmail || authUser.id,
    firstname: legacyUser?.firstname,
    lastname: legacyUser?.lastname,
    fullname: profileRow.full_name || legacyUser?.fullname || 'Cư Dân SKYLINE',
    full_name: profileRow.full_name || legacyUser?.full_name || 'Cư Dân SKYLINE',
    phone: profileRow.phone || legacyUser?.phone || authUser.phone || '',
    email: resolvedEmail || legacyUser?.email || '',
    role,
    apartment_code: apartmentCode || '',
    relationship: (profileRow.relationship as StoredUser['relationship']) || legacyUser?.relationship || undefined,
    avatar_url: profileRow.avatar_url || legacyUser?.avatar_url || undefined,
    gender: legacyUser?.gender ?? 1,
    dob: legacyUser?.dob || undefined,
    pob: legacyUser?.pob || undefined,
    id_number: legacyUser?.id_number || legacyUser?.id_card_no || undefined,
    id_card_no: legacyUser?.id_card_no || legacyUser?.id_number || undefined,
    id_date: legacyUser?.id_date || undefined,
    id_place: legacyUser?.id_place || undefined,
    license_plate: legacyUser?.license_plate || undefined,
  };

  return {
    authUserId: authUser.id,
    email: authUser.email || '',
    role,
    apartment_code: apartmentCode,
    profile: mergedUser,
  };
}
