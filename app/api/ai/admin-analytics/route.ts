import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { listBillsWithDetailsDb } from '@/lib/server/billingDb';
import { listTicketsDb, listTechniciansDb } from '@/lib/server/ticketDb';
import { listApartmentsDb } from '@/lib/server/apartmentDb';
import { listVisitorPassesDb } from '@/lib/server/visitorDb';
import { listEkycSubmissionsDb } from '@/lib/server/ekycDb';
import { listParkingSlotsDb } from '@/lib/server/parkingDb';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { generateText } from '@/lib/server/ai/gemini';
import { buildAiRealtimeContextBlock } from '@/lib/realtimeClock';
import { getEffectiveVisitorPassStatus, isVisitorPassOverstay } from '@/lib/validationUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const AskSchema = z.object({
  question: z.string().trim().min(2, 'Vui lòng nhập nội dung cần phân tích.').max(600),
  lang: z.enum(['vi', 'en']).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(1500),
      })
    )
    .max(8)
    .optional(),
});

function matchesTower(aptCode: string, tower: string): boolean {
  const upper = (aptCode || '').trim().toUpperCase();
  const compact = tower.replace('-', '');
  if (tower === 'BS-07') {
    return (
      upper.startsWith('BS-07') ||
      upper.startsWith('BS07') ||
      (!upper.startsWith('BS-') && !upper.startsWith('BS0'))
    );
  }
  return upper.startsWith(tower) || upper.startsWith(compact);
}

function maskOwnerName(name?: string | null): string {
  if (!name) return 'Cư dân';
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name;
  return `${parts[0]} *** ${parts[parts.length - 1]}`;
}

export interface AdminOperationalSnapshot {
  generatedAt: string;
  finance: {
    totalBilled: number;
    totalCollected: number;
    totalOutstanding: number;
    collectionRatePct: number;
    unpaidBillsCount: number;
    anomalyBillsCount: number;
    byTower: Array<{
      tower: string;
      billed: number;
      collected: number;
      outstanding: number;
      ratePct: number;
      unpaidUnits: number;
    }>;
    topDebtors: Array<{
      aptCode: string;
      ownerMasked: string;
      totalDebt: number;
      unpaidPeriods: number;
      overdueDays: number;
    }>;
  };
  maintenance: {
    totalTickets: number;
    openCount: number;
    assignedCount: number;
    inProgressCount: number;
    resolvedCount: number;
    urgentOpenCount: number;
    byCategory: Array<{ category: string; open: number; total: number }>;
    techniciansTotal: number;
    techniciansAvailable: number;
    techniciansBusy: number;
    technicianLoad: Array<{ name: string; specialty: string; status: string; activeTickets: number }>;
  };
  occupancyAndSecurity: {
    totalApartments: number;
    occupiedApartments: number;
    vacantApartments: number;
    maintenanceApartments: number;
    occupancyRatePct: number;
    pendingEkycCount: number;
    visitorsInsideCount: number;
    visitorsOverstayCount: number;
    visitorsExpectedCount: number;
    visitorsIdVerifiedCount: number;
  };
  infrastructure: {
    parkingTotal: number;
    parkingOccupied: number;
    parkingAvailable: number;
    parkingOccupancyPct: number;
    devicesTotal: number;
    devicesWarningOrError: number;
    devicesNormal: number;
    warningDevices: Array<{ name: string; location: string; status: string }>;
  };
}

