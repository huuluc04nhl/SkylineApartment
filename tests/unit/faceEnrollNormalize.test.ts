import { describe, it, expect } from 'vitest';
import { normalizeEnrolledFaceProfile } from '@/lib/faceEnrollStore';

describe('normalizeEnrolledFaceProfile', () => {
  it('maps snake_case DB row (enrolled_at + APPROVED) to camelCase ACTIVE without Invalid Date', () => {
    const profile = normalizeEnrolledFaceProfile({
      user_id: 'user-owner-1',
      full_name: 'Chủ Hộ CH-06',
      phone: '0364967082',
      apartment_code: 'CH-06',
      face_score: 99.4,
      samples: { front: '/f.jpg', left: '/l.jpg', right: '/r.jpg', smile: '/s.jpg' },
      enrolled_at: '2026-12-19T18:04:09.884+00:00',
      status: 'APPROVED',
    });

    expect(profile).not.toBeNull();
    expect(profile!.userId).toBe('user-owner-1');
    expect(profile!.status).toBe('ACTIVE');
    expect(profile!.enrolledAt).toBe('2026-12-19T18:04:09.884+00:00');
    expect(Number.isNaN(new Date(profile!.enrolledAt).getTime())).toBe(false);
  });

  it('maps REVOKED / REJECTED statuses explicitly instead of falling back to ACTIVE', () => {
    const revoked = normalizeEnrolledFaceProfile({
      user_id: 'user-tenant-1',
      status: 'REVOKED',
      enrolled_at: '2026-12-19T17:30:18.471+00:00',
    });
    expect(revoked?.status).toBe('REVOKED');

    const rejected = normalizeEnrolledFaceProfile({
      user_id: 'user-member-2',
      status: 'REJECTED',
    });
    expect(rejected?.status).toBe('REVOKED');
    expect(rejected?.enrolledAt).toBe('');
  });
});
