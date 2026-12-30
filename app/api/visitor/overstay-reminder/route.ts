import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { findVisitorPassByIdOrPinDb, listVisitorPassesDb } from '@/lib/server/visitorDb';
import { getEffectiveVisitorPassStatus, isVisitorPassOverstay } from '@/lib/validationUtils';
import { buildSkylineOverstayMessage } from '@/lib/server/visitorAnomalyEngine';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { GeneratedVisitorPass } from '@/lib/visitorStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOLDOWN_MS = 30 * 60 * 1000; // Chống gửi trùng trong 30 phút cho cùng 1 thẻ khách

const RequestSchema = z.object({
  action: z.enum(['auto_send', 'auto_send_all']).default('auto_send'),
  passId: z.string().min(3).optional(),
  lang: z.enum(['vi', 'en']).optional(),
  channel: z.enum(['APP_AND_SMS', 'APP_NOTIFICATION']).optional(),
  force: z.boolean().optional(),
});

async function wasRecentlyReminded(passId: string, nowMs: number): Promise<boolean> {
  try {
    const cutoffIso = new Date(nowMs - COOLDOWN_MS).toISOString();
    const { data, error } = await supabaseAdmin
      .from('ai_action_logs')
      .select('id')
      .eq('feature', 'visitor_overstay_reminder_sent')
      .eq('entity_id', passId)
      .gte('created_at', cutoffIso)
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0) {
      return true;
    }
  } catch {
    // Nếu không tra được log thì vẫn cho gửi để không chặn nghiệp vụ
  }
  return false;
}

async function dispatchSingleOverstayReminder(params: {
  pass: GeneratedVisitorPass;
  actorName: string;
  lang: 'vi' | 'en';
  channel: 'APP_AND_SMS' | 'APP_NOTIFICATION';
  nowMs: number;
}) {
  const { pass, actorName, lang, channel, nowMs } = params;
  const overdueMinutes = Math.max(1, Math.round((nowMs - Date.parse(pass.validUntil)) / 60000));
  const message = buildSkylineOverstayMessage(pass, overdueMinutes, lang);
  const sentAt = new Date(nowMs).toISOString();

  const record = {
    id: `OVS-${nowMs}-${pass.id.slice(-4)}`,
    passId: pass.id,
    apartmentCode: pass.apartmentCode,
    hostName: pass.hostName,
    hostPhone: pass.hostPhone,
    visitorName: pass.visitorName,
    overdueMinutes,
    toneLevel: message.toneLevel,
    channel,
    subject: message.subject,
    body: message.body,
    sentBy: actorName,
    sentAt,
    reason: `Tự động gửi nhắc khách quá giờ (${pass.visitorName} · Căn ${pass.apartmentCode} · quá ${overdueMinutes} phút)`,
  };

  try {
    await supabaseAdmin.from('ai_action_logs').insert({
      feature: 'visitor_overstay_reminder_sent',
      entity_type: 'visitor_pass',
      entity_id: pass.id,
      input_summary: `Căn ${pass.apartmentCode} · Khách ${pass.visitorName} (quá ${overdueMinutes}p · ${message.toneLevel})`,
      output: record,
      applied: true,
      fallback: false,
    });

    await supabaseAdmin.from('visitor_gate_logs').insert({
      id: `LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
      pass_id: pass.id,
      apartment_code: pass.apartmentCode,
      host_name: pass.hostName,
      visitor_name: pass.visitorName,
      license_plate: pass.licensePlate ?? null,
      checkpoint: 'Sảnh Chính Lobby BS-07',
      action: 'SCAN',
      result: 'EXPIRED',
      scanned_at: sentAt,
      notes: `Thực hiện bởi: ${actorName} | Đã gửi thông báo nhắc khách quá giờ (${overdueMinutes} phút) tới chủ hộ ${pass.hostName}`,
    });
  } catch (persistErr) {
    console.warn('Persist visitor overstay reminder error:', persistErr);
  }

  return record;
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'RECEPTIONIST']);
    if (!guard.ok) return guard.response;
    const actor = guard.session.profile;

    const allowed = await checkRateLimit(`visitor_overstay_rem:${guard.session.authUserId}`, 30, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Bạn thao tác gửi nhắc quá nhanh. Vui lòng chờ giây lát.' },
        { status: 429 }
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = RequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Yêu cầu gửi nhắc khách quá giờ không hợp lệ.' },
        { status: 400 }
      );
    }

    const { action, passId, lang = 'vi', channel = 'APP_AND_SMS', force = false } = parsed.data;
    const nowMs = Date.now();

    // 1. Tự động gửi nhắc cho TẤT CẢ khách đang quá giờ (bỏ qua khách vừa được nhắc trong 30 phút)
    if (action === 'auto_send_all') {
      const passes = await listVisitorPassesDb({ limit: 200 });
      const overstayPasses = passes.filter((p) => isVisitorPassOverstay(p, nowMs));

      const sentItems = [];
      let skippedCount = 0;

      for (const pass of overstayPasses) {
        if (!force && (await wasRecentlyReminded(pass.id, nowMs))) {
          skippedCount += 1;
          continue;
        }
        const record = await dispatchSingleOverstayReminder({
          pass,
          actorName: actor.full_name,
          lang,
          channel,
          nowMs,
        });
        sentItems.push(record);
      }

      const msg =
        sentItems.length > 0
          ? `Đã tự động gửi ${sentItems.length} thông báo nhắc khách quá giờ theo văn phong chuẩn Skyline.`
          : overstayPasses.length > 0
            ? 'Tất cả khách quá giờ đều đã được gửi nhắc trong 30 phút gần đây.'
            : 'Hiện không có khách nào lưu trú quá giờ cần gửi nhắc.';

      return NextResponse.json({
        success: true,
        sentCount: sentItems.length,
        skippedCount,
        totalOverstay: overstayPasses.length,
        items: sentItems,
        message: msg,
      });
    }

    // 2. Tự động gửi nhắc cho 1 thẻ khách cụ thể
    if (!passId) {
      return NextResponse.json({ success: false, message: 'Thiếu mã thẻ khách mời cần gửi nhắc.' }, { status: 400 });
    }

    const pass = await findVisitorPassByIdOrPinDb(passId, false);
    if (!pass) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy thẻ khách mời.' }, { status: 404 });
    }

    if (getEffectiveVisitorPassStatus(pass, nowMs) !== 'CHECKED_IN') {
      return NextResponse.json(
        { success: false, message: 'Khách đã rời tòa nhà hoặc chưa check-in nên không cần gửi nhắc quá giờ.' },
        { status: 409 }
      );
    }

    if (!force && (await wasRecentlyReminded(pass.id, nowMs))) {
      return NextResponse.json({
        success: true,
        alreadyReminded: true,
        message: `Chủ hộ căn ${pass.apartmentCode} vừa được gửi nhắc quá giờ trong 30 phút gần đây.`,
      });
    }

    const record = await dispatchSingleOverstayReminder({
      pass,
      actorName: actor.full_name,
      lang,
      channel,
      nowMs,
    });

    return NextResponse.json({
      success: true,
      alreadyReminded: false,
      message: `Đã gửi thông báo nhắc khách quá giờ tới chủ hộ căn ${pass.apartmentCode} (${pass.hostName}).`,
      data: record,
    });
  } catch (err: unknown) {
    console.error('Visitor overstay auto-reminder error:', err);
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Không thể gửi nhắc khách quá giờ.',
      },
      { status: 500 }
    );
  }
}
