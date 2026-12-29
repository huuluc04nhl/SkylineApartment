import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { BillRecord, MeterReadingRecord } from '@/lib/db/schema';
import {
  DEFAULT_RECENT_BILLING_MONTHS,
  compareBillsNewestFirst,
  getRecentBillingWindow,
  isBillInRecentWindow,
} from '@/lib/billingPeriod';

export type BillingScope = 'recent' | 'archive' | 'all';

interface JoinedBillDetailRow {
  id: string;
  bill_id: string;
  service_type: string;
  service_name: string;
  usage: number | null;
  unit: string | null;
  unit_price: number | null;
  total_line_amount: number;
  ai_anomaly: boolean | null;
  anomaly_reason: string | null;
}

function mapBillRowToRecord(
  b: Record<string, any>,
  detailsRows?: JoinedBillDetailRow[] | null
): BillRecord {
  const detailsList = Array.isArray(detailsRows)
    ? detailsRows
    : Array.isArray(b.bill_details)
      ? (b.bill_details as JoinedBillDetailRow[])
      : [];

  return {
    id: b.id,
    apt_code: b.apartment_code,
    apartment_code: b.apartment_code,
    owner_name: b.owner_name,
    billing_month: b.billing_month,
    due_date: b.due_date,
    total_amount: b.total_amount,
    status: (b.status || 'Unpaid') as BillRecord['status'],
    payment_method: (b.payment_method as BillRecord['payment_method']) ?? null,
    payment_status: b.payment_status ?? null,
    transaction_ref: b.transaction_ref ?? null,
    confirmed_by: b.confirmed_by ?? null,
    confirmed_at: b.confirmed_at ?? null,
    last_payment_error: b.last_payment_error ?? null,
    payment_qr_url: b.payment_qr_url ?? undefined,
    invoice_pdf_url: b.invoice_pdf_url ?? undefined,
    has_ai_anomaly: Boolean(b.has_ai_anomaly),
    created_at: b.created_at ?? undefined,
    paid_at: b.paid_at ?? null,
    details: detailsList.map((d) => ({
      id: d.id,
      bill_id: d.bill_id,
      service_type: d.service_type,
      service_name: d.service_name,
      usage: d.usage ?? undefined,
      unit: d.unit ?? undefined,
      unit_price: d.unit_price ?? undefined,
      total_line_amount: d.total_line_amount,
      ai_anomaly: d.ai_anomaly ?? false,
      anomaly_reason: d.anomaly_reason ?? undefined,
    })),
  };
}

export interface ScopedBillsResult {
  bills: BillRecord[];
  archiveCount: number;
  recentMonths: string[];
  scope: BillingScope;
}

/**
 * Tối ưu truy vấn hóa đơn bằng 1 lần join (`bills` + `bill_details`) kèm cửa sổ 3 tháng gần nhất
 * và đếm song song số lượng hóa đơn trong Kho Hóa Đơn Cũ mà không tải payload thừa.
 */
