import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { getBillWithDetailsByIdDb } from '@/lib/server/billingDb';
import {
  getSePayDemoAmount,
  signSePaySandboxToken,
} from '@/lib/server/sepayService';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['OWNER', 'TENANT', 'ADMIN']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const billId = (searchParams.get('billId') || '').trim();
    if (!billId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu billId.' },
        { status: 400 }
      );
    }

    const bill = await getBillWithDetailsByIdDb(billId);
    if (!bill) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    if (
      guard.session.role !== 'ADMIN' &&
      bill.apartment_code.toUpperCase() !==
        (guard.session.apartment_code || '').toUpperCase()
    ) {
      return NextResponse.json(
        { success: false, message: 'Không có quyền truy cập hóa đơn này.' },
        { status: 403 }
      );
    }

    const exp = Date.now() + 30 * 60 * 1000;
    const token = signSePaySandboxToken(bill.id, exp);
    const origin = new URL(req.url).origin;
    const sandboxUrl = `${origin}/pay/sepay-sandbox?billId=${encodeURIComponent(bill.id)}&exp=${exp}&token=${token}`;

    return NextResponse.json({
      success: true,
      billId: bill.id,
      sandboxUrl,
      exp,
      token,
      demoAmount: getSePayDemoAmount(),
      sepayConfigured: Boolean((process.env.SEPAY_API_KEY || '').trim()),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          'Lỗi tạo phiên SePay.',
      },
      { status: 500 }
    );
  }
}
