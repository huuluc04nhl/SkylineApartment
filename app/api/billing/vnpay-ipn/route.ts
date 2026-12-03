import { NextResponse } from 'next/server';
import { handleVnpayIpn } from '@/lib/server/vnpayIpn';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const queryParams: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    queryParams[key] = value;
  });
  const result = await handleVnpayIpn(queryParams);
  return NextResponse.json(result, { status: 200 });
}

export async function POST(req: Request) {
  try {
    const url = new URL(req.url);
    const queryParams: Record<string, string> = {};
    url.searchParams.forEach((value, key) => {
      queryParams[key] = value;
    });

    const body = await req.json().catch(() => ({}));
    const merged = { ...queryParams, ...body };
    const result = await handleVnpayIpn(merged);
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ RspCode: '99', Message: 'Unknown error' }, { status: 200 });
  }
}
