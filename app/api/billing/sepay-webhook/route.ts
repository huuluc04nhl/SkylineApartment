import { NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  processSePayWebhookPayload,
  type SePayWebhookPayload,
} from '@/lib/server/sepayService';

export const dynamic = 'force-dynamic';

function extractApiKey(req: Request): string {
  const auth = req.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('apikey ')) {
    return auth.slice(7).trim();
  }
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return (req.headers.get('x-sepay-apikey') || '').trim();
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: Request) {
  try {
    const expectedKey = (process.env.SEPAY_API_KEY || '').trim();
    if (!expectedKey) {
      return NextResponse.json(
        {
          success: false,
          message: 'SEPAY_API_KEY chưa được cấu hình trên server.',
        },
        { status: 503 }
      );
    }

    const providedKey = extractApiKey(req);
    if (!providedKey || !safeEqual(providedKey, expectedKey)) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized SePay webhook API key.' },
        { status: 401 }
      );
    }

    const payload = (await req.json().catch(() => ({}))) as SePayWebhookPayload;
    const result = await processSePayWebhookPayload(payload, 'SEPAY_WEBHOOK');

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          'Lỗi xử lý webhook SePay.',
      },
      { status: 500 }
    );
  }
}