async function buildOperationalSnapshot(): Promise<AdminOperationalSnapshot> {
  const [bills, tickets, technicians, apartments, visitors, ekycRequests, parkingSlots, devicesRes] =
    await Promise.all([
      listBillsWithDetailsDb().catch(() => []),
      listTicketsDb().catch(() => []),
      listTechniciansDb().catch(() => []),
      listApartmentsDb().catch(() => []),
      listVisitorPassesDb({ limit: 200 }).catch(() => []),
      listEkycSubmissionsDb().catch(() => []),
      listParkingSlotsDb().catch(() => []),
      supabaseAdmin
        .from('building_devices')
        .select('id, name, location, status')
        .limit(200)
        .then((r) => (r.error ? [] : r.data ?? []), () => []),
    ]);

  const activeBills = bills.filter((b) => b.status !== 'Draft');
  const totalBilled = activeBills.reduce((s, b) => s + b.total_amount, 0);
  const totalCollected = activeBills
    .filter((b) => b.status === 'Paid')
    .reduce((s, b) => s + b.total_amount, 0);
  const totalOutstanding = Math.max(0, totalBilled - totalCollected);
  const collectionRatePct = totalBilled > 0 ? Number(((totalCollected / totalBilled) * 100).toFixed(1)) : 0;
  const unpaidBills = activeBills.filter((b) => b.status !== 'Paid');
  const anomalyBillsCount = activeBills.filter((b) => b.has_ai_anomaly).length;

  const towers = ['BS-07', 'BS-08', 'BS-09', 'BS-10'];
  const byTower = towers.map((tower) => {
    const tBills = activeBills.filter((b) => matchesTower(b.apartment_code, tower));
    const billed = tBills.reduce((s, b) => s + b.total_amount, 0);
    const collected = tBills.filter((b) => b.status === 'Paid').reduce((s, b) => s + b.total_amount, 0);
    const outstanding = Math.max(0, billed - collected);
    const ratePct = billed > 0 ? Number(((collected / billed) * 100).toFixed(1)) : 0;
    const unpaidUnits = new Set(tBills.filter((b) => b.status !== 'Paid').map((b) => b.apartment_code)).size;
    return { tower, billed, collected, outstanding, ratePct, unpaidUnits };
  });

  const debtorMap = new Map<
    string,
    { aptCode: string; ownerMasked: string; totalDebt: number; unpaidPeriods: number; oldestDue: string }
  >();
  for (const b of unpaidBills) {
    const cur = debtorMap.get(b.apartment_code) || {
      aptCode: b.apartment_code,
      ownerMasked: maskOwnerName(b.owner_name),
      totalDebt: 0,
      unpaidPeriods: 0,
      oldestDue: b.due_date,
    };
    cur.totalDebt += b.total_amount;
    cur.unpaidPeriods += 1;
    if (b.due_date && cur.oldestDue && new Date(b.due_date) < new Date(cur.oldestDue)) {
      cur.oldestDue = b.due_date;
    }
    debtorMap.set(b.apartment_code, cur);
  }

  const nowMs = Date.now();
  const topDebtors = Array.from(debtorMap.values())
    .sort((a, b) => b.totalDebt - a.totalDebt)
    .slice(0, 6)
    .map((d) => ({
      aptCode: d.aptCode,
      ownerMasked: d.ownerMasked,
      totalDebt: d.totalDebt,
      unpaidPeriods: d.unpaidPeriods,
      overdueDays: d.oldestDue
        ? Math.max(0, Math.floor((nowMs - new Date(d.oldestDue).getTime()) / (1000 * 60 * 60 * 24)))
        : 0,
    }));

  const openTickets = tickets.filter((t) => t.status === 'Open');
  const assignedTickets = tickets.filter((t) => t.status === 'Assigned');
  const inProgressTickets = tickets.filter((t) => t.status === 'In_Progress');
  const resolvedTickets = tickets.filter((t) => t.status === 'Resolved');
  const activeWorkTickets = tickets.filter((t) => t.status !== 'Resolved');
  const urgentOpenCount = activeWorkTickets.filter((t) => (t.ai_priority ?? 3) <= 2).length;

  const catMap = new Map<string, { category: string; open: number; total: number }>();
  for (const t of tickets) {
    const cat = t.ai_category || 'Khác';
    const cur = catMap.get(cat) || { category: cat, open: 0, total: 0 };
    cur.total += 1;
    if (t.status !== 'Resolved') cur.open += 1;
    catMap.set(cat, cur);
  }
  const byCategory = Array.from(catMap.values()).sort((a, b) => b.open - a.open || b.total - a.total);

  const technicianLoad = technicians.map((tech) => {
    const count = activeWorkTickets.filter(
      (t) =>
        t.assigned_technician_id === tech.id ||
        (t.assigned_technician && t.assigned_technician.toLowerCase().includes(tech.name.toLowerCase()))
    ).length;
    return {
      name: tech.name,
      specialty: tech.specialty,
      status: tech.status,
      activeTickets: count,
    };
  });

  const occupiedApartments = apartments.filter((a) => a.status === 'OCCUPIED').length;
  const vacantApartments = apartments.filter((a) => a.status === 'VACANT').length;
  const maintenanceApartments = apartments.filter((a) => a.status === 'MAINTENANCE').length;
  const occupancyRatePct =
    apartments.length > 0 ? Number(((occupiedApartments / apartments.length) * 100).toFixed(1)) : 0;

  const pendingEkycCount = ekycRequests.filter(
    (r) => r.status === 'PENDING' || r.status === 'PENDING_OWNER'
  ).length;

  let visitorsInsideCount = 0;
  let visitorsOverstayCount = 0;
  let visitorsExpectedCount = 0;
  let visitorsIdVerifiedCount = 0;
  for (const v of visitors) {
    const st = getEffectiveVisitorPassStatus(v, nowMs);
    if (st === 'CHECKED_IN') visitorsInsideCount += 1;
    if (st === 'ACTIVE') visitorsExpectedCount += 1;
    if (isVisitorPassOverstay(v, nowMs)) visitorsOverstayCount += 1;
    if (v.idVerified) visitorsIdVerifiedCount += 1;
  }

  const parkingOccupied = parkingSlots.filter((p) => p.status === 'OCCUPIED').length;
  const parkingAvailable = parkingSlots.filter((p) => p.status === 'AVAILABLE').length;
  const parkingOccupancyPct =
    parkingSlots.length > 0 ? Number(((parkingOccupied / parkingSlots.length) * 100).toFixed(1)) : 0;

  const devicesList = Array.isArray(devicesRes) ? devicesRes : [];
  const warningDevices = devicesList
    .filter((d) => {
      const s = String(d.status || '').toUpperCase();
      return s !== 'ONLINE' && s !== 'NORMAL' && s !== 'OPERATIONAL' && s !== 'GOOD';
    })
    .map((d) => ({
      name: String(d.name || 'Thiết bị'),
      location: String(d.location || 'Khu kỹ thuật'),
      status: String(d.status || 'Cảnh báo'),
    }));

  return {
    generatedAt: new Date().toISOString(),
    finance: {
      totalBilled,
      totalCollected,
      totalOutstanding,
      collectionRatePct,
      unpaidBillsCount: unpaidBills.length,
      anomalyBillsCount,
      byTower,
      topDebtors,
    },
    maintenance: {
      totalTickets: tickets.length,
      openCount: openTickets.length,
      assignedCount: assignedTickets.length,
      inProgressCount: inProgressTickets.length,
      resolvedCount: resolvedTickets.length,
      urgentOpenCount,
      byCategory,
      techniciansTotal: technicians.length,
      techniciansAvailable: technicians.filter((t) => t.status === 'AVAILABLE').length,
      techniciansBusy: technicians.filter((t) => t.status === 'BUSY').length,
      technicianLoad,
    },
    occupancyAndSecurity: {
      totalApartments: apartments.length,
      occupiedApartments,
      vacantApartments,
      maintenanceApartments,
      occupancyRatePct,
      pendingEkycCount,
      visitorsInsideCount,
      visitorsOverstayCount,
      visitorsExpectedCount,
      visitorsIdVerifiedCount,
    },
    infrastructure: {
      parkingTotal: parkingSlots.length,
      parkingOccupied,
      parkingAvailable,
      parkingOccupancyPct,
      devicesTotal: devicesList.length,
      devicesWarningOrError: warningDevices.length,
      devicesNormal: Math.max(0, devicesList.length - warningDevices.length),
      warningDevices: warningDevices.slice(0, 6),
    },
  };
}

