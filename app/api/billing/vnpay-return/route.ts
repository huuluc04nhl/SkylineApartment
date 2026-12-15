import { NextResponse } from 'next/server';
import { verifyVnpayChecksum, resolveAppBaseUrl } from '@/lib/vnpay';
import { handleVnpayIpn } from '@/lib/server/vnpayIpn';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const queryParams: Record<string, string> = {};

    url.searchParams.forEach((value, key) => {
      queryParams[key] = value;
    });

    const { isValid } = verifyVnpayChecksum(queryParams);

    const vnp_ResponseCode = queryParams['vnp_ResponseCode'];
    const vnp_TxnRef = queryParams['vnp_TxnRef'] || '';
    const vnp_TransactionNo = (queryParams['vnp_TransactionNo'] || '').trim();
    const vnp_BankCode = queryParams['vnp_BankCode'] || 'VNPAY';
    const vnp_Amount = queryParams['vnp_Amount'] ? parseInt(queryParams['vnp_Amount'], 10) / 100 : 0;

    // Tách billId từ vnp_TxnRef (billId_timestamp) bằng lastIndexOf('_') đồng nhất với vnpayIpn.ts
    const sepIdx = vnp_TxnRef.lastIndexOf('_');
    const billId = sepIdx > 0 ? vnp_TxnRef.slice(0, sepIdx) : vnp_TxnRef;

    const baseUrl = resolveAppBaseUrl(req);

    if (!isValid) {
      console.error('Cảnh báo: Sai mã kiểm tra chữ ký VNPAY (Checksum mismatch)');
      return NextResponse.redirect(
        `${baseUrl}/portal?tab=resident-finance&vnp_status=invalid_checksum&billId=${encodeURIComponent(billId)}`
      );
    }

    // Đồng bộ trạng thái giao dịch & gạch nợ nguyên tử ngay tại ReturnURL (idempotent với Server-to-Server IPN):
    // Nếu IPN của VNPAY Sandbox chưa cấu hình về domain mới https://skyline-apartment-two.vercel.app hoặc đến trễ,
    // ReturnURL vẫn xác thực chữ ký HMAC-SHA512 + khớp TmnCode + khớp số tiền trong DB rồi gạch nợ chuẩn xác.
    // Khi IPN gọi trùng sau đó, handleVnpayIpn tự động trả RspCode '02' (Order already confirmed).
    const ipnSync = await handleVnpayIpn(queryParams);

    if (vnp_ResponseCode === '00' && (ipnSync.RspCode === '00' || ipnSync.RspCode === '02')) {
      return NextResponse.redirect(
        `${baseUrl}/portal?tab=resident-finance&vnp_status=success&billId=${encodeURIComponent(billId)}&transId=${encodeURIComponent(vnp_TransactionNo)}&amount=${vnp_Amount}&bank=${encodeURIComponent(vnp_BankCode)}`
      );
    }

    if (vnp_ResponseCode === '00' && ipnSync.RspCode === '04') {
      return NextResponse.redirect(
        `${baseUrl}/portal?tab=resident-finance&vnp_status=failed&code=04&billId=${encodeURIComponent(billId)}`
      );
    }

    return NextResponse.redirect(
      `${baseUrl}/portal?tab=resident-finance&vnp_status=failed&code=${encodeURIComponent(vnp_ResponseCode || ipnSync.RspCode || '99')}&billId=${encodeURIComponent(billId)}`
    );
  } catch (error: unknown) {
    console.error('Lỗi xử lý VNPAY Return URL:', error);
    const baseUrl = resolveAppBaseUrl(req);
    return NextResponse.redirect(`${baseUrl}/portal?tab=resident-finance&vnp_status=error`);
  }
}
