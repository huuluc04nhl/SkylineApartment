import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  FACILITY_LIMIT_RULES,
  generateFacilityTicketCode,
  isTimeSlotOverlap,
} from '@/lib/facilityStore';
import {
  FACILITY_OPERATING_HOURS,
  validateBookingDateAndSlot,
  withSlotLock,
} from '@/lib/bookingValidation';
import { getVietnamNow } from '@/lib/realtimeClock';

export const dynamic = 'force-dynamic';

const SERVER_FACILITY_HOURLY_DEPOSIT: Record<string, { perHour: boolean; unitAmount: number; pricingLabel: string }> = {
  'fac-sauna': { perHour: true, unitAmount: 500_000, pricingLabel: '500.000 đ / giờ' },
  'fac-bbq': { perHour: false, unitAmount: 600_000, pricingLabel: '600.000 đ / ca' },
  'fac-sports-malibu': { perHour: true, unitAmount: 150_000, pricingLabel: '150.000 đ / giờ' },
  'fac-cabana': { perHour: false, unitAmount: 0, pricingLabel: 'Miễn phí theo Thẻ cư dân' },
  'fac-yoga': { perHour: false, unitAmount: 0, pricingLabel: 'Miễn phí theo Thẻ cư dân' },
  'fac-multipurpose-lawn': { perHour: true, unitAmount: 200_000, pricingLabel: '200.000 đ / giờ' },
};

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope');
    const filterFacilityId = searchParams.get('facilityId')?.trim();
    const filterDate = searchParams.get('date')?.trim();

    // Trả về danh sách khung giờ đã khóa/đặt trong toàn tòa nhà cho 1 tiện ích + ngày (ẩn hoàn toàn PII căn khác)
    if (scope === 'slots' && filterFacilityId && filterDate) {
      const ownApt = (guard.session.apartment_code || '').trim().toUpperCase();
      const { data: slotRows, error: slotErr } = await supabaseAdmin
        .from('facility_bookings')
        .select('id, facility_id, booking_date, time_slot, status, apartment_code')
        .eq('facility_id', filterFacilityId)
        .eq('booking_date', filterDate.slice(0, 10))
        .in('status', ['CONFIRMED', 'CHECKED_IN', 'PENDING']);
      if (slotErr) throw new Error(`Supabase facility_bookings slots error: ${slotErr.message}`);

      const slots = (slotRows || []).map((row: any) => ({
        id: row.id,
        facilityId: row.facility_id,
        bookingDate: row.booking_date,
        timeSlot: row.time_slot,
        status: row.status,
        isOwnApartment: Boolean(ownApt && String(row.apartment_code || '').trim().toUpperCase() === ownApt),
      }));
      return NextResponse.json({ success: true, slots });
    }

    const requestedApt = searchParams.get('aptCode');
    const effectiveApt =
      guard.session.role === 'ADMIN'
        ? requestedApt
        : guard.session.apartment_code || '__NONE__';

    let query = supabaseAdmin
      .from('facility_bookings')
      .select('*, facilities(name)')
      .order('created_at', { ascending: false });

    if (effectiveApt) {
      query = query.ilike('apartment_code', effectiveApt.trim());
    }

    const { data, error } = await query;
    if (error) throw new Error(`Supabase facility_bookings select error: ${error.message}`);

    const bookings = (data || []).map((row: any) => ({
      id: row.id,
      aptCode: row.apartment_code,
      facilityId: row.facility_id,
      facilityName: row.facilities?.name || row.facility_id,
      bookingDate: row.booking_date,
      timeSlot: row.time_slot,
      bookerName: row.booker_name,
      guestCount: row.guest_count ?? 1,
      notes: row.notes ?? undefined,
      ticketCode: row.ticket_code,
      pricing: row.pricing || '',
      durationHours: row.duration_hours ?? 1,
      depositAmount: row.deposit_amount ?? 0,
      paymentMethod: row.payment_method ?? undefined,
      status: row.status || 'CONFIRMED',
      createdAt: row.created_at || new Date().toISOString(),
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
    const bookingId = String(body.id || `BK-${Date.now()}`).trim();
    const facilityId = String(body.facilityId || '').trim();
    if (!facilityId) {
      return NextResponse.json({ success: false, message: 'Thiếu thông tin tiện ích cần đặt.' }, { status: 400 });
    }

    const aptCode = (
      guard.session.role === 'ADMIN'
        ? body.aptCode
        : guard.session.apartment_code
    )?.trim().toUpperCase();
    if (!aptCode) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }

    const bookingDate = String(body.bookingDate || getVietnamNow().dateIso).slice(0, 10);
    const timeSlot = String(body.timeSlot || '').trim();
    if (!timeSlot) {
      return NextResponse.json({ success: false, message: 'Vui lòng chọn khung giờ đặt lịch.' }, { status: 400 });
    }

    const limitRule = FACILITY_LIMIT_RULES[facilityId];
    if (!limitRule) {
      return NextResponse.json({ success: false, message: 'Tiện ích đặt trước không tồn tại trong hệ thống.' }, { status: 400 });
    }

    // Bẫy lỗi đặt sai ngày (quá khứ / quá 30 ngày), sai định dạng giờ, đặt ngoài giờ mở cửa hoặc khung giờ đã qua
    const slotCheck = validateBookingDateAndSlot({
      bookingDate,
      timeSlot,
      operatingHours: FACILITY_OPERATING_HOURS[facilityId] || null,
      maxAdvanceDays: 30,
    });
    if (!slotCheck.ok) {
      return NextResponse.json({ success: false, message: slotCheck.error }, { status: 400 });
    }

    const rawDuration = body.durationHours !== undefined ? Number(body.durationHours) : 1;
    const maxDuration = facilityId === 'fac-sauna' ? 3 : 8;
    if (!Number.isFinite(rawDuration) || rawDuration < 1 || rawDuration > maxDuration) {
      return NextResponse.json(
        { success: false, message: `Thời lượng đặt tiện ích phải từ 1 đến ${maxDuration} giờ.` },
        { status: 400 }
      );
    }
    const durationHours = Math.floor(rawDuration);

    const maxGuests = limitRule.maxGuests ?? 20;
    const rawGuestCount = body.guestCount !== undefined ? Number(body.guestCount) : 1;
    if (!Number.isFinite(rawGuestCount) || rawGuestCount < 1 || rawGuestCount > maxGuests) {
      return NextResponse.json(
        {
          success: false,
          message: `Số lượng khách tham gia cho ${limitRule.facilityName} phải từ 1 đến ${maxGuests} người.`,
        },
        { status: 400 }
      );
    }
    const guestCount = Math.floor(rawGuestCount);

    // Khóa slot (Slot Lock) tuần tự hóa các request đặt cùng tiện ích & ngày chống race-condition đặt trùng
    return await withSlotLock(`fac:${facilityId}:${bookingDate}`, async () => {
      // Kiểm tra quyền sở hữu nếu bookingId đã tồn tại (chặn IDOR ghi đè vé căn hộ khác)
      const { data: existingBooking } = await supabaseAdmin
        .from('facility_bookings')
        .select('id, apartment_code, status')
        .eq('id', bookingId)
        .maybeSingle();
      if (existingBooking) {
        if (
          guard.session.role !== 'ADMIN' &&
          String(existingBooking.apartment_code || '').trim().toUpperCase() !== aptCode
        ) {
          return NextResponse.json(
            { success: false, message: 'Không có quyền cập nhật lịch đặt tiện ích của căn hộ khác.' },
            { status: 403 }
          );
        }
        if (
          guard.session.role !== 'ADMIN' &&
          (existingBooking.status === 'CHECKED_IN' || existingBooking.status === 'COMPLETED')
        ) {
          return NextResponse.json(
            { success: false, message: 'Lượt đặt đã sử dụng, không thể chỉnh sửa.' },
            { status: 409 }
          );
        }
      }

      // Kiểm tra trùng khung giờ của CHÍNH căn hộ & tổng sức chứa tòa nhà trên DB thật
      const { data: activeDayBookings, error: slotErr } = await supabaseAdmin
        .from('facility_bookings')
        .select('id, apartment_code, time_slot, status')
        .eq('facility_id', facilityId)
        .eq('booking_date', bookingDate)
        .in('status', ['CONFIRMED', 'CHECKED_IN', 'PENDING']);

      if (slotErr) throw new Error(`Supabase slot check error: ${slotErr.message}`);

      const overlappingBookings = (activeDayBookings || []).filter(
        (b) => b.id !== bookingId && isTimeSlotOverlap(b.time_slot, timeSlot)
      );

      const ownOverlap = overlappingBookings.find(
        (b) => String(b.apartment_code || '').trim().toUpperCase() === aptCode
      );
      if (ownOverlap) {
        return NextResponse.json(
          {
            success: false,
            message: `Căn hộ ${aptCode} đã đặt khung giờ trùng (${ownOverlap.time_slot}) cho ${limitRule.facilityName} trong ngày ${bookingDate}.`,
          },
          { status: 409 }
        );
      }

      const maxSlots = limitRule.maxSlotsPerTime ?? 4;
      if (overlappingBookings.length >= maxSlots) {
        return NextResponse.json(
          {
            success: false,
            message: `Khung giờ ${timeSlot} ngày ${bookingDate} đã kín chỗ (${maxSlots}/${maxSlots} lượt). Khung giờ đã được khóa, vui lòng chọn khung giờ khác.`,
          },
          { status: 409 }
        );
      }

      // Kiểm tra hạn mức thực tế trong tháng của căn hộ theo bảng facilities
      const bookingMonthPrefix = bookingDate.slice(0, 7); // YYYY-MM
      const [{ data: facMeta }, { data: aptMonthBookings }] = await Promise.all([
        supabaseAdmin
          .from('facilities')
          .select('name, max_quota_per_month')
          .eq('id', facilityId)
          .maybeSingle(),
        supabaseAdmin
          .from('facility_bookings')
          .select('id, facility_id, booking_date, status')
          .ilike('apartment_code', aptCode)
          .eq('facility_id', facilityId)
          .gte('booking_date', `${bookingMonthPrefix}-01`)
          .lte('booking_date', `${bookingMonthPrefix}-31`)
          .neq('status', 'CANCELLED'),
      ]);

      const monthlyMaxQuota =
        Number(facMeta?.max_quota_per_month) > 0
          ? Number(facMeta?.max_quota_per_month)
          : facilityId === 'fac-bbq'
          ? 6
          : 20;
      const usedThisMonth = (aptMonthBookings || []).filter((b) => b.id !== bookingId).length;
      if (usedThisMonth >= monthlyMaxQuota) {
        return NextResponse.json(
          {
            success: false,
            message: `Căn hộ ${aptCode} đã dùng hết hạn mức ${monthlyMaxQuota} lượt cho ${facMeta?.name || facilityId} trong tháng ${bookingMonthPrefix}.`,
          },
          { status: 409 }
        );
      }

      // Kiểm tra booker_id trong public.users để không vi phạm khóa ngoại
      let legacyBookerId: string | null = null;
      const candidateLegacyId = guard.session.profile.id;
      if (candidateLegacyId && candidateLegacyId !== guard.session.authUserId) {
        const { data: uRow } = await supabaseAdmin
          .from('users')
          .select('id')
          .eq('id', candidateLegacyId)
          .maybeSingle();
        legacyBookerId = uRow?.id ?? null;
      }

      const tariff = SERVER_FACILITY_HOURLY_DEPOSIT[facilityId];
      const serverDeposit = tariff
        ? tariff.perHour
          ? tariff.unitAmount * durationHours
          : tariff.unitAmount
        : 0;
      const serverPricing = tariff?.pricingLabel || 'Theo quy định tòa nhà';

      let ticketCode =
        typeof body.ticketCode === 'string' && /^FAC-[A-Z0-9-]+-[A-Z2-7]{8}$/i.test(body.ticketCode.trim())
          ? body.ticketCode.trim().toUpperCase()
          : generateFacilityTicketCode(aptCode);

      for (let attempt = 0; attempt < 5; attempt++) {
        const { data, error } = await supabaseAdmin
          .from('facility_bookings')
          .upsert({
            id: bookingId,
            apartment_code: aptCode,
            facility_id: facilityId,
            booker_id: legacyBookerId,
            booker_auth_id: guard.session.authUserId,
            booker_name: guard.session.profile.fullname || guard.session.profile.full_name || 'Cư Dân Skyline',
            ticket_code: ticketCode,
            booking_date: bookingDate,
            time_slot: timeSlot,
            guest_count: guestCount,
            duration_hours: durationHours,
            deposit_amount: serverDeposit,
            pricing: serverPricing,
            payment_method: typeof body.paymentMethod === 'string' ? body.paymentMethod.slice(0, 100) : null,
            status: 'CONFIRMED',
            notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : null,
          })
          .select('*')
          .single();

        if (!error) {
          return NextResponse.json({
            success: true,
            booking: { ...data, ticketCode: data.ticket_code },
          });
        }

        const isUniqueViolation =
          (error as { code?: string }).code === '23505' ||
          /duplicate key|unique constraint/i.test(error.message || '');
        if (!isUniqueViolation || attempt === 4) {
          throw new Error(`Supabase facility_bookings upsert error: ${error.message}`);
        }
        ticketCode = generateFacilityTicketCode(aptCode);
      }

      return NextResponse.json({ success: false, message: 'Không thể cấp mã vé tiện ích duy nhất.' }, { status: 500 });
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

    const ALLOWED_BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED'];
    if (!ALLOWED_BOOKING_STATUSES.includes(requestedStatus)) {
      return NextResponse.json({ success: false, message: 'Trạng thái không hợp lệ.' }, { status: 400 });
    }

    const isAdmin = guard.session.role === 'ADMIN';
    if (!isAdmin && requestedStatus !== 'CANCELLED') {
      return NextResponse.json(
        { success: false, message: 'Cư dân chỉ được phép hủy lịch đặt tiện ích của căn hộ mình.' },
        { status: 403 }
      );
    }

    let query = supabaseAdmin
      .from('facility_bookings')
      .update({
        status: requestedStatus,
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
      })
      .eq('id', id);

    if (!isAdmin) {
      const residentApt = (guard.session.apartment_code || '').trim();
      if (!residentApt) {
        return NextResponse.json({ success: false, message: 'Tài khoản chưa gán căn hộ.' }, { status: 403 });
      }
      query = query.ilike('apartment_code', residentApt).in('status', ['PENDING', 'CONFIRMED']);
    }

    const { data, error } = await query.select('*').maybeSingle();
    if (error) throw new Error(`Supabase facility_bookings update error: ${error.message}`);
    if (!data) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy lượt đặt tiện ích hợp lệ.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, booking: data });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
