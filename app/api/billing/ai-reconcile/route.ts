import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { reconcileAllPendingBillsWithRealAi } from '@/lib/server/aiBillingReconcile';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const outcomes = await reconcileAllPendingBillsWithRealAi();
    const autoApprovedCount = outcomes.filter((o) => o.approved).length;
    const flaggedCount = outcomes.length - autoApprovedCount;
    const totalApprovedAmount = outcomes
      .filter((o) => o.approved)
      .reduce((acc, o) => acc + o.expectedAmount, 0);

    return NextResponse.json({
      success: true,
      summary: {
        totalPending: outcomes.length,
        autoApprovedCount,
        flaggedCount,
        totalApprovedAmount,
      },
      results: outcomes,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Lỗi AI đối soát hóa đơn.',
      },
      { status: 500 }
    );
  }
}
