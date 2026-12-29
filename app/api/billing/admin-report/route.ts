import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/guard';
import { listBillsWithDetailsDb } from '@/lib/server/billingDb';
import { generateText } from '@/lib/server/ai/gemini';
import { buildAiRealtimeContextBlock } from '@/lib/realtimeClock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  query: z.string().min(2, 'Câu hỏi quá ngắn'),
  lang: z.enum(['vi', 'en']).optional(),
});

// Tool implementations (Deterministic, pure code calculations)
function matchesTower(aptCode: string, tower: string): boolean {
  const upper = (aptCode || '').trim().toUpperCase();
  const compactTower = tower.replace('-', '');
  if (tower === 'BS-07') {
    return (
      upper.startsWith('BS-07') ||
      upper.startsWith('BS07') ||
      (!upper.startsWith('BS-') && !upper.startsWith('BS0'))
    );
  }
  return upper.startsWith(tower) || upper.startsWith(compactTower);
}

async function queryTowerDebtSummary(towerCode?: string) {
  const allBills = (await listBillsWithDetailsDb()).filter((b) => b.status !== 'Draft');
  const targetTower = towerCode ? towerCode.toUpperCase().trim() : null;

  const towers = ['BS-07', 'BS-08', 'BS-09', 'BS-10'];
  const relevantTowers = targetTower && towers.includes(targetTower) ? [targetTower] : towers;

  const result = relevantTowers.map(tower => {
    const towerBills = allBills.filter(b => matchesTower(b.apartment_code, tower));
    const totalBilled = towerBills.reduce((s, b) => s + b.total_amount, 0);
    const paidBills = towerBills.filter(b => b.status === 'Paid');
    const totalCollected = paidBills.reduce((s, b) => s + b.total_amount, 0);
    const totalDebt = totalBilled - totalCollected;
    const rate = totalBilled > 0 ? ((totalCollected / totalBilled) * 100).toFixed(1) + '%' : '0%';
    const distinctUnits = new Set(towerBills.map((b) => b.apartment_code)).size;
    const unpaidUnits = new Set(towerBills.filter((b) => b.status !== 'Paid').map((b) => b.apartment_code)).size;

    return {
      tower,
      total_units: distinctUnits,
      total_billed: totalBilled,
      total_collected: totalCollected,
      total_debt: totalDebt,
      collection_rate: rate,
      unpaid_count: unpaidUnits
    };
  });

  return {
    towers: result,
    summary: {
      total_billed: result.reduce((s, r) => s + r.total_billed, 0),
      total_collected: result.reduce((s, r) => s + r.total_collected, 0),
      total_debt: result.reduce((s, r) => s + r.total_debt, 0),
    }
  };
}

async function queryTopDebtors(limit: number = 5) {
  const allBills = await listBillsWithDetailsDb();
  const unpaid = allBills.filter(
    (b) => b.status === 'Unpaid' || b.status === 'Overdue' || b.status === 'Partial'
  );

  // Aggregate by apartment
  const aptMap = new Map<string, { apt_code: string; owner_name: string; total_debt: number; bill_count: number; oldest_due_date: string }>();

  for (const b of unpaid) {
    const existing = aptMap.get(b.apartment_code) || {
      apt_code: b.apartment_code,
      owner_name: maskName(b.owner_name),
      total_debt: 0,
      bill_count: 0,
      oldest_due_date: b.due_date
    };
    existing.total_debt += b.total_amount;
    existing.bill_count += 1;
    if (new Date(b.due_date) < new Date(existing.oldest_due_date)) {
      existing.oldest_due_date = b.due_date;
    }
    aptMap.set(b.apartment_code, existing);
  }

  const sorted = Array.from(aptMap.values())
    .sort((a, b) => b.total_debt - a.total_debt)
    .slice(0, limit);

  return sorted.map((d, index) => {
    const daysOverdue = Math.max(0, Math.floor((Date.now() - new Date(d.oldest_due_date).getTime()) / (1000 * 60 * 60 * 24)));
    return {
      rank: index + 1,
      apt_code: d.apt_code,
      owner_masked: d.owner_name,
      total_debt: d.total_debt,
      unpaid_periods: d.bill_count,
      days_overdue: daysOverdue,
      urgency: daysOverdue > 15 ? 'CAO (Cần cắt dịch vụ)' : daysOverdue > 5 ? 'TRUNG BÌNH' : 'NHẸ'
    };
  });
}