export async function listBillsScopedWithDetailsDb(
  aptCode?: string,
  options?: { scope?: BillingScope; months?: number }
): Promise<ScopedBillsResult> {
  const scope: BillingScope = options?.scope || 'recent';
  const monthsCount = Math.min(12, Math.max(1, options?.months ?? DEFAULT_RECENT_BILLING_MONTHS));
  const { recentMonthLabels } = getRecentBillingWindow(monthsCount);
  const cleanApt = aptCode ? aptCode.trim() : '';

  const buildBaseSelect = () => {
    let q = supabaseAdmin
      .from('bills')
      .select('*, bill_details(*)')
      .order('created_at', { ascending: false });
    if (cleanApt) {
      q = q.ilike('apartment_code', cleanApt);
    }
    return q;
  };

  if (scope === 'recent') {
    const inClause = `(${recentMonthLabels.map((m) => `"${m}"`).join(',')})`;
    let recentQuery = buildBaseSelect().in('billing_month', recentMonthLabels);
    let archiveCountQuery = supabaseAdmin
      .from('bills')
      .select('id', { count: 'exact', head: true })
      .not('billing_month', 'in', inClause);

    if (cleanApt) {
      archiveCountQuery = archiveCountQuery.ilike('apartment_code', cleanApt);
    }

    const [recentRes, countRes] = await Promise.all([recentQuery, archiveCountQuery]);
    if (recentRes.error) {
      throw new Error(`Supabase recent bills select error: ${recentRes.error.message}`);
    }

    const mapped = (recentRes.data || [])
      .map((row) => mapBillRowToRecord(row))
      .sort(compareBillsNewestFirst);

    return {
      bills: mapped,
      archiveCount: countRes.error ? 0 : (countRes.count ?? 0),
      recentMonths: recentMonthLabels,
      scope: 'recent',
    };
  }

  if (scope === 'archive') {
    const inClause = `(${recentMonthLabels.map((m) => `"${m}"`).join(',')})`;
    const archiveQuery = buildBaseSelect().not('billing_month', 'in', inClause);
    const { data, error } = await archiveQuery;
    if (error) {
      throw new Error(`Supabase archive bills select error: ${error.message}`);
    }

    const mapped = (data || [])
      .map((row) => mapBillRowToRecord(row))
      .filter((b) => !isBillInRecentWindow(b, monthsCount))
      .sort(compareBillsNewestFirst);

    return {
      bills: mapped,
      archiveCount: mapped.length,
      recentMonths: recentMonthLabels,
      scope: 'archive',
    };
  }

  // scope === 'all'
  const { data, error } = await buildBaseSelect();
  if (error) throw new Error(`Supabase bills select error: ${error.message}`);

  const mapped = (data || [])
    .map((row) => mapBillRowToRecord(row))
    .sort(compareBillsNewestFirst);
  const archiveCount = mapped.filter((b) => !isBillInRecentWindow(b, monthsCount)).length;

  return {
    bills: mapped,
    archiveCount,
    recentMonths: recentMonthLabels,
    scope: 'all',
  };
}

export async function listBillsWithDetailsDb(aptCode?: string): Promise<BillRecord[]> {
  const { bills } = await listBillsScopedWithDetailsDb(aptCode, { scope: 'all' });
  return bills;
}

export async function getBillWithDetailsByIdDb(billId: string): Promise<BillRecord | null> {
  const { data: b, error: billErr } = await supabaseAdmin
    .from('bills')
    .select('*')
    .eq('id', billId)
    .maybeSingle();

  if (billErr) throw new Error(`Supabase bill select error: ${billErr.message}`);
  if (!b) return null;

  const { data: details, error: detailsErr } = await supabaseAdmin
    .from('bill_details')
    .select('*')
    .eq('bill_id', b.id);

  if (detailsErr) throw new Error(`Supabase bill_details select error: ${detailsErr.message}`);

  return {
    id: b.id,
    apt_code: b.apartment_code,
    apartment_code: b.apartment_code,
    owner_name: b.owner_name,
    billing_month: b.billing_month,
    due_date: b.due_date,
    total_amount: b.total_amount,
    status: (b.status || 'Unpaid') as BillRecord['status'],
    payment_method: (b.payment_method as BillRecord['payment_method']) ?? null,
    payment_status: b.payment_status ?? null,
    transaction_ref: b.transaction_ref ?? null,
    confirmed_by: b.confirmed_by ?? null,
    confirmed_at: b.confirmed_at ?? null,
    last_payment_error: b.last_payment_error ?? null,
    payment_qr_url: b.payment_qr_url ?? undefined,
    invoice_pdf_url: b.invoice_pdf_url ?? undefined,
    has_ai_anomaly: Boolean(b.has_ai_anomaly),
    created_at: b.created_at ?? undefined,
    paid_at: b.paid_at ?? null,
    details: (details || []).map((d) => ({
      id: d.id,
      bill_id: d.bill_id,
      service_type: d.service_type,
      service_name: d.service_name,
      usage: d.usage ?? undefined,
      unit: d.unit ?? undefined,
      unit_price: d.unit_price ?? undefined,
      total_line_amount: d.total_line_amount,
      ai_anomaly: d.ai_anomaly ?? false,
      anomaly_reason: d.anomaly_reason ?? undefined,
    })),
  };
}

