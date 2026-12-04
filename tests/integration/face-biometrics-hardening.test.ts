import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DESCRIPTOR_MODEL,
  distanceToDisplayPercent,
  euclideanDistance,
  validateDescriptor,
} from '@/lib/server/faceMatch';

const mockGetAuthenticatedUser = vi.fn();

const db = {
  profiles: new Map<string, any>(),
  enrollments: new Map<string, any>(),
  challenges: new Map<string, any>(),
  rateLimits: new Map<string, { count: number; resetAt: number }>(),
};

vi.mock('@/lib/server/auth', () => ({
  getAuthenticatedUser: () => mockGetAuthenticatedUser(),
}));

vi.mock('@/lib/server/userDb', () => ({
  findUserByIdentifierDb: vi.fn().mockResolvedValue(null),
  updateUserProfileDb: vi.fn().mockResolvedValue(null),
  updateApartmentMemberDb: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/server/ekycDb', () => ({
  submitEkycRequestDb: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => ({
    auth: {
      verifyOtp: vi.fn().mockResolvedValue({
        data: { user: { id: 'auth-user-ok' } },
        error: null,
      }),
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        generateLink: vi.fn(async ({ email }: { email: string }) => ({
          data: { properties: { hashed_token: `hash-${email}` } },
          error: null,
        })),
      },
    },
    rpc: vi.fn(async (fn: string, args: Record<string, any>) => {
      if (fn === 'check_rate_limit') {
        const key = String(args.p_key);
        const max = Number(args.p_max_attempts);
        const windowSec = Number(args.p_window_seconds);
        const consume = Boolean(args.p_consume ?? true);
        const now = Date.now();
        const cur = db.rateLimits.get(key);
        if (!cur || now > cur.resetAt) {
          if (consume) db.rateLimits.set(key, { count: 1, resetAt: now + windowSec * 1000 });
          return { data: true, error: null };
        }
        if (cur.count >= max) {
          return { data: false, error: null };
        }
        if (consume) cur.count += 1;
        return { data: true, error: null };
      }
      if (fn === 'reset_rate_limit') {
        db.rateLimits.delete(String(args.p_key));
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      if (table === 'face_challenges') {
        return {
          insert: async (row: any) => {
            db.challenges.set(row.jti, { ...row });
            return { error: null };
          },
          update: (patch: any) => ({
            eq: (_c: string, jti: string) => ({
              is: () => ({
                gt: (_ec: string, nowIso: string) => ({
                  select: () => ({
                    maybeSingle: async () => {
                      const existing = db.challenges.get(jti);
                      if (
                        existing &&
                        !existing.used_at &&
                        new Date(existing.expires_at).getTime() > new Date(nowIso).getTime()
                      ) {
                        Object.assign(existing, patch);
                        return { data: { jti }, error: null };
                      }
                      return { data: null, error: null };
                    },
                  }),
                }),
              }),
            }),
          }),
        };
      }

      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (col: string, val: string) => ({
              maybeSingle: async () => {
                const found = Array.from(db.profiles.values()).find(
                  (p) => String(p[col] || '').toLowerCase() === String(val).toLowerCase()
                );
                return { data: found || null, error: null };
              },
            }),
          }),
        };
      }

      if (table === 'face_enrollments') {
        return {
          select: () => ({
            eq: async (col: string, val: string) => ({
              data: Array.from(db.enrollments.values()).filter((r) => r[col] === val),
              error: null,
            }),
            or: (expr: string) => ({
              maybeSingle: async () => {
                const m = expr.match(/user_id\.eq\.([^,]+)/);
                const uid = m?.[1] || '';
                const found = Array.from(db.enrollments.values()).find(
                  (r) => r.user_id === uid || r.auth_user_id === uid
                );
                return { data: found || null, error: null };
              },
            }),
          }),
          upsert: async (row: any) => {
            db.enrollments.set(row.user_id, { ...row });
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    }),
  },
}));

