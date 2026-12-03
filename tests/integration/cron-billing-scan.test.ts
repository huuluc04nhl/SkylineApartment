import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockListBillsWithDetailsDb = vi.fn();
const mockGetBillWithDetailsByIdDb = vi.fn();
const mockRequireAuth = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/server/billingDb', () => ({
  listBillsWithDetailsDb: (...args: unknown[]) => mockListBillsWithDetailsDb(...args),
  getBillWithDetailsByIdDb: (...args: unknown[]) => mockGetBillWithDetailsByIdDb(...args),
}));

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

const ANOMALOUS_BILLS = [
  {
    id: 'BILL-01',
    apartment_code: 'CH-06',
    owner_name: 'Nguyễn Văn Bí Mật',
    billing_month: '2026-11',
    electric_old: 100,
    electric_new: 90, // METER_DECREASE -> HIGH
    electric_amount: 0,
    water_old: 10,
    water_new: 15,
    water_amount: 88500,
    management_fee: 1000000,
    parking_fee: 0,
    internet_fee: 0,
    total_amount: 1088500,
    due_date: '2026-11-10',
    status: 'UNPAID',
  },
];

describe('Cron billing-scan & Debt-reminder AI draft', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;
  let recentAlerts: Array<Record<string, unknown>> = [];
  let insertedAlerts: Array<Record<string, unknown>> = [];
  let aiActionLogs: Array<Record<string, unknown>> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      CRON_SECRET: 'super-secret-cron-token',
      GEMINI_API_KEY: 'test-gemini-key',
    };
    recentAlerts = [];
    insertedAlerts = [];
    aiActionLogs = [];

    mockListBillsWithDetailsDb.mockResolvedValue(ANOMALOUS_BILLS);
    mockFrom.mockImplementation((table: string) => {
      if (table === 'security_alerts') {
        return {
          select: () => ({
            eq: () => ({
              gte: async () => ({ data: recentAlerts, error: null }),
            }),
          }),
          insert: async (payload: Record<string, unknown>) => {
            insertedAlerts.push(payload);
            recentAlerts.push(payload);
            return { error: null };
          },
        };
      }
      if (table === 'ai_action_logs') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            aiActionLogs.push(payload);
            return { error: null };
          },
        };
      }
      if (table === 'payment_transactions') {
        return {
          update: () => ({
            eq: () => ({
              lt: () => ({
                select: async () => ({ data: [{ id: 'tx-old-1' }, { id: 'tx-old-2' }], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('trả 503 khi thiếu CRON_SECRET và 401 khi sai CRON_SECRET', async () => {
    const { GET } = await import('@/app/api/cron/billing-scan/route');

    const resWrong = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer wrong-token' },
      })
    );
    expect(resWrong.status).toBe(401);

    delete process.env.CRON_SECRET;
    const resMissing = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer anything' },
      })
    );
    expect(resMissing.status).toBe(503);
  });

  it('tạo cảnh báo AI <= 300 ký tự và không trùng cảnh báo trong 7 ngày', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      explanation:
                        'Chỉ số điện kỳ 2026-11 của căn hộ CH-06 giảm từ 100 xuống 90 kWh. Ban Quản Lý cần kiểm tra lại đồng hồ.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const { GET } = await import('@/app/api/cron/billing-scan/route');

    const res1 = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    );
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.created_alerts).toBe(1);
    expect(json1.fallback_used).toBe(0);
    expect(insertedAlerts).toHaveLength(1);
    expect(String(insertedAlerts[0].snapshot_url).length).toBeLessThanOrEqual(300);

    // Đảm bảo không gửi tên chủ hộ (PII) sang Gemini
    const fetchBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    expect(JSON.stringify(fetchBody)).not.toContain('Nguyễn Văn Bí Mật');

    // Chạy lại lần 2 -> không tạo trùng cảnh báo
    const res2 = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    );
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.created_alerts).toBe(0);
    expect(json2.skipped_duplicates).toBe(1);
    expect(insertedAlerts).toHaveLength(1);
  });

  it('Gemini lỗi -> vẫn tạo cảnh báo bằng giải thích dạng mẫu', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Gemini down')) as unknown as typeof fetch;

    const { GET } = await import('@/app/api/cron/billing-scan/route');
    const res = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.created_alerts).toBe(1);
    expect(json.fallback_used).toBe(1);
    expect(insertedAlerts).toHaveLength(1);
    expect(String(insertedAlerts[0].title)).toMatch(/^\[(HIGH|MEDIUM)\] Kỳ 2026-11 \(BILL-01\):/);
    expect(aiActionLogs[0]).toMatchObject({ fallback: true, applied: true });
  });

  it('25 bất thường chưa có cảnh báo -> chỉ xử lý tối đa 10 (ưu tiên HIGH trước) và trả remaining=15', async () => {
    const bills25 = Array.from({ length: 25 }, (_, i) => ({
      id: `BILL-${String(i + 1).padStart(2, '0')}`,
      apartment_code: `CH-${String(i + 1).padStart(2, '0')}`,
      owner_name: `Cư dân ${i + 1}`,
      billing_month: '2026-11',
      electric_old: 100,
      electric_new: i < 5 ? 80 : 120,
      electric_amount: 0,
      water_old: 10,
      water_new: 15,
      water_amount: 88500,
      management_fee: 0, // triggers MISSING_MANDATORY_FEE (MEDIUM) for all 25
      parking_fee: 0,
      internet_fee: 0,
      total_amount: 88500,
      due_date: '2026-11-10',
      status: 'UNPAID',
    }));
    mockListBillsWithDetailsDb.mockResolvedValueOnce(bills25);

    global.fetch = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ explanation: 'Phát hiện thiếu phí quản lý vận hành.' }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const { GET } = await import('@/app/api/cron/billing-scan/route');
    const res = await GET(
      new Request('http://localhost/api/cron/billing-scan', {
        headers: { authorization: 'Bearer super-secret-cron-token' },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.created_alerts).toBe(10);
    expect(json.remaining).toBe(15);
    expect(json.expired_transactions).toBe(2);
    expect(insertedAlerts).toHaveLength(10);
  });

  it('debt-reminder: mặc định dùng mẫu cũ, ai_draft=true dùng generateJson và giữ human_review_required=true', async () => {
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: {
        role: 'ADMIN',
        profile: { id: 'adm-1', full_name: 'Admin' },
      },
    });
    mockGetBillWithDetailsByIdDb.mockResolvedValue({
      id: 'BILL-01',
      apartment_code: 'CH-06',
      owner_name: 'Cư dân Demo',
      billing_month: '2026-11',
      total_amount: 1500000,
      due_date: '2026-11-10',
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      subject: '[Skyline] Nhắc thanh toán phí dịch vụ kỳ 2026-11 - CH-06',
                      body: 'Kính gửi Quý Cư dân căn hộ CH-06, Ban Quản Lý xin nhắc thanh toán hóa đơn kỳ 2026-11 số tiền 1.500.000 đ.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const { POST } = await import('@/app/api/billing/debt-reminder/route');

    // 1. Mặc định không bật ai_draft -> không gọi Gemini
    const resDefault = await POST(
      new Request('http://localhost/api/billing/debt-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bill_id: 'BILL-01' }),
      })
    );
    expect(resDefault.status).toBe(200);
    const jsonDefault = await resDefault.json();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(jsonDefault.data.ai_draft_used).toBe(false);
    expect(jsonDefault.data.human_review_required).toBe(true);

    // 2. Bật ai_draft=true -> gọi Gemini soạn nháp, vẫn yêu cầu admin duyệt gửi
    const resAi = await POST(
      new Request('http://localhost/api/billing/debt-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bill_id: 'BILL-01', ai_draft: true, tone_override: 'LEVEL_2_STANDARD' }),
      })
    );
    expect(resAi.status).toBe(200);
    const jsonAi = await resAi.json();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(jsonAi.data.ai_draft_used).toBe(true);
    expect(jsonAi.data.human_review_required).toBe(true);
    expect(jsonAi.data.draft_subject).toContain('CH-06');
  });
});
