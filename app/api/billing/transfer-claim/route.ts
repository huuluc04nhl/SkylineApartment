import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { getBillWithDetailsByIdDb } from '@/lib/server/billingDb';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const billId = typeof body.billId === 'string' ? body.billId.trim() : '';
    if (!billId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã hóa đơn billId.' },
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

    const claimedAt = new Date().toISOString();
    const { data, error } = await supabaseAdmin
      .from('bills')
      .update({
        payment_status: 'PENDING_VERIFICATION',
        payment_method: 'VIETQR',
        last_payment_error: `Transfer claimed at ${claimedAt}`,
      })
      .eq('id', bill.id)
      .in('status', ['Unpaid', 'Overdue', 'Partial'])
      .select('id, payment_status')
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

    return NextResponse.json({
      success: true,
      message: 'Đã gửi yêu cầu, chờ Ban Quản Lý đối soát',
      billId: data.id,
      payment_status: data.payment_status,
      claimed_at: claimedAt,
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
