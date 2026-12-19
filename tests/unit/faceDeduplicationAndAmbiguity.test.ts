import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DESCRIPTOR_MODEL,
  findDuplicateFaceEnrollment,
} from '@/lib/server/faceMatch';

function makeNormalizedVector(seed: number, perturb = 0): number[] {
  const vec = new Array<number>(128).fill(0);
  for (let i = 0; i < 128; i++) {
    vec[i] = Math.sin((i + 1) * seed) + (i % 2 === 0 ? perturb : -perturb);
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  return vec.map((v) => v / norm);
}

const { mockEnrollmentsList, mockCheckRateLimit, mockConsumeChallenge } = vi.hoisted(() => ({
  mockEnrollmentsList: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockConsumeChallenge: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table === 'face_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => mockEnrollmentsList(),
            }),
          }),
        };
      }
      return {};
    }),
  },
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: mockCheckRateLimit,
  resetRateLimit: vi.fn(),
  getClientIp: () => '10.30.0.1',
}));

vi.mock('@/lib/server/faceChallenge', () => ({
  consumeFaceChallengeDb: mockConsumeChallenge,
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(),
}));

vi.mock('@/lib/server/userDb', () => ({
  findUserByIdentifierDb: vi.fn(),
}));

import { POST as faceLoginPost } from '@/app/api/user/face-login/route';

describe('Biometric Deduplication & 1:N Ambiguity Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckRateLimit.mockResolvedValue(true);
    mockConsumeChallenge.mockResolvedValue({ ok: true });
  });

  it('blocks enrolling the same face under a DIFFERENT resident account, while allowing self re-enroll', () => {
    const ownerFront = makeNormalizedVector(1.23);
    const ownerSlightlyDifferent = makeNormalizedVector(1.23, 0.01);
    const strangerFront = makeNormalizedVector(9.87);

    const existingRows = [
      {
        user_id: 'user-owner-1',
        auth_user_id: 'auth-owner-1',
        phone: '0900000007',
        email: 'owner.ch06@skyline.example.com',
        descriptor: ownerFront,
        metadata: { descriptorsByAngle: { front: ownerFront } },
      },
    ];

    // Different account trying to register owner's face -> DUPLICATE!
    const dupRes = findDuplicateFaceEnrollment([ownerSlightlyDifferent], existingRows, {
      userId: 'user-tenant-1',
      authUserId: 'auth-tenant-1',
      phone: '0900000008',
      email: 'tenant.ch06@skyline.example.com',
    });
    expect(dupRes.duplicate).toBe(true);
    expect(dupRes.matchedRow?.user_id).toBe('user-owner-1');

    // Same owner re-enrolling their own face -> ALLOWED!
    const selfRes = findDuplicateFaceEnrollment([ownerSlightlyDifferent], existingRows, {
      userId: 'user-owner-1',
      authUserId: 'auth-owner-1',
      phone: '0900000007',
      email: 'owner.ch06@skyline.example.com',
    });
    expect(selfRes.duplicate).toBe(false);

    // Genuinely different resident enrolling their own face -> ALLOWED!
    const strangerRes = findDuplicateFaceEnrollment([strangerFront], existingRows, {
      userId: 'user-tenant-1',
      authUserId: 'auth-tenant-1',
      phone: '0900000008',
      email: 'tenant.ch06@skyline.example.com',
    });
    expect(strangerRes.duplicate).toBe(false);
  });

  it('returns 409 AMBIGUOUS_FACE_MATCH in 1:N login when >= 2 distinct accounts match too closely', async () => {
    const liveFront = makeNormalizedVector(2.5);
    const liveTurn = makeNormalizedVector(2.5, 0.04);

    mockEnrollmentsList.mockResolvedValueOnce({
      data: [
        {
          user_id: 'user-owner-1',
          auth_user_id: 'auth-owner-1',
          phone: '0900000007',
          email: 'owner.ch06@skyline.example.com',
          status: 'APPROVED',
          descriptor: makeNormalizedVector(2.5, 0.005),
          descriptor_model: DESCRIPTOR_MODEL,
          metadata: { descriptorsByAngle: { front: makeNormalizedVector(2.5, 0.005) } },
        },
        {
          user_id: 'user-tenant-1',
          auth_user_id: 'auth-tenant-1',
          phone: '0900000008',
          email: 'tenant.ch06@skyline.example.com',
          status: 'APPROVED',
          descriptor: makeNormalizedVector(2.5, 0.008),
          descriptor_model: DESCRIPTOR_MODEL,
          metadata: { descriptorsByAngle: { front: makeNormalizedVector(2.5, 0.008) } },
        },
      ],
      error: null,
    });

    const res = await faceLoginPost(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          challengeToken: 'valid-token-1',
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );

    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('AMBIGUOUS_FACE_MATCH');
    expect(json.requireIdentifier).toBe(true);
  });
});
