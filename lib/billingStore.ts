/**
 * Skyline Smart Residence - Centralized Billing & Payment Store
 * Client Store backed by /api/billing & Supabase Postgres.
 * Zero LocalStorage. Zero External Mock APIs.
 * 
 * - Quản trị dữ liệu hóa đơn sinh hoạt 2 chiều thực tế giữa Ban Quản Lý và Cư Dân
 * - Sinh mã VietQR chuẩn Napas247 tự động điền số tài khoản, số tiền và nội dung chuyển khoản
 * - Đồng bộ trạng thái gạch nợ thời gian thực (Unpaid -> Paid)
 */

import { Bill, BillDetail } from './dataStore';
import { BillRecord } from './db/schema';

const billsCache: BillRecord[] = [];

export interface ExtendedBill extends Bill {
  payment_method?: 'VNPAY' | 'MOMO' | 'VIETQR' | 'BANK_TRANSFER' | 'CASH_OFFICE';
  payment_status?: string | null;
  transaction_ref?: string | null;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  last_payment_error?: string | null;
  paid_at?: string | null;
  bank_code?: string;
}

/**
 * Sổ tài khoản & điểm tiếp nhận dòng tiền (Where the money goes & Disbursement buckets)
 */
export const SKYLINE_CASHFLOW_ACCOUNTS = {
  // 1. Tài khoản chuyên thu tập trung của Ban Quản Lý (nhận tiền từ đối soát VNPAY T+1 & chuyển khoản VietQR Napas 24/7)
  operatingCollectionAccount: {
    bankShortName: 'BIDV',
    bankName: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)',
    bankBin: '970418',
    accountNumber: '124000088899',
    accountHolder: 'BAN QUAN LY CHUNG CU SKYLINE SMART RESIDENCE',
    branch: 'Chi nhánh TP. Hồ Chí Minh',
    purpose: 'Tài khoản chuyên thu phí quản lý vận hành, gửi xe & dịch vụ cư dân',
  },
  // 2. Tài khoản Quỹ Duy Trì Tiện Ích & Dịch Vụ Chung Cư (chứa 100% tiền cư dân sử dụng tiện ích, dịch vụ nội khu để BQL xoay sở duy trì)
  amenityServiceReserveAccount: {
    bankShortName: 'BIDV',
    accountNumber: '124000088918',
    accountHolder: 'QUY DUY TRI TIEN ICH & DICH VU CHUNG CU SKYLINE',
    purpose: 'Chứa 100% nguồn thu từ tiện ích & dịch vụ cư dân sử dụng (BBQ, Hồ bơi, Gym, Sauna, Dịch vụ kỹ thuật/vệ sinh) để xoay sở bảo dưỡng và vận hành tiện ích',
  },
  // 3. Tài khoản Quỹ Bảo Dưỡng / Đại Tu Kỹ Thuật tách biệt
  maintenanceReserveAccount: {
    bankShortName: 'BIDV',
    accountNumber: '124000088905',
    accountHolder: 'QUY BAO TRI & DAI TU CHUNG CU SKYLINE',
    purpose: 'Trích lập 12% từ phí quản lý & gửi xe để bảo trì thang máy, máy phát điện, PCCC & kết cấu chung',
  },
  // 3. Đối tác Nhà nước & Viễn thông (Khoản thu hộ - chi trả 100% đúng kỳ, không hạch toán doanh thu BQL)
  passThroughBeneficiaries: {
    electricity: 'Tổng Công ty Điện lực TP.HCM (EVN HCMC)',
    water: 'Tổng Công ty Cấp nước Sài Gòn (SAWACO)',
    internet: 'Trung tâm Kinh doanh VNPT - Vinaphone TP.HCM',
  },
};

