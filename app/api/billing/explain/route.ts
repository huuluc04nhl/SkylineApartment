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
    const curElecDetail = currentBill.details.find(d => d.service_type === 'Electricity');
    const prevElecDetail = previousBill?.details.find(d => d.service_type === 'Electricity');
    const curElec = curElecDetail?.usage || 0;
    const prevElec = prevElecDetail?.usage || 0;
    const curElecAmount = curElecDetail?.total_line_amount || 0;

    const curWaterDetail = currentBill.details.find(d => d.service_type === 'Water');
    const prevWaterDetail = previousBill?.details.find(d => d.service_type === 'Water');
    const curWater = curWaterDetail?.usage || 0;
    const prevWater = prevWaterDetail?.usage || 0;
    const curWaterAmount = curWaterDetail?.total_line_amount || 0;

    const curMgmtDetail = currentBill.details.find(d => d.service_type === 'Management_Fee');
    const curMgmtAmount = curMgmtDetail?.total_line_amount || 0;

    const otherDetails = currentBill.details.filter(
      d => !['Electricity', 'Water', 'Management_Fee'].includes(d.service_type)
    );
    const otherAmount = otherDetails.reduce((sum, d) => sum + (d.total_line_amount || 0), 0);

    const elecChangePct = prevElec > 0 ? Math.round(((curElec - prevElec) / prevElec) * 100) : 0;
    const waterChangePct = prevWater > 0 ? Math.round(((curWater - prevWater) / prevWater) * 100) : 0;
    const totalDiff = previousBill ? currentBill.total_amount - previousBill.total_amount : 0;
    const totalChangePct =
      previousBill && previousBill.total_amount > 0
        ? Math.round((totalDiff / previousBill.total_amount) * 100)
        : 0;

    const fmtVnd = (n: number) => `${Math.abs(Math.round(n)).toLocaleString('vi-VN')} đ`;

    // Highlights thân thiện, dễ hiểu cho cư dân
    const highlights: Array<{
      category: string;
      changePercent: number;
      reason: string;
      suggestion?: string;
    }> = [];

    // 1. Tiền Điện
    if (curElecDetail) {
      let elecReason = `Tháng này dùng ${curElec} kWh (${fmtVnd(curElecAmount)}).`;
      if (previousBill && prevElec > 0) {
        const diffKwh = curElec - prevElec;
        if (diffKwh > 0) {
          elecReason = `Dùng ${curElec} kWh (${fmtVnd(curElecAmount)}), tăng ${diffKwh} kWh (+${elecChangePct}%) so với tháng trước (${prevElec} kWh).`;
        } else if (diffKwh < 0) {
          elecReason = `Dùng ${curElec} kWh (${fmtVnd(curElecAmount)}), giảm ${Math.abs(diffKwh)} kWh (${elecChangePct}%) so với tháng trước — rất tiết kiệm!`;
        } else {
          elecReason = `Dùng ${curElec} kWh (${fmtVnd(curElecAmount)}), giữ nguyên như tháng trước.`;
        }
      }
      if (curElecDetail.ai_anomaly && curElecDetail.anomaly_reason) {
        elecReason += ` Lưu ý: ${curElecDetail.anomaly_reason}`;
      }
      highlights.push({
        category: 'Tiền Điện',
        changePercent: elecChangePct,
        reason: elecReason,
        suggestion:
          elecChangePct >= 15 || curElecDetail.ai_anomaly
            ? 'Nên để điều hòa ở 26°C kết hợp quạt và tắt bớt thiết bị khi ra khỏi nhà.'
            : 'Mức dùng điện của gia đình đang khá hợp lý, tiếp tục duy trì nhé.',
      });
    }

    // 2. Tiền Nước
    if (curWaterDetail) {
      let waterReason = `Tháng này dùng ${curWater} m³ (${fmtVnd(curWaterAmount)}).`;
      if (previousBill && prevWater > 0) {
        const diffM3 = curWater - prevWater;
        if (diffM3 > 0) {
          waterReason = `Dùng ${curWater} m³ (${fmtVnd(curWaterAmount)}), tăng ${diffM3} m³ (+${waterChangePct}%) so với tháng trước (${prevWater} m³).`;
        } else if (diffM3 < 0) {
          waterReason = `Dùng ${curWater} m³ (${fmtVnd(curWaterAmount)}), giảm ${Math.abs(diffM3)} m³ (${waterChangePct}%) so với tháng trước.`;
        } else {
          waterReason = `Dùng ${curWater} m³ (${fmtVnd(curWaterAmount)}), ổn định như tháng trước.`;
        }
      }
      const isWaterSpike = Boolean(curWaterDetail.ai_anomaly) || waterChangePct >= 30 || curWater > 25;
      if (curWaterDetail.ai_anomaly && curWaterDetail.anomaly_reason) {
        waterReason += ` Cảnh báo: ${curWaterDetail.anomaly_reason}`;
      }
      highlights.push({
        category: 'Tiền Nước',
        changePercent: waterChangePct,
        reason: waterReason,
        suggestion: isWaterSpike
          ? 'Nước tăng khá nhiều — bạn nên kiểm tra vòi rửa, van phao bồn cầu hoặc báo kỹ thuật kiểm tra miễn phí.'
          : 'Lượng nước sinh hoạt ổn định, không có dấu hiệu rò rỉ.',
      });
    }

    // 3. Phí Quản Lý
    if (curMgmtDetail) {
      highlights.push({
        category: 'Phí Quản Lý',
        changePercent: 0,
        reason: `Cố định ${fmtVnd(curMgmtAmount)}/tháng theo diện tích căn hộ, không thay đổi giữa các tháng.`,
        suggestion: 'Đã bao gồm bảo vệ 24/7, vệ sinh, thang máy, hồ bơi & phòng gym miễn phí.',
      });
    }

    // 4. Các khoản cố định / dịch vụ khác (nếu có)
    if (otherAmount > 0) {
      const names = otherDetails.map(d => d.service_name).slice(0, 3).join(', ');
      highlights.push({
        category: 'Gửi Xe & Dịch Vụ Khác',
        changePercent: 0,
        reason: `Tổng ${fmtVnd(otherAmount)} gồm: ${names}${otherDetails.length > 3 ? '...' : ''}.`,
      });
    }

    // Tạo câu tóm tắt tự nhiên, thân thiện và chính xác dấu +/-
    let summaryText: string;
    if (!previousBill) {
      summaryText = `Hóa đơn ${currentBill.billing_month} của căn hộ có tổng cộng ${fmtVnd(currentBill.total_amount)}. Hiện chưa có kỳ trước để so sánh, bạn có thể xem chi tiết từng khoản bên dưới.`;
    } else if (Math.abs(totalChangePct) <= 2) {
      summaryText = `Hóa đơn ${currentBill.billing_month} là ${fmtVnd(currentBill.total_amount)}, gần như không đổi so với ${previousBill.billing_month} (${fmtVnd(previousBill.total_amount)}). Chi tiêu sinh hoạt của gia đình tháng này rất ổn định.`;
    } else if (totalDiff > 0) {
      const drivers: string[] = [];
      if (waterChangePct > 5) drivers.push(`tiền nước tăng ${waterChangePct}%`);
      if (elecChangePct > 5) drivers.push(`tiền điện tăng ${elecChangePct}%`);
      const driverNote =
        drivers.length > 0
          ? ` Chủ yếu do ${drivers.join(' và ')}.`
          : ' Có thêm khoản dịch vụ phát sinh trong tháng.';
      summaryText = `Hóa đơn ${currentBill.billing_month} là ${fmtVnd(currentBill.total_amount)}, tăng ${fmtVnd(totalDiff)} (+${totalChangePct}%) so với ${previousBill.billing_month}.${driverNote}`;
    } else {
      const savers: string[] = [];
      if (elecChangePct < -5) savers.push(`tiền điện giảm ${Math.abs(elecChangePct)}%`);
      if (waterChangePct < -5) savers.push(`tiền nước giảm ${Math.abs(waterChangePct)}%`);
      const saverNote =
        savers.length > 0
          ? ` Tin vui là ${savers.join(' và ')} so với tháng trước.`
          : ' Chi tiêu tháng này tiết kiệm hơn tháng trước.';
      summaryText = `Hóa đơn ${currentBill.billing_month} là ${fmtVnd(currentBill.total_amount)}, giảm ${fmtVnd(totalDiff)} (${totalChangePct}%) so với ${previousBill.billing_month}.${saverNote}`;
    }

    const adviceText =
      currentBill.status === 'Paid'
        ? 'Hóa đơn kỳ này đã được thanh toán đầy đủ. Cảm ơn bạn đã thanh toán đúng hạn!'
        : 'Bạn có thể quét mã VietQR hoặc thanh toán VNPAY ngay trên màn hình hóa đơn để hệ thống tự động xác nhận trong vài giây.';

    const explanationResult = {
      summary: summaryText,
      comparison3Periods,
      highlights,
      advice: adviceText,
      disclaimer: 'Phân tích tự động từ số liệu hóa đơn — vui lòng đối chiếu bảng kê gốc khi cần.',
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

