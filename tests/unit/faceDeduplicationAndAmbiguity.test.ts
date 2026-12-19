import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DESCRIPTOR_MODEL,
  cosineSimilarity,
  euclideanDistance,
  findDuplicateFaceEnrollment,
  matchEnrollment,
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

  it('rejects unenrolled stranger on real-scale ~0.60-norm face-api vectors (prevents false-accept into previous owner)', async () => {
    // Simulate real @vladmandic/face-api descriptors (L2 norm ≈ 0.60)
    const scale = 0.6;
    const ownerFront = makeNormalizedVector(3.14).map((v) => v * scale);
    // Construct a stranger vector at cosine similarity = 0.72 with norm = 0.60
    // Raw Euclidean distance = 0.60 * sqrt(2 - 1.44) = 0.449 (used to slip under old 0.50 threshold!)
    const uOwner = makeNormalizedVector(3.14);
    const rawOrth = makeNormalizedVector(7.77);
    const dot = rawOrth.reduce((s, v, i) => s + v * uOwner[i], 0);
    const orth = rawOrth.map((v, i) => v - dot * uOwner[i]);
    const orthNorm = Math.sqrt(orth.reduce((s, v) => s + v * v, 0));
    const uOrth = orth.map((v) => v / orthNorm);

    const cosTarget = 0.72;
    const sinTarget = Math.sqrt(1 - cosTarget * cosTarget);
    const strangerFront = uOwner.map((v, i) => (cosTarget * v + sinTarget * uOrth[i]) * scale);
    const strangerTurn = uOwner.map((v, i) => (0.60 * v + Math.sqrt(1 - 0.36) * uOrth[i]) * scale);

    expect(euclideanDistance(ownerFront, strangerFront)).toBeLessThan(0.5);
    expect(cosineSimilarity(ownerFront, strangerFront)).toBeCloseTo(0.72, 2);

    mockEnrollmentsList.mockResolvedValueOnce({
      data: [
        {
          user_id: 'user-owner-1',
          auth_user_id: 'auth-owner-1',
          phone: '0900000007',
          email: 'owner.ch06@skyline.example.com',
          status: 'APPROVED',
          descriptor: ownerFront,
          descriptor_model: DESCRIPTOR_MODEL,
          metadata: { descriptorsByAngle: { front: ownerFront } },
        },
      ],
      error: null,
    });

    const res = await faceLoginPost(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          challengeToken: 'valid-token-stranger',
          vectors: { front: strangerFront, turn: strangerTurn },
        }),
      })
    );

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.success).toBe(false);

    // Real owner with high cosine (~0.94) still passes 1:N cleanly
    const ownerLiveFront = uOwner.map((v, i) => (0.94 * v + Math.sqrt(1 - 0.94 * 0.94) * uOrth[i]) * scale);
    const ownerLiveTurn = uOwner.map((v, i) => (0.90 * v + Math.sqrt(1 - 0.90 * 0.90) * uOrth[i]) * scale);
    const ownerMatch = matchEnrollment(
      [ownerLiveFront, ownerLiveTurn],
      { descriptor: ownerFront, descriptorsByAngle: { front: ownerFront } },
      { mode: '1N' }
    );
    expect(ownerMatch.passed).toBe(true);
  });
});
