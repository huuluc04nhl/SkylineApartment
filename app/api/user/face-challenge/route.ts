import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/server/rateLimit';
import { issueFaceChallengeDb } from '@/lib/server/faceChallenge';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const allowed = await checkRateLimit(`face_challenge_ip:${ip}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Quá nhiều yêu cầu tạo thử thách FaceID. Vui lòng thử lại sau.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const userHint = typeof body.identifier === 'string' ? body.identifier : null;
    const issued = await issueFaceChallengeDb(userHint);

    return NextResponse.json({
      success: true,
      challengeToken: issued.challengeToken,
      actions: issued.actions,
      expiresAt: issued.expiresAt,
      expiresIn: issued.expiresIn,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Không thể khởi tạo thử thách FaceID.',
      },
      { status: 500 }
    );
  }
}
