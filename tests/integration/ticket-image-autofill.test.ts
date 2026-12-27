import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockRequireAuth = vi.fn();
const mockCheckRateLimit = vi.fn();
const mockGenerateText = vi.fn();

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
}));

vi.mock('@/lib/server/ai/gemini', () => ({
  GEMINI_MODELS: ['gemini-2.5-flash'],
  generateText: (...args: unknown[]) => mockGenerateText(...args),
  stripJsonFence: (s: string) => s.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim(),
}));

import { POST } from '@/app/api/ai/ticket-assistant/route';

describe('POST /api/ai/ticket-assistant (ANALYZE_IMAGE auto-pick)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: { authUserId: 'u-resident', role: 'OWNER', apartment_code: 'CH-06' },
    });
    mockCheckRateLimit.mockResolvedValue(true);
  });

  it('returns normalized auto-pick fields from Gemini Vision JSON for a kitchen faucet leak', async () => {
    mockGenerateText.mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        isValidIssueImage: true,
        presetId: 'leakage',
        category: 'Nước',
        area: 'Gian bếp',
        severity: 'HIGH',
        preferredTime: 'Càng sớm càng tốt (< 30 phút)',
        suggestedDescription: 'Vòi nước bồn rửa chén rò rỉ nước liên tục ở cổ vòi, cần KTV thay gioăng.',
        summary: 'Ảnh cho thấy vòi nước bồn rửa chén đang rò nước mạnh.',
        action: 'Khóa ngay van cấp nước dưới gầm bồn rửa.',
        confidence: 0.94,
      }),
    });

    const req = new NextRequest('http://localhost/api/ai/ticket-assistant', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'ANALYZE_IMAGE',
        imageBase64: 'data:image/jpeg;base64,AAAA',
        aptCode: 'CH-06',
        lang: 'vi',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.source).toBe('GEMINI_VISION_AI');
    expect(json.isValidIssueImage).toBe(true);
    expect(json.presetId).toBe('leakage');
    expect(json.category).toBe('Nước');
    expect(json.area).toBe('Gian bếp');
    expect(json.severity).toBe('HIGH');
    expect(json.preferredTime).toBe('Càng sớm càng tốt (< 30 phút)');
    expect(json.suggestedDescription).toContain('Vòi nước');
  });

  it('flags unrelated images with isValidIssueImage=false without crashing', async () => {
    mockGenerateText.mockResolvedValue({
      ok: true,
      text: JSON.stringify({
        isValidIssueImage: false,
        presetId: null,
        category: 'Khác',
        area: 'Phòng khách',
        severity: 'LOW',
        preferredTime: 'Chiều nay (13:30 - 17:00)',
        suggestedDescription: '',
        summary: 'Ảnh là chân dung/selfie, không thể hiện hư hỏng kỹ thuật trong căn hộ.',
        action: 'Vui lòng chụp rõ vị trí thiết bị hỏng để AI phân tích chính xác.',
        confidence: 0.95,
      }),
    });

    const req = new NextRequest('http://localhost/api/ai/ticket-assistant', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'ANALYZE_IMAGE',
        imageBase64: 'data:image/jpeg;base64,BBBB',
        aptCode: 'CH-06',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.isValidIssueImage).toBe(false);
    expect(json.presetId).toBeNull();
  });

  it('falls back cleanly with valid enum fields when Gemini Vision fails', async () => {
    mockGenerateText.mockResolvedValue({ ok: false, reason: 'TIMEOUT' });

    const req = new NextRequest('http://localhost/api/ai/ticket-assistant', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'ANALYZE_IMAGE',
        imageBase64: 'data:image/jpeg;base64,CCCC',
        content: 'điều hòa phòng ngủ chảy nước',
        aptCode: 'CH-06',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.source).toBe('LOCAL_RULE_ENGINE');
    expect(json.presetId).toBe('ac');
    expect(json.area).toBe('Phòng ngủ');
    expect(json.category).toBe('Khác');
  });
});
