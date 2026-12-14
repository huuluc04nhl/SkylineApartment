import 'server-only';
import type { z } from 'zod';

export const GEMINI_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-2.5-flash-lite',
  'gemini-flash-latest',
] as const;

export const GEMINI_VISION_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
] as const;

export interface GeminiImageInput {
  base64: string;
  mimeType?: string;
}

export type GenerateTextResult =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: string };

export type GenerateJsonResult<T> =
  | { ok: true; data: T; model: string }
  | { ok: false; reason: string };

export interface GenerateTextParams {
  system?: string;
  user?: string;
  contents?: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }>;
  images?: GeminiImageInput[];
  models?: readonly string[];
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  timeoutMs?: number;
  totalTimeoutMs?: number;
}

export interface GenerateJsonParams<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  images?: GeminiImageInput[];
  models?: readonly string[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  totalTimeoutMs?: number;
}

export function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export function parseDataUrlImage(input: string, fallbackMime = 'image/jpeg'): { mimeType: string; base64: string } {
  if (input && input.startsWith('data:')) {
    const commaIdx = input.indexOf(',');
    if (commaIdx !== -1) {
      const header = input.slice(0, commaIdx);
      const base64 = input.slice(commaIdx + 1).replace(/\s+/g, '');
      const mimeMatch = header.match(/^data:(image\/[a-zA-Z0-9.+_-]+)/i);
      return { mimeType: mimeMatch ? mimeMatch[1] : fallbackMime, base64 };
    }
  }
  return { mimeType: fallbackMime, base64: (input || '').replace(/\s+/g, '') };
}

export async function generateText({
  system,
  user = '',
  contents,
  images,
  models,
  temperature = 0.2,
  maxOutputTokens = 1024,
  responseMimeType,
  timeoutMs = 7000,
  totalTimeoutMs = 18000,
}: GenerateTextParams): Promise<GenerateTextResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, reason: 'MISSING_GEMINI_API_KEY' };
  }

  const modelList = models ?? (images && images.length > 0 ? GEMINI_VISION_MODELS : GEMINI_MODELS);
  const resolvedContents =
    contents ??
    [
      {
        role: 'user' as const,
        parts: [
          ...(images || []).map((img) => {
            const parsed = parseDataUrlImage(img.base64, img.mimeType || 'image/jpeg');
            return { inlineData: { mimeType: parsed.mimeType, data: parsed.base64 } };
          }),
          { text: user },
        ],
      },
    ];

  let lastReason = 'ALL_MODELS_FAILED';
  const startedAt = Date.now();

  for (const model of modelList) {
    const remainingTotal = totalTimeoutMs - (Date.now() - startedAt);
    if (remainingTotal <= 0) {
      lastReason = 'TIMEOUT';
      break;
    }

    const controller = new AbortController();
    const attemptTimeoutMs = Math.min(timeoutMs, remainingTotal);
    const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const bodyPayload: Record<string, unknown> = {
        contents: resolvedContents,
        generationConfig: {
          temperature,
          maxOutputTokens,
          ...(responseMimeType ? { responseMimeType } : {}),
        },
      };
      if (system) {
        bodyPayload.systemInstruction = { parts: [{ text: system }] };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(bodyPayload),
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

      return { ok: true, text: rawText.trim(), model };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastReason = 'TIMEOUT';
        if (Date.now() - startedAt >= totalTimeoutMs) {
          break;
        }
      } else {
        lastReason = err instanceof Error ? err.message : 'FETCH_ERROR';
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, reason: lastReason };
}

export async function generateJson<T>({
  system,
  user,
  schema,
  images,
  models,
  temperature = 0.2,
  maxOutputTokens = 1024,
  timeoutMs = 7000,
  totalTimeoutMs = 18000,
}: GenerateJsonParams<T>): Promise<GenerateJsonResult<T>> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return { ok: false, reason: 'MISSING_GEMINI_API_KEY' };
  }

  const modelList = models ?? (images && images.length > 0 ? GEMINI_VISION_MODELS : GEMINI_MODELS);
  let lastReason = 'ALL_MODELS_FAILED';
  const startedAt = Date.now();

  for (const model of modelList) {
    const remainingTotal = totalTimeoutMs - (Date.now() - startedAt);
    if (remainingTotal <= 0) {
      lastReason = 'TIMEOUT';
      break;
    }

    const singleRes = await generateText({
      system,
      user,
      images,
      models: [model],
      temperature,
      maxOutputTokens,
      responseMimeType: 'application/json',
      timeoutMs,
      totalTimeoutMs: remainingTotal,
    });

    if (!singleRes.ok) {
      lastReason = singleRes.reason;
      if (lastReason === 'TIMEOUT' && Date.now() - startedAt >= totalTimeoutMs) {
        break;
      }
      continue;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(stripJsonFence(singleRes.text));
    } catch {
      lastReason = 'INVALID_JSON';
      continue;
    }

    const validated = schema.safeParse(parsedJson);
    if (!validated.success) {
      lastReason = 'SCHEMA_VALIDATION_FAILED';
      continue;
    }

    return { ok: true, data: validated.data, model: singleRes.model };
  }

  return { ok: false, reason: lastReason };
}
