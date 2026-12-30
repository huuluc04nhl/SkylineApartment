import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';
import {
  analyzeVisitorSecurityAnomalies,
  buildSkylineOverstayMessage,
} from '@/lib/server/visitorAnomalyEngine';
import type { GeneratedVisitorPass, GateAuditLog } from '@/lib/visitorStore';

const mockRequireAuth = vi.fn();
const mockGenerateText = vi.fn();
const mockListVisitorPassesDb = vi.fn();
const mockListGateLogsDb = vi.fn();
const mockFindVisitorPass = vi.fn();
const mockInsertLog = vi.fn().mockResolvedValue({ error: null });
const mockRecentLogs = vi.fn().mockResolvedValue({ data: [], error: null });

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/server/visitorDb', () => ({
  listVisitorPassesDb: (...args: unknown[]) => mockListVisitorPassesDb(...args),
  listGateLogsDb: (...args: unknown[]) => mockListGateLogsDb(...args),
  findVisitorPassByIdOrPinDb: (...args: unknown[]) => mockFindVisitorPass(...args),
}));

vi.mock('@/lib/server/ai/gemini', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: () => ({
      insert: (...args: unknown[]) => mockInsertLog(...args),
      select: () => ({
        eq: () => ({
          eq: () => ({
            gte: () => ({
              limit: () => mockRecentLogs(),
            }),
          }),
        }),
      }),
    }),
  },
}));

import { POST as runAiSecurityScan } from '@/app/api/visitor/ai-security/route';
import { POST as runOverstayReminder } from '@/app/api/visitor/overstay-reminder/route';

function makePass(overrides: Partial<GeneratedVisitorPass>): GeneratedVisitorPass {
  const now = Date.now();
  return {
    id: 'SKY-PASS-TEST0001',
    apartmentCode: 'CH-06',
    hostName: 'Trần Hữu Lực',
    hostPhone: '0901234567',
    visitorName: 'Nguyễn Văn A',
    phoneNumber: '0987654321',
    visitorIdCard: '079095001122',
    idVerified: true,
    entryType: 'SINGLE',
    purposeLabel: 'Khách Thăm Căn Hộ',
    validHours: 4,
    createdAt: new Date(now - 2 * 3600_000).toISOString(),
    validUntil: new Date(now + 2 * 3600_000).toISOString(),
    qrData: 'https://example.com/visitor-pass?id=SKY-PASS-TEST0001',
    pinCode: '123456',
    status: 'ACTIVE',
    ...overrides,
  };
}

