import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listBillsWithDetailsDb } from '@/lib/server/billingDb';
import { detectBillingAnomalies, type BillingAnomaly } from '@/lib/billingAnomalyEngine';
import { generateJson } from '@/lib/server/ai/gemini';
import { maskPii } from '@/lib/server/ai/mask';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_ALERTS_PER_RUN = 10;

const AnomalyExplanationSchema = z.object({
  explanation: z.string().min(1).max(300),
});

function buildTemplateExplanation(anomaly: BillingAnomaly): string {
  const raw = `[${anomaly.severity}] Kỳ ${anomaly.billingMonth} (${anomaly.billId}): ${anomaly.reason}. ${anomaly.suggestedAction}`;
  return maskPii(raw).slice(0, 300);
}

async function generateAnomalyExplanation(
  anomaly: BillingAnomaly
): Promise<{ text: string; fallback: boolean }> {
  const system = [
    'Bạn là trợ lý kiểm toán hóa đơn chung cư Skyline Smart Residence.',
    'Viết 1 giải thích ngắn gọn bằng tiếng Việt (tối đa 300 ký tự) về bất thường hóa đơn để Ban Quản Lý kiểm tra.',
    'Chỉ trả về JSON: {"explanation": "..."}',
  ].join('\n');

  const user = JSON.stringify({
    apartmentCode: anomaly.apartmentCode,
    billingMonth: anomaly.billingMonth,
    severity: anomaly.severity,
    category: anomaly.category,
    field: anomaly.field,
    detectedValue: anomaly.detectedValue,
    expectedValue: anomaly.expectedValue ?? null,
    reason: maskPii(anomaly.reason),
  });

  const aiRes = await generateJson({
    system,
    user,
    schema: AnomalyExplanationSchema,
  });

  if (aiRes.ok) {
    return {
      text: maskPii(aiRes.data.explanation).slice(0, 300),
      fallback: false,
    };
  }

  return {
    text: buildTemplateExplanation(anomaly),
    fallback: true,
  };
}

export async function GET(req: Request) {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) {
    return NextResponse.json(
      { success: false, message: 'CRON_SECRET is not configured' },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get('authorization') || '';
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const bills = await listBillsWithDetailsDb();
    const anomalies = detectBillingAnomalies(bills, bills).filter(
      (a) => a.severity === 'HIGH' || a.severity === 'MEDIUM'
    );

    const sevenDaysAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: recentAlerts, error: recentErr } = await supabaseAdmin
      .from('security_alerts')
      .select('id, camera_id, location, title, created_at')
      .eq('alert_type', 'BILLING_ANOMALY')
      .gte('created_at', sevenDaysAgoIso);

    if (recentErr) {
      throw new Error(`security_alerts query error: ${recentErr.message}`);
    }

    const existingKeys = new Set(
      (recentAlerts ?? [])
        .map((a) => a.camera_id)
        .filter((k): k is string => Boolean(k))
    );

    const unseenAnomalies = anomalies
      .filter((a) => !existingKeys.has(a.id.slice(0, 50)))
      .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'HIGH' ? -1 : 1));

    const skippedDuplicates = anomalies.length - unseenAnomalies.length;
    const batch = unseenAnomalies.slice(0, MAX_ALERTS_PER_RUN);
    const remaining = Math.max(0, unseenAnomalies.length - batch.length);

    let createdCount = 0;
    let fallbackCount = 0;

    for (let i = 0; i < batch.length; i++) {
      const anomaly = batch[i];
      const dedupKey = anomaly.id.slice(0, 50);

      const { text, fallback } = await generateAnomalyExplanation(anomaly);
      if (fallback) fallbackCount++;

      const alertId = `BILL-${Date.now().toString(36)}-${i}`.slice(0, 50);
      const { error: insertErr } = await supabaseAdmin.from('security_alerts').insert({
        id: alertId,
        alert_type: 'BILLING_ANOMALY',
        title: text.slice(0, 255),
        location: anomaly.apartmentCode.slice(0, 150),
        camera_id: dedupKey,
        snapshot_url: text,
        confidence: anomaly.severity === 'HIGH' ? 0.95 : 0.8,
        status: 'Pending',
      });

      if (insertErr) {
        throw new Error(`security_alerts insert error: ${insertErr.message}`);
      }

      existingKeys.add(dedupKey);
      createdCount++;

      try {
        await supabaseAdmin.from('ai_action_logs').insert({
          feature: 'cron_billing_scan',
          entity_type: 'bill',
          entity_id: anomaly.billId,
          input_summary: maskPii(`${anomaly.apartmentCode} ${anomaly.billingMonth} ${anomaly.category}`).slice(0, 500),
          output: { explanation: text, alert_id: alertId, severity: anomaly.severity },
          confidence: anomaly.severity === 'HIGH' ? 0.95 : 0.8,
          applied: true,
          fallback,
        });
      } catch {
        // Best-effort audit log
      }
    }

    let expiredTransactions = 0;
    try {
      const expireCutoffIso = new Date(Date.now() - 20 * 60 * 1000).toISOString();
      const { data: expiredRows } = await supabaseAdmin
        .from('payment_transactions')
        .update({
          status: 'EXPIRED',
          updated_at: new Date().toISOString(),
        })
        .eq('status', 'PENDING')
        .lt('created_at', expireCutoffIso)
        .select('id');
      expiredTransactions = expiredRows?.length ?? 0;
    } catch {
      // Non-fatal if payment_transactions expiry check fails
    }

    return NextResponse.json({
      success: true,
      scanned_bills: bills.length,
      eligible_anomalies: anomalies.length,
      created_alerts: createdCount,
      skipped_duplicates: skippedDuplicates,
      remaining,
      fallback_used: fallbackCount,
      expired_transactions: expiredTransactions,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Lỗi quét bất thường hóa đơn.',
      },
      { status: 500 }
    );
  }
}
