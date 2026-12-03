import 'server-only';
import type { z } from 'zod';

export const GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
] as const;

export type GenerateJsonResult<T> =
  | { ok: true; data: T; model: string }
  | { ok: false; reason: string };

export interface GenerateJsonParams<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function generateJson<T>({
  system,
  user,
  schema,
  timeoutMs = 8000,
}: GenerateJsonParams<T>): Promise<GenerateJsonResult<T>> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, reason: 'MISSING_GEMINI_API_KEY' };
  }

  let lastReason = 'ALL_MODELS_FAILED';

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        lastReason = `HTTP_${res.status}`;
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof rawText !== 'string' || !rawText.trim()) {
        lastReason = 'EMPTY_RESPONSE';
        continue;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(stripJsonFence(rawText));
      } catch {
        lastReason = 'INVALID_JSON';
        continue;
      }

      const validated = schema.safeParse(parsedJson);
      if (!validated.success) {
        lastReason = 'SCHEMA_VALIDATION_FAILED';
        continue;
      }

      return { ok: true, data: validated.data, model };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastReason = 'TIMEOUT';
      } else {
        lastReason = err instanceof Error ? err.message : 'FETCH_ERROR';
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, reason: lastReason };
}
