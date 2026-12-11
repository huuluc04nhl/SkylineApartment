import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN', 'RECEPTIONIST']);
    if (!guard.ok) return guard.response;

    const { data, error } = await supabaseAdmin
      .from('security_alerts')
      .select('*')
      .neq('alert_type', 'BILLING_ANOMALY')
      .order('created_at', { ascending: false });
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));

    return NextResponse.json({ success: true, alerts: data ?? [] });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải cảnh báo an ninh.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Thiếu id cảnh báo.' }, { status: 400 });
    }

    const ALLOWED_STATUSES = ['Active', 'Investigating', 'Resolved', 'Dismissed'];
    const nextStatus = String(body.status || 'Resolved').trim();
    if (!ALLOWED_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ success: false, message: 'Trạng thái cảnh báo không hợp lệ.' }, { status: 400 });
    }

    let query = supabaseAdmin
      .from('security_alerts')
      .update({ status: nextStatus })
      .eq('id', id);

    if (guard.session.role !== 'ADMIN') {
      query = query.neq('alert_type', 'BILLING_ANOMALY');
    }

    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));
    if (!data) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy cảnh báo.' }, { status: 404 });
    }

    return NextResponse.json({ success: true, alert: data });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi cập nhật cảnh báo.' }, { status: 500 });
  }
}
