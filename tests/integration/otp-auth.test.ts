import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import { normalizePhone, toLocalVnPhone } from '@/lib/server/phone';
import { hashOtpCode } from '@/lib/server/otpCrypto';

interface OtpRow {
  id: string;
  phone_e164: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed_at: string | null;
  created_at: string;
}

const db = {
  profiles: new Map<string, any>(),
  loginOtps: new Map<string, OtpRow>(),
  rateLimits: new Map<string, { count: number; resetAt: number }>(),
};

const mockVerifyOtpSession = vi.fn();
const mockGenerateLink = vi.fn();

vi.mock('@/lib/server/userDb', () => ({
  findUserByIdentifierDb: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => ({
    auth: {
      verifyOtp: (...args: any[]) => mockVerifyOtpSession(...args),
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        generateLink: (...args: any[]) => mockGenerateLink(...args),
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
          if (consume) {
            db.rateLimits.set(key, { count: 1, resetAt: now + windowSec * 1000 });
          }
          return { data: true, error: null };
        }
        if (cur.count >= max) {
          return { data: false, error: null };
        }
        if (consume) {
          cur.count += 1;
        }
        return { data: true, error: null };
      }
      if (fn === 'reset_rate_limit') {
        db.rateLimits.delete(String(args.p_key));
        return { data: null, error: null };
      }
      return { data: null, error: null };
    }),
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async (col: string, values: string[]) => {
              const rows = Array.from(db.profiles.values()).filter((p) =>
                values.includes(String(p[col] ?? ''))
              );
              return { data: rows, error: null };
            },
          }),
        };
      }

      if (table === 'login_otps') {
        return {
          insert: (payload: Partial<OtpRow>) => ({
            select: () => ({
              single: async () => {
                const row: OtpRow = {
                  id: payload.id || crypto.randomUUID(),
                  phone_e164: String(payload.phone_e164),
                  code_hash: String(payload.code_hash),
                  expires_at: String(payload.expires_at),
                  attempts: Number(payload.attempts ?? 0),
                  consumed_at: payload.consumed_at ?? null,
                  created_at: payload.created_at || new Date().toISOString(),
                };
                db.loginOtps.set(row.id, row);
                return { data: { id: row.id }, error: null };
              },
            }),
          }),
          select: () => {
            const filters: Array<(r: OtpRow) => boolean> = [];
            const builder: any = {
              eq: (col: keyof OtpRow, val: any) => {
                filters.push((r) => r[col] === val);
                return builder;
              },
              is: (col: keyof OtpRow, val: any) => {
                filters.push((r) => (val === null ? r[col] === null : r[col] === val));
                return builder;
              },
              gt: (col: keyof OtpRow, iso: string) => {
                filters.push((r) => new Date(String(r[col])).getTime() > new Date(iso).getTime());
                return builder;
              },
              order: () => builder,
              limit: () => builder,
              maybeSingle: async () => {
                const matched = Array.from(db.loginOtps.values())
                  .filter((r) => filters.every((f) => f(r)))
                  .sort(
                    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                  );
                return { data: matched[0] ? { ...matched[0] } : null, error: null };
              },
            };
            return builder;
          },
          update: (patch: Partial<OtpRow>) => {
            const filters: Array<(r: OtpRow) => boolean> = [];
            const applyUpdate = () => {
              const updated: OtpRow[] = [];
              for (const row of Array.from(db.loginOtps.values())) {
                if (filters.every((f) => f(row))) {
                  Object.assign(row, patch);
                  updated.push(row);
                }
              }
              return updated;
            };

            const builder: any = {
              eq: (col: keyof OtpRow, val: any) => {
                filters.push((r) => r[col] === val);
                return builder;
              },
              is: (col: keyof OtpRow, val: any) => {
                filters.push((r) => (val === null ? r[col] === null : r[col] === val));
                return builder;
              },
              gt: (col: keyof OtpRow, iso: string) => {
                filters.push((r) => new Date(String(r[col])).getTime() > new Date(iso).getTime());
                return builder;
              },
              select: () => ({
                maybeSingle: async () => {
                  const updated = applyUpdate();
                  return {
                    data: updated[0] ? { id: updated[0].id } : null,
                    error: null,
                  };
                },
              }),
              then: (resolve: any, reject: any) => {
                try {
                  applyUpdate();
                  return Promise.resolve({ error: null }).then(resolve, reject);
                } catch (e) {
                  return Promise.reject(e).then(resolve, reject);
                }
              },
            };
            return builder;
          },
        };
      }

      throw new Error(`Unexpected table mock: ${table}`);
    }),
  },
}));

