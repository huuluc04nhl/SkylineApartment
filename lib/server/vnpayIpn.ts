import 'server-only';
import { getVnpayConfig, verifyVnpayChecksum } from '@/lib/vnpay';
import {
  getBillWithDetailsByIdDb,
  markBillPaidByIpnDb,
  recordFailedBillIpnDb,
} from '@/lib/server/billingDb';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Json } from '@/lib/supabase/database.types';

async function savePaymentTransaction(params: {
  billId: string;
  txnRef: string;
  amount: number;
  status: 'SUCCESS' | 'FAILED' | 'DUPLICATE_SUCCESS';
  vnpTransactionNo?: string | null;
  vnpResponseCode?: string | null;
  bankCode?: string | null;
  rawPayload: Record<string, string>;
}): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from('payment_transactions').upsert(
    {
      bill_id: params.billId,
      txn_ref: params.txnRef,
      amount: params.amount,
      status: params.status,
      vnp_transaction_no: params.vnpTransactionNo ?? null,
      vnp_response_code: params.vnpResponseCode ?? null,
      bank_code: params.bankCode ?? null,
      raw_payload: params.rawPayload as Json,
      updated_at: now,
    },
    { onConflict: 'txn_ref' }
  );
  if (error) {
    throw new Error(`Supabase payment_transactions upsert error: ${error.message}`);
  }
}

/**
 * Xử lý IPN (Instant Payment Notification - Server-to-Server) theo chuẩn VNPAY.
 * Dùng chung cho /api/billing/vnpay-ipn và luồng ký mô phỏng non-prod /api/billing/vnpay-sign.
 */
export async function handleVnpayIpn(
  queryParams: Record<string, string>
): Promise<{ RspCode: string; Message: string }> {
  try {
    // 1. Kiểm tra chữ ký bảo mật
    const { isValid } = verifyVnpayChecksum(queryParams);
    if (!isValid) {
      return { RspCode: '97', Message: 'Invalid Checksum' };
    }

    // 2. Kiểm tra vnp_TmnCode khớp cấu hình
    const { tmnCode } = getVnpayConfig();
    const reqTmnCode = queryParams['vnp_TmnCode'] || '';
    if (!reqTmnCode || reqTmnCode !== tmnCode) {
      return { RspCode: '97', Message: 'Invalid TmnCode' };
    }

    const vnp_TxnRef = queryParams['vnp_TxnRef'] || '';
    const vnp_Amount = queryParams['vnp_Amount'] ? parseInt(queryParams['vnp_Amount'], 10) / 100 : 0;
    const vnp_ResponseCode = queryParams['vnp_ResponseCode'] || '';
    const vnp_TransactionStatus = queryParams['vnp_TransactionStatus'];
    const vnp_TransactionNo = (queryParams['vnp_TransactionNo'] || '').trim();
    const vnp_BankCode = queryParams['vnp_BankCode'] || 'VNPAY';

    if (!vnp_TxnRef) {
      return { RspCode: '01', Message: 'Order not found' };
    }

    // 3. Tìm giao dịch theo txn_ref và hóa đơn (dùng lastIndexOf('_') thay vì split)
    const { data: txRow } = await supabaseAdmin
      .from('payment_transactions')
      .select('id, bill_id, status, vnp_transaction_no')
      .eq('txn_ref', vnp_TxnRef)
      .maybeSingle();

    const sepIdx = vnp_TxnRef.lastIndexOf('_');
    const billId = txRow?.bill_id || (sepIdx > 0 ? vnp_TxnRef.slice(0, sepIdx) : vnp_TxnRef);
    if (!billId) {
      return { RspCode: '01', Message: 'Order not found' };
    }

    const bill = await getBillWithDetailsByIdDb(billId);
    if (!bill) {
      return { RspCode: '01', Message: 'Order not found' };
    }

    // 4. Kiểm tra số tiền có khớp với hóa đơn trong DB không
    if (Math.round(bill.total_amount) !== Math.round(vnp_Amount)) {
      return { RspCode: '04', Message: 'Invalid amount' };
    }

    const isPaymentSuccess =
      vnp_ResponseCode === '00' &&
      (vnp_TransactionStatus === undefined || vnp_TransactionStatus === '00');

    // Khi giao dịch thành công bắt buộc phải có vnp_TransactionNo (không tự bịa)
    if (isPaymentSuccess && !vnp_TransactionNo) {
      return { RspCode: '99', Message: 'Missing vnp_TransactionNo' };
    }

    // 5. Kiểm tra trạng thái đơn hàng / giao dịch
    if (txRow?.status === 'SUCCESS' || txRow?.status === 'DUPLICATE_SUCCESS') {
      return { RspCode: '02', Message: 'Order already confirmed' };
    }

    if (bill.status === 'Paid') {
      if (isPaymentSuccess) {
        await savePaymentTransaction({
          billId,
          txnRef: vnp_TxnRef,
          amount: vnp_Amount,
          status: 'DUPLICATE_SUCCESS',
          vnpTransactionNo: vnp_TransactionNo,
          vnpResponseCode: vnp_ResponseCode,
          bankCode: vnp_BankCode,
          rawPayload: queryParams,
        });
      }
      return { RspCode: '02', Message: 'Order already confirmed' };
    }

    // 6. Cập nhật gạch nợ nguyên tử
    if (isPaymentSuccess) {
      const { updated, bill: latestBill } = await markBillPaidByIpnDb(billId, vnp_TransactionNo, vnp_BankCode);
      if (!updated) {
        if (latestBill?.status === 'Paid') {
          await savePaymentTransaction({
            billId,
            txnRef: vnp_TxnRef,
            amount: vnp_Amount,
            status: 'DUPLICATE_SUCCESS',
            vnpTransactionNo: vnp_TransactionNo,
            vnpResponseCode: vnp_ResponseCode,
            bankCode: vnp_BankCode,
            rawPayload: queryParams,
          });
          return { RspCode: '02', Message: 'Order already confirmed' };
        }
        return { RspCode: '99', Message: 'Failed to confirm order' };
      }

      await savePaymentTransaction({
        billId,
        txnRef: vnp_TxnRef,
        amount: vnp_Amount,
        status: 'SUCCESS',
        vnpTransactionNo: vnp_TransactionNo,
        vnpResponseCode: vnp_ResponseCode,
        bankCode: vnp_BankCode,
        rawPayload: queryParams,
      });
      return { RspCode: '00', Message: 'Confirm Success' };
    }

    // 7. Giao dịch thất bại: ghi nhận FAILED và trả RspCode '00' (đã nhận)
    const failCode = vnp_ResponseCode || vnp_TransactionStatus || '99';
    await recordFailedBillIpnDb(billId, failCode, vnp_TransactionNo || undefined);
    await savePaymentTransaction({
      billId,
      txnRef: vnp_TxnRef,
      amount: vnp_Amount,
      status: 'FAILED',
      vnpTransactionNo: vnp_TransactionNo || null,
      vnpResponseCode: failCode,
      bankCode: vnp_BankCode,
      rawPayload: queryParams,
    });
    return { RspCode: '00', Message: 'Confirm Success' };
  } catch (error: unknown) {
    console.error('Lỗi IPN VNPAY:', error);
    return { RspCode: '99', Message: 'Unknown error' };
  }
}
