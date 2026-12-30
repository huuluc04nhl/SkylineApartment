import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { listVisitorPassesDb, listGateLogsDb } from '@/lib/server/visitorDb';
import { analyzeVisitorSecurityAnomalies } from '@/lib/server/visitorAnomalyEngine';
import { generateText } from '@/lib/server/ai/gemini';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'RECEPTIONIST']);
    if (!guard.ok) return guard.response;

    const allowed = await checkRateLimit(`visitor_ai_sec:${guard.session.authUserId}`, 15, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Bạn đang quét an ninh AI quá nhanh. Vui lòng thử lại sau ít phút.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const lang: 'vi' | 'en' = body?.lang === 'en' ? 'en' : 'vi';
    const isEn = lang === 'en';

    const [passes, logs] = await Promise.all([
      listVisitorPassesDb({ limit: 200 }),
      listGateLogsDb({ limit: 200 }),
    ]);

    const scan = analyzeVisitorSecurityAnomalies(passes, logs, { lang });

    const fallbackBriefing =
      scan.anomalies.length === 0
        ? isEn
          ? `All ${scan.stats.totalPasses} visitor passes look normal right now (${scan.stats.checkedInCount} guest(s) currently inside, 0 overstays or unusual patterns detected).`
          : `Tình hình an ninh khách thăm hiện ổn định: chưa phát hiện dấu hiệu bất thường trong ${scan.stats.totalPasses} lượt đăng ký (${scan.stats.checkedInCount} khách đang trong tòa, 0 khách quá giờ).`
        : isEn
          ? `Detected ${scan.anomalies.length} security finding(s) (${scan.stats.highRiskCount} high priority, ${scan.stats.overstayCount} overstay guest(s)). Please prioritize reviewing the flagged units below and sending overstay reminders where needed.`
          : `Hệ thống phát hiện ${scan.anomalies.length} dấu hiệu cần Ban Quản Lý lưu ý (${scan.stats.highRiskCount} mức cao, ${scan.stats.overstayCount} khách quá giờ). Vui lòng ưu tiên kiểm tra các căn hộ được gắn cờ bên dưới và gửi nhắc quá giờ khi cần.`;

    let aiBriefing = fallbackBriefing;
    let aiUsed = false;

    const aiRes = await generateText({
      system: [
        isEn
          ? 'You are the Security Operations AI Assistant for Skyline Smart Residence (The Tropical, BS-07 to BS-10).'
          : 'Bạn là Trợ lý An ninh Vận hành AI của chung cư Skyline Smart Residence (The Tropical, BS-07 đến BS-10).',
        isEn
          ? 'Write a concise, natural security briefing (3-5 bullet points max) for Building Management & Reception based strictly on the provided live visitor scan JSON. Do not invent apartments, names, or numbers. Avoid technical/code jargon.'
          : 'Viết bản tóm tắt đánh giá an ninh ngắn gọn, tự nhiên (tối đa 3-5 gạch đầu dòng) cho Ban Quản Lý & Lễ tân dựa đúng trên dữ liệu quét thực tế bên dưới. Không bịa thêm tên, căn hộ hay số liệu; không dùng thuật ngữ lập trình.',
      ].join('\n'),
      user: JSON.stringify({
        riskLevel: scan.riskLevel,
        riskScore: scan.riskScore,
        stats: scan.stats,
        anomalies: scan.anomalies.slice(0, 10).map((a) => ({
          type: a.type,
          severity: a.severity,
          apartmentCode: a.apartmentCode,
          visitorName: a.visitorName,
          title: a.title,
          detail: a.detail,
        })),
      }),
      temperature: 0.3,
      maxOutputTokens: 450,
      timeoutMs: 4500,
      totalTimeoutMs: 6000,
    });

    if (aiRes.ok && aiRes.text.trim()) {
      aiBriefing = aiRes.text.trim();
      aiUsed = true;
    }

    try {
      await supabaseAdmin.from('ai_action_logs').insert({
        feature: 'visitor_anomaly_scan',
        entity_type: 'visitor_security',
        entity_id: `SCAN-${Date.now()}`,
        input_summary: `${scan.stats.totalPasses} thẻ · ${scan.stats.checkedInCount} đang ở trong · ${scan.anomalies.length} cảnh báo`,
        output: {
          riskLevel: scan.riskLevel,
          riskScore: scan.riskScore,
          anomaliesCount: scan.anomalies.length,
          overstayCount: scan.stats.overstayCount,
          reason:
            scan.anomalies.length > 0
              ? `${scan.anomalies.length} cảnh báo an ninh (${scan.stats.highRiskCount} mức cao, ${scan.stats.overstayCount} quá giờ)`
              : 'An ninh khách thăm ổn định, không phát hiện bất thường',
          scannedBy: guard.session.profile.full_name,
        },
        applied: true,
        fallback: !aiUsed,
      });
    } catch (logErr) {
      console.warn('Persist visitor_anomaly_scan log error:', logErr);
    }

    return NextResponse.json({
      success: true,
      ...scan,
      aiBriefing,
      aiUsed,
    });
  } catch (err: unknown) {
    console.error('Visitor AI security scan error:', err);
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Không thể quét bất thường an ninh khách thăm.',
      },
      { status: 500 }
    );
  }
}