import { POST as sendOtpPost } from '@/app/api/auth/otp/send/route';
import { POST as verifyOtpPost } from '@/app/api/auth/otp/verify/route';

function makeJsonRequest(url: string, body: unknown, ip = '203.0.113.10'): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

describe('Server-managed Phone OTP Auth (/api/auth/otp/send & /api/auth/otp/verify)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    db.profiles.clear();
    db.loginOtps.clear();
    db.rateLimits.clear();
    vi.clearAllMocks();

    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      TRUSTED_PROXY_COUNT: '1',
      SMS_PROVIDER: 'console',
      OTP_SECRET: 'TEST_OTP_SECRET_KEY_AT_LEAST_32_CHARACTERS_LONG',
      OTP_DEV_ECHO: 'true',
    };

    mockGenerateLink.mockImplementation(async ({ email }: { email: string }) => ({
      data: { properties: { hashed_token: `magic-${email}` } },
      error: null,
    }));
    mockVerifyOtpSession.mockResolvedValue({
      data: { user: { id: 'auth-resident-1' } },
      error: null,
    });

    db.profiles.set('owner-1', {
      id: 'owner-1',
      email: 'owner.ch06@skyline.example.com',
      full_name: 'Nguyễn Hữu Lực',
      phone: '0364967082',
      role: 'OWNER',
      apartment_code: 'CH-06',
      relationship: 'Owner',
      avatar_url: null,
      legacy_user_id: 'U-CH06',
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
  });

  it('normalizes 0xxxxxxxxx and +84xxxxxxxxx to E.164', () => {
    expect(normalizePhone('0364967082')).toBe('+84364967082');
    expect(normalizePhone('+84364967082')).toBe('+84364967082');
    expect(toLocalVnPhone('+84364967082')).toBe('0364967082');
    expect(normalizePhone('12345')).toBeNull();
  });

  it('returns 200 with identical message for both existing and non-existent phones, and logs in on valid OTP', async () => {
    // 1. Số không tồn tại vẫn trả 200 và không tạo login_otps
    const unknownRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0987654321' })
    );
    const unknownJson = await unknownRes.json();
    expect(unknownRes.status).toBe(200);
    expect(unknownJson.message).toBe('Nếu số điện thoại hợp lệ, mã đã được gửi');
    expect(unknownJson.devCode).toBeUndefined();
    expect(db.loginOtps.size).toBe(0);

    // 2. Số cư dân hợp lệ trả 200 cùng thông điệp, lưu HMAC-SHA256
    const validRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '+84364967082' })
    );
    const validJson = await validRes.json();
    expect(validRes.status).toBe(200);
    expect(validJson.message).toBe('Nếu số điện thoại hợp lệ, mã đã được gửi');
    expect(validJson.devCode).toMatch(/^\d{6}$/);
    expect(db.loginOtps.size).toBe(1);

    const saved = Array.from(db.loginOtps.values())[0];
    expect(saved.phone_e164).toBe('+84364967082');
    expect(saved.code_hash).toBe(hashOtpCode('+84364967082', validJson.devCode));
    expect(saved.code_hash).not.toBe(validJson.devCode);

    // 3. Xác thực thành công cấp phiên Supabase (generateLink + verifyOtp)
    const verifyRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: validJson.devCode,
      })
    );
    const verifyJson = await verifyRes.json();
    expect(verifyRes.status).toBe(200);
    expect(verifyJson.success).toBe(true);
    expect(verifyJson.user.email).toBe('owner.ch06@skyline.example.com');
    expect(mockGenerateLink).toHaveBeenCalledWith({
      type: 'magiclink',
      email: 'owner.ch06@skyline.example.com',
    });
    expect(mockVerifyOtpSession).toHaveBeenCalledWith({
      token_hash: 'magic-owner.ch06@skyline.example.com',
      type: 'magiclink',
    });
  });

  it('locks out with 429 and invalidates OTP on the 6th wrong attempt', async () => {
    const sendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' })
    );
    const { devCode } = await sendRes.json();
    const wrongCode = devCode === '000000' ? '111111' : '000000';

    for (let i = 1; i <= 5; i++) {
      const res = await verifyOtpPost(
        makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
          phone: '0364967082',
          code: wrongCode,
        })
      );
      expect(res.status).toBe(401);
    }

    // Lần thử thứ 6: attempts >= 5 -> vô hiệu mã và trả 429
    const sixthRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: wrongCode,
      })
    );
    expect(sixthRes.status).toBe(429);

    const saved = Array.from(db.loginOtps.values())[0];
    expect(saved.consumed_at).not.toBeNull();

    // Sau khi đã bị vô hiệu hóa, nhập đúng mã thật cũng bị từ chối
    const afterLockRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: devCode,
      })
    );
    expect(afterLockRes.status).toBe(401);
  });

  it('rejects expired OTP codes with 401', async () => {
    const sendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' })
    );
    const { devCode } = await sendRes.json();

    const saved = Array.from(db.loginOtps.values())[0];
    saved.expires_at = new Date(Date.now() - 1000).toISOString();

    const verifyRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: devCode,
      })
    );
    expect(verifyRes.status).toBe(401);
  });

  it('rejects replayed (already used) OTP codes with 401', async () => {
    const sendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' })
    );
    const { devCode } = await sendRes.json();

    const firstVerify = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: devCode,
      })
    );
    expect(firstVerify.status).toBe(200);

    const replayVerify = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: devCode,
      })
    );
    expect(replayVerify.status).toBe(401);
  });

  it('blocks ADMIN profiles from receiving or verifying OTP', async () => {
    db.profiles.set('admin-1', {
      id: 'admin-1',
      email: 'admin@skyline.vn',
      full_name: 'Admin Skyline',
      phone: '0901888999',
      role: 'ADMIN',
      apartment_code: null,
    });

    const sendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0901888999' })
    );
    const sendJson = await sendRes.json();
    expect(sendRes.status).toBe(200);
    expect(sendJson.message).toBe('Nếu số điện thoại hợp lệ, mã đã được gửi');
    expect(sendJson.devCode).toBeUndefined();
    expect(db.loginOtps.size).toBe(0);

    // Kể cả khi có bản ghi OTP hợp lệ trong DB, verify vẫn chặn ADMIN
    const forgedCode = '654321';
    db.loginOtps.set('forged-admin-otp', {
      id: 'forged-admin-otp',
      phone_e164: '+84901888999',
      code_hash: hashOtpCode('+84901888999', forgedCode),
      expires_at: new Date(Date.now() + 300_000).toISOString(),
      attempts: 0,
      consumed_at: null,
      created_at: new Date().toISOString(),
    });

    const verifyRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0901888999',
        code: forgedCode,
      })
    );
    expect(verifyRes.status).toBe(401);
    expect(mockGenerateLink).not.toHaveBeenCalled();
  });

  it('rejects duplicate phone across multiple profiles and instructs contacting BQL', async () => {
    // Một profile lưu dạng 0xxxxxxxxx, một profile khác lưu dạng +84xxxxxxxxx cho cùng số
    db.profiles.set('dup-tenant', {
      id: 'dup-tenant',
      email: 'dup@skyline.example.com',
      full_name: 'Trùng Số',
      phone: '+84364967082',
      role: 'TENANT',
      apartment_code: 'CH-09',
    });

    const sendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' })
    );
    const sendJson = await sendRes.json();
    expect(sendRes.status).toBe(409);
    expect(sendJson.message).toContain('Ban Quản Lý');
  });

  it('enforces send rate limits: 60s/phone, 5/hour/phone, and 20/hour/IP', async () => {
    // 1. Gửi liên tiếp trong 60s cho cùng 1 SĐT -> lần 2 trả 429
    const r1 = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, '198.51.100.1')
    );
    expect(r1.status).toBe(200);

    const r2Cooldown = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, '198.51.100.1')
    );
    expect(r2Cooldown.status).toBe(429);

    // 2. Xóa khóa cooldown 60s để mô phỏng qua từng phút: tối đa 5 lần/giờ/số, lần thứ 6 -> 429
    for (let i = 2; i <= 5; i++) {
      db.rateLimits.delete('otp_send_60s:+84364967082');
      const res = await sendOtpPost(
        makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, `198.51.100.${i}`)
      );
      expect(res.status).toBe(200);
    }

    db.rateLimits.delete('otp_send_60s:+84364967082');
    const sixthInHour = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, '198.51.100.99')
    );
    expect(sixthInHour.status).toBe(429);

    // 3. Giới hạn 20 lần/giờ/IP với các số khác nhau -> lần 21 trả 429
    const sharedIp = '203.0.113.200';
    for (let i = 1; i <= 20; i++) {
      const phone = `09123456${String(i).padStart(2, '0')}`;
      const res = await sendOtpPost(
        makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone }, sharedIp)
      );
      expect(res.status).toBe(200);
    }
    const twentyFirstFromIp = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0912345699' }, sharedIp)
    );
    expect(twentyFirstFromIp.status).toBe(429);
  });

  it('handles eSMS provider (SandBox=1, CodeResult=100 vs error -> generic 502) and Twilio Verify', async () => {
    process.env.SMS_PROVIDER = 'esms';
    process.env.ESMS_API_KEY = 'esms-key-test';
    process.env.ESMS_SECRET_KEY = 'esms-secret-test';
    process.env.ESMS_BRANDNAME = 'Baotrixemay';
    process.env.ESMS_TEMPLATE = 'Ma OTP Skyline cua Quy khach la {CODE}. Hieu luc 5 phut.';
    process.env.ESMS_SANDBOX = '1';
    process.env.OTP_DEV_ECHO = 'true';

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ CodeResult: '100', SMSID: 'sms-1' }), { status: 200 })
    );
    global.fetch = fetchMock as any;

    const okEsmsRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '+84364967082' }, '192.0.2.10')
    );
    const okEsmsJson = await okEsmsRes.json();
    expect(okEsmsRes.status).toBe(200);
    expect(okEsmsJson.devCode).toBeUndefined(); // Không lộ devCode khi SMS_PROVIDER !== 'console'
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(fetchMock.mock.calls[0][0]);
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_get'
    );
    expect(calledUrl.searchParams.get('Phone')).toBe('0364967082');
    expect(calledUrl.searchParams.get('SmsType')).toBe('2');
    expect(calledUrl.searchParams.get('SandBox')).toBe('1');
    expect(calledUrl.searchParams.get('Brandname')).toBe('Baotrixemay');

    // Khi eSMS trả CodeResult !== '100' -> trả 502 chung, không lộ chi tiết lỗi nhà cung cấp
    db.rateLimits.delete('otp_send_60s:+84364967082');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ CodeResult: '101', ErrorMessage: 'Invalid ApiKey esms-key-test' }), {
        status: 200,
      })
    );
    const failEsmsRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, '192.0.2.11')
    );
    const failEsmsJson = await failEsmsRes.json();
    expect(failEsmsRes.status).toBe(502);
    expect(failEsmsJson.message).toBe('Không gửi được tin nhắn, vui lòng thử lại');
    expect(JSON.stringify(failEsmsJson)).not.toContain('101');
    expect(JSON.stringify(failEsmsJson)).not.toContain('esms-key-test');

    // Twilio Verify: không tự sinh mã, kiểm tra qua VerificationCheck
    db.rateLimits.clear();
    process.env.SMS_PROVIDER = 'twilio_verify';
    process.env.TWILIO_ACCOUNT_SID = 'AC_TEST';
    process.env.TWILIO_AUTH_TOKEN = 'AUTH_TEST';
    process.env.TWILIO_VERIFY_SERVICE_SID = 'VA_TEST';

    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'pending' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'approved', valid: true }), { status: 200 }));

    const twilioSendRes = await sendOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/send', { phone: '0364967082' }, '192.0.2.12')
    );
    expect(twilioSendRes.status).toBe(200);

    const twilioVerifyRes = await verifyOtpPost(
      makeJsonRequest('http://localhost:3000/api/auth/otp/verify', {
        phone: '0364967082',
        code: '999888',
      })
    );
    expect(twilioVerifyRes.status).toBe(200);
  });
});
