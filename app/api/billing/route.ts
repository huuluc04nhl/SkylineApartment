import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { SKYLINE_BANK_INFO } from '@/lib/billingStore';
import {
  listBillsWithDetailsDb,
  confirmBillPaidByAdminDb,
  rejectTransferClaimByAdminDb,
  publishAllDraftBillsDb,
  ensureCurrentBillingPeriodDb,
} from '@/lib/server/billingDb';
import { reconcileAllPendingBillsWithRealAi } from '@/lib/server/aiBillingReconcile';
import { withSlotLock } from '@/lib/bookingValidation';

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const requestedApt = searchParams.get('aptCode') || undefined;

    if (guard.session.role !== 'ADMIN') {
      const residentApt = (guard.session.apartment_code || '').trim();
      if (!residentApt) {
        return NextResponse.json({
          success: true,
          bills: [],
          bankInfo: SKYLINE_BANK_INFO,
        });
      }
      const bills = await listBillsWithDetailsDb(residentApt);
      return NextResponse.json({
        success: true,
        bills,
        bankInfo: SKYLINE_BANK_INFO,
      });
    }

    await reconcileAllPendingBillsWithRealAi();
    const bills = await listBillsWithDetailsDb(requestedApt);

    return NextResponse.json({
      success: true,
      bills,
      bankInfo: SKYLINE_BANK_INFO,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải danh sách hóa đơn.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const adminGuard = await requireAuth(['ADMIN']);
    if (!adminGuard.ok) return adminGuard.response;

    const body = await req.json().catch(() => ({}));
    const { action, billId, notes } = body;

    if (action === 'CONFIRM_PAID' && typeof billId === 'string' && billId.trim()) {
      try {
        const updated = await confirmBillPaidByAdminDb(
          billId.trim(),
          adminGuard.session.email || adminGuard.session.authUserId,
          typeof notes === 'string' ? notes : undefined
        );
        if (!updated) {
          return NextResponse.json({ success: false, message: 'Không tìm thấy hóa đơn.' }, { status: 404 });
        }
        return NextResponse.json({ success: true, bill: updated });
      } catch (err: unknown) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
            ? (err as { status: number }).status
            : 500;
        const message = err instanceof Error ? err.message : 'Lỗi xác nhận thanh toán.';
        return NextResponse.json({ success: false, message }, { status });
      }
    }

    if (action === 'REJECT_CLAIM' && typeof billId === 'string' && billId.trim()) {
      try {
        const updated = await rejectTransferClaimByAdminDb(
          billId.trim(),
          typeof notes === 'string' ? notes : undefined
        );
        if (!updated) {
          return NextResponse.json({ success: false, message: 'Không tìm thấy hóa đơn.' }, { status: 404 });
        }
        return NextResponse.json({ success: true, bill: updated });
      } catch (err: unknown) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
            ? (err as { status: number }).status
            : 500;
        const message = err instanceof Error ? err.message : 'Lỗi từ chối yêu cầu đối soát.';
        return NextResponse.json({ success: false, message }, { status });
      }
    }

    if (action === 'PUBLISH_ALL') {
      return await withSlotLock('billing:publish_all', async () => {
        const createdCount = await ensureCurrentBillingPeriodDb();
        const publishedCount = await publishAllDraftBillsDb();
        return NextResponse.json({
          success: true,
          createdCount,
          publishedCount,
          message: createdCount || publishedCount
            ? `Đã tạo ${createdCount} và phát hành ${publishedCount} hóa đơn cho kỳ hiện tại.`
            : 'Kỳ hiện tại đã được phát hành trước đó, không có hóa đơn mới.',
        });
      });
    }

    return NextResponse.json({ success: false, message: 'Hành động không hợp lệ.' }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi xử lý hóa đơn.' },
      { status: 500 }
    );
  }
}