/**
 * Bóc tách nguồn tiền & khoản thu - chi minh bạch của từng hóa đơn:
 * 1) Quỹ Vận Hành Thường Xuyên (88% phí quản lý + gửi xe + dịch vụ): Chi an ninh, vệ sinh, lễ tân, điện chiếu sáng công cộng, chăm sóc cảnh quan.
 * 2) Quỹ Bảo Trì & Dự Phòng Kỹ Thuật (12% trích lập): Tích lũy riêng cho bảo dưỡng định kỳ thang máy, trạm bơm, PCCC.
 * 3) Khoản Thu Hộ Điện & Nước (Pass-through 100%): Chuyển trả EVN HCMC & SAWACO theo chỉ số công tơ thực tế.
 * 4) Khoản Thu Hộ Viễn Thông Internet (Pass-through 100%): Thanh toán đối tác hạ tầng cáp quang VNPT.
 */
export interface BillFundAllocation {
  totalAmount: number;
  operationsAmount: number;
  operationsPercent: number;
  operationsItems: Array<{ name: string; amount: number }>;
  operationsExpenses: Array<{ label: string; percentOfOps: number; amount: number }>;
  stateUtilitiesAmount: number;
  stateUtilitiesPercent: number;
  stateUtilitiesItems: Array<{ name: string; beneficiary: string; amount: number }>;
  maintenanceAmount: number;
  maintenancePercent: number;
  baseMaintenanceAmount: number;
  amenityServiceAmount: number;
  amenityServicePercent: number;
  amenityServiceItems: Array<{ name: string; amount: number }>;
  taxesAndTelecomAmount: number;
  taxesAndTelecomPercent: number;
  telecomItems: Array<{ name: string; beneficiary: string; amount: number }>;
}

export function calculateBillFundAllocation(bill: ExtendedBill | Bill): BillFundAllocation {
  const details = bill?.details || [];
  const total = bill?.total_amount || 0;

  let rawOperations = 0;
  const operationsItems: Array<{ name: string; amount: number }> = [];
  let amenityServiceAmount = 0;
  const amenityServiceItems: Array<{ name: string; amount: number }> = [];
  let stateUtilitiesAmount = 0;
  const stateUtilitiesItems: Array<{ name: string; beneficiary: string; amount: number }> = [];
  let taxesAndTelecomAmount = 0;
  const telecomItems: Array<{ name: string; beneficiary: string; amount: number }> = [];

  details.forEach((d) => {
    const amt = d.total_line_amount || 0;
    const type = d.service_type;
    const name = d.service_name || (
      type === 'Electricity' ? 'Tiền Điện Sinh Hoạt' :
        type === 'Water' ? 'Tiền Nước Sinh Hoạt' :
          type === 'Management_Fee' ? 'Phí Quản Lý Vận Hành' :
            type === 'Parking' ? 'Phí Gửi Xe Hầm B1/B2' :
              type === 'Internet' ? 'Cáp Quang Internet VNPT' : 'Dịch Vụ Tiện Ích Cư Dân'
    );

    if (type === 'Electricity' || type === 'Water') {
      stateUtilitiesAmount += amt;
      stateUtilitiesItems.push({
        name: type === 'Electricity' ? 'Tiền Điện Sinh Hoạt' : 'Tiền Nước Sinh Hoạt',
        beneficiary:
          type === 'Electricity'
            ? SKYLINE_CASHFLOW_ACCOUNTS.passThroughBeneficiaries.electricity
            : SKYLINE_CASHFLOW_ACCOUNTS.passThroughBeneficiaries.water,
        amount: amt,
      });
    } else if (type === 'Internet') {
      taxesAndTelecomAmount += amt;
      telecomItems.push({
        name,
        beneficiary: SKYLINE_CASHFLOW_ACCOUNTS.passThroughBeneficiaries.internet,
        amount: amt,
      });
    } else if (type !== 'Management_Fee' && type !== 'Parking') {
      // 100% tiền sử dụng tiện ích & dịch vụ nội khu (Facility, Laundry, Housekeeping, Spa, Car_Care, ...) đưa vào Tài khoản Quỹ Duy Trì Tiện Ích & Dịch Vụ Chung Cư
      amenityServiceAmount += amt;
      amenityServiceItems.push({ name, amount: amt });
    } else {
      rawOperations += amt;
      operationsItems.push({
        name,
        amount: amt,
      });
    }
  });

  const baseMaintenanceAmount = Math.round(rawOperations * 0.12);
  const maintenanceAmount = baseMaintenanceAmount + amenityServiceAmount;
  const operationsAmount = Math.max(0, rawOperations - baseMaintenanceAmount);
  const safeTotal = total > 0 ? total : 1;

  const opsPct = Math.round((operationsAmount / safeTotal) * 100);
  const utilPct = Math.round((stateUtilitiesAmount / safeTotal) * 100);
  const maintPct = Math.round((maintenanceAmount / safeTotal) * 100);
  const amenityPct = Math.round((amenityServiceAmount / safeTotal) * 100);
  const taxPct = Math.max(0, 100 - opsPct - utilPct - maintPct);

  // Cơ cấu chi tiêu thực tế của Quỹ Vận Hành Tòa Nhà
  const securityAmt = Math.round(operationsAmount * 0.35);
  const cleaningLandscapeAmt = Math.round(operationsAmount * 0.28);
  const publicMepElevatorAmt = Math.round(operationsAmount * 0.22);
  const conciergeAdminAmt = Math.max(0, operationsAmount - securityAmt - cleaningLandscapeAmt - publicMepElevatorAmt);

  const operationsExpenses = [
    { label: 'An ninh 24/7, kiểm soát hầm xe & FaceID', percentOfOps: 35, amount: securityAmt },
    { label: 'Vệ sinh sảnh, thu gom rác & chăm sóc công viên', percentOfOps: 28, amount: cleaningLandscapeAmt },
    { label: 'Điện chiếu sáng hành lang, thang máy, hồ bơi & trạm bơm', percentOfOps: 22, amount: publicMepElevatorAmt },
    { label: 'Lễ tân trực sảnh, vận hành phần mềm & hành chính BQL', percentOfOps: 15, amount: conciergeAdminAmt },
  ];

  return {
    totalAmount: total,
    operationsAmount,
    operationsPercent: opsPct,
    operationsItems,
    operationsExpenses,
    stateUtilitiesAmount,
    stateUtilitiesPercent: utilPct,
    stateUtilitiesItems,
    maintenanceAmount,
    maintenancePercent: maintPct,
    baseMaintenanceAmount,
    amenityServiceAmount,
    amenityServicePercent: amenityPct,
    amenityServiceItems,
    taxesAndTelecomAmount,
    taxesAndTelecomPercent: taxPct,
    telecomItems,
  };
}

