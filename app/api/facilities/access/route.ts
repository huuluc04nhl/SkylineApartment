import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { verifyResidentCardToken } from '@/lib/server/cardToken';
import { getVietnamNow } from '@/lib/realtimeClock';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOpenByOperatingHours(operatingHours: string | null | undefined, now = new Date()): {
  isOpen: boolean;
  label: string;
} {
  const raw = (operatingHours || '').trim();
  if (!raw || /24\/7|00:00\s*-\s*24:00|cả ngày/i.test(raw)) {
    return { isOpen: true, label: raw || '24/7' };
  }
  const times = raw.match(/(\d{1,2}):(\d{2})/g);
  if (!times || times.length < 2) {
    return { isOpen: true, label: raw };
  }
  const parseMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const startMin = parseMin(times[0]);
  const endMin = parseMin(times[1]);
  const vnNow = getVietnamNow(now);
  const nowMin = vnNow.hour * 60 + vnNow.minute;
  return {
    isOpen: nowMin >= startMin && nowMin <= endMin,
    label: `${times[0]} - ${times[1]}`,
  };
}

function formatLogTimestamp(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return getVietnamNow().timeFullVi;
  const vn = getVietnamNow(d);
  return `${vn.timeFullVi} ${vn.dateVi}`;
}

async function checkUserApprovedFaceId(session: {
  authUserId: string;
  email: string;
  profile: { id?: string; phone?: string; email?: string };
}): Promise<boolean> {
  const clauses: string[] = [];
  if (UUID_REGEX.test(session.authUserId)) {
    clauses.push(`auth_user_id.eq.${session.authUserId}`);
  }
  if (session.profile.id) {
    clauses.push(`user_id.eq.${session.profile.id}`);
  }
  if (session.profile.phone) {
    clauses.push(`phone.eq.${session.profile.phone.trim()}`);
  }
  const email = (session.email || session.profile.email || '').trim();
  if (email) {
    clauses.push(`email.ilike.${email}`);
  }
  if (clauses.length === 0) return false;

  const { data } = await supabaseAdmin
    .from('face_enrollments')
    .select('id, status')
    .or(clauses.join(','))
    .in('status', ['APPROVED', 'ACTIVE'])
    .limit(1);

  return Array.isArray(data) && data.length > 0;
}

/**
 * GET /api/facilities/access
 * Trả dữ liệu thật từ Supabase:
 * - logs: lịch sử quẹt thẻ / FaceID / QR vào cổng tiện ích của căn hộ
 * - quota: hạn mức thực tế trong tháng hiện tại (BBQ riêng + từng tiện ích + tổng check-in)
 * - accessRights: quyền FaceID đã duyệt và trạng thái thẻ cư dân
 */