export async function listMeterReadingsDb(
  aptCode: string,
  meterType: 'ELECTRIC' | 'WATER'
): Promise<MeterReadingRecord[]> {
  const { data, error } = await supabaseAdmin
    .from('meter_readings')
    .select('*')
    .eq('apartment_code', aptCode)
    .eq('meter_type', meterType)
    .order('recorded_at', { ascending: true });

  if (error) throw new Error(`Supabase meter_readings select error: ${error.message}`);

  return (data || []).map((r) => ({
    id: r.id,
    apartment_code: r.apartment_code,
    meter_type: r.meter_type as 'ELECTRIC' | 'WATER',
    reading: r.reading,
    previous_reading: r.previous_reading ?? undefined,
    consumption: r.consumption ?? undefined,
    period: r.period,
    image_url: r.image_url ?? undefined,
    confidence: r.confidence,
    source: (r.source === 'ocr' ? 'ocr' : 'manual') as 'manual' | 'ocr',
    verified_by: r.verified_by ?? undefined,
    recorded_at: r.recorded_at ?? new Date().toISOString(),
    status: r.status as MeterReadingRecord['status'],
  }));
}

export async function insertMeterReadingDb(rec: MeterReadingRecord): Promise<void> {
  const { error } = await supabaseAdmin.from('meter_readings').insert({
    id: rec.id,
    apartment_code: rec.apartment_code,
    meter_type: rec.meter_type,
    reading: rec.reading,
    previous_reading: rec.previous_reading ?? null,
    consumption: rec.consumption ?? null,
    period: rec.period,
    image_url: rec.image_url ?? null,
    confidence: rec.confidence,
    source: rec.source ?? 'manual',
    verified_by: rec.verified_by ?? null,
    recorded_at: rec.recorded_at,
    status: rec.status,
  });
  if (error) throw new Error(`Supabase meter_readings insert error: ${error.message}`);
}

export class BillingStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function confirmBillPaidByAdminDb(
  billId: string,
  confirmedBy: string,
  notes?: string
): Promise<BillRecord | null> {
  const trimmedNotes = (notes || '').trim();
  if (!trimmedNotes) {
    throw new BillingStatusError(400, 'Bắt buộc nhập ghi chú xác nhận thanh toán.');
  }

  const existing = await getBillWithDetailsByIdDb(billId);
  if (!existing) return null;

  const resolvedMethod =
    existing.payment_status === 'PENDING_VERIFICATION'
      ? existing.payment_method || 'VIETQR'
      : 'CASH_OFFICE';
  const generatedReceiptRef =
    existing.transaction_ref ||
    `${resolvedMethod === 'CASH_OFFICE' ? 'PT-QUAY' : 'PT-CK'}-${Date.now().toString().slice(-8)}`;

  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('bills')
    .update({
      status: 'Paid',
      payment_method: resolvedMethod,
      payment_status: 'CONFIRMED_BY_ADMIN',
      transaction_ref: generatedReceiptRef,
      confirmed_by: confirmedBy,
      confirmed_at: now,
      paid_at: now,
      last_payment_error: `Admin note: ${trimmedNotes}`,
    })
    .eq('id', billId)
    .in('status', ['Unpaid', 'Overdue', 'Partial'])
    .select('id')
    .maybeSingle();

  if (error) throw new Error(`Supabase bills confirm paid error: ${error.message}`);
  if (!data) {
    const latest = await getBillWithDetailsByIdDb(billId);
    if (!latest) return null;
    throw new BillingStatusError(
      409,
      `Hóa đơn đang ở trạng thái ${latest.status}, không thể xác nhận thanh toán.`
    );
  }

  // Ghi nhận vào sổ giao dịch payment_transactions để đồng bộ lịch sử thu tiền toàn tòa nhà
  await supabaseAdmin.from('payment_transactions').upsert(
    {
      bill_id: billId,
      txn_ref: `${billId}_ADMIN_${Date.now()}`,
      amount: existing.total_amount,
      status: 'SUCCESS',
      vnp_transaction_no: generatedReceiptRef,
      vnp_response_code: '00',
      bank_code: resolvedMethod === 'CASH_OFFICE' ? 'CASH_DESK' : 'BIDV_VIETQR',
      raw_payload: {
        channel: resolvedMethod,
        confirmed_by: confirmedBy,
        notes: trimmedNotes,
      },
      updated_at: now,
    },
    { onConflict: 'txn_ref' }
  );

  return getBillWithDetailsByIdDb(billId);
}

