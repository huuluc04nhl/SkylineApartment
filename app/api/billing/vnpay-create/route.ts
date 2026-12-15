import { NextResponse } from 'next/server';
import { buildVnpayPaymentUrl, resolveAppBaseUrl } from '@/lib/vnpay';
import { requireAuth } from '@/lib/auth/guard';
import { getBillWithDetailsByIdDb } from '@/lib/server/billingDb';
import { getClientIp } from '@/lib/server/rateLimit';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const baseUrl = resolveAppBaseUrl(req);

    const body = await req.json().catch(() => ({}));
    const { billId, bankCode } = body;

    if (!billId || typeof billId !== 'string') {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã hóa đơn billId.' },
        { status: 400 }
      );
    }

    const bill = await getBillWithDetailsByIdDb(billId.trim());
    if (!bill) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    if (
      guard.session.role !== 'ADMIN' &&
      bill.apartment_code.toUpperCase() !== (guard.session.apartment_code || '').toUpperCase()
    ) {
      return NextResponse.json(
        { success: false, message: 'Không có quyền thanh toán hóa đơn của căn hộ khác.' },
        { status: 403 }
      );
    }

    if (bill.status === 'Draft') {
      return NextResponse.json(
        { success: false, message: 'Hóa đơn chưa phát hành.' },
        { status: 400 }
      );
    }

    if (bill.status === 'Paid') {
      return NextResponse.json(
        { success: false, message: 'Hóa đơn này đã được thanh toán hoàn tất trước đó.' },
        { status: 400 }
      );
    }

    if (!['Unpaid', 'Overdue', 'Partial'].includes(bill.status)) {
      return NextResponse.json(
        { success: false, message: 'Trạng thái hóa đơn không hợp lệ để thanh toán.' },
        { status: 400 }
      );
    }

    const amount = Math.round(Number(bill.total_amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { success: false, message: 'Số tiền hóa đơn không hợp lệ.' },
        { status: 400 }
      );
    }

    const aptCode = bill.apartment_code;
    const month = bill.billing_month;

    // Lấy IP client an toàn qua TRUSTED_PROXY_COUNT
    const resolvedIp = getClientIp(req);
    const ipAddr = resolvedIp === 'unknown' ? '127.0.0.1' : resolvedIp;

    const computedReturnUrl = `${baseUrl}/api/billing/vnpay-return`;
    const txnRef = `${bill.id}_${Date.now()}`;

    const cleanApt = aptCode.replace(/[^A-Za-z0-9-]/g, '');
    const cleanMonth = month
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^A-Za-z0-9/ -]/g, '')
      .trim();

    const rawPaymentUrl = buildVnpayPaymentUrl({
      billId: bill.id,
      amount,
      orderInfo: `SKYLINE ${cleanApt} Thanh toan hoa don ky ${cleanMonth || bill.id}`,
      ipAddr,
      bankCode: bankCode || undefined,
      returnUrl: computedReturnUrl,
      txnRef,
    });

    const { error: txInsertErr } = await supabaseAdmin.from('payment_transactions').insert({
      bill_id: bill.id,
      txn_ref: txnRef,
      amount,
      status: 'PENDING',
    });
    if (txInsertErr) {
      throw new Error(`Không thể khởi tạo giao dịch thanh toán: ${txInsertErr.message}`);
    }

    let finalPaymentUrl = rawPaymentUrl;
    const simulatedGatewayEnabled =
      process.env.PAYMENT_GATEWAY_MODE === 'simulated' || process.env.NODE_ENV !== 'production';

    if (simulatedGatewayEnabled) {
      // Kiểm tra tính khả dụng của Terminal Code trên máy chủ Sandbox VNPAY (chỉ fallback sang cổng mô phỏng ở non-prod)
      try {
        const vnpCheck = await fetch(rawPaymentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });
        const loc = vnpCheck.headers.get('location') || '';
        if (loc.includes('code=71') || loc.includes('code=72') || loc.includes('code=99')) {
          finalPaymentUrl = `${baseUrl}/portal/vnpay-gateway?billId=${encodeURIComponent(bill.id)}&amount=${amount}&apt=${encodeURIComponent(aptCode)}&month=${encodeURIComponent(month)}&txnRef=${encodeURIComponent(txnRef)}&returnUrl=${encodeURIComponent(computedReturnUrl)}`;
        }
      } catch {
        finalPaymentUrl = `${baseUrl}/portal/vnpay-gateway?billId=${encodeURIComponent(bill.id)}&amount=${amount}&apt=${encodeURIComponent(aptCode)}&month=${encodeURIComponent(month)}&txnRef=${encodeURIComponent(txnRef)}&returnUrl=${encodeURIComponent(computedReturnUrl)}`;
      }
    }

    return NextResponse.json({
      success: true,
      paymentUrl: finalPaymentUrl,
      returnUrl: computedReturnUrl,
      ipnUrl: `${baseUrl}/api/billing/vnpay-ipn`,
      billId: bill.id,
      txnRef,
      amount,
    });
  } catch (error: unknown) {
    console.error('Lỗi khởi tạo thanh toán VNPAY:', error);
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tạo liên kết thanh toán VNPAY.' },
      { status: 500 }
    );
  }
}
