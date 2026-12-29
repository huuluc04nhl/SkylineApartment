import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

const mockRequireAuth = vi.fn();
const mockGenerateText = vi.fn();

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/server/billingDb', () => ({
  listBillsWithDetailsDb: vi.fn().mockResolvedValue([
    {
      id: 'BILL-1',
      apartment_code: 'CH-06',
      owner_name: 'Trần Hữu Lực',
      billing_month: 'Tháng 12/2026',
      total_amount: 2500000,
      status: 'Paid',
      due_date: '2026-12-30',
      has_ai_anomaly: false,
      details: [],
    },
    {
      id: 'BILL-2',
      apartment_code: 'BS08-CH08',
      owner_name: 'Nguyễn Văn Cường',
      billing_month: 'Tháng 12/2026',
      total_amount: 3200000,
      status: 'Unpaid',
      due_date: '2026-12-10',
      has_ai_anomaly: true,
      details: [],
    },
  ]),
}));

vi.mock('@/lib/server/ticketDb', () => ({
  listTicketsDb: vi.fn().mockResolvedValue([
    {
      id: 'TK-1',
      status: 'Open',
      ai_category: 'Điều hòa',
      ai_priority: 2,
      assigned_technician_id: null,
      assigned_technician: null,
    },
  ]),
  listTechniciansDb: vi.fn().mockResolvedValue([
    { id: 'KTV-01', name: 'Nguyễn Minh Quân', specialty: 'Điện - Nước', status: 'AVAILABLE' },
  ]),
}));

vi.mock('@/lib/server/apartmentDb', () => ({
  listApartmentsDb: vi.fn().mockResolvedValue([
    { apt_code: 'CH-06', status: 'OCCUPIED' },
    { apt_code: 'CH-07', status: 'VACANT' },
  ]),
}));

vi.mock('@/lib/server/visitorDb', () => ({
  listVisitorPassesDb: vi.fn().mockResolvedValue([
    {
      id: 'SKY-PASS-1',
      status: 'CHECKED_IN',
      validUntil: new Date(Date.now() - 3600_000).toISOString(),
      idVerified: true,
    },
  ]),
}));

vi.mock('@/lib/server/ekycDb', () => ({
  listEkycSubmissionsDb: vi.fn().mockResolvedValue([{ id: 'EKYC-1', status: 'PENDING' }]),
}));

vi.mock('@/lib/server/parkingDb', () => ({
  listParkingSlotsDb: vi.fn().mockResolvedValue([
    { id: 'P-1', status: 'OCCUPIED' },
    { id: 'P-2', status: 'AVAILABLE' },
  ]),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({
        limit: async () => ({
          data: [{ id: 'DEV-1', name: 'Thang máy T1', location: 'BS-07', status: 'WARNING' }],
          error: null,
        }),
      }),
    }),
  },
}));

vi.mock('@/lib/server/ai/gemini', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
}));

import { GET, POST } from '@/app/api/ai/admin-analytics/route';

describe('Admin-only AI Operations Analytics API (/api/ai/admin-analytics)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks non-admin users (403) on GET and POST', async () => {
    mockRequireAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 }),
    });

    const getRes = await GET();
    expect(getRes.status).toBe(403);

    const postRes = await POST(
      new Request('http://localhost/api/ai/admin-analytics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: 'Tình hình vận hành hôm nay?' }),
      })
    );
    expect(postRes.status).toBe(403);
  });

  it('returns live building operations snapshot on GET and Gemini analysis + structured table on POST for ADMIN', async () => {
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: { authUserId: 'admin-1', role: 'ADMIN', profile: { full_name: 'Ban Quản Lý Skyline' } },
    });
    mockGenerateText.mockResolvedValueOnce({
      ok: true,
      text: 'Tòa BS-08 đang có 1 hóa đơn chưa thanh toán (3.200.000 đ). BQL nên ưu tiên nhắc phí và kiểm tra 1 khách quá giờ.',
    });

    const getRes = await GET();
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.success).toBe(true);
    expect(getJson.snapshot.finance.totalOutstanding).toBe(3200000);
    expect(getJson.snapshot.maintenance.openCount).toBe(1);
    expect(getJson.snapshot.occupancyAndSecurity.visitorsOverstayCount).toBe(1);
    expect(getJson.snapshot.occupancyAndSecurity.pendingEkycCount).toBe(1);
    expect(getJson.snapshot.infrastructure.devicesWarningOrError).toBe(1);

    const postRes = await POST(
      new Request('http://localhost/api/ai/admin-analytics', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: 'Top căn hộ nợ quá hạn cần ưu tiên nhắc phí?', lang: 'vi' }),
      })
    );
    expect(postRes.status).toBe(200);
    const postJson = await postRes.json();
    expect(postJson.success).toBe(true);
    expect(postJson.isFallback).toBe(false);
    expect(postJson.answer).toContain('3.200.000');
    expect(postJson.table?.rows).toHaveLength(1);
    expect(postJson.table.rows[0][0]).toBe('BS08-CH08');
  });
});
