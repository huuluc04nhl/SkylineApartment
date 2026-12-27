import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/database.types';

type ApartmentRow = Database['public']['Tables']['apartments']['Row'];
type ApartmentInsert = Database['public']['Tables']['apartments']['Insert'];
type ApartmentUpdate = Database['public']['Tables']['apartments']['Update'];

export interface EnrichedApartmentOwner {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  cccd?: string;
  dob?: string;
  pob?: string;
  avatar?: string;
  handoverDate?: string;
  eKycApproved?: boolean;
}

export interface EnrichedApartmentMember {
  id: string;
  username?: string;
  fullName: string;
  role: 'Family' | 'Tenant';
  relationship: string;
  phone: string;
  email?: string;
  idCard?: string;
  idDate?: string;
  idPlace?: string;
  dob?: string;
  gender?: string;
  pob?: string;
  licensePlate?: string;
  vehicleType?: string;
  avatarUrl?: string;
  faceStatus: string;
  addedDate?: string;
}

export type EnrichedApartmentRow = ApartmentRow & {
  owner?: EnrichedApartmentOwner | null;
  members?: EnrichedApartmentMember[];
};

export async function listApartmentsDb(blockCode?: string): Promise<EnrichedApartmentRow[]> {
  let query = supabaseAdmin.from('apartments').select('*').order('apt_code', { ascending: true });
  if (blockCode) {
    query = query.ilike('tower_code', blockCode.trim());
  }
  const { data, error } = await query;
  if (error) throw new Error(`Supabase apartments select error: ${error.message}`);
  const rows = data ?? [];
  if (rows.length === 0) return [];

  // Enrich occupied/assigned apartments with real owner info (users + profiles) and family members (apartment_members)
  const [usersRes, profilesRes, membersRes] = await Promise.all([
    supabaseAdmin
      .from('users')
      .select('id, full_name, phone, email, id_card_no, dob, pob, avatar_url, apartment_code, role'),
    supabaseAdmin
      .from('profiles')
      .select('id, legacy_user_id, full_name, phone, email, avatar_url, apartment_code, role'),
    supabaseAdmin
      .from('apartment_members')
      .select('id, apartment_code, user_id, full_name, phone, email, id_card, id_date, id_place, dob, gender, pob, relationship, role, license_plate, vehicle_type, face_status, avatar_url, created_at')
      .order('created_at', { ascending: true }),
  ]);

  const usersList = usersRes.error ? [] : (usersRes.data ?? []);
  const profilesList = profilesRes.error ? [] : (profilesRes.data ?? []);
  const membersList = membersRes.error ? [] : (membersRes.data ?? []);

  const normCode = (v?: string | null) => (v || '').trim().toUpperCase();

  const userById = new Map<string, (typeof usersList)[number]>();
  const ownerUserByApt = new Map<string, (typeof usersList)[number]>();
  for (const u of usersList) {
    if (u.id) userById.set(u.id, u);
    const apt = normCode(u.apartment_code);
    if (apt && (u.role || '').toUpperCase() === 'OWNER' && !ownerUserByApt.has(apt)) {
      ownerUserByApt.set(apt, u);
    }
  }

  const profileById = new Map<string, (typeof profilesList)[number]>();
  const profileByLegacyId = new Map<string, (typeof profilesList)[number]>();
  const ownerProfileByApt = new Map<string, (typeof profilesList)[number]>();
  for (const p of profilesList) {
    if (p.id) profileById.set(p.id, p);
    if (p.legacy_user_id) profileByLegacyId.set(p.legacy_user_id, p);
    const apt = normCode(p.apartment_code);
    if (apt && (p.role || '').toUpperCase() === 'OWNER' && !ownerProfileByApt.has(apt)) {
      ownerProfileByApt.set(apt, p);
    }
  }

  const membersByApt = new Map<string, EnrichedApartmentMember[]>();
  for (const m of membersList) {
    const apt = normCode(m.apartment_code);
    if (!apt) continue;
    const item: EnrichedApartmentMember = {
      id: m.id,
      username: m.phone || m.email || m.id,
      fullName: m.full_name || 'Thành viên',
      role: (m.role || '').toUpperCase() === 'TENANT' ? 'Tenant' : 'Family',
      relationship: m.relationship || 'Người nhà',
      phone: m.phone || '',
      email: m.email || undefined,
      idCard: m.id_card || undefined,
      idDate: m.id_date || undefined,
      idPlace: m.id_place || undefined,
      dob: m.dob || undefined,
      gender: m.gender || undefined,
      pob: m.pob || undefined,
      licensePlate: m.license_plate || undefined,
      vehicleType: m.vehicle_type || undefined,
      avatarUrl: m.avatar_url || undefined,
      faceStatus: m.face_status || 'Chưa Đăng Ký FaceID',
      addedDate: m.created_at ? new Date(m.created_at).toLocaleDateString('vi-VN') : undefined,
    };
    const arr = membersByApt.get(apt) ?? [];
    arr.push(item);
    membersByApt.set(apt, arr);
  }

  return rows.map((row) => {
    const apt = normCode(row.apt_code);
    const ownerId = row.owner_id?.trim() || '';
    const matchedUser =
      (ownerId ? userById.get(ownerId) : undefined) ||
      ownerUserByApt.get(apt);
    const matchedProfile =
      (ownerId ? profileById.get(ownerId) || profileByLegacyId.get(ownerId) : undefined) ||
      ownerProfileByApt.get(apt);

    let owner: EnrichedApartmentOwner | null = null;
    if (matchedUser || matchedProfile) {
      owner = {
        id: matchedUser?.id || matchedProfile?.id || ownerId || undefined,
        name: matchedUser?.full_name || matchedProfile?.full_name || '',
        phone: matchedUser?.phone || matchedProfile?.phone || '',
        email: matchedUser?.email || matchedProfile?.email || undefined,
        cccd: matchedUser?.id_card_no || undefined,
        dob: matchedUser?.dob || undefined,
        pob: matchedUser?.pob || undefined,
        avatar: matchedUser?.avatar_url || matchedProfile?.avatar_url || undefined,
        handoverDate: row.handover_date || undefined,
        eKycApproved: row.status === 'OCCUPIED',
      };
    }

    const aptMembers = (membersByApt.get(apt) ?? []).filter((m) => {
      if (!owner) return true;
      if (owner.phone && m.phone && m.phone.replace(/\D/g, '') === owner.phone.replace(/\D/g, '')) {
        return false;
      }
      return true;
    });

    return {
      ...row,
      owner,
      members: aptMembers,
    };
  });
}