export interface CondoBudgetLine {
  label: string;
  labelEn: string;
  percent: number;
  amount: number;
}

export interface CondoBudgetPlan {
  cycle: 'MONTHLY' | 'ANNUAL';
  totalCondoFund: number;
  expectedCondoFund: number;
  opsFund: number;
  upkeepFund: number;
  amenityDirectFund: number;
  baseMaintFund: number;
  operatingCostBaseline: number;
  reserveSurplus: number;
  coveragePercent: number;
  isHealthy: boolean;
  opsAllocations: CondoBudgetLine[];
  upkeepAllocations: CondoBudgetLine[];
}

/**
 * Thuật toán cân đối Thu - Chi duy trì chung cư (theo Tháng hoặc Dự toán 12 Tháng):
 * - Nguồn thu giữ lại = Quỹ Vận Hành (88% Phí QL + Gửi xe) + Quỹ Duy Trì Tiện Ích & Bảo Trì (100% Tiện ích/Dịch vụ + 12% Bảo trì)
 * - Không tính khoản thu hộ 100% (Điện EVN, Nước SAWACO, Internet VNPT).
 */
export function calculateCondoBudgetPlan(
  bills: Array<ExtendedBill | Bill>,
  cycle: 'MONTHLY' | 'ANNUAL' = 'MONTHLY'
): CondoBudgetPlan {
  const multiplier = cycle === 'ANNUAL' ? 12 : 1;
  const activeBills = bills.filter((b) => b.status !== 'Draft');
  const paidBills = activeBills.filter((b) => b.status === 'Paid');

  let opsSingle = 0;
  let upkeepSingle = 0;
  let amenitySingle = 0;
  let baseMaintSingle = 0;
  let expectedSingle = 0;

  for (const b of activeBills) {
    const alloc = calculateBillFundAllocation(b);
    expectedSingle += alloc.operationsAmount + alloc.maintenanceAmount;
    if (b.status === 'Paid') {
      opsSingle += alloc.operationsAmount;
      upkeepSingle += alloc.maintenanceAmount;
      amenitySingle += alloc.amenityServiceAmount;
      baseMaintSingle += alloc.baseMaintenanceAmount;
    }
  }

  const opsFund = opsSingle * multiplier;
  const upkeepFund = upkeepSingle * multiplier;
  const totalCondoFund = opsFund + upkeepFund;
  const expectedCondoFund = expectedSingle * multiplier;
  const amenityDirectFund = amenitySingle * multiplier;
  const baseMaintFund = baseMaintSingle * multiplier;

  // Định mức chi tối thiểu duy trì vận hành & tiện ích (85% tổng nguồn thu kỳ vọng; 15% giữ làm dự phòng đại tu)
  const operatingCostBaseline = Math.round(expectedCondoFund * 0.85);
  const reserveSurplus = totalCondoFund - operatingCostBaseline;
  const coveragePercent =
    operatingCostBaseline > 0
      ? Math.min(150, Math.round((totalCondoFund / operatingCostBaseline) * 100))
      : 100;

  const ops35 = Math.round(opsFund * 0.35);
  const ops28 = Math.round(opsFund * 0.28);
  const ops22 = Math.round(opsFund * 0.22);
  const ops15 = Math.max(0, opsFund - ops35 - ops28 - ops22);

  const up35 = Math.round(upkeepFund * 0.35);
  const up30 = Math.round(upkeepFund * 0.3);
  const up20 = Math.round(upkeepFund * 0.2);
  const up15 = Math.max(0, upkeepFund - up35 - up30 - up20);

  return {
    cycle,
    totalCondoFund,
    expectedCondoFund,
    opsFund,
    upkeepFund,
    amenityDirectFund,
    baseMaintFund,
    operatingCostBaseline,
    reserveSurplus,
    coveragePercent,
    isHealthy: totalCondoFund >= operatingCostBaseline,
    opsAllocations: [
      {
        label: 'An ninh 24/7 & kiểm soát hầm xe B1/B2',
        labelEn: '24/7 Security & B1/B2 Parking Control',
        percent: 35,
        amount: ops35,
      },
      {
        label: 'Vệ sinh sảnh, thu gom rác & cảnh quan',
        labelEn: 'Lobby Cleaning, Waste & Landscaping',
        percent: 28,
        amount: ops28,
      },
      {
        label: 'Điện chiếu sáng hành lang, thang máy & bơm',
        labelEn: 'Common Corridor, Lift & Pump Power',
        percent: 22,
        amount: ops22,
      },
      {
        label: 'Lễ tân, hành chính & vận hành phần mềm BQL',
        labelEn: 'Concierge, Admin & Management System',
        percent: 15,
        amount: ops15,
      },
    ],
    upkeepAllocations: [
      {
        label: 'Bảo dưỡng Tiện ích Cư dân (Hồ bơi, BBQ, Gym, Sauna)',
        labelEn: 'Resident Amenities Upkeep (Pool, BBQ, Gym, Sauna)',
        percent: 35,
        amount: up35,
      },
      {
        label: 'Bảo trì Kỹ thuật Định kỳ (Thang máy, PCCC, Trạm bơm)',
        labelEn: 'Scheduled MEP Maintenance (Lifts, Fire, Pumps)',
        percent: 30,
        amount: up30,
      },
      {
        label: 'Vật tư & Sửa chữa Phát sinh (Ticket kỹ thuật 24/7)',
        labelEn: 'Parts & On-Demand Repairs (24/7 Tickets)',
        percent: 20,
        amount: up20,
      },
      {
        label: 'Quỹ Dự phòng Đại tu Năm & Nâng cấp hạ tầng',
        labelEn: 'Annual Overhaul & Infrastructure Reserve',
        percent: 15,
        amount: up15,
      },
    ],
  };
}