export async function rejectTransferClaimByAdminDb(
  billId: string,
  notes?: string
): Promise<BillRecord | null> {
  const trimmedNotes = (notes || '').trim();
  if (!trimmedNotes) {
    throw new BillingStatusError(400, 'Bắt buộc nhập ghi chú lý do từ chối.');
  }

  const { data, error } = await supabaseAdmin
    .from('bills')
    .update({
      payment_status: null,
      last_payment_error: `Admin rejected claim: ${trimmedNotes}`,
    })
    .eq('id', billId)
    .eq('payment_status', 'PENDING_VERIFICATION')
    .neq('status', 'Paid')
    .select('id')
    .maybeSingle();

  if (error) throw new Error(`Supabase bills reject claim error: ${error.message}`);
  if (!data) {
    const existing = await getBillWithDetailsByIdDb(billId);
    if (!existing) return null;
    throw new BillingStatusError(
      409,
      `Hóa đơn không ở trạng thái chờ đối soát hoặc đã thanh toán (${existing.status}).`
    );
  }
  return getBillWithDetailsByIdDb(billId);
}

export async function publishAllDraftBillsDb(): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('bills')
    .update({ status: 'Unpaid' })
    .eq('status', 'Draft')
    .select('id');

  if (error) throw new Error(`Supabase bills publish error: ${error.message}`);
  return data?.length ?? 0;
}