export async function getApartmentByCodeDb(aptCode: string): Promise<ApartmentRow | null> {
  const { data, error } = await supabaseAdmin
    .from('apartments')
    .select('*')
    .ilike('apt_code', aptCode.trim())
    .maybeSingle();
  if (error) throw new Error(`Supabase apartment select error: ${error.message}`);
  return data ?? null;
}

export async function createApartmentDb(input: ApartmentInsert): Promise<ApartmentRow> {
  const { data, error } = await supabaseAdmin
    .from('apartments')
    .insert(input)
    .select('*')
    .single();
  if (error) throw new Error(`Supabase apartments insert error: ${error.message}`);
  return data;
}

export async function updateApartmentDb(aptCode: string, patch: ApartmentUpdate): Promise<ApartmentRow | null> {
  const { data, error } = await supabaseAdmin
    .from('apartments')
    .update(patch)
    .ilike('apt_code', aptCode.trim())
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`Supabase apartments update error: ${error.message}`);
  return data ?? null;
}

export async function deleteApartmentDb(aptCode: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('apartments')
    .delete()
    .ilike('apt_code', aptCode.trim())
    .select('id');
  if (error) throw new Error(`Supabase apartments delete error: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function assignApartmentResidentDb(params: {
  aptCode: string;
  ownerId: string;
  handoverDate: string;
  protocolCode: string;
}): Promise<ApartmentRow | null> {
  const { data, error } = await supabaseAdmin
    .from('apartments')
    .update({
      status: 'OCCUPIED',
      owner_id: params.ownerId,
      handover_date: params.handoverDate,
      handover_protocol: params.protocolCode,
    })
    .ilike('apt_code', params.aptCode.trim())
    .select('*')
    .maybeSingle();

  if (error) throw new Error(`Supabase apartments handover update error: ${error.message}`);
  return data ?? null;
}
