import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { SKYLINE_BANK_INFO } from '@/lib/billingStore';
import type { Json } from '@/lib/supabase/database.types';

export interface SePayWebhookPayload {
  id?: number | string;
  gateway?: string;
  transactionDate?: string;
  accountNumber?: string;
  code?: string | null;
  content?: string;
  transferType?: 'in' | 'out' | string;
  transferAmount?: number;
  accumulated?: number;
  subAccount?: string | null;
  referenceCode?: string;
  description?: string;
  billId?: string;
}

export interface SePayProcessResult {
  success: boolean;
  ignored?: boolean;
  settled?: boolean;
  billId?: string;
  apartmentCode?: string;
  billingMonth?: string;
  transactionRef?: string;
  amount?: number;
  message: string;
}

export function getSePayDemoAmount(): number {
  const n = Number(process.env.SEPAY_DEMO_AMOUNT || 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function getSePayBankConfig() {
  const bankShortName = (
    process.env.SEPAY_BANK_SHORT_NAME ||
    process.env.NEXT_PUBLIC_SEPAY_BANK_SHORT_NAME ||
    SKYLINE_BANK_INFO.bankShortName
  ).trim();
  const bankBin = (
    process.env.SEPAY_BANK_BIN ||
    process.env.NEXT_PUBLIC_SEPAY_BANK_BIN ||
    SKYLINE_BANK_INFO.bankBin
  ).trim();
  const accountNumber = (
    process.env.SEPAY_ACCOUNT_NUMBER ||
    process.env.NEXT_PUBLIC_SEPAY_ACCOUNT_NUMBER ||
    SKYLINE_BANK_INFO.accountNumber
  ).trim();
  const accountHolder = (
    process.env.SEPAY_ACCOUNT_HOLDER ||
    process.env.NEXT_PUBLIC_SEPAY_ACCOUNT_HOLDER ||
    SKYLINE_BANK_INFO.accountHolder
  ).trim();
  const branch = (
    process.env.SEPAY_BANK_BRANCH ||
    SKYLINE_BANK_INFO.branch
  ).trim();

  return {
    bankShortName,
    bankBin,
    accountNumber,
    accountHolder,
    branch,
    isDefaultPlaceholder: accountNumber === '124000088899',
  };
}

function normalizeToken(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

async function findMatchingBill(payload: SePayWebhookPayload) {
  if (payload.billId) {
    const { data } = await supabaseAdmin
      .from('bills')
      .select('id, apartment_code, billing_month, total_amount, status, transaction_ref')
      .eq('id', payload.billId.trim())
      .maybeSingle();
    if (data) return data;
  }

  const rawContent = `${payload.code || ''} ${payload.content || ''} ${payload.description || ''}`;
  const cleanContent = normalizeToken(rawContent);
  if (!cleanContent) return null;

  const { data: openBills, error } = await supabaseAdmin
    .from('bills')
    .select('id, apartment_code, billing_month, total_amount, status, transaction_ref')
    .in('status', ['Unpaid', 'Overdue', 'Partial'])
    .order('created_at', { ascending: false });

  if (error || !openBills?.length) return null;

  // Match exact apartment + month token first (e.g. CH06 + 122026)
  for (const bill of openBills) {
    const aptToken = normalizeToken(bill.apartment_code || '');
    const monthDigits = (bill.billing_month || '').replace(/\D/g, '');
    if (
      aptToken &&
      cleanContent.includes(aptToken) &&
      (!monthDigits || cleanContent.includes(monthDigits))
    ) {
      return bill;
    }
  }

  // Fallback: match apartment code only on most recent open bill
  return (
    openBills.find((b) => {
      const aptToken = normalizeToken(b.apartment_code || '');
      return Boolean(aptToken) && cleanContent.includes(aptToken);
    }) ?? null
  );
}

export async function processSePayWebhookPayload(
  payload: SePayWebhookPayload
): Promise<SePayProcessResult> {
  if (payload.transferType && payload.transferType.toLowerCase() !== 'in') {
    return {
      success: true,
      ignored: true,
      message: 'Bỏ qua giao dịch tiền ra (transferType != in).',
    };
  }

  const amount = Number(payload.transferAmount || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      success: false,
      message: 'Số tiền chuyển khoản không hợp lệ.',
    };
  }

  const bill = await findMatchingBill(payload);
  if (!bill) {
    return {
      success: true,
      ignored: true,
      message: 'Không tìm thấy hóa đơn mở khớp nội dung chuyển khoản.',
    };
  }

  if (bill.status === 'Paid') {
    return {
      success: true,
      settled: true,
      billId: bill.id,
      apartmentCode: bill.apartment_code,
      billingMonth: bill.billing_month,
      transactionRef: bill.transaction_ref || payload.referenceCode || undefined,
      amount,
      message: 'Hóa đơn đã được gạch nợ trước đó.',
    };
  }

  const demoAmount = getSePayDemoAmount();
  const requiredAmount =
    demoAmount > 0
      ? Math.min(demoAmount, Number(bill.total_amount || demoAmount))
      : Number(bill.total_amount || 0);

  if (amount < requiredAmount) {
    return {
      success: false,
      billId: bill.id,
      apartmentCode: bill.apartment_code,
      amount,
      message: `Số tiền nhận (${amount.toLocaleString('vi-VN')}đ) nhỏ hơn số tiền cần thu (${requiredAmount.toLocaleString('vi-VN')}đ).`,
    };
  }

  const txRef = String(
    payload.referenceCode ||
      (payload.id ? `SEPAY-${payload.id}` : `SEPAY-${Date.now().toString().slice(-8)}`)
  ).trim();
  const gateway = String(payload.gateway || 'BIDV').trim().toUpperCase();
  const now = new Date().toISOString();

  const { data: updated, error: updError } = await supabaseAdmin
    .from('bills')
    .update({
      status: 'Paid',
      payment_method: 'VIETQR',
      payment_status: 'PAID',
      transaction_ref: txRef,
      confirmed_by: `SEPAY_WEBHOOK:${gateway}`,
      confirmed_at: now,
      paid_at: now,
      last_payment_error: null,
    })
    .eq('id', bill.id)
    .neq('status', 'Paid')
    .select('id')
    .maybeSingle();

  if (updError) {
    throw new Error(`Supabase SePay update error: ${updError.message}`);
  }

  if (updated) {
    const { error: txInsertError } = await supabaseAdmin.from('payment_transactions').insert({
      id: `ptx-sepay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      bill_id: bill.id,
      txn_ref: txRef,
      amount,
      bank_code: gateway,
      status: 'SUCCESS',
      vnp_response_code: '00',
      vnp_transaction_no: payload.id ? String(payload.id) : txRef,
      raw_payload: payload as unknown as Json,
    });
    if (txInsertError) {
      console.error('[sepayService] Failed to record payment_transactions:', txInsertError.message);
    }

    try {
      await supabaseAdmin.from('ai_action_logs').insert({
        feature: 'sepay_webhook',
        entity_type: 'bill',
        entity_id: bill.id,
        input_summary: `${bill.apartment_code} (${bill.billing_month}) · ${amount.toLocaleString('vi-VN')}đ via ${gateway}`,
        output: {
          settled: true,
          gateway,
          transactionRef: txRef,
          amount,
        },
        confidence: 1,
        applied: true,
        fallback: false,
      });
    } catch {
      // non-fatal audit logging
    }
  }

  return {
    success: true,
    settled: true,
    billId: bill.id,
    apartmentCode: bill.apartment_code,
    billingMonth: bill.billing_month,
    transactionRef: txRef,
    amount,
    message: `Đã gạch nợ tự động qua SePay (${gateway} · ${txRef}).`,
  };
}