export async function ensureCurrentBillingPeriodDb(now = new Date()): Promise<number> {
  const billingMonth = `Tháng ${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const dueDate = new Date(now.getFullYear(), now.getMonth() + 1, 5, 23, 59, 59).toISOString();
  const { data: apartments, error: apartmentsError } = await supabaseAdmin
    .from('apartments')
    .select('apt_code, owner_id, clear_area')
    .eq('status', 'OCCUPIED');
  if (apartmentsError) throw new Error(`Supabase apartments select error: ${apartmentsError.message}`);
  if (!apartments?.length) return 0;

  const codes = apartments.map((apartment) => apartment.apt_code);
  const { data: existing, error: existingError } = await supabaseAdmin
    .from('bills')
    .select('apartment_code')
    .in('apartment_code', codes)
    .eq('billing_month', billingMonth);
  if (existingError) throw new Error(`Supabase bills period lookup error: ${existingError.message}`);
  const existingCodes = new Set((existing || []).map((bill) => bill.apartment_code));
  const missing = apartments.filter((apartment) => !existingCodes.has(apartment.apt_code));
  if (!missing.length) return 0;

  const ownerIds = missing
    .map((apartment) => apartment.owner_id)
    .filter((id): id is string => Boolean(id));
  const [{ data: owners, error: ownersError }, { data: occupiedSlots }] = await Promise.all([
    ownerIds.length
      ? supabaseAdmin.from('users').select('id, full_name').in('id', ownerIds)
      : Promise.resolve({ data: [], error: null }),
    supabaseAdmin
      .from('parking_slots')
      .select('apartment_code, monthly_fee')
      .in('apartment_code', missing.map((m) => m.apt_code))
      .eq('status', 'OCCUPIED'),
  ]);
  if (ownersError) throw new Error(`Supabase users lookup error: ${ownersError.message}`);
  const ownerNames = new Map((owners || []).map((owner) => [owner.id, owner.full_name]));

  const rows: Array<{
    id: string;
    apartment_code: string;
    owner_name: string;
    billing_month: string;
    due_date: string;
    total_amount: number;
    status: string;
    has_ai_anomaly: boolean;
  }> = [];
  const detailRows: Array<{
    id: string;
    bill_id: string;
    service_type: string;
    service_name: string;
    usage: number;
    unit_price: number;
    total_line_amount: number;
  }> = [];

  for (const apartment of missing) {
    const billId = `bill-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${apartment.apt_code.toLowerCase()}`;
    const area = Number(apartment.clear_area || 65);
    const mgmtTotal = Math.round(area * 18000);
    detailRows.push({
      id: `bd-${billId}-mgmt`,
      bill_id: billId,
      service_type: 'Management_Fee',
      service_name: 'Phí Quản Lý Vận Hành',
      usage: area,
      unit_price: 18000,
      total_line_amount: mgmtTotal,
    });

    const aptSlots = (occupiedSlots || []).filter((s) => s.apartment_code === apartment.apt_code);
    let parkingTotal = 0;
    if (aptSlots.length > 0) {
      parkingTotal = aptSlots.reduce((acc, s) => acc + Number(s.monthly_fee || 0), 0);
      detailRows.push({
        id: `bd-${billId}-parking`,
        bill_id: billId,
        service_type: 'Parking',
        service_name: `Phí Gửi Xe (${aptSlots.length} phương tiện)`,
        usage: aptSlots.length,
        unit_price: Math.round(parkingTotal / aptSlots.length),
        total_line_amount: parkingTotal,
      });
    }

    rows.push({
      id: billId,
      apartment_code: apartment.apt_code,
      owner_name: (apartment.owner_id ? ownerNames.get(apartment.owner_id) : undefined) || 'Cư dân Skyline',
      billing_month: billingMonth,
      due_date: dueDate,
      total_amount: mgmtTotal + parkingTotal,
      status: 'Draft',
      has_ai_anomaly: false,
    });
  }

  const { error: insertError } = await supabaseAdmin.from('bills').insert(rows);
  if (insertError) throw new Error(`Supabase bills period creation error: ${insertError.message}`);
  if (detailRows.length > 0) {
    const { error: detailsError } = await supabaseAdmin.from('bill_details').upsert(detailRows, { onConflict: 'id' });
    if (detailsError) throw new Error(`Supabase bill_details creation error: ${detailsError.message}`);
  }
  return rows.length;
}

export async function markBillPaidByIpnDb(
  billId: string,
  transactionRef: string,
  bankCode?: string
): Promise<{ updated: boolean; bill: BillRecord | null }> {
  const now = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('bills')
    .update({
      status: 'Paid',
      payment_method: 'VNPAY',
      payment_status: 'PAID',
      transaction_ref: transactionRef,
      confirmed_by: bankCode ? `VNPAY_IPN:${bankCode}` : 'VNPAY_IPN',
      confirmed_at: now,
      paid_at: now,
      last_payment_error: null,
    })
    .eq('id', billId)
    .neq('status', 'Paid')
    .select('id')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      return { updated: false, bill: await getBillWithDetailsByIdDb(billId) };
    }
    throw new Error(`Supabase bills IPN update error: ${error.message}`);
  }

  return {
    updated: Boolean(data),
    bill: await getBillWithDetailsByIdDb(billId),
  };
}

export async function recordFailedBillIpnDb(
  billId: string,
  responseCode: string,
  transactionRef?: string
): Promise<void> {
  const { error } = await supabaseAdmin
    .from('bills')
    .update({
      payment_status: 'FAILED',
      last_payment_error: `VNPay RspCode=${responseCode}${transactionRef ? ` TxRef=${transactionRef}` : ''}`,
    })
    .eq('id', billId)
    .neq('status', 'Paid');

  if (error) throw new Error(`Supabase bills IPN failure log error: ${error.message}`);
}

export async function appendServiceChargeToBillDb(params: {
  aptCode: string;
  ownerName: string;
  serviceName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  bookingCode: string;
}): Promise<string | null> {
  const cleanApt = params.aptCode.trim().toUpperCase();
  if (!cleanApt || params.totalAmount <= 0) return null;

  const { data: openBills, error: findErr } = await supabaseAdmin
    .from('bills')
    .select('id, total_amount')
    .ilike('apartment_code', cleanApt)
    .in('status', ['Unpaid', 'Draft', 'Partial'])
    .order('created_at', { ascending: false })
    .limit(1);

  if (findErr) throw new Error(`Supabase bills lookup error: ${findErr.message}`);

  let targetBillId: string;
  let nextTotal: number;

  if (openBills && openBills.length > 0) {
    targetBillId = openBills[0].id;
    nextTotal = Number(openBills[0].total_amount || 0) + params.totalAmount;
    const { error: updErr } = await supabaseAdmin
      .from('bills')
      .update({ total_amount: nextTotal })
      .eq('id', targetBillId);
    if (updErr) throw new Error(`Supabase bills add charge error: ${updErr.message}`);
  } else {
    const now = new Date();
    let targetDate = new Date(now.getFullYear(), now.getMonth(), 1);
    let billingMonth = '';
    targetBillId = '';

    // Tìm kỳ tháng gần nhất chưa có hóa đơn để không va chạm UNIQUE(apartment_code, billing_month) khi tháng hiện tại đã Paid
    for (let offset = 0; offset < 12; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const candidateMonth = `Tháng ${mm}/${yyyy}`;
      const { data: existingPeriod } = await supabaseAdmin
        .from('bills')
        .select('id')
        .ilike('apartment_code', cleanApt)
        .eq('billing_month', candidateMonth)
        .maybeSingle();
      if (!existingPeriod) {
        targetDate = d;
        billingMonth = candidateMonth;
        targetBillId = `bill-${yyyy}-${mm}-${cleanApt.toLowerCase()}`;
        break;
      }
    }

    if (!targetBillId) {
      targetBillId = `bill-srv-${Date.now()}-${cleanApt.toLowerCase()}`;
      billingMonth = `Phụ phí ${new Date().toLocaleDateString('vi-VN')}`;
    }

    const dueDate = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 5, 23, 59, 59).toISOString();
    nextTotal = params.totalAmount;

    const { error: insBillErr } = await supabaseAdmin.from('bills').insert({
      id: targetBillId,
      apartment_code: cleanApt,
      owner_name: params.ownerName || 'Cư dân Skyline',
      billing_month: billingMonth,
      due_date: dueDate,
      total_amount: nextTotal,
      status: 'Unpaid',
      has_ai_anomaly: false,
    });
    if (insBillErr) throw new Error(`Supabase bills create period error: ${insBillErr.message}`);
  }

  const { error: detErr } = await supabaseAdmin.from('bill_details').insert({
    id: `bd-srv-${params.bookingCode.toLowerCase()}-${Date.now()}`,
    bill_id: targetBillId,
    service_type: 'Resident_Service',
    service_name: `${params.serviceName} (${params.bookingCode})`,
    usage: params.quantity,
    unit: params.unit || 'lần',
    unit_price: params.unitPrice,
    total_line_amount: params.totalAmount,
    ai_anomaly: false,
  });
  if (detErr) throw new Error(`Supabase bill_details service insert error: ${detErr.message}`);

  return targetBillId;
}