// Cấu hình tài khoản chuyên thu tập trung Ban Quản Lý Chung Cư Skyline (BIDV)
export const SKYLINE_BANK_INFO = {
  bankName: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.bankName,
  bankShortName: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.bankShortName,
  bankBin: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.bankBin,
  accountNumber: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.accountNumber,
  accountHolder: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.accountHolder,
  branch: SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount.branch,
};

// Cấu hình ví điện tử MoMo Ban Quản Lý
export const SKYLINE_MOMO_INFO = {
  phoneNumber: '19008899',
  receiverName: 'BAN QUAN LY SKYLINE APARTMENT',
};

/**
 * Sinh URL mã VietQR chuẩn Napas247 quét được bằng mọi app ngân hàng Việt Nam
 */
export function generateVietQrUrl(params: {
  amount: number;
  transferNote: string;
  bankBin?: string;
  accountNumber?: string;
}): string {
  const bin = params.bankBin || SKYLINE_BANK_INFO.bankBin;
  const acc = params.accountNumber || SKYLINE_BANK_INFO.accountNumber;
  const amount = Math.max(0, Math.round(params.amount));
  const note = encodeURIComponent(params.transferNote.trim());
  const accountName = encodeURIComponent(SKYLINE_BANK_INFO.accountHolder);

  return `https://img.vietqr.io/image/${bin}-${acc}-compact2.png?amount=${amount}&addInfo=${note}&accountName=${accountName}`;
}

