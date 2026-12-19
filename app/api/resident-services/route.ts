import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { RESIDENT_SERVICES_CATALOG } from '@/lib/residentServiceStore';
import { appendServiceChargeToBillDb } from '@/lib/server/billingDb';
import {
  isTimeSlotOverlapping,
  parseOperatingHoursRange,
  validateBookingDateAndSlot,
  withSlotLock,
} from '@/lib/bookingValidation';
import { getVietnamNow } from '@/lib/realtimeClock';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const requestedApt = searchParams.get('aptCode');
    const effectiveApt =
      guard.session.role === 'ADMIN'
        ? requestedApt
        : guard.session.apartment_code || '__NONE__';

    let query = supabaseAdmin
      .from('resident_service_bookings')
      .select('*')
      .order('created_at', { ascending: false });

    if (effectiveApt) {
      query = query.ilike('apt_code', effectiveApt.trim());
    }

    const { data, error } = await query;
    if (error) throw new Error(`Supabase resident_service_bookings select error: ${error.message}`);

    const bookings = (data || []).map((r) => ({
      id: r.id,
      bookingCode: r.booking_code,
      aptCode: r.apt_code,
      serviceId: r.service_id,
      serviceName: r.service_name,
      category: r.category,
      residentName: r.resident_name,
      residentPhone: r.resident_phone,
      scheduledDate: r.scheduled_time.split(' ')[0] || '',
      scheduledTimeSlot: r.scheduled_time,
      notes: r.notes ?? undefined,
      totalPrice: r.total_price,
      status: r.status,
      assignedStaff: r.assigned_staff ?? undefined,
      staffPhone: r.staff_phone ?? undefined,
      createdAt: r.created_at || new Date().toISOString(),
    }));

    return NextResponse.json({ success: true, bookings });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const bookingId = String(body.id || `SRV-${Date.now()}`).trim();
    const bookingCode = String(body.bookingCode || `SKY-SRV-${String(Date.now()).slice(-6)}`).trim();
    const serviceId = String(body.serviceId || '').trim();
    if (!serviceId) {
      return NextResponse.json({ success: false, message: 'Thiếu thông tin dịch vụ cần đặt.' }, { status: 400 });
    }

    const aptCode = (
      guard.session.role === 'ADMIN'
        ? body.aptCode
        : guard.session.apartment_code
    )?.trim().toUpperCase();
    if (!aptCode) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }

    const catalogItem = RESIDENT_SERVICES_CATALOG.find((s) => s.id === serviceId);
    if (!catalogItem) {
      return NextResponse.json({ success: false, message: 'Danh mục dịch vụ không tồn tại.' }, { status: 400 });
    }

    const rawQty = body.quantity !== undefined ? Number(body.quantity) : 1;
    if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 50) {
      return NextResponse.json(
        { success: false, message: 'Số lượng dịch vụ phải từ 1 đến 50.' },
        { status: 400 }
      );
    }
    const quantity = Math.floor(rawQty);

    const scheduledDate = String(body.scheduledDate || getVietnamNow().dateIso).slice(0, 10);
    const scheduledTimeSlot = String(body.scheduledTimeSlot || '').trim();
    const operatingHours = parseOperatingHoursRange(catalogItem.operatingHours);
    const slotCheck = validateBookingDateAndSlot({
      bookingDate: scheduledDate,
      timeSlot: scheduledTimeSlot,
      operatingHours,
      maxAdvanceDays: 30,
    });
    if (!slotCheck.ok) {
      return NextResponse.json({ success: false, message: slotCheck.error }, { status: 400 });
    }

    const matchedPkg =
      catalogItem.packages.find(
        (p) => p.id === body.packageId || p.name === body.packageName
      ) || catalogItem.packages[0];

    const unitPrice = matchedPkg ? matchedPkg.unitPrice : 0;
    const serverTotalPrice = unitPrice * quantity;
    const residentName = guard.session.profile.fullname || guard.session.profile.full_name || 'Cư Dân Skyline';

    return await withSlotLock(`srv:${aptCode}:${catalogItem.id}:${scheduledDate}`, async () => {
      // Chặn IDOR ghi đè đơn dịch vụ của căn hộ khác
      const { data: existingOrder } = await supabaseAdmin
        .from('resident_service_bookings')
        .select('id, apt_code, status')
        .eq('id', bookingId)
        .maybeSingle();
      if (existingOrder) {
        if (
          guard.session.role !== 'ADMIN' &&
          String(existingOrder.apt_code || '').trim().toUpperCase() !== aptCode
        ) {
          return NextResponse.json(
            { success: false, message: 'Không có quyền chỉnh sửa đơn dịch vụ của căn hộ khác.' },
            { status: 403 }
          );
        }
        if (
          guard.session.role !== 'ADMIN' &&
          (existingOrder.status === 'IN_PROGRESS' || existingOrder.status === 'COMPLETED')
        ) {
          return NextResponse.json(
            { success: false, message: 'Đơn dịch vụ đang thực hiện hoặc đã hoàn tất, không thể ghi đè.' },
            { status: 409 }
          );
        }
      }

      // Chặn đặt trùng lịch cùng dịch vụ + ngày + khung giờ chồng chéo trong cùng căn hộ
      const { data: sameDayOrders, error: dupErr } = await supabaseAdmin
        .from('resident_service_bookings')
        .select('id, booking_code, scheduled_time, status')
        .ilike('apt_code', aptCode)
        .eq('service_id', catalogItem.id)
        .in('status', ['PENDING', 'CONFIRMED', 'IN_PROGRESS']);
      if (dupErr) throw new Error(`Supabase service slot check error: ${dupErr.message}`);

      const conflict = (sameDayOrders || []).find((row: any) => {
        if (row.id === bookingId) return false;
        const rawSched = String(row.scheduled_time || '').trim();
        const rowDate = rawSched.slice(0, 10);
        if (rowDate !== scheduledDate) return false;
        const rowSlot = rawSched.slice(10).trim();
        return isTimeSlotOverlapping(rowSlot, scheduledTimeSlot);
      });
      if (conflict) {
        return NextResponse.json(
          {
            success: false,
            message: `Căn hộ ${aptCode} đã có lịch hẹn ${catalogItem.name} trùng khung giờ (${conflict.scheduled_time} • Mã #${conflict.booking_code}). Vui lòng chọn khung giờ khác hoặc hủy đơn cũ.`,
          },
          { status: 409 }
        );
      }

      const { data, error } = await supabaseAdmin
        .from('resident_service_bookings')
        .upsert({
          id: bookingId,
          booking_code: bookingCode,
          apt_code: aptCode,
          service_id: catalogItem.id,
          service_name: matchedPkg ? `${catalogItem.name} - ${matchedPkg.name}` : catalogItem.name,
          category: catalogItem.category,
          resident_name: residentName,
          resident_phone: guard.session.profile.phone || '',
          scheduled_time: `${scheduledDate} ${scheduledTimeSlot}`.trim(),
          notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : null,
          total_price: serverTotalPrice,
          status: guard.session.role === 'ADMIN' && body.status ? String(body.status) : 'CONFIRMED',
          assigned_staff: guard.session.role === 'ADMIN' ? body.assignedStaff || null : null,
          staff_phone: guard.session.role === 'ADMIN' ? body.staffPhone || null : null,
        })
        .select('*')
        .single();

      if (error) throw new Error(`Supabase resident_service_bookings upsert error: ${error.message}`);

      let billedId: string | null = null;
      const paymentChoice = String(body.paymentChoice || body.paymentMethod || '').toUpperCase();
      if (paymentChoice === 'ADD_TO_BILL' && serverTotalPrice > 0) {
        try {
          billedId = await appendServiceChargeToBillDb({
            aptCode,
            ownerName: residentName,
            serviceName: matchedPkg ? `${catalogItem.name} (${matchedPkg.name})` : catalogItem.name,
            quantity,
            unit: matchedPkg?.unit || 'lần',
            unitPrice,
            totalAmount: serverTotalPrice,
            bookingCode,
          });
        } catch (billErr) {
          console.warn('Append service charge to bill error:', billErr);
        }
      }

      return NextResponse.json({ success: true, booking: data, billedToBillId: billedId });
    });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    const requestedStatus = String(body.status || '').trim().toUpperCase();
    if (!id || !requestedStatus) {
      return NextResponse.json({ success: false, message: 'Thiếu id hoặc status.' }, { status: 400 });
    }

    const ALLOWED_SERVICE_STATUSES = ['PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
    if (!ALLOWED_SERVICE_STATUSES.includes(requestedStatus)) {
      return NextResponse.json({ success: false, message: 'Trạng thái đơn dịch vụ không hợp lệ.' }, { status: 400 });
    }

    const isAdmin = guard.session.role === 'ADMIN';
    if (!isAdmin && requestedStatus !== 'CANCELLED') {
      return NextResponse.json(
        { success: false, message: 'Cư dân chỉ được phép hủy đơn dịch vụ của căn hộ mình.' },
        { status: 403 }
      );
    }

    let query = supabaseAdmin
      .from('resident_service_bookings')
      .update({ status: requestedStatus })
      .eq('id', id);

    if (!isAdmin) {
      const residentApt = (guard.session.apartment_code || '').trim();
      if (!residentApt) {
        return NextResponse.json({ success: false, message: 'Tài khoản chưa gán căn hộ.' }, { status: 403 });
      }
      query = query.ilike('apt_code', residentApt).in('status', ['PENDING', 'CONFIRMED']);
    }

    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw new Error(`Supabase resident_service_bookings update error: ${error.message}`);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy đơn dịch vụ hợp lệ hoặc đơn không thể hủy.' }, { status: 404 });
    }

    // Nếu hủy đơn từng cộng gộp vào hóa đơn chưa thanh toán -> tự động trừ lại khỏi bill_details & bills
    if (requestedStatus === 'CANCELLED' && data.booking_code && data.apt_code) {
      try {
        const { data: openBills } = await supabaseAdmin
          .from('bills')
          .select('id, total_amount')
          .ilike('apartment_code', data.apt_code.trim())
          .in('status', ['Unpaid', 'Draft', 'Partial']);
        for (const bill of openBills || []) {
          const { data: matchedLines } = await supabaseAdmin
            .from('bill_details')
            .select('id, total_line_amount')
            .eq('bill_id', bill.id)
            .ilike('service_name', `%(${data.booking_code})%`);
          if (matchedLines && matchedLines.length > 0) {
            const refund = matchedLines.reduce((s, l) => s + Number(l.total_line_amount || 0), 0);
            await supabaseAdmin
              .from('bill_details')
              .delete()
              .in('id', matchedLines.map((l) => l.id));
            await supabaseAdmin
              .from('bills')
              .update({ total_amount: Math.max(0, Number(bill.total_amount || 0) - refund) })
              .eq('id', bill.id);
          }
        }
      } catch (refundErr) {
        console.warn('Refund cancelled service charge error:', refundErr);
      }
    }

    return NextResponse.json({ success: true, booking: data });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
