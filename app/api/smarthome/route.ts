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
      if (body.devices.length > 30) {
        return NextResponse.json(
          { success: false, message: 'Số lượng thiết bị đồng bộ trong một lần vượt quá giới hạn (tối đa 30).' },
          { status: 400 }
        );
      }

      const ALLOWED_TYPES = new Set(['light', 'ac', 'curtain', 'door', 'sensor']);
      const aptSlug = aptCode.toLowerCase();
      const validatedDevices: Array<{
        id: string;
        apartment_code: string;
        name: string;
        device_type: string;
        status: string;
        set_value: number;
        last_active: string;
      }> = [];

      for (const d of body.devices) {
        const id = String(d?.id || '').trim();
        const name = String(d?.name || '').trim();
        const devType = String(d?.device_type || '').trim().toLowerCase();
        const status = String(d?.status || '').trim();
        const numVal = Number(d?.set_value ?? 0);

        if (!id || !name || !ALLOWED_TYPES.has(devType)) {
          return NextResponse.json(
            { success: false, message: `Thông số công tắc/thiết bị không hợp lệ (${id || 'thiếu mã thiết bị'}).` },
            { status: 400 }
          );
        }
        // Chặn IDOR: nếu thiết bị theo chuẩn dev-...-<apt> thì phải đúng căn hộ của phiên
        if (guard.session.role !== 'ADMIN' && id.toLowerCase().startsWith('dev-') && !id.toLowerCase().endsWith(`-${aptSlug}`)) {
          return NextResponse.json(
            { success: false, message: 'Không có quyền điều khiển thiết bị thuộc căn hộ khác.' },
            { status: 403 }
          );
        }
        if (!Number.isFinite(numVal)) {
          return NextResponse.json(
            { success: false, message: `Giá trị điều khiển của ${name} không hợp lệ.` },
            { status: 400 }
          );
        }
        if (devType === 'light') {
          if (!['on', 'off'].includes(status.toLowerCase()) || numVal < 0 || numVal > 100) {
            return NextResponse.json(
              { success: false, message: `Trạng thái đèn "${name}" không hợp lệ (chỉ nhận bật/tắt, độ sáng 0–100%).` },
              { status: 400 }
            );
          }
        } else if (devType === 'ac') {
          if (!['on', 'off'].includes(status.toLowerCase()) || (numVal !== 0 && (numVal < 16 || numVal > 30))) {
            return NextResponse.json(
              { success: false, message: `Nhiệt độ điều hòa "${name}" phải nằm trong ngưỡng an toàn 16°C – 30°C.` },
              { status: 400 }
            );
          }
        } else if (devType === 'curtain') {
          if (!['open', 'closed'].includes(status.toLowerCase()) || numVal < 0 || numVal > 100) {
            return NextResponse.json(
              { success: false, message: `Trạng thái rèm "${name}" không hợp lệ (chỉ nhận open/closed).` },
              { status: 400 }
            );
          }
        } else if (devType === 'door') {
          if (!['locked', 'unlocked'].includes(status.toLowerCase())) {
            return NextResponse.json(
              { success: false, message: `Lệnh khóa cửa "${name}" không hợp lệ (chỉ nhận locked/unlocked).` },
              { status: 400 }
            );
          }
        } else if (devType === 'sensor') {
          if (!status || status.length > 40) {
            return NextResponse.json(
              { success: false, message: `Trạng thái cảm biến/ngữ cảnh "${name}" không hợp lệ.` },
              { status: 400 }
            );
          }
        }

        validatedDevices.push({
          id,
          apartment_code: aptCode,
          name: name.slice(0, 120),
          device_type: devType,
          status: devType === 'sensor' ? status : status.toLowerCase(),
          set_value: numVal,
          last_active: new Date().toISOString(),
        });
      }

      const { error } = await supabaseAdmin.from('smart_devices').upsert(validatedDevices);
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
      const cleanPin = String(p.pin || p.pin_code || '').replace(/\D/g, '');
      if (!/^\d{6}$/.test(cleanPin)) {
        return NextResponse.json(
          { success: false, message: 'Mã PIN cửa tạm thời phải gồm đúng 6 chữ số.' },
          { status: 400 }
        );
      }
      const expiresIso = toSafeIsoTimestamp(p.expiresAt, 60 * 60 * 1000);
      const expMs = Date.parse(expiresIso);
      const nowMs = Date.now();
      if (expMs <= nowMs || expMs - nowMs > 7 * 24 * 60 * 60 * 1000) {
        return NextResponse.json(
          { success: false, message: 'Thời hạn mã PIN cửa phải lớn hơn hiện tại và tối đa 7 ngày.' },
          { status: 400 }
        );
      }
      const maxUses = Number.isFinite(Number(p.maxUses)) ? Math.floor(Number(p.maxUses)) : 1;
      if (maxUses < 1 || maxUses > 20) {
        return NextResponse.json(
          { success: false, message: 'Số lần sử dụng mã PIN phải từ 1 đến 20.' },
          { status: 400 }
        );
      }
      const { error } = await supabaseAdmin.from('smart_guest_pins').upsert({
        id: String(p.id || `pin_${Date.now()}`),
        apartment_code: aptCode,
        pin_code: cleanPin,
        label: String(p.label || 'Khách thăm').slice(0, 80),
        created_by: p.createdBy ? String(p.createdBy).slice(0, 80) : 'Chủ Hộ',
        status: ['ACTIVE', 'EXPIRED', 'REVOKED'].includes(String(p.status)) ? p.status : 'ACTIVE',
        max_uses: maxUses,
        used_count: Number.isFinite(Number(p.usedCount)) ? Math.max(0, Math.floor(Number(p.usedCount))) : 0,
        expires_at: expiresIso,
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