/**
 * Tạo vector đơn vị 128 chiều có khoảng cách Euclidean chính xác `d` so với e_0 = [1, 0, ..., 0]
 * trên mặt phẳng (0, axisIdx).
 */
function makeUnitVectorAtDistance(d: number, axisIdx = 1): number[] {
  const vec = new Array<number>(128).fill(0);
  const theta = 2 * Math.asin(d / 2);
  vec[0] = Math.cos(theta);
  vec[axisIdx] = Math.sin(theta);
  return vec;
}

const USER_A_BASE = (() => {
  const v = new Array<number>(128).fill(0);
  v[0] = 1;
  return v;
})();

const USER_B_BASE = (() => {
  const v = new Array<number>(128).fill(0);
  v[10] = 1; // khoảng cách sqrt(2) ~ 1.414 so với USER_A_BASE
  return v;
})();

describe('FaceID Neural Biometrics, Liveness Challenge & 1:1 Account Binding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.profiles.clear();
    db.enrollments.clear();
    db.challenges.clear();
    db.rateLimits.clear();

    db.profiles.set('auth-a', {
      id: 'auth-a',
      email: 'owner.a@skyline.example.com',
      phone: '0900000101',
      full_name: 'Chủ Hộ A',
      role: 'OWNER',
      apartment_code: 'CH-06',
    });

    db.profiles.set('auth-b', {
      id: 'auth-b',
      email: 'owner.b@skyline.example.com',
      phone: '0900000102',
      full_name: 'Chủ Hộ B',
      role: 'OWNER',
      apartment_code: 'BS-07-0202',
    });

    db.profiles.set('auth-admin', {
      id: 'auth-admin',
      email: 'admin.demo@skyline.example.com',
      phone: '0900000001',
      full_name: 'Admin Skyline',
      role: 'ADMIN',
      apartment_code: null,
    });

    db.enrollments.set('auth-a', {
      user_id: 'auth-a',
      auth_user_id: 'auth-a',
      email: 'owner.a@skyline.example.com',
      full_name: 'Chủ Hộ A',
      apartment_code: 'CH-06',
      status: 'APPROVED',
      descriptor: USER_A_BASE,
      descriptor_model: DESCRIPTOR_MODEL,
      metadata: {
        descriptorsByAngle: {
          front: USER_A_BASE,
          left: makeUnitVectorAtDistance(0.1, 1),
          right: makeUnitVectorAtDistance(0.1, 2),
          smile: makeUnitVectorAtDistance(0.08, 3),
        },
      },
    });

    db.enrollments.set('auth-b', {
      user_id: 'auth-b',
      auth_user_id: 'auth-b',
      email: 'owner.b@skyline.example.com',
      full_name: 'Chủ Hộ B',
      apartment_code: 'BS-07-0202',
      status: 'APPROVED',
      descriptor: USER_B_BASE,
      descriptor_model: DESCRIPTOR_MODEL,
      metadata: {
        descriptorsByAngle: {
          front: USER_B_BASE,
          left: USER_B_BASE,
          right: USER_B_BASE,
          smile: USER_B_BASE,
        },
      },
    });
  });

  async function issueChallenge(ip = '10.10.0.1') {
    const { POST } = await import('@/app/api/user/face-challenge/route');
    const res = await POST(
      new Request('http://localhost/api/user/face-challenge', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': ip },
        body: JSON.stringify({ identifier: 'owner.a@skyline.example.com' }),
      })
    );
    expect(res.status).toBe(200);
    return (await res.json()) as { challengeToken: string; actions: string[] };
  }

  it('cùng người (d≈0.3) -> 200 và hiển thị đúng phần trăm clamp((1 - d/0.6)*100)', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { challengeToken } = await issueChallenge('10.20.0.1');

    const liveFront = makeUnitVectorAtDistance(0.3, 4);
    const liveTurn = makeUnitVectorAtDistance(0.32, 5);
    expect(euclideanDistance(liveFront, USER_A_BASE)).toBeCloseTo(0.3, 4);

    const res = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.1' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.user.email).toBe('owner.a@skyline.example.com');
    expect(json.matchScore).toBeCloseTo(distanceToDisplayPercent(json.minDistance), 2);
  });

  it('người khác (d≈0.9) -> 401', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { challengeToken } = await issueChallenge('10.20.0.2');

    const strangerFront = makeUnitVectorAtDistance(0.9, 4);
    const strangerTurn = makeUnitVectorAtDistance(0.92, 5);
    expect(euclideanDistance(strangerFront, USER_A_BASE)).toBeCloseTo(0.9, 4);

    const res = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.2' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: strangerFront, turn: strangerTurn },
        }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('vector của user B khi nhập identifier của user A -> 401 (chặn cross-user 1:N)', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { challengeToken } = await issueChallenge('10.20.0.3');

    const bTurn = [...USER_B_BASE];
    bTurn[10] = Math.cos(0.15);
    bTurn[11] = Math.sin(0.15);

    const res = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.3' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: USER_B_BASE, turn: bTurn },
        }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('vector toàn 0 / NaN / sai độ dài -> 400', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { challengeToken } = await issueChallenge('10.20.0.4');
    const validTurn = makeUnitVectorAtDistance(0.3, 5);

    expect(validateDescriptor(new Array(128).fill(0)).valid).toBe(false);
    expect(validateDescriptor([Number.NaN, ...new Array(127).fill(0.05)]).valid).toBe(false);
    expect(validateDescriptor([1, 0, 0]).valid).toBe(false);

    for (const badVec of [
      new Array(128).fill(0),
      [Number.NaN, ...new Array(127).fill(0.08)],
      new Array(64).fill(0.1),
    ]) {
      const res = await POST(
        new Request('http://localhost/api/user/face-login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.4' },
          body: JSON.stringify({
            identifier: 'owner.a@skyline.example.com',
            challengeToken,
            vectors: { front: badVec, turn: validTurn },
          }),
        })
      );
      expect(res.status).toBe(400);
    }
  });

  it('challenge dùng lại (replay) hoặc hết hạn -> 401', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { signFaceChallengeToken } = await import('@/lib/server/faceChallenge');

    const { challengeToken } = await issueChallenge('10.20.0.5');
    const liveFront = makeUnitVectorAtDistance(0.25, 4);
    const liveTurn = makeUnitVectorAtDistance(0.28, 5);

    // Lần 1 thành công -> 200
    const res1 = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.5' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );
    expect(res1.status).toBe(200);

    // Dùng lại cùng challengeToken -> 401
    const resReplay = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.5' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );
    expect(resReplay.status).toBe(401);

    // Token đã hết hạn -> 401
    const expired = signFaceChallengeToken({ ttlSeconds: -10 });
    db.challenges.set(expired.payload.jti, {
      jti: expired.payload.jti,
      issued_at: expired.issuedAt,
      expires_at: expired.expiresAt,
      used_at: null,
    });
    const resExpired = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.5' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken: expired.token,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );
    expect(resExpired.status).toBe(401);
  });

  it('tài khoản vai trò ADMIN -> 403', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const { challengeToken } = await issueChallenge('10.20.0.6');
    const liveFront = makeUnitVectorAtDistance(0.25, 4);
    const liveTurn = makeUnitVectorAtDistance(0.28, 5);

    const res = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.6' },
        body: JSON.stringify({
          identifier: 'admin.demo@skyline.example.com',
          challengeToken,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );
    expect(res.status).toBe(403);
    expect((await res.json()).message).toBe('Vai trò này phải đăng nhập bằng mật khẩu/OTP');
  });

  it('6 lần thử sai liên tiếp -> lần thứ 6 bị chặn 429', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    const wrongFront = makeUnitVectorAtDistance(0.95, 4);
    const wrongTurn = makeUnitVectorAtDistance(0.98, 5);

    for (let i = 1; i <= 5; i++) {
      const { challengeToken } = await issueChallenge('10.20.0.7');
      const r = await POST(
        new Request('http://localhost/api/user/face-login', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.7' },
          body: JSON.stringify({
            identifier: 'owner.a@skyline.example.com',
            challengeToken,
            vectors: { front: wrongFront, turn: wrongTurn },
          }),
        })
      );
      expect(r.status).toBe(401);
    }

    const { challengeToken: ch6 } = await issueChallenge('10.20.0.7');
    const r6 = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.7' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken: ch6,
          vectors: { front: wrongFront, turn: wrongTurn },
        }),
      })
    );
    expect(r6.status).toBe(429);
  });

  it('hồ sơ thiếu descriptor_model chuẩn -> không đăng nhập được (401)', async () => {
    const { POST } = await import('@/app/api/user/face-login/route');
    db.enrollments.set('auth-a', {
      ...db.enrollments.get('auth-a'),
      descriptor_model: null, // Hồ sơ cũ chưa có descriptor_model
    });

    const { challengeToken } = await issueChallenge('10.20.0.8');
    const liveFront = makeUnitVectorAtDistance(0.2, 4);
    const liveTurn = makeUnitVectorAtDistance(0.25, 5);

    const res = await POST(
      new Request('http://localhost/api/user/face-login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': '10.20.0.8' },
        body: JSON.stringify({
          identifier: 'owner.a@skyline.example.com',
          challengeToken,
          vectors: { front: liveFront, turn: liveTurn },
        }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('face-enroll: bắt buộc 4 vector hợp lệ, livenessVerified theo challenge, và GET không trả descriptor', async () => {
    const { GET, POST } = await import('@/app/api/user/face-enroll/route');
    mockGetAuthenticatedUser.mockResolvedValue({
      authUserId: 'auth-a',
      email: 'owner.a@skyline.example.com',
      role: 'OWNER',
      apartment_code: 'CH-06',
      profile: { id: 'auth-a', fullname: 'Chủ Hộ A', phone: '0900000101', role: 'OWNER', apartment_code: 'CH-06' },
    });

    // 1. Thiếu vector -> 400
    const resBad = await POST(
      new Request('http://localhost/api/user/face-enroll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ apartmentCode: 'CH-06', samples: {} }),
      })
    );
    expect(resBad.status).toBe(400);

    // 2. Có đủ 4 vector hợp lệ + challengeToken hợp lệ -> livenessVerified = true, lưu descriptor_model
    const { challengeToken } = await issueChallenge('10.20.0.9');
    const resOk = await POST(
      new Request('http://localhost/api/user/face-enroll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          apartmentCode: 'CH-06',
          challengeToken,
          descriptorsByAngle: {
            front: USER_A_BASE,
            left: makeUnitVectorAtDistance(0.12, 1),
            right: makeUnitVectorAtDistance(0.12, 2),
            smile: makeUnitVectorAtDistance(0.09, 3),
          },
        }),
      })
    );
    expect(resOk.status).toBe(200);
    const jsonOk = await resOk.json();
    expect(jsonOk.profile.livenessVerified).toBe(true);
    expect(db.enrollments.get('auth-a')?.descriptor_model).toBe(DESCRIPTOR_MODEL);

    // 3. GET không bao giờ trả descriptor hay descriptorsByAngle
    const resGet = await GET(new Request('http://localhost/api/user/face-enroll?userId=auth-a'));
    expect(resGet.status).toBe(200);
    const jsonGet = await resGet.json();
    expect(jsonGet.profile.descriptor).toBeUndefined();
    expect(jsonGet.profile.metadata?.descriptorsByAngle).toBeUndefined();
  });
});