function maskName(name: string): string {
  if (!name) return 'Cư Dân';
  const parts = name.trim().split(' ');
  if (parts.length <= 1) return name;
  return parts[0] + ' *** ' + parts[parts.length - 1];
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const json = await req.json().catch(() => ({}));
    const parsed = QuerySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ success: false, message: 'Câu hỏi không hợp lệ' }, { status: 400 });
    }

    const { query, lang } = parsed.data;
    const isEn = lang === 'en';
    const lowerQuery = query.toLowerCase();
    const realtimeBlock = buildAiRealtimeContextBlock();
    const aiDisclaimer = isEn
      ? 'AI-assisted summary based on official building billing records; please cross-check with the main ledger.'
      : 'Nội dung do AI hỗ trợ tổng hợp từ sổ thu phí chính thức, vui lòng đối chiếu bảng kê gốc khi cần.';

    const isDebtorFocus =
      lowerQuery.includes('top') ||
      lowerQuery.includes('nợ lâu') ||
      lowerQuery.includes('nợ nhiều') ||
      lowerQuery.includes('con nợ') ||
      lowerQuery.includes('chưa nộp') ||
      lowerQuery.includes('overdue') ||
      lowerQuery.includes('unpaid') ||
      lowerQuery.includes('nhắc');

    let towerHint: string | undefined = undefined;
    if (lowerQuery.includes('bs-07') || lowerQuery.includes('bs07')) towerHint = 'BS-07';
    else if (lowerQuery.includes('bs-08') || lowerQuery.includes('bs08')) towerHint = 'BS-08';
    else if (lowerQuery.includes('bs-09') || lowerQuery.includes('bs09')) towerHint = 'BS-09';
    else if (lowerQuery.includes('bs-10') || lowerQuery.includes('bs10')) towerHint = 'BS-10';

    const matchNum = lowerQuery.match(/\b([1-9]|10)\b/);
    const debtorLimit = matchNum ? parseInt(matchNum[1], 10) : 5;

    const [debtData, debtors] = await Promise.all([
      queryTowerDebtSummary(towerHint),
      queryTopDebtors(debtorLimit),
    ]);

    const fmtMoney = (n: number) =>
      isEn ? `${Math.round(n).toLocaleString('en-US')} VND` : `${Math.round(n).toLocaleString('vi-VN')} đ`;

    const rateOverall =
      debtData.summary.total_billed > 0
        ? ((debtData.summary.total_collected / debtData.summary.total_billed) * 100).toFixed(1) + '%'
        : '0%';

    const aiPromptSystem = [
      isEn
        ? 'You are a concise, sharp Financial Operations Assistant for Skyline Smart Residence (The Tropical BS-07..BS-10).'
        : 'Bạn là Trợ lý Tài chính thông minh hỗ trợ Ban Quản Lý chung cư Skyline Smart Residence (The Tropical BS-07..BS-10).',
      realtimeBlock,
      isEn
        ? 'RULES: Answer the manager question directly and naturally in English using ONLY the exact verified figures below. Give 1-2 practical operational observations/recommendations. NEVER invent numbers. NEVER mention SQL, database, code, tools, functions, prompts, or JSON.'
        : 'QUY TẮC: Trả lời trực tiếp, tự nhiên, súc tích bằng tiếng Việt dựa HOÀN TOÀN vào số liệu thực tế dưới đây. Đưa thêm 1–2 nhận xét hoặc gợi ý hành động thiết thực cho Ban Quản Lý. TUYỆT ĐỐI không bịa số liệu, không nhắc tới SQL, cơ sở dữ liệu, hàm gọi, code hay thuật ngữ kỹ thuật.',
    ].join('\n');

    const aiPromptUser = [
      `Câu hỏi của Ban Quản Lý: ${query}`,
      `Tổng hợp theo tòa (${towerHint || 'BS-07..BS-10'}): ${JSON.stringify(debtData)}`,
      `Top căn hộ chưa hoàn tất thanh toán (đã che thông tin cá nhân): ${JSON.stringify(debtors)}`,
    ].join('\n\n');

    const aiNarrative = await generateText({
      system: aiPromptSystem,
      user: aiPromptUser,
      temperature: 0.35,
      maxOutputTokens: 600,
    });

    if (isDebtorFocus) {
      const headers = isEn
        ? ['Rank', 'Unit', 'Owner', 'Balance', 'Periods', 'Overdue', 'Priority']
        : ['Hạng', 'Căn Hộ', 'Chủ Hộ', 'Tổng Nợ (VNĐ)', 'Số Kỳ', 'Quá Hạn', 'Mức Độ'];
      const rows = debtors.map((d) => [
        `#${d.rank}`,
        d.apt_code,
        d.owner_masked,
        fmtMoney(d.total_debt),
        isEn ? `${d.unpaid_periods} mo` : `${d.unpaid_periods} kỳ`,
        isEn ? `${d.days_overdue} days` : `${d.days_overdue} ngày`,
        isEn
          ? d.days_overdue > 15
            ? 'HIGH'
            : d.days_overdue > 5
            ? 'MEDIUM'
            : 'LOW'
          : d.urgency,
      ]);

      const totalDebtTop = debtors.reduce((s, d) => s + d.total_debt, 0);
      const fallbackText = isEn
        ? `Here are the top ${debtors.length} apartments with the highest pending balances (total ${fmtMoney(totalDebtTop)}). Resident details are masked for privacy; please prioritize follow-up based on overdue duration.`
        : `Hiện có ${debtors.length} căn hộ cần ưu tiên theo dõi với tổng công nợ **${fmtMoney(totalDebtTop)}**. Ban Quản Lý nên ưu tiên gửi nhắc phí trước cho nhóm quá hạn lâu ngày.`;

      return NextResponse.json({
        success: true,
        tool_called: 'getTopDebtors',
        report_label: isEn ? 'Overdue Priority List' : 'Danh Sách Ưu Tiên Nhắc Phí',
        answer: aiNarrative.ok && aiNarrative.text.trim() ? aiNarrative.text.trim() : fallbackText,
        table: { headers, rows },
        ai_disclaimer: aiDisclaimer,
      });
    }

    const headers = isEn
      ? ['Tower', 'Units', 'Total Billed', 'Collected', 'Outstanding', 'Collection Rate', 'Unpaid Units']
      : ['Tòa Nhà', 'Số Căn', 'Tổng Phải Thu', 'Đã Thu Được', 'Còn Chưa Thu', 'Tỷ Lệ Thu', 'Căn Chưa Nộp'];
    const rows = debtData.towers.map((t) => [
      t.tower,
      isEn ? `${t.total_units} units` : `${t.total_units} căn`,
      fmtMoney(t.total_billed),
      fmtMoney(t.total_collected),
      fmtMoney(t.total_debt),
      t.collection_rate,
      isEn ? `${t.unpaid_count} units` : `${t.unpaid_count} căn`,
    ]);

    const targetDesc = towerHint
      ? isEn
        ? `Tower **${towerHint}**`
        : `tòa **${towerHint}**`
      : isEn
      ? 'all towers **BS-07 to BS-10**'
      : 'toàn bộ 4 tòa **BS-07 đến BS-10**';

    const fallbackText = isEn
      ? `Collection progress for ${targetDesc}: **${fmtMoney(debtData.summary.total_collected)}** collected out of **${fmtMoney(debtData.summary.total_billed)}** (${rateOverall}), leaving **${fmtMoney(debtData.summary.total_debt)}** outstanding.`
      : `Tiến độ thu phí ${targetDesc}: đã thu **${fmtMoney(debtData.summary.total_collected)}** / **${fmtMoney(debtData.summary.total_billed)}** (${rateOverall}), còn **${fmtMoney(debtData.summary.total_debt)}** chưa hoàn tất thanh toán.`;

    return NextResponse.json({
      success: true,
      tool_called: 'getTowerDebtSummary',
      report_label: isEn ? 'Tower Collection Summary' : 'Tổng Hợp Thu Phí Theo Tòa',
      answer: aiNarrative.ok && aiNarrative.text.trim() ? aiNarrative.text.trim() : fallbackText,
      table: { headers, rows },
      ai_disclaimer: aiDisclaimer,
    });

  } catch (err: unknown) {
    console.error('Admin Report API error:', err);
    return NextResponse.json(
      { success: false, message: 'Không thể tổng hợp báo cáo lúc này, vui lòng thử lại sau.' },
      { status: 500 }
    );
  }
}