function buildContextTable(
  question: string,
  snapshot: AdminOperationalSnapshot,
  isEn: boolean
): { topicLabel: string; table?: { headers: string[]; rows: (string | number)[][] } } {
  const q = question.toLowerCase();
  const fmtMoney = (n: number) =>
    isEn ? `${Math.round(n).toLocaleString('en-US')} VND` : `${Math.round(n).toLocaleString('vi-VN')} đ`;

  if (q.includes('top') || q.includes('nợ lâu') || q.includes('quá hạn') || q.includes('nhắc phí') || q.includes('overdue')) {
    return {
      topicLabel: isEn ? 'Receivables Priority Analysis' : 'Phân Tích Ưu Tiên Thu Công Nợ',
      table: snapshot.finance.topDebtors.length > 0
        ? {
            headers: isEn
              ? ['Unit', 'Owner', 'Outstanding', 'Periods', 'Overdue']
              : ['Căn Hộ', 'Chủ Hộ', 'Công Nợ', 'Số Kỳ', 'Quá Hạn'],
            rows: snapshot.finance.topDebtors.map((d) => [
              d.aptCode,
              d.ownerMasked,
              fmtMoney(d.totalDebt),
              isEn ? `${d.unpaidPeriods} mo` : `${d.unpaidPeriods} kỳ`,
              isEn ? `${d.overdueDays} days` : `${d.overdueDays} ngày`,
            ]),
          }
        : undefined,
    };
  }

  if (q.includes('kỹ thuật') || q.includes('bảo trì') || q.includes('sửa chữa') || q.includes('ktv') || q.includes('maintenance') || q.includes('technician')) {
    return {
      topicLabel: isEn ? 'Technical Operations & Workload' : 'Phân Tích Kỹ Thuật & Tải KTV',
      table: snapshot.maintenance.technicianLoad.length > 0
        ? {
            headers: isEn
              ? ['Technician', 'Specialty', 'Status', 'Active Jobs']
              : ['Kỹ Thuật Viên', 'Chuyên Môn', 'Trạng Thái', 'Phiếu Đang Xử Lý'],
            rows: snapshot.maintenance.technicianLoad.map((t) => [
              t.name,
              t.specialty,
              t.status === 'AVAILABLE'
                ? isEn ? 'Available' : 'Sẵn sàng'
                : t.status === 'BUSY'
                ? isEn ? 'Busy' : 'Đang xử lý ca'
                : isEn ? 'Off duty' : 'Nghỉ ca',
              t.activeTickets,
            ]),
          }
        : undefined,
    };
  }

  if (q.includes('an ninh') || q.includes('khách') || q.includes('ekyc') || q.includes('thiết bị') || q.includes('bãi đỗ') || q.includes('security') || q.includes('parking')) {
    return {
      topicLabel: isEn ? 'Security, Parking & Equipment Audit' : 'Kiểm Tra An Ninh, Bãi Xe & Thiết Bị',
      table: {
        headers: isEn ? ['Area', 'Current Metric', 'Attention Needed'] : ['Hạng Mục', 'Chỉ Số Hiện Tại', 'Cần Lưu Ý'],
        rows: [
          [
            isEn ? 'Visitors Inside' : 'Khách Đang Trong Tòa',
            `${snapshot.occupancyAndSecurity.visitorsInsideCount}`,
            snapshot.occupancyAndSecurity.visitorsOverstayCount > 0
              ? isEn
                ? `${snapshot.occupancyAndSecurity.visitorsOverstayCount} overstay`
                : `${snapshot.occupancyAndSecurity.visitorsOverstayCount} khách quá giờ`
              : isEn ? 'Normal' : 'Ổn định',
          ],
          [
            isEn ? 'Pending ID Reviews' : 'Hồ Sơ Định Danh Chờ Duyệt',
            `${snapshot.occupancyAndSecurity.pendingEkycCount}`,
            snapshot.occupancyAndSecurity.pendingEkycCount > 0
              ? isEn ? 'Needs approval' : 'Cần BQL duyệt'
              : isEn ? 'All cleared' : 'Đã xử lý hết',
          ],
          [
            isEn ? 'Parking B1/B2' : 'Bãi Đỗ Xe B1/B2',
            `${snapshot.infrastructure.parkingOccupied}/${snapshot.infrastructure.parkingTotal} (${snapshot.infrastructure.parkingOccupancyPct}%)`,
            isEn
              ? `${snapshot.infrastructure.parkingAvailable} bays free`
              : `Còn ${snapshot.infrastructure.parkingAvailable} chỗ trống`,
          ],
          [
            isEn ? 'Building Equipment' : 'Thiết Bị Tòa Nhà',
            `${snapshot.infrastructure.devicesNormal}/${snapshot.infrastructure.devicesTotal}`,
            snapshot.infrastructure.devicesWarningOrError > 0
              ? isEn
                ? `${snapshot.infrastructure.devicesWarningOrError} warning(s)`
                : `${snapshot.infrastructure.devicesWarningOrError} thiết bị cần kiểm tra`
              : isEn ? 'All operational' : 'Vận hành ổn định',
          ],
        ],
      },
    };
  }

  return {
    topicLabel: isEn ? 'Executive Operations Overview' : 'Phân Tích Vận Hành Toàn Khu',
    table: {
      headers: isEn
        ? ['Tower', 'Total Billed', 'Collected', 'Outstanding', 'Rate', 'Unpaid Units']
        : ['Tòa Nhà', 'Tổng Phải Thu', 'Đã Thu', 'Còn Chưa Thu', 'Tỷ Lệ Thu', 'Căn Chưa Nộp'],
      rows: snapshot.finance.byTower.map((t) => [
        t.tower,
        fmtMoney(t.billed),
        fmtMoney(t.collected),
        fmtMoney(t.outstanding),
        `${t.ratePct}%`,
        isEn ? `${t.unpaidUnits} units` : `${t.unpaidUnits} căn`,
      ]),
    },
  };
}

