import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/database.types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN']);
    if (!guard.ok) return guard.response;

    const { data, error } = await supabaseAdmin
      .from('building_devices')
      .select('*')
      .order('id', { ascending: true });
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));

    return NextResponse.json({ success: true, devices: data ?? [] });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải thiết bị.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 120) {
      return NextResponse.json({ success: false, message: 'Tên thiết bị phải từ 2 đến 120 ký tự.' }, { status: 400 });
    }
    const healthScore = Number(body.health_score ?? 90);
    if (!Number.isFinite(healthScore) || healthScore < 0 || healthScore > 100) {
      return NextResponse.json({ success: false, message: 'Chỉ số sức khỏe thiết bị (health_score) phải từ 0 đến 100.' }, { status: 400 });
    }
    const location = String(body.location || 'Tòa BS-07').trim();
    if (location.length < 2 || location.length > 120) {
      return NextResponse.json({ success: false, message: 'Vị trí lắp đặt thiết bị phải từ 2 đến 120 ký tự.' }, { status: 400 });
    }

    // Chặn thêm trùng tên thiết bị tại cùng vị trí
    const { data: dupDev } = await supabaseAdmin
      .from('building_devices')
      .select('id, name, location')
      .ilike('name', name)
      .ilike('location', location)
      .limit(1)
      .maybeSingle();
    if (dupDev) {
      return NextResponse.json(
        { success: false, message: `Thiết bị "${name}" tại "${location}" đã tồn tại trong danh mục quản lý.` },
        { status: 409 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from('building_devices')
      .insert({
        id: body.id || `dev-${Date.now()}`,
        name,
        category: String(body.category || 'Khác').slice(0, 60),
        location,
        health_score: Math.round(healthScore),
        predict_date: body.predict_date || null,
        last_maintenance: body.last_maintenance || new Date().toISOString().split('T')[0],
        status: String(body.status || 'Hoạt động tốt').slice(0, 60),
        image_url: body.image_url ? String(body.image_url).trim() : null,
      })
      .select('*')
      .single();
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));

    return NextResponse.json({ success: true, device: data }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi thêm thiết bị.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Thiếu id thiết bị.' }, { status: 400 });
    }

    const patch: Database['public']['Tables']['building_devices']['Update'] = {};
    if (body.name !== undefined) {
      const nextName = String(body.name).trim();
      if (nextName.length < 2 || nextName.length > 120) {
        return NextResponse.json({ success: false, message: 'Tên thiết bị phải từ 2 đến 120 ký tự.' }, { status: 400 });
      }
      patch.name = nextName;
    }
    if (body.category !== undefined) patch.category = String(body.category).trim().slice(0, 60);
    if (body.location !== undefined) patch.location = String(body.location).trim().slice(0, 120);
    if (body.health_score !== undefined) {
      const hs = Number(body.health_score);
      if (!Number.isFinite(hs) || hs < 0 || hs > 100) {
        return NextResponse.json({ success: false, message: 'Chỉ số sức khỏe thiết bị (health_score) phải từ 0 đến 100.' }, { status: 400 });
      }
      patch.health_score = Math.round(hs);
    }
    if (body.predict_date !== undefined) patch.predict_date = body.predict_date;
    if (body.last_maintenance !== undefined) patch.last_maintenance = body.last_maintenance;
    if (body.status !== undefined) patch.status = String(body.status).trim().slice(0, 60);
    if (body.image_url !== undefined) patch.image_url = body.image_url ? String(body.image_url).trim() : null;

    const { data, error } = await supabaseAdmin
      .from('building_devices')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));
    if (!data) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy thiết bị.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, device: data });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi cập nhật thiết bị.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'TECHNICIAN']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, message: 'Thiếu id thiết bị.' }, { status: 400 });
    }

    const { error } = await supabaseAdmin.from('building_devices').delete().eq('id', id);
    if (error) throw new Error((error instanceof Error ? error.message : String(error)));
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xóa thiết bị.' }, { status: 500 });
  }
}
