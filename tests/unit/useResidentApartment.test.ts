import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/authContext', () => ({
  useAuth: () => ({ currentUser: null }),
}));

import {
  resolveResidentApartment,
  inferTowerFromAptCode,
  inferFloorFromAptCode,
} from '@/lib/hooks/useResidentApartment';

describe('resolveResidentApartment (no CH-06 fallback)', () => {
  it('returns missing=true and empty aptCode when user has no apartment_code', () => {
    expect(resolveResidentApartment(null)).toEqual({ aptCode: '', missing: true });
    expect(resolveResidentApartment({ role: 'OWNER', apartment_code: '' })).toEqual({ aptCode: '', missing: true });
    expect(resolveResidentApartment({ role: 'TENANT', apartment_code: '   ' })).toEqual({ aptCode: '', missing: true });
    expect(resolveResidentApartment({ role: 'OWNER', apartment_code: undefined })).toEqual({ aptCode: '', missing: true });
  });

  it('returns trimmed aptCode and missing=false when user has an assigned apartment', () => {
    expect(resolveResidentApartment({ role: 'OWNER', apartment_code: ' BS08-CH08 ' })).toEqual({
      aptCode: 'BS08-CH08',
      missing: false,
    });
  });

  it('infers exact tower and floor dynamically from apartment codes (no hardcoded BS-07)', () => {
    expect(inferTowerFromAptCode('BS09-CH12')).toBe('BS-09');
    expect(inferTowerFromAptCode('BS08-CH07')).toBe('BS-08');
    expect(inferTowerFromAptCode('BS-10-1205')).toBe('BS-10');
    expect(inferTowerFromAptCode('CH-06')).toBe('BS-07');

    expect(inferFloorFromAptCode('BS09-CH12')).toBe(12);
    expect(inferFloorFromAptCode('BS-08-0808')).toBe(8);
    expect(inferFloorFromAptCode('CH-06')).toBe(30);
    expect(inferFloorFromAptCode('')).toBeNull();
  });
});
