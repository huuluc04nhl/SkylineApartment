import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { getBillWithDetailsByIdDb } from '@/lib/server/billingDb';
import {
  processSePayWebhookPayload,
  verifySePaySandboxToken,
} from '@/lib/server/sepayService';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const billId = (searchParams.get('billId') || '').trim();
    const exp = Number(searchParams.get('exp') || 0);
    const token = (searchParams.get('token') || '').trim();

    if (!verifySePaySandboxToken(billId, exp, token)) {
      return NextResponse.json(
        { success: false, message: 'Liên kết thanh toán sandbox không hợp lệ hoặc đã hết hạn.' },
        { status: 403 }
      );
    }

    const bill = await getBillWithDetailsByIdDb(billId);
    if (!bill) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      bill: {
        id: bill.id,
        apartment_code: bill.apartment_code,
        owner_name: bill.owner_name,
        billing_month: bill.billing_month,
        total_amount: bill.total_amount,
        status: bill.status,
        transaction_ref: bill.transaction_ref,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          'Lỗi tải thông tin hóa đơn sandbox.',
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const billId = String(body.billId || '').trim();
    const exp = Number(body.exp || 0);
    const token = String(body.token || '').trim();
    const gateway = String(body.gateway || 'BIDV').trim().toUpperCase();

    if (!billId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu billId.' },
        { status: 400 }
      );
    }

    let authorized = verifySePaySandboxToken(billId, exp, token);
    if (!authorized) {
      const guard = await requireAuth(['OWNER', 'TENANT', 'ADMIN']);
      if (guard.ok) {
        const bill = await getBillWithDetailsByIdDb(billId);
        if (
          bill &&
          (guard.session.role === 'ADMIN' ||
            bill.apartment_code.toUpperCase() ===
              (guard.session.apartment_code || '').toUpperCase())
        ) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { success: false, message: 'Phiên xác thực SePay Sandbox không hợp lệ hoặc đã hết hạn.' },
        { status: 403 }
      );
    }

    const bill = await getBillWithDetailsByIdDb(billId);
    if (!bill) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    const cleanApt = bill.apartment_code.replace(/[^A-Za-z0-9]/g, '');
    const cleanMonth = bill.billing_month.replace(/[^A-Za-z0-9]/g, '');
    const refCode = `SEPAY-SIM-${Date.now().toString().slice(-8)}`;

    const result = await processSePayWebhookPayload(
      {
        id: Date.now(),
        gateway,
        transactionDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
        accountNumber: '124000088899',
        content: `SKYLINE ${cleanApt} ${cleanMonth}`,
        transferType: 'in',
        transferAmount: Number(bill.total_amount || 0),
        referenceCode: refCode,
        billId: bill.id,
      },
      'SEPAY_SANDBOX'
    );

    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          'Lỗi mô phỏng giao dịch SePay.',
      },
      { status: 500 }
    );
  }
}
