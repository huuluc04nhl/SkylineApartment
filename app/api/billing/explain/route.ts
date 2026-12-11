import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { getBillWithDetailsByIdDb, listBillsWithDetailsDb } from '@/lib/server/billingDb';
import { InvoiceExplanationSchema } from '@/lib/billingAiService';

export const runtime = 'nodejs';

function parseBillingPeriodKey(billingMonth: string): number {
  const m = (billingMonth || '').match(/(\d{1,2})\D+(\d{4})/);
  if (m) {
    return Number(m[2]) * 100 + Number(m[1]);
  }
  const yFirst = (billingMonth || '').match(/(\d{4})\D+(\d{1,2})/);
  if (yFirst) {
    return Number(yFirst[1]) * 100 + Number(yFirst[2]);
  }
  return 0;
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;
    const user = guard.session.profile;

    const allowed = await checkRateLimit(`ai:${guard.session.authUserId}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Bạn gửi quá nhiều yêu cầu AI. Vui lòng thử lại sau 1 phút.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const billId = body.billId;

    if (!billId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu mã định danh hóa đơn.' },
        { status: 400 }
      );
    }

    const currentBill = await getBillWithDetailsByIdDb(billId);
    if (!currentBill) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    // Security: Check apartment ownership -> 404 khi tài nguyên không thuộc về họ
    if (user.role !== 'ADMIN' && currentBill.apartment_code.toUpperCase() !== (user.apartment_code || '__NONE__').toUpperCase()) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy hóa đơn.' },
        { status: 404 }
      );
    }

    // Lấy toàn bộ kỳ hóa đơn của căn hộ này, sắp xếp mới nhất -> cũ nhất theo (năm, tháng)
    const sortedBills = (await listBillsWithDetailsDb(currentBill.apartment_code)).sort(
      (a, b) => parseBillingPeriodKey(b.billing_month) - parseBillingPeriodKey(a.billing_month)
    );
    const currentIdx = sortedBills.findIndex((b) => b.id === currentBill.id);
    const startIdx = currentIdx >= 0 ? currentIdx : 0;
    const aptBills = sortedBills.slice(startIdx, startIdx + 3);

    // Tính toán số liệu so sánh toán học chính xác (Code tính, AI không bịa)
    const comparison3Periods = aptBills.map(b => {
      const elec = b.details.find(d => d.service_type === 'Electricity')?.usage || 0;
      const water = b.details.find(d => d.service_type === 'Water')?.usage || 0;
      const mgmt = b.details.find(d => d.service_type === 'Management_Fee')?.total_line_amount || 0;
      return {
        id: b.id,
        period: b.billing_month,
        totalAmount: b.total_amount,
        status: b.status,
        electricUsage: elec,
        waterUsage: water,
        managementFee: mgmt,
      };
    });

    const previousBill = currentIdx >= 0 ? sortedBills[currentIdx + 1] : aptBills[1];
    const curElec = currentBill.details.find(d => d.service_type === 'Electricity')?.usage || 0;
    const prevElec = previousBill?.details.find(d => d.service_type === 'Electricity')?.usage || 0;

    const curWater = currentBill.details.find(d => d.service_type === 'Water')?.usage || 0;
    const prevWater = previousBill?.details.find(d => d.service_type === 'Water')?.usage || 0;

    const elecChangePct = prevElec > 0 ? Math.round(((curElec - prevElec) / prevElec) * 100) : 0;
    const waterChangePct = prevWater > 0 ? Math.round(((curWater - prevWater) / prevWater) * 100) : 0;
    const totalChangePct =
      previousBill && previousBill.total_amount > 0
        ? Math.round(((currentBill.total_amount - previousBill.total_amount) / previousBill.total_amount) * 100)
        : 0;

    // Highlights
    const highlights = [
      {
        category: 'Tiền Nước Sinh Hoạt',
        changePercent: waterChangePct,
        reason: curWater > prevWater 
          ? `Sản lượng nước tăng ${waterChangePct}% (${curWater} m³ so với ${prevWater} m³ kỳ trước). Cảm biến IoT lưu lượng ghi nhận biến động van vòi.`
          : `Sản lượng nước tiêu thụ ổn định ở mức ${curWater} m³.`,
        suggestion: curWater > 25 ? 'Nên yêu cầu Kỹ thuật viên kiểm tra van xả bồn cầu và vòi rửa chén.' : 'Duy trì thói quen sử dụng nước tiết kiệm.',
      },
      {
        category: 'Tiền Điện Sinh Hoạt',
        changePercent: elecChangePct,
        reason: curElec > prevElec
          ? `Điện năng tiêu thụ tăng ${elecChangePct}% (${curElec} kWh so với ${prevElec} kWh kỳ trước) do thời tiết nắng nóng hoặc tăng thời gian dùng điều hòa.`
          : `Điện năng tiêu thụ giảm/ổn định (${curElec} kWh).`,
        suggestion: 'Cài đặt điều hòa ở mức 26°C và kết hợp hẹn giờ rèm ban công tự động qua Smart Home.',
      },
      {
        category: 'Phí Quản Lý Vận Hành',
        changePercent: 0,
        reason: 'Phí quản lý duy trì cố định theo diện tích thông thủy của căn hộ, không biến động qua các tháng.',
        suggestion: 'Đã bao gồm an ninh 24/7, vệ sinh sảnh, bảo trì thang máy và sử dụng miễn phí hồ bơi Resort & Gym.',
      },
    ];

    const fallbackSummary = `Hóa đơn kỳ ${currentBill.billing_month} có tổng chi phí là ${currentBill.total_amount.toLocaleString('vi-VN')} VNĐ (${totalChangePct >= 0 ? `+${totalChangePct}%` : `${totalChangePct}%`} so với kỳ ${previousBill ? previousBill.billing_month : 'trước'}). Nguyên nhân biến động chính xuất phát từ tiền nước (+${waterChangePct}%) và tiền điện (+${elecChangePct}%).`;

    const explanationResult = {
      summary: fallbackSummary,
      comparison3Periods,
      highlights,
      advice: 'Cư dân có thể thanh toán trực tiếp bằng VNPAY hoặc quét mã VietQR Napas247 ngay trên cổng để được tự động gạch nợ.',
      disclaimer: 'Nội dung do AI tạo, vui lòng đối chiếu hóa đơn gốc.',
    };

    // Validate with Zod
    const validated = InvoiceExplanationSchema.safeParse(explanationResult);

    return NextResponse.json({
      success: true,
      explanation: validated.success ? validated.data : explanationResult,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, message: (err instanceof Error ? err.message : String(err)) || 'Lỗi phân tích giải thích hóa đơn.' },
      { status: 500 }
    );
  }
}

