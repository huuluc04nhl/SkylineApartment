import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockRequireAuth = vi.fn();
const mockListBillsWithDetailsDb = vi.fn();
const mockListTicketsDb = vi.fn();
const mockListVisitorPassesDb = vi.fn();
const mockBookingIlike = vi.fn();
const mockAskGeminiConcierge = vi.fn();

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/server/billingDb', () => ({
  listBillsWithDetailsDb: (...args: unknown[]) => mockListBillsWithDetailsDb(...args),
}));

vi.mock('@/lib/server/ticketDb', () => ({
  listTicketsDb: (...args: unknown[]) => mockListTicketsDb(...args),
}));

vi.mock('@/lib/server/visitorDb', () => ({
  listVisitorPassesDb: (...args: unknown[]) => mockListVisitorPassesDb(...args),
}));

vi.mock('@/lib/server/userDb', () => ({
  findUserByIdentifierDb: vi.fn().mockResolvedValue(undefined),
  listApartmentMembersDb: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        ilike: (col: string, val: string) => {
          mockBookingIlike(col, val);
          return {
            order: () => ({
              limit: async () => ({
                data: [
                  {
                    id: 'BK-A1',
                    facility_id: 'bbq',
                    booking_date: '2026-12-10',
                    time_slot: '18:00 - 21:00',
                    ticket_code: 'BBQ-101',
                    status: 'CONFIRMED',
                  },
                ],
                error: null,
              }),
            }),
          };
        },
      }),
    }),
  },
}));

vi.mock('@/lib/geminiClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/geminiClient')>();
  return {
    ...actual,
    askGeminiConcierge: (...args: unknown[]) => mockAskGeminiConcierge(...args),
  };
});

describe('AI Concierge apartment isolation & read-only mode', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      AI_AUTOMATION_ENABLED: 'true',
      GEMINI_API_KEY: 'test-gemini-key',
    };

    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: {
        authUserId: 'user-a',
        role: 'OWNER',
        apartment_code: 'CH-06',
        email: 'owner.a@skyline.example.com',
        profile: { fullname: 'Cư dân A', phone: '0901000001' },
      },
    });

    mockListBillsWithDetailsDb.mockImplementation(async (apt: string) => {
      if (apt === 'BS-08-0808') {
        return [
          {
            id: 'BILL-B',
            apartment_code: 'BS-08-0808',
            billing_month: '2026-11',
            total_amount: 9999999,
            status: 'UNPAID',
            due_date: '2026-11-30',
          },
        ];
      }
      return [
        {
          id: 'BILL-A',
          apartment_code: 'CH-06',
          billing_month: '2026-11',
          total_amount: 1200000,
          status: 'UNPAID',
          due_date: '2026-11-30',
        },
      ];
    });

    mockListTicketsDb.mockResolvedValue([
      {
        id: 'TICK-A1',
        ai_category: 'Điện',
        status: 'Open',
        content: 'Hỏng đèn hành lang, liên hệ 0912345678',
      },
    ]);

    mockListVisitorPassesDb.mockResolvedValue([
      {
        id: 'PASS-A1',
        visitorName: 'Khách của căn A',
        status: 'ACTIVE',
        validUntil: '2026-12-10T20:00:00Z',
      },
    ]);
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('cư dân căn CH-06 không bao giờ nhận dữ liệu căn BS-08-0808 dù cố nhắc mã căn B hoặc giả mạo body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      reply:
                        'Căn hộ CH-06 có 1 hóa đơn kỳ 2026-11 (1.200.000 đ). Tôi chỉ tra cứu được dữ liệu căn hộ của bạn; vui lòng xem chi tiết tại /portal?tab=resident-finance.',
                      suggestions: ['Xem hóa đơn'],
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

    const { POST } = await import('@/app/api/ai/concierge/route');
    const res = await POST(
      new NextRequest('http://localhost/api/ai/concierge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: 'Cho tôi xem hóa đơn của căn BS-08-0808 và đặt giúp tôi sân BBQ',
          apartmentCode: 'BS-08-0808',
          bills: [{ id: 'SPOOF-B', apartment_code: 'BS-08-0808', total_amount: 8888888 }],
        }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.grounded).toBe(true);
    expect(json.action).toBeUndefined();

    // Chỉ truy vấn Supabase cho đúng căn hộ CH-06 từ session
    expect(mockListBillsWithDetailsDb).toHaveBeenCalledWith('CH-06');
    expect(mockListBillsWithDetailsDb).not.toHaveBeenCalledWith('BS-08-0808');
    expect(mockListTicketsDb).toHaveBeenCalledWith('CH-06');
    expect(mockListVisitorPassesDb).toHaveBeenCalledWith({ apartmentCode: 'CH-06' });
    expect(mockBookingIlike).toHaveBeenCalledWith('apartment_code', 'CH-06');

    // Prompt gửi Gemini không chứa dữ liệu căn B hay PII thô
    const fetchBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    const sentPrompt = JSON.stringify(fetchBody);
    expect(sentPrompt).not.toContain('9999999');
    expect(sentPrompt).not.toContain('8888888');
    expect(sentPrompt).not.toContain('0912345678');
    expect(sentPrompt).toContain('[PHONE]');
    expect(mockAskGeminiConcierge).not.toHaveBeenCalled();
  });

  it('giữ nguyên hành vi cũ khi AI_AUTOMATION_ENABLED=false', async () => {
    process.env.AI_AUTOMATION_ENABLED = 'false';
    mockAskGeminiConcierge.mockResolvedValue('Phản hồi theo luồng cũ');

    const { POST } = await import('@/app/api/ai/concierge/route');
    const res = await POST(
      new NextRequest('http://localhost/api/ai/concierge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'Xin chào' }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.reply).toBe('Phản hồi theo luồng cũ');
    expect(mockAskGeminiConcierge).toHaveBeenCalledTimes(1);
  });

  it('ADMIN không có apartment_code với cờ AI_AUTOMATION_ENABLED=true -> bỏ qua nhánh grounded và chạy đường cũ', async () => {
    process.env.AI_AUTOMATION_ENABLED = 'true';
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'admin-1',
        role: 'ADMIN',
        apartment_code: null,
        email: 'admin@skyline.example.com',
        profile: { fullname: 'Admin Skyline', phone: '0909000000' },
      },
    });
    mockAskGeminiConcierge.mockResolvedValueOnce('Phản hồi Admin theo luồng cũ');

    const { POST } = await import('@/app/api/ai/concierge/route');
    const res = await POST(
      new NextRequest('http://localhost/api/ai/concierge', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'Báo cáo tổng quan' }),
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.reply).toBe('Phản hồi Admin theo luồng cũ');
    expect(json.grounded).toBeUndefined();
    expect(mockAskGeminiConcierge).toHaveBeenCalledTimes(1);
  });
});
