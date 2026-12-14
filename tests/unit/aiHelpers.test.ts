import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { z } from 'zod';
import { generateJson } from '@/lib/server/ai/gemini';
import { isAiAutomationEnabled } from '@/lib/server/ai/flags';
import { maskPii } from '@/lib/server/ai/mask';

const SampleSchema = z.object({
  category: z.string(),
  priority: z.number().int().min(1).max(3),
});

describe('lib/server/ai helpers', () => {
  const prevApiKey = process.env.GEMINI_API_KEY;
  const prevFlag = process.env.AI_AUTOMATION_ENABLED;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    delete process.env.AI_AUTOMATION_ENABLED;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (prevApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevApiKey;

    if (prevFlag === undefined) delete process.env.AI_AUTOMATION_ENABLED;
    else process.env.AI_AUTOMATION_ENABLED = prevFlag;
  });

  describe('generateJson', () => {
    it('returns ok:true with validated data when Gemini returns valid JSON', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ category: 'Nước', priority: 1 }) }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken pipe',
        schema: SampleSchema,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ category: 'Nước', priority: 1 });
      }
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(calledUrl).not.toContain('?key=');
      expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');
    });

    it('returns ok:false without throwing when JSON fails zod schema validation', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ category: 'Nước', priority: 'high' }) }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken pipe',
        schema: SampleSchema,
      });

      expect(res).toEqual({ ok: false, reason: 'SCHEMA_VALIDATION_FAILED' });
    });

    it('returns ok:false without throwing on request timeout', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal;
          if (signal) {
            signal.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        });
      });

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken pipe',
        schema: SampleSchema,
        timeoutMs: 25,
      });

      expect(res).toEqual({ ok: false, reason: 'TIMEOUT' });
    });

    it('stops trying remaining models and returns TIMEOUT when totalTimeoutMs is exceeded', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal;
          if (signal) {
            signal.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        });
      });

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken pipe',
        schema: SampleSchema,
        timeoutMs: 5000,
        totalTimeoutMs: 30,
      });

      expect(res).toEqual({ ok: false, reason: 'TIMEOUT' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('falls back to second model when first model times out within totalTimeoutMs', async () => {
      let callIdx = 0;
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
        callIdx++;
        if (callIdx === 1) {
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          });
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify({ category: 'Điện', priority: 2 }) }] } }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      });

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken switch',
        schema: SampleSchema,
        timeoutMs: 20,
        totalTimeoutMs: 500,
      });

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual({ category: 'Điện', priority: 2 });
        expect(res.model).toBe('gemini-2.5-flash-lite');
      }
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('returns ok:false without calling fetch when GEMINI_API_KEY is missing', async () => {
      delete process.env.GEMINI_API_KEY;
      const fetchMock = vi.spyOn(globalThis, 'fetch');

      const res = await generateJson({
        system: 'Classify ticket',
        user: 'Broken pipe',
        schema: SampleSchema,
      });

      expect(res).toEqual({ ok: false, reason: 'MISSING_GEMINI_API_KEY' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('maskPii', () => {
    it('masks phone numbers and 9-12 digit citizen IDs while keeping other text intact', () => {
      const input =
        'Cư dân căn CH-06 SĐT 0901234567 hoặc +84 912 345 678, số CCCD 067204000961 và CMND cũ 123456789 năm 2026.';
      const masked = maskPii(input);

      expect(masked).toBe(
        'Cư dân căn CH-06 SĐT [PHONE] hoặc [PHONE], số CCCD [ID] và CMND cũ [ID] năm 2026.'
      );
    });
  });

  describe('isAiAutomationEnabled', () => {
    it('defaults to false and returns true only when AI_AUTOMATION_ENABLED==="true"', () => {
      expect(isAiAutomationEnabled()).toBe(false);
      process.env.AI_AUTOMATION_ENABLED = 'false';
      expect(isAiAutomationEnabled()).toBe(false);
      process.env.AI_AUTOMATION_ENABLED = 'true';
      expect(isAiAutomationEnabled()).toBe(true);
    });
  });
});