function buildFallbackSummary(snapshot: AdminOperationalSnapshot, isEn: boolean): string {
  const fmtMoney = (n: number) =>
    isEn ? `${Math.round(n).toLocaleString('en-US')} VND` : `${Math.round(n).toLocaleString('vi-VN')} đ`;
  const activeTickets =
    snapshot.maintenance.openCount + snapshot.maintenance.assignedCount + snapshot.maintenance.inProgressCount;

  if (isEn) {
    return [
      `Current building operations snapshot across The Tropical (BS-07 to BS-10):`,
      `- **Billing & Collections:** ${fmtMoney(snapshot.finance.totalCollected)} collected out of ${fmtMoney(snapshot.finance.totalBilled)} (${snapshot.finance.collectionRatePct}%), with ${snapshot.finance.unpaidBillsCount} unpaid bills (${fmtMoney(snapshot.finance.totalOutstanding)}).`,
      `- **Maintenance Desk:** ${activeTickets} active ticket(s) (${snapshot.maintenance.urgentOpenCount} high priority); ${snapshot.maintenance.techniciansAvailable}/${snapshot.maintenance.techniciansTotal} technicians currently available.`,
      `- **Security & Reviews:** ${snapshot.occupancyAndSecurity.visitorsInsideCount} guest(s) inside (${snapshot.occupancyAndSecurity.visitorsOverstayCount} overstay) and ${snapshot.occupancyAndSecurity.pendingEkycCount} resident verification dossier(s) pending.`,
      `- **Infrastructure:** Parking occupancy at ${snapshot.infrastructure.parkingOccupancyPct}%; ${snapshot.infrastructure.devicesWarningOrError} building equipment item(s) flagged for inspection.`,
    ].join('\n');
  }

  return [
    `Tổng hợp nhanh tình hình vận hành 4 tòa The Tropical (BS-07 đến BS-10):`,
    `- **Tài chính & Thu phí:** Đã thu **${fmtMoney(snapshot.finance.totalCollected)}** / **${fmtMoney(snapshot.finance.totalBilled)}** (${snapshot.finance.collectionRatePct}%), còn **${snapshot.finance.unpaidBillsCount} hóa đơn** chưa thu (**${fmtMoney(snapshot.finance.totalOutstanding)}**).`,
    `- **Kỹ thuật & Bảo trì:** Hiện có **${activeTickets} phiếu** đang xử lý (${snapshot.maintenance.urgentOpenCount} ca ưu tiên cao); **${snapshot.maintenance.techniciansAvailable}/${snapshot.maintenance.techniciansTotal} kỹ thuật viên** đang sẵn sàng nhận ca.`,
    `- **An ninh & Định danh:** Có **${snapshot.occupancyAndSecurity.visitorsInsideCount} khách** đang ở trong tòa (${snapshot.occupancyAndSecurity.visitorsOverstayCount} khách quá giờ) và **${snapshot.occupancyAndSecurity.pendingEkycCount} hồ sơ** chờ duyệt.`,
    `- **Hạ tầng & Bãi xe:** Bãi đỗ xe lấp đầy **${snapshot.infrastructure.parkingOccupancyPct}%**; có **${snapshot.infrastructure.devicesWarningOrError} thiết bị** cần kiểm tra kỹ thuật.`,
  ].join('\n');
}

