import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';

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

    const { data, error } = await supabaseAdmin
      .from('bills')
      .select('id, apartment_code, status, payment_status, payment_method, transaction_ref, paid_at')
      .eq('id', billId)
      .maybeSingle();

    if (error) {
      throw new Error(`Supabase sepay-status error: ${error.message}`);
    }
    if (!data) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    if (
      guard.session.role !== 'ADMIN' &&
      data.apartment_code.toUpperCase() !==
        (guard.session.apartment_code || '').toUpperCase()
    ) {
      return NextResponse.json(
        { success: false, message: 'Không có quyền xem hóa đơn này.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      billId: data.id,
      status: data.status,
      payment_status: data.payment_status,
      payment_method: data.payment_method,
      transaction_ref: data.transaction_ref,
      paid_at: data.paid_at,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          (err instanceof Error ? err.message : String(err)) ||
          'Lỗi kiểm tra trạng thái thanh toán.',
      },
      { status: 500 }
    );
  }
}
