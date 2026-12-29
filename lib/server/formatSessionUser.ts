import 'server-only';
import type { AuthenticatedSessionUser } from '@/lib/server/auth';
import type { User } from '@/lib/dataStore';

function formatToDateInput(d?: string): string {
  if (!d) return '';
  const cleanD = d.replace(/[^\d\/\-\.]/g, '');
  const parts = cleanD.split(/[\/\-\.]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
  }
  return d;
}

export function formatSessionUser(sessionUser: AuthenticatedSessionUser): User & Record<string, unknown> {
  const storedUser = sessionUser.profile;
  const fullName = storedUser.fullname || storedUser.full_name || 'Cư Dân SKYLINE';
  const idNo = storedUser.id_card_no || storedUser.id_number || '';

  return {
    id: storedUser.id,
    username: storedUser.username || sessionUser.email,
    firstname: storedUser.firstname || '',
    lastname: storedUser.lastname || '',
    fullname: fullName,
    full_name: fullName,
    email: sessionUser.email || storedUser.email || '',
    phone: storedUser.phone || '',
    role: sessionUser.role,
    apartment_code: sessionUser.apartment_code || '',
    relationship: (storedUser.relationship || 'Tenant') as User['relationship'],
    avatar_url: storedUser.avatar_url,
    avatar: storedUser.avatar_url,
    ui_language: 'vi',
    id_number: idNo,
    id_card_no: idNo,
    id_card_number: idNo,
    id_date: formatToDateInput(storedUser.id_date || ''),
    id_place: storedUser.id_place || '',
    province: storedUser.province || 'Thành phố Hồ Chí Minh',
    gender: storedUser.gender ?? 1,
    dob: formatToDateInput(storedUser.dob || ''),
    pob: storedUser.pob || '',
    intro: storedUser.intro || '',
    license_plate: storedUser.license_plate || '',
    cccd_front_url: storedUser.cccd_front_url || '',
    cccd_back_url: storedUser.cccd_back_url || '',
  };
}
