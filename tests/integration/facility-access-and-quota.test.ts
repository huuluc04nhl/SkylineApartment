import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRequireAuth = vi.fn();
const db = {
  facilities: new Map<string, any>(),
  faceEnrollments: [] as any[],
  accessLogs: [] as any[],
  doorLogs: [] as any[],
};

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === 'facilities') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({ data: db.facilities.get(val) || null, error: null }),
            }),
          }),
        };
      }
      if (table === 'face_enrollments') {
        return {
          select: () => ({
            or: () => ({
              in: () => ({
                limit: async () => ({
                  data: db.faceEnrollments.filter((f) => f.status === 'APPROVED' || f.status === 'ACTIVE'),
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'facility_access_logs') {
        return {
          insert: async (row: any) => {
            db.accessLogs.unshift(row);
            return { error: null };
          },
          select: () => ({
            eq: (_c1: string, facId: string) => ({
              ilike: (_c2: string, apt: string) => ({
                eq: (_c3: string, status: string) => ({
                  gte: () => ({
                    order: async () => ({
                      data: db.accessLogs.filter(
                        (l) => l.facility_id === facId && l.apartment_code === apt && l.status === status
                      ),
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'smart_door_access_logs') {
        return {
          insert: async (row: any) => {
            db.doorLogs.unshift(row);
            return { error: null };
          },
        };
      }
      return {};
    },
  },
}));

import { POST as facilityAccessPost } from '@/app/api/facilities/access/route';
import { signResidentCardToken } from '@/lib/server/cardToken';

describe('Real Facility Gate Access & Monthly Quota Enforcement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.RESIDENT_CARD_SECRET = 'test-resident-card-secret-32-chars!!';
    db.facilities.clear();
    db.faceEnrollments = [];
    db.accessLogs = [];
    db.doorLogs = [];

    db.facilities.set('fac-gym', {
      id: 'fac-gym',
      name: 'Phòng Gym Technogym',
      operating_hours: 'Mở cửa 24/7',
      max_quota_per_month: 2,
    });

    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: {
        authUserId: '11111111-1111-4111-8111-111111111111',
        role: 'OWNER',
        apartment_code: 'CH-06',
        email: 'owner.ch06@skyline.vn',
        profile: { id: 'user-owner-1', full_name: 'Chủ Hộ CH-06', phone: '0364967082' },
      },
    });
  });

  it('denies FACE_ID gate entry with 403 and writes DENIED log when user has no approved FaceID', async () => {
    const res = await facilityAccessPost(
      new Request('http://localhost/api/facilities/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facilityId: 'fac-gym', method: 'FACE_ID' }),
      })
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.status).toBe('FACE_NOT_ENROLLED');
    expect(db.accessLogs.length).toBe(1);
    expect(db.accessLogs[0].status).toBe('DENIED');
  });

  it('verifies signed NFC card token, persists SUCCESS log, blocks 10s spam tap, and enforces monthly quota', async () => {
    const { token } = signResidentCardToken({
      userId: '11111111-1111-4111-8111-111111111111',
      apartmentCode: 'CH-06',
      role: 'OWNER',
    });

    const first = await facilityAccessPost(
      new Request('http://localhost/api/facilities/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facilityId: 'fac-gym', method: 'NFC_CARD', cardToken: token }),
      })
    );
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.facilityQuota).toEqual({ used: 1, remaining: 1, max: 2 });

    // Rapid second tap within 10s -> 429 COOLDOWN
    const rapid = await facilityAccessPost(
      new Request('http://localhost/api/facilities/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facilityId: 'fac-gym', method: 'NFC_CARD', cardToken: token }),
      })
    );
    expect(rapid.status).toBe(429);

    // Simulate 2 prior successful check-ins from earlier in month -> quota exhausted (max=2)
    db.accessLogs[0].scanned_at = new Date(Date.now() - 60_000).toISOString();
    db.accessLogs.push({
      id: 'OLD-1',
      facility_id: 'fac-gym',
      apartment_code: 'CH-06',
      status: 'SUCCESS',
      scanned_at: new Date(Date.now() - 120_000).toISOString(),
    });

    const overQuota = await facilityAccessPost(
      new Request('http://localhost/api/facilities/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facilityId: 'fac-gym', method: 'NFC_CARD', cardToken: token }),
      })
    );
    expect(overQuota.status).toBe(409);
    const overJson = await overQuota.json();
    expect(overJson.status).toBe('QUOTA_EXCEEDED');
  });
});
