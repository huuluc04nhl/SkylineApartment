import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { getBillWithDetailsByIdDb } from '@/lib/server/billingDb';
import { reconcileSingleBillWithRealAi } from '@/lib/server/aiBillingReconcile';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const billId = typeof body.billId === 'string' ? body.billId.trim() : '';
    const transferRef = typeof body.transferRef === 'string' ? body.transferRef.trim().toUpperCase() : '';
    const proofImage = typeof body.proofImage === 'string' ? body.proofImage.trim() : '';
    const transferredAmountRaw = Number(body.transferredAmount);

    if (!billId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã hóa đơn billId.' },
        { status: 400 }
      );
    }

    if (transferRef.length < 6 && !proofImage) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Vui lòng nhập mã giao dịch ngân hàng (tối thiểu 6 ký tự, VD: FT26338...) hoặc đính kèm ảnh biên lai chuyển khoản.',
        },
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
      bill.apartment_code.toUpperCase() !== (guard.session.apartment_code || '').toUpperCase()
    ) {
      return NextResponse.json(
        { success: false, message: 'Không có quyền thao tác hóa đơn của căn hộ khác.' },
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
        { success: false, message: 'Hóa đơn đã được thanh toán hoàn tất.' },
        { status: 400 }
      );
    }

    const transferredAmount =
      Number.isFinite(transferredAmountRaw) && transferredAmountRaw > 0
        ? transferredAmountRaw
        : Number(bill.total_amount || 0);

    const claimedAt = new Date().toISOString();
    const claimMeta = {
      ref: transferRef || null,
      amount: transferredAmount,
      expectedAmount: Number(bill.total_amount || 0),
      hasProof: Boolean(proofImage),
      claimedAt,
    };

    const { data, error } = await supabaseAdmin
      .from('bills')
      .update({
        payment_status: 'PENDING_VERIFICATION',
        payment_method: 'VIETQR',
        transaction_ref: transferRef || bill.transaction_ref || null,
        last_payment_error: `VIETQR_CLAIM:${JSON.stringify(claimMeta)}`,
      })
      .eq('id', bill.id)
      .in('status', ['Unpaid', 'Overdue', 'Partial'])
      .select('id, apartment_code, billing_month, total_amount, status, payment_status, transaction_ref, last_payment_error')
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase transfer-claim error: ${error.message}`);
    }

    if (!data) {
      return NextResponse.json(
        { success: false, message: 'Trạng thái hóa đơn không hợp lệ để gửi yêu cầu đối soát.' },
        { status: 409 }
      );
    }

    // Tự động chạy AI đối soát thực tế (Gemini + kiểm tra đủ tiền) ngay lập tức
    const outcome = await reconcileSingleBillWithRealAi(data, proofImage || null);

    return NextResponse.json({
      success: true,
      autoApproved: outcome.approved,
      usedGemini: outcome.usedGemini,
      message: outcome.approved
        ? `AI đã đối soát & gạch nợ tự động thành công! (${outcome.reason})`
        : `Đã ghi nhận chứng từ, đang giữ chờ BQL kiểm tra thêm: ${outcome.reason}`,
      billId: data.id,
      payment_status: outcome.approved ? 'CONFIRMED_BY_ADMIN' : data.payment_status,
      claimed_at: claimedAt,
      claim: claimMeta,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Lỗi gửi yêu cầu đối soát.',
      },
      { status: 500 }
    );
  }
}