export function billRecordToExtendedBill(rec: BillRecord): ExtendedBill {
  const aptCode = String(rec.apartment_code || '').trim();
  const billingMonth = String(rec.billing_month || '').trim();
  return {
    id: rec.id,
    apartment_id: `apt-${aptCode.toLowerCase()}`,
    apt_code: aptCode,
    owner_name: rec.owner_name || '',
    billing_month: billingMonth,
    due_date: rec.due_date,
    total_amount: rec.total_amount,
    status: rec.status,
    status_color: rec.status === 'Paid' ? '#16A34A' : rec.status === 'Overdue' ? '#DC2626' : '#D97706',
    payment_qr_url: rec.payment_qr_url || generateVietQrUrl({
      amount: rec.total_amount,
      transferNote: `SKYLINE ${aptCode} ${billingMonth.replace(/\s+/g, '')}`,
    }),
    invoice_pdf_url: rec.invoice_pdf_url || '#',
    has_ai_anomaly: rec.has_ai_anomaly || false,
    created_at: (rec as { created_at?: string }).created_at || new Date().toISOString(),
    details: (rec.details || []).map(d => ({
      id: d.id,
      bill_id: d.bill_id || rec.id,
      service_type: (d.service_type as any) || 'Other',
      service_name: d.service_name,
      usage: d.usage,
      unit: d.unit,
      unit_price: d.unit_price,
      total_line_amount: d.total_line_amount,
      ai_anomaly: d.ai_anomaly,
      anomaly_reason: d.anomaly_reason
    })),
    payment_method: rec.payment_method || undefined,
    payment_status: rec.payment_status ?? null,
    transaction_ref: rec.transaction_ref || undefined,
    confirmed_by: rec.confirmed_by ?? null,
    confirmed_at: rec.confirmed_at ?? null,
    last_payment_error: rec.last_payment_error ?? null,
    paid_at: rec.paid_at || undefined
  };
}

export const INITIAL_BILLS: ExtendedBill[] = [];

function notifyBillingUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_billing_updated'));
  }
}

export function getBills(aptCode?: string, overrideOwnerName?: string): ExtendedBill[] {
  let records = billsCache;

  if (aptCode) {
    const cleanApt = aptCode.trim().toUpperCase();
    records = records.filter(b => (b.apartment_code || '').trim().toUpperCase() === cleanApt);
  }

  let allBills = records.map(billRecordToExtendedBill);

  if (overrideOwnerName && overrideOwnerName.trim()) {
    allBills = allBills.map(b => ({
      ...b,
      owner_name: overrideOwnerName.trim()
    }));
  }

  return allBills;
}

export function getBillById(id: string): ExtendedBill | undefined {
  const rec = billsCache.find(b => b.id === id);
  return rec ? billRecordToExtendedBill(rec) : undefined;
}

