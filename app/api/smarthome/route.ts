import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

function toSafeIsoTimestamp(val: unknown, fallbackMsOffset = 0): string {
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date(Date.now() + fallbackMsOffset).toISOString();
}

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const requestedApt = searchParams.get('aptCode');
    const aptCode = (
      guard.session.role === 'ADMIN'
        ? requestedApt || ''
        : guard.session.apartment_code || '__NONE__'
    ).trim();
    if (!aptCode) {
      return NextResponse.json({ success: false, message: 'Vui lòng cung cấp aptCode.' }, { status: 400 });
    }

    const [devicesRes, rulesRes, pinsRes, logsRes] = await Promise.all([
      guard.supabase.from('smart_devices').select('*').ilike('apartment_code', aptCode),
      guard.supabase.from('smart_automation_rules').select('*').ilike('apartment_code', aptCode),
      guard.supabase.from('smart_guest_pins').select('*').ilike('apartment_code', aptCode),
      guard.supabase
        .from('smart_door_access_logs')
        .select('*')
        .ilike('apartment_code', aptCode)
        .order('timestamp', { ascending: false })
        .limit(30),
    ]);

    if (devicesRes.error) throw new Error(devicesRes.error.message);
    if (rulesRes.error) throw new Error(rulesRes.error.message);
    if (pinsRes.error) throw new Error(pinsRes.error.message);
    if (logsRes.error) throw new Error(logsRes.error.message);

    return NextResponse.json({
      success: true,
      devices: devicesRes.data || [],
      rules: rulesRes.data || [],
      guestPins: pinsRes.data || [],
      doorAccessLogs: logsRes.data || [],
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const aptCode = (
      guard.session.role === 'ADMIN'
        ? body.apartmentCode
        : guard.session.apartment_code
    )?.trim();
    if (!aptCode) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }

    if (Array.isArray(body.devices) && body.devices.length > 0) {
      const { error } = await supabaseAdmin.from('smart_devices').upsert(
        body.devices.map((d: any) => {
          const numVal = Number(d.set_value ?? 0);
          return {
            id: d.id,
            apartment_code: aptCode,
            name: d.name,
            device_type: d.device_type,
            status: String(d.status),
            set_value: Number.isFinite(numVal) ? numVal : 0,
            last_active: new Date().toISOString(),
          };
        })
      );
      if (error) throw new Error(error.message);
    }

    if (Array.isArray(body.rules) && body.rules.length > 0) {
      const { error } = await supabaseAdmin.from('smart_automation_rules').upsert(
        body.rules.map((r: any) => ({
          id: String(r.id),
          apartment_code: aptCode,
          title: String(r.title || r.name || 'Quy tắc tự động'),
          trigger_time: String(r.trigger_time || r.triggerTime || '06:30'),
          trigger_type: ['TIME', 'SENSOR', 'CLIMATE'].includes(String(r.trigger_type || r.triggerType || '').toUpperCase())
            ? String(r.trigger_type || r.triggerType).toUpperCase()
            : 'TIME',
          trigger_label: String(r.trigger_label || r.triggerLabel || r.trigger_condition || 'Tự động 24/7'),
          description: r.description ? String(r.description) : null,
          action_summary: String(r.action_summary || r.actionSummary || r.action || ''),
          enabled: Boolean(r.enabled ?? r.is_enabled ?? true),
          repeat_days: String(r.repeat_days || r.repeatDays || 'Hàng ngày'),
          icon: String(r.icon || 'sun'),
        }))
      );
      if (error) throw new Error(error.message);
    }

    if (typeof body.revokePinId === 'string' && body.revokePinId.trim()) {
      const { error } = await supabaseAdmin
        .from('smart_guest_pins')
        .update({ status: 'REVOKED' })
        .eq('id', body.revokePinId.trim())
        .ilike('apartment_code', aptCode);
      if (error) throw new Error(error.message);
    }

    if (body.guestPin) {
      const p = body.guestPin;
      const { error } = await supabaseAdmin.from('smart_guest_pins').upsert({
        id: p.id,
        apartment_code: aptCode,
        pin_code: String(p.pin || p.pin_code || '').replace(/\s+/g, ''),
        label: String(p.label || 'Khách thăm'),
        created_by: p.createdBy ? String(p.createdBy) : 'Chủ Hộ',
        status: ['ACTIVE', 'EXPIRED', 'REVOKED'].includes(String(p.status)) ? p.status : 'ACTIVE',
        max_uses: Number.isFinite(Number(p.maxUses)) ? Number(p.maxUses) : 1,
        used_count: Number.isFinite(Number(p.usedCount)) ? Number(p.usedCount) : 0,
        expires_at: toSafeIsoTimestamp(p.expiresAt, 60 * 60 * 1000),
      });
      if (error) throw new Error(error.message);
    }

    if (body.doorLog) {
      const l = body.doorLog;
      const { error } = await supabaseAdmin.from('smart_door_access_logs').insert({
        id: l.id || `DOOR-${Date.now()}`,
        apartment_code: aptCode,
        user_name: String(l.userName || l.user_name || 'Cư dân'),
        role: String(l.role || guard.session.role),
        method: String(l.method || 'APP_REMOTE'),
        status: String(l.status || 'SUCCESS'),
        detail: l.detail ? String(l.detail) : null,
        timestamp: toSafeIsoTimestamp(l.timestamp),
      });
      if (error) throw new Error(error.message);
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