export async function GET() {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const snapshot = await buildOperationalSnapshot();
    return NextResponse.json({ success: true, snapshot });
  } catch (err: unknown) {
    console.error('Admin AI Analytics GET error:', err);
    return NextResponse.json(
      { success: false, message: 'Không thể tải chỉ số vận hành lúc này.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const allowed = await checkRateLimit(`ai_admin:${guard.session.authUserId}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Bạn gửi quá nhiều yêu cầu phân tích. Vui lòng thử lại sau 1 phút.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = AskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: parsed.error.issues[0]?.message || 'Nội dung câu hỏi chưa hợp lệ.' },
        { status: 400 }
      );
    }

    const { question, lang, history } = parsed.data;
    const isEn = lang === 'en';
    const snapshot = await buildOperationalSnapshot();
    const { topicLabel, table } = buildContextTable(question, snapshot, isEn);
    const realtimeBlock = buildAiRealtimeContextBlock();

    const historyBlock =
      Array.isArray(history) && history.length > 0
        ? history
            .slice(-6)
            .map((h) => `${h.role === 'user' ? 'Ban Quản Lý' : 'AI Phân Tích'}: ${h.text.slice(0, 260)}`)
            .join('\n')
        : '';

    const systemPrompt = [
      isEn
        ? 'You are the dedicated Building Operations AI Analyst exclusively for the Management Board (BQL) of Skyline Smart Residence (The Tropical BS-07..BS-10).'
        : 'Bạn là Chuyên gia Phân tích Vận hành AI dành riêng cho Ban Quản Lý (BQL) chung cư Skyline Smart Residence (4 tòa The Tropical BS-07..BS-10).',
      realtimeBlock,
      isEn
        ? [
            'STRICT SCOPE & STYLE:',
            '1. Focus ONLY on building management operations: collections & receivables, maintenance backlog & technician dispatch, visitor security & overstays, pending resident reviews, occupancy, parking capacity, and building equipment health.',
            '2. If asked a non-management / personal resident question (like personal smart-home switch or off-topic coding), politely remind that this workspace is dedicated to Building Management operations analytics.',
            '3. Ground every number strictly in the real operational snapshot provided. Never invent numbers.',
            '4. Write clearly, naturally, and insightfully in English with 2-4 crisp bullet points and 1-2 actionable management recommendations.',
            '5. NEVER mention SQL, database, API, JSON, code, prompts, functions, or raw enum status names.',
          ].join('\n')
        : [
            'PHẠM VI & PHONG CÁCH BẮT BUỘC:',
            '1. CHỈ tập trung phân tích nghiệp vụ Ban Quản Lý: tiến độ thu phí & công nợ theo tòa, tồn đọng kỹ thuật & tải kỹ thuật viên, an ninh khách thăm quá giờ, hồ sơ chờ duyệt, tỷ lệ lấp đầy căn hộ, bãi đỗ xe và sức khỏe thiết bị tòa nhà.',
            '2. Nếu câu hỏi thuộc nhu cầu cá nhân cư dân hoặc ngoài phạm vi vận hành tòa nhà, hãy lịch sự nhắc rằng khu vực này chuyên phục vụ phân tích điều hành cho Ban Quản Lý.',
            '3. Mọi con số phải bám sát 100% số liệu thực tế được cung cấp. Tuyệt đối không bịa số.',
            '4. Trình bày tự nhiên, sắc sảo, súc tích bằng tiếng Việt với 2–4 gạch đầu dòng trọng tâm và 1–2 khuyến nghị hành động cụ thể cho Ban Quản Lý.',
            '5. TUYỆT ĐỐI không nhắc tới SQL, cơ sở dữ liệu, API, JSON, code, prompt, hàm gọi hay mã trạng thái tiếng Anh thô.',
          ].join('\n'),
    ].join('\n');

    const userPrompt = [
      `Dữ liệu vận hành thực tế toàn khu:\n${JSON.stringify(snapshot)}`,
      historyBlock ? `Trao đổi trước đó:\n${historyBlock}` : '',
      `Yêu cầu phân tích từ Ban Quản Lý (${isEn ? 'EN' : 'VI'}): ${question}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const aiRes = await generateText({
      system: systemPrompt,
      user: userPrompt,
      temperature: 0.35,
      maxOutputTokens: 700,
    });

    const isFallback = !aiRes.ok || !aiRes.text.trim();
    const answer = !isFallback ? aiRes.text.trim() : buildFallbackSummary(snapshot, isEn);

    return NextResponse.json({
      success: true,
      topicLabel,
      answer,
      table,
      snapshot,
      isFallback,
    });
  } catch (err: unknown) {
    console.error('Admin AI Analytics POST error:', err);
    return NextResponse.json(
      { success: false, message: 'Không thể hoàn tất phân tích AI lúc này, vui lòng thử lại.' },
      { status: 500 }
    );
  }
}