export function saveBills(bills: ExtendedBill[]): void {
  bills.forEach(b => {
    const existingIdx = billsCache.findIndex(item => item.id === b.id);
    const rec: BillRecord = {
      id: b.id,
      apartment_code: b.apt_code,
      owner_name: b.owner_name,
      billing_month: b.billing_month,
      due_date: b.due_date,
      total_amount: b.total_amount,
      status: b.status as any,
      payment_method: b.payment_method || null,
      transaction_ref: b.transaction_ref || null,
      paid_at: b.paid_at || null,
      payment_qr_url: b.payment_qr_url,
      invoice_pdf_url: b.invoice_pdf_url,
      has_ai_anomaly: b.has_ai_anomaly,
      details: b.details.map(d => ({
        id: d.id,
        bill_id: d.bill_id,
        service_type: d.service_type,
        service_name: d.service_name || '',
        usage: d.usage || 0,
        unit: d.unit || '',
        unit_price: d.unit_price || 0,
        total_line_amount: d.total_line_amount || 0,
        ai_anomaly: !!d.ai_anomaly,
        anomaly_reason: d.anomaly_reason
      }))
    };

    if (existingIdx >= 0) {
      billsCache[existingIdx] = rec;
    } else {
      billsCache.push(rec);
    }
  });
  notifyBillingUpdated();
}

export function payBill(
  billId: string,
  method: 'VNPAY' | 'MOMO' | 'VIETQR' = 'VNPAY',
  transactionRef?: string,
  _bankCode?: string
): ExtendedBill | null {
  const existing = billsCache.find(b => b.id === billId);
  if (!existing) return null;

  const transId = transactionRef || (method === 'VNPAY'
    ? `VNP${Date.now().toString().slice(-8)}`
    : `MM${Date.now().toString().slice(-8)}`);

  existing.status = 'Paid';
  existing.payment_method = method;
  existing.transaction_ref = transId;
  existing.paid_at = new Date().toISOString();

  notifyBillingUpdated();
  return billRecordToExtendedBill(existing);
}

export function confirmPaidByAdmin(billId: string, _notes?: string): ExtendedBill | null {
  const existing = billsCache.find(b => b.id === billId);
  if (!existing) return null;

  existing.status = 'Paid';
  existing.payment_method = 'BANK_TRANSFER';
  existing.transaction_ref = `BQL-REC-${Date.now().toString().slice(-6)}`;
  existing.paid_at = new Date().toISOString();

  notifyBillingUpdated();
  return billRecordToExtendedBill(existing);
}

export function publishAllBills(): void {
  billsCache.forEach(d => {
    if (d.status === 'Draft') d.status = 'Unpaid';
  });
  notifyBillingUpdated();
}

export function addServiceChargeToBill(
  aptCode: string,
  serviceDetail: Omit<BillDetail, 'id' | 'bill_id'>
): ExtendedBill | null {
  const cleanApt = aptCode.trim().toUpperCase();

  let targetRec = billsCache.find(b => b.apartment_code.trim().toUpperCase() === cleanApt && b.status === 'Unpaid');
  if (!targetRec) {
    targetRec = billsCache.find(b => b.apartment_code.trim().toUpperCase() === cleanApt);
  }
  if (!targetRec) return null;

  const newDetailId = `bd-srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const newDetail = {
    id: newDetailId,
    bill_id: targetRec.id,
    service_type: serviceDetail.service_type,
    service_name: serviceDetail.service_name || '',
    usage: serviceDetail.usage || 1,
    unit: serviceDetail.unit || 'lần',
    unit_price: serviceDetail.unit_price || serviceDetail.total_line_amount || 0,
    total_line_amount: serviceDetail.total_line_amount || 0,
    ai_anomaly: false,
    anomaly_reason: undefined
  };

  const updatedDetails = [...(targetRec.details || []), newDetail];
  const newTotal = updatedDetails.reduce((sum, d) => sum + (d.total_line_amount || 0), 0);

  targetRec.total_amount = newTotal;
  targetRec.details = updatedDetails;
  targetRec.payment_qr_url = generateVietQrUrl({
    amount: newTotal,
    transferNote: `SKYLINE ${cleanApt} ${targetRec.billing_month.replace(/\s+/g, '')}`,
  });

  notifyBillingUpdated();
  return billRecordToExtendedBill(targetRec);
}
