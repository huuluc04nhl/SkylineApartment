'use client';

import { useAuth } from '@/lib/authContext';
import type { User } from '@/lib/dataStore';

export interface ResidentApartmentState {
  aptCode: string;
  missing: boolean;
}

/**
 * Suy luận mã tòa nhà (BS-07, BS-08, BS-09, BS-10) trực tiếp từ mã căn hộ
 * VD: "BS09-CH12" / "BS-09-0902" -> "BS-09"; "CH-06" -> "BS-07"
 */
export function inferTowerFromAptCode(aptCode?: string | null): string {
  const clean = (aptCode || '').trim().toUpperCase();
  const match = clean.match(/BS[- ]?(0?7|0?8|0?9|10)\b|BS(0?7|0?8|0?9|10)/);
  const num = match?.[1] || match?.[2];
  if (num) {
    return `BS-${num.padStart(2, '0')}`;
  }
  return 'BS-07';
}

/**
 * Suy luận số tầng từ mã căn hộ (nếu có)
 * VD: "BS-08-0808" -> 8, "30-CH-06" -> 30, "CH-06" -> 30, "BS09-CH12" -> 12
 */
export function inferFloorFromAptCode(aptCode?: string | null): number | null {
  const clean = (aptCode || '').trim().toUpperCase();
  if (!clean) return null;
  if (/^CH-\d+$/i.test(clean)) return 30;
  const prefixFloor = clean.match(/^(\d{1,2})-CH-/);
  if (prefixFloor) return Number(prefixFloor[1]);
  const fourDigit = clean.match(/BS-?\d{2}-(\d{2})\d{2}$/);
  if (fourDigit) return Number(fourDigit[1]);
  const chNum = clean.match(/CH-?(\d{1,2})$/);
  if (chNum) return Number(chNum[1]);
  return null;
}

export function resolveResidentApartment(user?: Partial<User> | null): ResidentApartmentState {
  const raw = typeof user?.apartment_code === 'string' ? user.apartment_code.trim() : '';
  return {
    aptCode: raw,
    missing: raw.length === 0,
  };
}

export function useResidentApartment(user?: Partial<User> | null): ResidentApartmentState {
  const { currentUser } = useAuth();
  return resolveResidentApartment(user ?? currentUser);
}