describe('Visitor AI Security Anomaly Engine & Standardized Overstay Auto-Reminder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecentLogs.mockResolvedValue({ data: [], error: null });
  });

  it('detects overstay, unverified check-in, cross-unit visitor, high unit traffic, and late-night entry', () => {
    const now = Date.parse('2026-12-30T10:00:00+07:00');
    const passes: GeneratedVisitorPass[] = [
      makePass({
        id: 'SKY-PASS-OVS1',
        apartmentCode: 'CH-06',
        visitorName: 'Lê Văn Quá Giờ',
        visitorIdCard: '079095009999',
        idVerified: false,
        status: 'CHECKED_IN',
        createdAt: new Date(now - 10 * 3600_000).toISOString(),
        checkedInAt: '2026-12-29T23:30:00+07:00',
        validUntil: new Date(now - 150 * 60_000).toISOString(),
      }),
      makePass({
        id: 'SKY-PASS-CROSS1',
        apartmentCode: 'BS08-CH08',
        visitorName: 'Phạm Tiếp Thị',
        visitorIdCard: '079095008888',
        createdAt: new Date(now - 5 * 3600_000).toISOString(),
      }),
      makePass({
        id: 'SKY-PASS-CROSS2',
        apartmentCode: 'BS09-CH02',
        visitorName: 'Phạm Tiếp Thị',
        visitorIdCard: '079095008888',
        createdAt: new Date(now - 3 * 3600_000).toISOString(),
      }),
      makePass({
        id: 'SKY-PASS-T2',
        apartmentCode: 'CH-06',
        visitorName: 'Khách 2',
        visitorIdCard: '079095001111',
        createdAt: new Date(now - 4 * 3600_000).toISOString(),
      }),
      makePass({
        id: 'SKY-PASS-T3',
        apartmentCode: 'CH-06',
        visitorName: 'Khách 3',
        visitorIdCard: '079095002222',
        createdAt: new Date(now - 1 * 3600_000).toISOString(),
      }),
    ];
    const logs: GateAuditLog[] = [];

    const result = analyzeVisitorSecurityAnomalies(passes, logs, { nowMs: now, lang: 'vi' });
    const types = new Set(result.anomalies.map((a) => a.type));

    expect(result.riskLevel).toBe('HIGH');
    expect(result.stats.overstayCount).toBe(1);
    expect(types.has('OVERSTAY_GUEST')).toBe(true);
    expect(types.has('UNVERIFIED_CHECKIN')).toBe(true);
    expect(types.has('LATE_NIGHT_CHECKIN')).toBe(true);
    expect(types.has('CROSS_UNIT_VISITOR')).toBe(true);
    expect(types.has('HIGH_UNIT_TRAFFIC')).toBe(true);
  });

  it('POST /api/visitor/ai-security enforces ADMIN/RECEPTIONIST role and returns briefing + logs scan', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 }),
    });
    const deniedRes = await runAiSecurityScan(
      new Request('http://localhost/api/visitor/ai-security', { method: 'POST', body: '{}' })
    );
    expect(deniedRes.status).toBe(403);

    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: { authUserId: 'admin-1', role: 'ADMIN', profile: { full_name: 'Ban Quản Lý Skyline' } },
    });
    const now = Date.now();
    mockListVisitorPassesDb.mockResolvedValueOnce([
      makePass({
        id: 'SKY-PASS-OVS2',
        apartmentCode: 'CH-06',
        status: 'CHECKED_IN',
        validUntil: new Date(now - 90 * 60_000).toISOString(),
      }),
    ]);
    mockListGateLogsDb.mockResolvedValueOnce([]);
    mockGenerateText.mockResolvedValueOnce({
      ok: true,
      text: '• Phát hiện 1 khách lưu trú quá giờ tại căn CH-06 (90 phút).',
    });

    const okRes = await runAiSecurityScan(
      new Request('http://localhost/api/visitor/ai-security', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang: 'vi' }),
      })
    );
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.success).toBe(true);
    expect(json.aiUsed).toBe(true);
    expect(json.anomalies.length).toBeGreaterThanOrEqual(1);
    expect(mockInsertLog).toHaveBeenCalledTimes(1);
  });

  it('POST /api/visitor/overstay-reminder auto-sends standardized Skyline message immediately without LLM timeout, enforces 30m cooldown and batch auto_send_all', async () => {
    const now = Date.now();
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: { authUserId: 'rec-1', role: 'RECEPTIONIST', profile: { full_name: 'Lễ Tân Sảnh BS-07' } },
    });

    // Standardized voice check across 3 tiers
    const gentle = buildSkylineOverstayMessage(makePass({}), 25, 'vi');
    const standard = buildSkylineOverstayMessage(makePass({}), 95, 'vi');
    const urgent = buildSkylineOverstayMessage(makePass({}), 210, 'vi');
    expect(gentle.toneLevel).toBe('GENTLE');
    expect(standard.toneLevel).toBe('STANDARD');
    expect(urgent.toneLevel).toBe('URGENT');
    expect(standard.body).toContain('1900 8899');
    expect(urgent.body).toContain('Skyline Smart Residence');

    // 1. Rejects non-checked-in pass (409)
    mockFindVisitorPass.mockResolvedValueOnce(makePass({ id: 'SKY-PASS-DONE', status: 'COMPLETED' }));
    const conflictRes = await runOverstayReminder(
      new Request('http://localhost/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'auto_send', passId: 'SKY-PASS-DONE' }),
      })
    );
    expect(conflictRes.status).toBe(409);

    // 2. Instant auto_send for single overstay pass (zero external AI call)
    const overstayPass = makePass({
      id: 'SKY-PASS-OVS3',
      apartmentCode: 'CH-06',
      status: 'CHECKED_IN',
      checkedInAt: new Date(now - 5 * 3600_000).toISOString(),
      validUntil: new Date(now - 95 * 60_000).toISOString(),
    });
    mockFindVisitorPass.mockResolvedValueOnce(overstayPass);
    const sendRes = await runOverstayReminder(
      new Request('http://localhost/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'auto_send', passId: 'SKY-PASS-OVS3', lang: 'vi' }),
      })
    );
    expect(sendRes.status).toBe(200);
    const sendJson = await sendRes.json();
    expect(sendJson.success).toBe(true);
    expect(sendJson.alreadyReminded).toBe(false);
    expect(sendJson.data.toneLevel).toBe('STANDARD');
    expect(sendJson.data.body).toContain('1900 8899');
    expect(mockInsertLog).toHaveBeenCalledTimes(2); // ai_action_logs + visitor_gate_logs

    // 3. Respects 30-min cooldown on duplicate auto_send
    mockFindVisitorPass.mockResolvedValueOnce(overstayPass);
    mockRecentLogs.mockResolvedValueOnce({ data: [{ id: 'log-recent' }], error: null });
    const dupRes = await runOverstayReminder(
      new Request('http://localhost/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'auto_send', passId: 'SKY-PASS-OVS3', lang: 'vi' }),
      })
    );
    const dupJson = await dupRes.json();
    expect(dupRes.status).toBe(200);
    expect(dupJson.alreadyReminded).toBe(true);

    // 4. Batch auto_send_all sends to unreminded overstay passes only
    mockListVisitorPassesDb.mockResolvedValueOnce([
      overstayPass,
      makePass({ id: 'SKY-PASS-ACTIVE', status: 'ACTIVE' }),
    ]);
    const batchRes = await runOverstayReminder(
      new Request('http://localhost/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'auto_send_all', lang: 'vi' }),
      })
    );
    const batchJson = await batchRes.json();
    expect(batchRes.status).toBe(200);
    expect(batchJson.sentCount).toBe(1);
    expect(batchJson.totalOverstay).toBe(1);
  });
});