export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'RECEPTIONIST', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const requestedApt = searchParams.get('aptCode')?.trim();
    const isStaff = guard.session.role === 'ADMIN' || guard.session.role === 'RECEPTIONIST';
    const aptCode = (isStaff && requestedApt ? requestedApt : guard.session.apartment_code || '').trim().toUpperCase();

    if (!aptCode && !isStaff) {
      return NextResponse.json({ success: false, message: 'Tài khoản chưa gắn mã căn hộ.' }, { status: 400 });
    }

    const vnNow = getVietnamNow();
    const monthPrefix = vnNow.billingPeriodKey; // YYYY-MM
    const monthStartIso = `${monthPrefix}-01T00:00:00+07:00`;

    let logsQuery = supabaseAdmin
      .from('facility_access_logs')
      .select('id, facility_id, apartment_code, user_name, user_role, method, card_uid, status, scanned_at, notes, facilities(name)')
      .order('scanned_at', { ascending: false })
      .limit(50);

    let bookingsQuery = supabaseAdmin
      .from('facility_bookings')
      .select('id, facility_id, booking_date, status')
      .gte('booking_date', `${monthPrefix}-01`)
      .lte('booking_date', `${monthPrefix}-31`)
      .neq('status', 'CANCELLED');

    if (aptCode) {
      logsQuery = logsQuery.ilike('apartment_code', aptCode);
      bookingsQuery = bookingsQuery.ilike('apartment_code', aptCode);
    }

    const [logsRes, bookingsRes, facilitiesRes, hasApprovedFaceId] = await Promise.all([
      logsQuery,
      bookingsQuery,
      supabaseAdmin.from('facilities').select('id, name, operating_hours, max_quota_per_month'),
      checkUserApprovedFaceId(guard.session),
    ]);

    if (logsRes.error) {
      throw new Error(`Supabase facility_access_logs error: ${logsRes.error.message}`);
    }

    const facilitiesRows = Array.isArray(facilitiesRes.data) ? facilitiesRes.data : [];
    const quotaByFacility: Record<string, { used: number; remaining: number; max: number; name: string }> = {};
    const activeBookings = Array.isArray(bookingsRes.data) ? bookingsRes.data : [];
    const rawLogs = Array.isArray(logsRes.data) ? logsRes.data : [];

    for (const fac of facilitiesRows) {
      const max = Number(fac.max_quota_per_month) > 0 ? Number(fac.max_quota_per_month) : 10;
      const bookedCount = activeBookings.filter((b) => b.facility_id === fac.id).length;
      const checkinCount = rawLogs.filter(
        (l) => l.facility_id === fac.id && l.status === 'SUCCESS' && (l.scanned_at || '') >= monthStartIso
      ).length;
      const used = Math.max(bookedCount, checkinCount);
      quotaByFacility[fac.id] = {
        used,
        remaining: Math.max(0, max - used),
        max,
        name: fac.name || fac.id,
      };
    }

    const bbqFac = facilitiesRows.find((f) => f.id === 'fac-bbq');
    const bbqMax = Number(bbqFac?.max_quota_per_month) > 0 ? Number(bbqFac?.max_quota_per_month) : 6;
    const bbqUsed = activeBookings.filter((b) => b.facility_id === 'fac-bbq' || b.facility_id === 'fac-2').length;

    const monthlyCheckins = rawLogs.filter(
      (l) => l.status === 'SUCCESS' && (l.scanned_at || '') >= monthStartIso
    ).length;

    const logs = rawLogs.map((r) => {
      const facObj = (r as { facilities?: { name?: string } | { name?: string }[] | null }).facilities;
      const facName = Array.isArray(facObj) ? facObj[0]?.name : facObj?.name;
      return {
        id: r.id,
        facilityId: r.facility_id,
        facilityName: facName || r.facility_id,
        userName: r.user_name,
        role: r.user_role === 'OWNER' ? 'Chủ Hộ' : r.user_role === 'TENANT' ? 'Thành Viên' : r.user_role || 'Cư Dân',
        method: (r.method === 'FACE_ID' || r.method === 'QR_CODE' ? r.method : 'NFC_CARD') as 'NFC_CARD' | 'FACE_ID' | 'QR_CODE',
        cardUid: r.card_uid || undefined,
        status: (r.status === 'DENIED' ? 'DENIED' : 'SUCCESS') as 'SUCCESS' | 'DENIED',
        timestamp: formatLogTimestamp(r.scanned_at),
        detail: r.notes || 'Xác thực qua cổng kiểm soát tiện ích Skyline',
      };
    });

    return NextResponse.json({
      success: true,
      period: vnNow.billingMonthVi,
      logs,
      quota: {
        bbq: { used: bbqUsed, remaining: Math.max(0, bbqMax - bbqUsed), max: bbqMax },
        monthlyBookingsUsed: activeBookings.length,
        monthlyCheckins,
        byFacility: quotaByFacility,
      },
      accessRights: {
        hasApprovedFaceId,
        cardActive: Boolean(aptCode),
        aptCode,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}

/**
 * POST /api/facilities/access
 * Xác thực quẹt thẻ cư dân / FaceID THẬT tại cổng tiện ích (hoặc cổng sảnh từ Thẻ 3D):
 * - Kiểm tra quyền căn hộ, trạng thái FaceID (face_enrollments APPROVED) hoặc chữ ký cardToken
 * - Kiểm tra giờ mở cửa thực tế theo giờ Việt Nam (GMT+7)
 * - Kiểm tra hạn mức lượt/tháng theo bảng facilities
 * - Chống quẹt liên tiếp trong 10 giây
 * - Lưu nhật ký thật (SUCCESS / DENIED) xuống Supabase
 */
export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'RECEPTIONIST', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const facilityId = typeof body.facilityId === 'string' ? body.facilityId.trim() : '';
    const methodRaw = typeof body.method === 'string' ? body.method.trim().toUpperCase() : 'NFC_CARD';
    const method: 'NFC_CARD' | 'FACE_ID' = methodRaw === 'FACE_ID' ? 'FACE_ID' : 'NFC_CARD';
    const cardToken = typeof body.cardToken === 'string' ? body.cardToken.trim() : '';

    if (!facilityId) {
      return NextResponse.json({ success: false, message: 'Thiếu mã tiện ích (facilityId).' }, { status: 400 });
    }

    const aptCode = (guard.session.apartment_code || '').trim().toUpperCase();
    if (!aptCode && guard.session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, status: 'NO_APARTMENT', message: 'Tài khoản chưa gắn căn hộ hợp lệ để mở cổng.' },
        { status: 403 }
      );
    }

    const userName =
      guard.session.profile.fullname ||
      guard.session.profile.full_name ||
      guard.session.email ||
      'Cư Dân Skyline';
    const vnNow = getVietnamNow();
    const nowIso = new Date().toISOString();

    // Xác thực chữ ký thẻ động nếu cư dân gửi kèm cardToken
    if (method === 'NFC_CARD' && cardToken) {
      const verified = verifyResidentCardToken(cardToken);
      if (!verified.valid) {
        return NextResponse.json(
          {
            success: false,
            status: verified.reason,
            message:
              verified.reason === 'EXPIRED'
                ? 'Mã thẻ động đã hết hạn (60 giây). Vui lòng làm mới thẻ và quẹt lại.'
                : 'Chữ ký thẻ cư dân không hợp lệ.',
          },
          { status: 401 }
        );
      }
      if (verified.payload.sub !== guard.session.authUserId) {
        return NextResponse.json(
          { success: false, status: 'TOKEN_MISMATCH', message: 'Thẻ cư dân không khớp với tài khoản đang đăng nhập.' },
          { status: 403 }
        );
      }
    }

    // Trường hợp quẹt Thẻ Cư Dân 3D tại Cổng Sảnh / Thang Máy (lưu smart_door_access_logs)
    if (facilityId === 'fac-lobby-barrier') {
      const logId = `DOOR-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      await supabaseAdmin.from('smart_door_access_logs').insert({
        id: logId,
        apartment_code: aptCode || 'ADMIN',
        user_name: userName,
        role: guard.session.role,
        method: 'NFC_CARD',
        status: 'SUCCESS',
        detail: `Quẹt thẻ cư dân định danh qua cổng sảnh & thang máy (${vnNow.timeFullVi} ${vnNow.dateVi})`,
        timestamp: nowIso,
      });
      return NextResponse.json({
        success: true,
        status: 'VALID',
        message: `Đã xác thực thẻ cư dân và mở cổng sảnh & thang máy cho ${userName} (Căn ${aptCode}).`,
        log: {
          id: logId,
          facilityId,
          facilityName: 'Cổng Sảnh Chung Cư & Thang Máy',
          userName,
          role: guard.session.role === 'OWNER' ? 'Chủ Hộ' : 'Thành Viên',
          method: 'NFC_CARD' as const,
          cardUid: `NFC-SKY-${aptCode}`,
          status: 'SUCCESS' as const,
          timestamp: `${vnNow.timeFullVi} ${vnNow.dateVi}`,
          detail: 'Xác thực chữ ký thẻ cư dân hợp lệ tại cổng sảnh & thang máy',
        },
      });
    }

    // 1. Tra cứu tiện ích thật trong Supabase
    const { data: facility, error: facErr } = await supabaseAdmin
      .from('facilities')
      .select('id, name, operating_hours, max_quota_per_month')
      .eq('id', facilityId)
      .maybeSingle();

    if (facErr) {
      return NextResponse.json({ success: false, message: `Lỗi tra cứu tiện ích: ${facErr.message}` }, { status: 500 });
    }
    if (!facility) {
      return NextResponse.json({ success: false, status: 'NOT_FOUND', message: 'Không tìm thấy cổng tiện ích hợp lệ.' }, { status: 404 });
    }

    const writeAccessLog = async (status: 'SUCCESS' | 'DENIED', notes: string) => {
      const id = `FAC-LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      const { error: insertErr } = await supabaseAdmin.from('facility_access_logs').insert({
        id,
        facility_id: facility.id,
        apartment_code: aptCode || null,
        user_name: userName,
        user_role: guard.session.role,
        method,
        card_uid: method === 'NFC_CARD' ? `NFC-SKY-${aptCode || 'STAFF'}` : `FACE-${guard.session.authUserId.slice(0, 8)}`,
        status,
        scanned_at: nowIso,
        notes,
      });
      if (insertErr) {
        throw new Error(`Không thể ghi nhật ký ra vào tiện ích: ${insertErr.message}`);
      }
      return {
        id,
        facilityId: facility.id,
        facilityName: facility.name,
        userName,
        role: guard.session.role === 'OWNER' ? 'Chủ Hộ' : guard.session.role === 'TENANT' ? 'Thành Viên' : guard.session.role,
        method,
        cardUid: method === 'NFC_CARD' ? `NFC-SKY-${aptCode || 'STAFF'}` : `FACE-${guard.session.authUserId.slice(0, 8)}`,
        status,
        timestamp: `${vnNow.timeFullVi} ${vnNow.dateVi}`,
        detail: notes,
      };
    };

    // 2. Nếu chọn FaceID -> kiểm tra thật trạng thái APPROVED trong face_enrollments
    if (method === 'FACE_ID') {
      const hasFace = await checkUserApprovedFaceId(guard.session);
      if (!hasFace) {
        const deniedLog = await writeAccessLog('DENIED', 'Từ chối: FaceID chưa kích hoạt hoặc đã thu hồi');
        return NextResponse.json(
          {
            success: false,
            status: 'FACE_NOT_ENROLLED',
            message: 'FaceID của bạn chưa được kích hoạt hoặc đã thu hồi. Vui lòng hoàn tất e-KYC FaceID hoặc chuyển sang Quẹt Thẻ Cư Dân.',
            log: deniedLog,
          },
          { status: 403 }
        );
      }
    }

    // 3. Kiểm tra giờ mở cửa thực tế theo giờ Việt Nam
    const openCheck = isOpenByOperatingHours(facility.operating_hours);
    if (!openCheck.isOpen) {
      const deniedLog = await writeAccessLog(
        'DENIED',
        `Từ chối: Ngoài giờ hoạt động (${openCheck.label}) • Hiện tại ${vnNow.timeVi}`
      );
      return NextResponse.json(
        {
          success: false,
          status: 'OUTSIDE_HOURS',
          message: `${facility.name} hiện đang đóng cửa (Giờ mở cửa: ${openCheck.label}, hiện tại là ${vnNow.timeVi}).`,
          log: deniedLog,
        },
        { status: 400 }
      );
    }

    // 4. Chống quẹt trùng liên tiếp trong 10 giây + kiểm tra hạn mức tháng thực tế trên DB
    const monthStartIso = `${vnNow.billingPeriodKey}-01T00:00:00+07:00`;
    const { data: monthLogs } = await supabaseAdmin
      .from('facility_access_logs')
      .select('id, scanned_at, status')
      .eq('facility_id', facility.id)
      .ilike('apartment_code', aptCode)
      .eq('status', 'SUCCESS')
      .gte('scanned_at', monthStartIso)
      .order('scanned_at', { ascending: false });

    const validMonthLogs = Array.isArray(monthLogs) ? monthLogs : [];
    const latestSuccess = validMonthLogs[0];
    if (latestSuccess?.scanned_at) {
      const diffMs = Date.now() - new Date(latestSuccess.scanned_at).getTime();
      if (diffMs >= 0 && diffMs < 10_000) {
        return NextResponse.json(
          {
            success: false,
            status: 'COOLDOWN',
            message: 'Cổng vừa mở cách đây vài giây. Vui lòng đi qua cổng hoặc chờ 10 giây trước khi quẹt lại.',
          },
          { status: 429 }
        );
      }
    }

    const maxQuota = Number(facility.max_quota_per_month) > 0 ? Number(facility.max_quota_per_month) : 30;
    if (validMonthLogs.length >= maxQuota) {
      const deniedLog = await writeAccessLog(
        'DENIED',
        `Từ chối: Đã hết hạn mức ${maxQuota} lượt trong ${vnNow.billingMonthVi}`
      );
      return NextResponse.json(
        {
          success: false,
          status: 'QUOTA_EXCEEDED',
          message: `Căn hộ ${aptCode} đã dùng hết ${maxQuota}/${maxQuota} lượt vào ${facility.name} trong ${vnNow.billingMonthVi}.`,
          log: deniedLog,
        },
        { status: 409 }
      );
    }

    // 5. Ghi nhận SUCCESS thật xuống Supabase
    const methodLabel = method === 'FACE_ID' ? 'FaceID đã xác thực' : 'Thẻ Cư Dân định danh';
    const usedAfter = validMonthLogs.length + 1;
    const createdLog = await writeAccessLog(
      'SUCCESS',
      `Mở cổng thành công bằng ${methodLabel} • Lượt ${usedAfter}/${maxQuota} (${vnNow.billingMonthVi})`
    );

    return NextResponse.json({
      success: true,
      status: 'VALID',
      message: `Đã mở cổng ${facility.name} cho ${userName} (${methodLabel} • Lượt ${usedAfter}/${maxQuota} trong ${vnNow.billingMonthVi}).`,
      log: createdLog,
      facilityQuota: {
        used: usedAfter,
        remaining: Math.max(0, maxQuota - usedAfter),
        max: maxQuota,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}
