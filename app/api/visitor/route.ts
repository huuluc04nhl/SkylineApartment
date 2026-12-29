import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import {
  findVisitorPassByIdOrPinDb,
  createVisitorPassDb,
  verifyVisitorQrDb,
  checkInVisitorPassDb,
  checkOutVisitorPassDb,
  deleteVisitorPassDb,
  purgeExpiredVisitorPassesDb,
  listVisitorPassesDb,
  listGateLogsDb,
} from '@/lib/server/visitorDb';
import {
  cleanCccdNumber,
  cleanLicensePlate,
  cleanPhoneNumber,
  getCccdValidationError,
  getEffectiveVisitorPassStatus,
  getFullNameValidationError,
  getLicensePlateValidationError,
  getPhoneValidationError,
  getVisitorNoteValidationError,
} from '@/lib/validationUtils';

const MAX_ACTIVE_PASSES_PER_APARTMENT = 10;
const RESIDENT_MAX_VALID_HOURS = 24;
const STAFF_MAX_VALID_HOURS = 168;

function normalizeCompareText(value?: string): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeComparePlate(value?: string): string {
  return (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * GET /api/visitor
 * Lookup visitor pass by id or pin, or list passes + gateLogs.
 */
export async function GET(request: Request) {
  const guard = await requireAuth(['ADMIN', 'RECEPTIONIST', 'OWNER', 'TENANT']);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id') || searchParams.get('passId');
  const pin = searchParams.get('pin');

  const isStaff = guard.session.role === 'ADMIN' || guard.session.role === 'RECEPTIONIST';

  if (id || pin) {
    if (pin && !id && !isStaff) {
      return NextResponse.json(
        { success: false, message: 'Tra cứu bằng mã PIN riêng lẻ chỉ dành cho nhân viên.' },
        { status: 403 }
      );
    }
    const pass = await findVisitorPassByIdOrPinDb((id || pin)!, isStaff);

    if (pass) {
      if (
        (guard.session.role === 'OWNER' || guard.session.role === 'TENANT') &&
        (pass.apartmentCode || '').trim().toUpperCase() !==
          (guard.session.apartment_code || '__NONE__').trim().toUpperCase()
      ) {
        return NextResponse.json(
          { success: false, message: 'Không tìm thấy thông tin thẻ khách thăm hợp lệ.' },
          { status: 404 }
        );
      }
      if (id && pin && !isStaff && pass.pinCode !== pin.trim()) {
        return NextResponse.json(
          { success: false, message: 'Mã thẻ hoặc mã PIN không chính xác.' },
          { status: 404 }
        );
      }
      return NextResponse.json({
        success: true,
        pass,
      });
    }

    return NextResponse.json(
      {
        success: false,
        message: 'Không tìm thấy thông tin thẻ khách thăm hợp lệ.',
      },
      { status: 404 }
    );
  }

  const isResident = guard.session.role === 'OWNER' || guard.session.role === 'TENANT';
  const aptFilter = isResident
    ? guard.session.apartment_code || '__NONE__'
    : searchParams.get('apartment_code') || undefined;
  const rawLimit = Number(searchParams.get('limit'));
  const rawOffset = Number(searchParams.get('offset'));
  const limit = Math.min(200, Math.max(1, Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 50));
  const offset = Math.max(0, Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0);

  const [passes, gateLogs] = await Promise.all([
    listVisitorPassesDb({ apartmentCode: aptFilter, limit, offset }),
    listGateLogsDb({ apartmentCode: aptFilter, limit, offset }),
  ]);

  return NextResponse.json({
    success: true,
    passes,
    gateLogs,
  });
}

/**
 * POST /api/visitor
 * GENERATE/CREATE (OWNER/TENANT/ADMIN), VERIFY/CHECK_IN/CHECK_OUT (ADMIN/RECEPTIONIST), DELETE/PURGE_EXPIRED (ADMIN).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { action } = body;

    // 1. Generate ephemeral QR token
    if (action === 'GENERATE' || action === 'CREATE') {
      const guard = await requireAuth(['ADMIN', 'RECEPTIONIST', 'OWNER', 'TENANT']);
      if (!guard.ok) return guard.response;

      const {
        apartmentCode,
        hostName,
        hostPhone,
        towerName,
        visitorName,
        phoneNumber,
        visitorIdCard,
        idCard,
        licensePlate,
        entryType,
        validHours,
        note,
      } = body;

      const isStaff = guard.session.role === 'ADMIN' || guard.session.role === 'RECEPTIONIST';
      const effectiveApt = (isStaff ? apartmentCode : guard.session.apartment_code)?.trim().toUpperCase();
      if (!effectiveApt || !/^[A-Z0-9-]{2,20}$/.test(effectiveApt)) {
        return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
      }

      const rawVisitorName = typeof visitorName === 'string' ? visitorName.trim().replace(/\s+/g, ' ') : '';
      const nameError = getFullNameValidationError(rawVisitorName, false);
      if (nameError) {
        return NextResponse.json(
          { success: false, message: `Họ tên khách không hợp lệ: ${nameError}` },
          { status: 400 }
        );
      }

      const rawPhone = typeof phoneNumber === 'string' ? phoneNumber.trim() : '';
      const phoneError = getPhoneValidationError(rawPhone, false);
      if (phoneError) {
        return NextResponse.json({ success: false, message: phoneError }, { status: 400 });
      }
      const cleanedPhone = cleanPhoneNumber(rawPhone);

      const rawIdCard = typeof (visitorIdCard ?? idCard) === 'string' ? String(visitorIdCard ?? idCard).trim() : '';
      const cccdError = getCccdValidationError(rawIdCard, false);
      if (cccdError) {
        return NextResponse.json(
          { success: false, message: `Số CCCD khách không hợp lệ: ${cccdError}` },
          { status: 400 }
        );
      }
      const cleanedIdCard = cleanCccdNumber(rawIdCard);

      const rawPlate = typeof licensePlate === 'string' ? cleanLicensePlate(licensePlate).trim() : '';
      if (rawPlate) {
        const plateError = getLicensePlateValidationError(rawPlate, false);
        if (plateError) {
          return NextResponse.json({ success: false, message: plateError }, { status: 400 });
        }
      }

      const rawNote = typeof note === 'string' ? note.trim() : '';
      const noteError = getVisitorNoteValidationError(rawNote, false);
      if (noteError) {
        return NextResponse.json({ success: false, message: noteError }, { status: 400 });
      }

      const maxHours = isStaff ? STAFF_MAX_VALID_HOURS : RESIDENT_MAX_VALID_HOURS;
      let safeHours = 4;
      if (validHours !== undefined && validHours !== null && validHours !== '') {
        const parsedHours = Number(validHours);
        if (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > maxHours) {
          return NextResponse.json(
            {
              success: false,
              message: `Thời hạn thẻ phải nằm trong khoảng từ 1 đến ${maxHours} giờ.`,
            },
            { status: 400 }
          );
        }
        safeHours = Math.round(parsedHours);
      }

      // Chặn tạo tràn lan (>10 thẻ đang hoạt động/căn hộ) và chặn tạo trùng thẻ còn hiệu lực
      const existingPasses = await listVisitorPassesDb({ apartmentCode: effectiveApt, limit: 50 });
      const nowMs = Date.now();
      const livePasses = existingPasses.filter((p) => {
        const st = getEffectiveVisitorPassStatus(p, nowMs);
        return st === 'ACTIVE' || st === 'CHECKED_IN';
      });
      if (livePasses.length >= MAX_ACTIVE_PASSES_PER_APARTMENT) {
        return NextResponse.json(
          {
            success: false,
            message: `Căn hộ ${effectiveApt} đã đạt giới hạn tối đa ${MAX_ACTIVE_PASSES_PER_APARTMENT} thẻ khách đang hoạt động. Vui lòng hủy bớt thẻ cũ hoặc chờ khách ra về.`,
          },
          { status: 409 }
        );
      }

      const normName = normalizeCompareText(rawVisitorName);
      const normPlate = normalizeComparePlate(rawPlate);
      const duplicatePass = livePasses.find((p) => {
        const st = getEffectiveVisitorPassStatus(p, nowMs);
        if (st !== 'ACTIVE' && st !== 'CHECKED_IN') return false;
        const existingPhone = p.phoneNumber ? cleanPhoneNumber(p.phoneNumber) : '';
        if (cleanedPhone && existingPhone && existingPhone === cleanedPhone) {
          return true;
        }
        const existingIdCard = p.visitorIdCard ? cleanCccdNumber(p.visitorIdCard) : '';
        if (cleanedIdCard && existingIdCard && existingIdCard === cleanedIdCard) {
          return true;
        }
        if (normPlate && normalizeComparePlate(p.licensePlate) === normPlate) {
          return true;
        }
        if (normalizeCompareText(p.visitorName) !== normName) return false;
        return !cleanedPhone || !existingPhone || existingPhone === cleanedPhone;
      });
      if (duplicatePass) {
        const dupStatus = getEffectiveVisitorPassStatus(duplicatePass, nowMs);
        const statusDesc =
          dupStatus === 'CHECKED_IN'
            ? 'hiện đang ở trong tòa nhà'
            : 'đã có thẻ mời còn hiệu lực';
        return NextResponse.json(
          {
            success: false,
            code: 'DUPLICATE_VISITOR_PASS',
            message: `Khách "${duplicatePass.visitorName}" ${statusDesc} (Mã PIN: ${duplicatePass.pinCode}). Vui lòng dùng lại mã cũ hoặc hoàn tất/hủy thẻ trước khi tạo mới.`,
          },
          { status: 409 }
        );
      }

      const sessionName =
        typeof guard.session.profile?.full_name === 'string' && guard.session.profile.full_name.trim()
          ? guard.session.profile.full_name.trim()
          : undefined;
      const sessionPhone =
        typeof guard.session.profile?.phone === 'string' && guard.session.profile.phone.trim()
          ? guard.session.profile.phone.trim()
          : undefined;

      const safeEntryType = entryType === 'MULTI' ? 'MULTI' : 'SINGLE';

      const reqOrigin = (() => {
        try {
          return new URL(request.url).origin;
        } catch {
          return undefined;
        }
      })();

      const pass = await createVisitorPassDb({
        apartmentCode: effectiveApt,
        hostName: isStaff ? hostName || sessionName : sessionName || hostName,
        hostPhone: isStaff ? hostPhone || sessionPhone : sessionPhone || hostPhone,
        towerName: typeof towerName === 'string' ? towerName : undefined,
        visitorName: rawVisitorName,
        phoneNumber: cleanedPhone,
        visitorIdCard: cleanedIdCard,
        licensePlate: rawPlate || undefined,
        entryType: safeEntryType,
        validHours: safeHours,
        note: rawNote || undefined,
        baseUrl: reqOrigin,
      });

      return NextResponse.json({
        success: true,
        message: 'Mã QR đón khách được tạo thành công và có hiệu lực ngay lập tức.',
        pass,
      });
    }

    // 2. Purge Expired (ADMIN only)
    if (action === 'PURGE_EXPIRED') {
      const adminGuard = await requireAuth(['ADMIN']);
      if (!adminGuard.ok) return adminGuard.response;

      const deletedCount = await purgeExpiredVisitorPassesDb();
      return NextResponse.json({
        success: true,
        deletedCount,
        message:
          deletedCount > 0
            ? `Đã xóa ${deletedCount} thẻ khách hết hạn khỏi hệ thống.`
            : 'Không có thẻ khách hết hạn nào cần dọn dẹp.',
      });
    }

    // 2b. Delete / Cancel pass (ADMIN hoặc cư dân tự hủy thẻ của chính căn hộ mình khi chưa Check-In)
    if (action === 'DELETE' || action === 'CANCEL') {
      const guard = await requireAuth(['ADMIN', 'RECEPTIONIST', 'OWNER', 'TENANT']);
      if (!guard.ok) return guard.response;

      const passId = typeof body.passId === 'string' ? body.passId.trim() : '';
      if (!passId) {
        return NextResponse.json({ success: false, message: 'Thiếu mã thẻ khách cần hủy.' }, { status: 400 });
      }

      const existing = await findVisitorPassByIdOrPinDb(passId, false);
      if (!existing) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách.' }, { status: 404 });
      }

      const isResident = guard.session.role === 'OWNER' || guard.session.role === 'TENANT';
      if (isResident) {
        const ownApt = (guard.session.apartment_code || '').trim().toUpperCase();
        if (!ownApt || existing.apartmentCode.trim().toUpperCase() !== ownApt) {
          return NextResponse.json(
            { success: false, message: 'Bạn không có quyền hủy thẻ khách của căn hộ khác.' },
            { status: 403 }
          );
        }
        if (existing.status === 'CHECKED_IN') {
          return NextResponse.json(
            {
              success: false,
              message: 'Khách đã vào tòa nhà (Check-In), không thể tự hủy thẻ. Vui lòng liên hệ Lễ tân hoặc Ban Quản Lý.',
            },
            { status: 409 }
          );
        }
      } else if (guard.session.role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, message: 'Chỉ Ban Quản Lý (ADMIN) mới có quyền xóa hồ sơ thẻ khách.' },
          { status: 403 }
        );
      } else if (existing.status === 'CHECKED_IN') {
        return NextResponse.json(
          {
            success: false,
            message: 'Khách hiện đang ở trong tòa nhà. Vui lòng xác nhận Khách Ra Về (Check-Out) trước khi xóa thẻ.',
          },
          { status: 409 }
        );
      }

      const deleted = await deleteVisitorPassDb(existing.id);
      if (!deleted) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách.' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        message: isResident ? 'Đã hủy thẻ mời khách thành công.' : 'Đã hủy và xóa thẻ khách thành công.',
      });
    }

    // 3. Verify / Check-In / Check-Out chỉ dành cho ADMIN & RECEPTIONIST
    const staffGuard = await requireAuth(['ADMIN', 'RECEPTIONIST']);
    if (!staffGuard.ok) return staffGuard.response;

    const actorName =
      (typeof staffGuard.session.profile?.full_name === 'string' && staffGuard.session.profile.full_name.trim()) ||
      staffGuard.session.email ||
      staffGuard.session.authUserId;
    const checkpoint = typeof body.checkpoint === 'string' && body.checkpoint.trim() ? body.checkpoint.trim() : undefined;

    if (action === 'VERIFY' || action === 'VERIFY_SCAN') {
      const qrCode = typeof body.qrCode === 'string' ? body.qrCode.trim() : '';
      if (!qrCode) {
        return NextResponse.json(
          { success: false, message: 'Vui lòng nhập mã thẻ QR hoặc mã PIN 6 số cần xác thực.' },
          { status: 400 }
        );
      }
      const result = await verifyVisitorQrDb(qrCode, checkpoint, actorName);
      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    if (action === 'CHECK_IN') {
      const { passId, idVerified, verifiedIdCard, verificationNote } = body;
      if (typeof passId !== 'string' || !passId.trim()) {
        return NextResponse.json({ success: false, message: 'Thiếu mã thẻ khách.' }, { status: 400 });
      }
      if (idVerified !== true) {
        return NextResponse.json(
          {
            success: false,
            code: 'ID_VERIFICATION_REQUIRED',
            message: 'Bắt buộc xác nhận đã đối chiếu CCCD/VNeID bản gốc của khách trước khi Check-In.',
          },
          { status: 400 }
        );
      }
      const rawVerifiedId = typeof verifiedIdCard === 'string' ? verifiedIdCard.replace(/\D/g, '') : '';
      if (rawVerifiedId && rawVerifiedId.length !== 4 && rawVerifiedId.length !== 12) {
        return NextResponse.json(
          { success: false, message: 'Số CCCD đối chiếu phải nhập đúng 4 số cuối hoặc đủ 12 chữ số.' },
          { status: 400 }
        );
      }
      try {
        const updated = await checkInVisitorPassDb(passId, checkpoint, actorName, {
          idVerified: true,
          verifiedIdCard: rawVerifiedId || undefined,
          verificationNote: typeof verificationNote === 'string' ? verificationNote.slice(0, 200) : undefined,
        });
        if (updated) {
          return NextResponse.json({
            success: true,
            message: 'Đã đối chiếu CCCD và check-in đón khách thành công.',
            pass: updated,
          });
        }
        return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách' }, { status: 404 });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể check-in thẻ khách.';
        const isMismatch = msg.startsWith('ID_MISMATCH:');
        return NextResponse.json(
          {
            success: false,
            code: isMismatch ? 'ID_MISMATCH' : undefined,
            message: isMismatch ? msg.replace(/^ID_MISMATCH:\s*/, '') : msg,
          },
          { status: isMismatch ? 409 : 400 }
        );
      }
    }

    if (action === 'CHECK_OUT') {
      const { passId } = body;
      if (typeof passId !== 'string' || !passId.trim()) {
        return NextResponse.json({ success: false, message: 'Thiếu mã thẻ khách.' }, { status: 400 });
      }
      try {
        const updated = await checkOutVisitorPassDb(passId, checkpoint, actorName);
        if (updated) {
          return NextResponse.json({
            success: true,
            message: 'Đã ghi nhận khách rời tòa nhà.',
            pass: updated,
          });
        }
        return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách' }, { status: 404 });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể check-out thẻ khách.';
        return NextResponse.json({ success: false, message: msg }, { status: 400 });
      }
    }

    return NextResponse.json({ success: false, message: 'Hành động không hợp lệ' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi xử lý thẻ khách.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const passId = (searchParams.get('id') || searchParams.get('passId') || '').trim();
  if (!passId) {
    return NextResponse.json({ success: false, message: 'Thiếu mã thẻ khách cần xóa.' }, { status: 400 });
  }

  const existing = await findVisitorPassByIdOrPinDb(passId, false);
  if (!existing) {
    return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách.' }, { status: 404 });
  }

  const isResident = guard.session.role === 'OWNER' || guard.session.role === 'TENANT';
  if (isResident) {
    const ownApt = (guard.session.apartment_code || '').trim().toUpperCase();
    if (!ownApt || existing.apartmentCode.trim().toUpperCase() !== ownApt) {
      return NextResponse.json(
        { success: false, message: 'Bạn không có quyền hủy thẻ khách của căn hộ khác.' },
        { status: 403 }
      );
    }
    if (existing.status === 'CHECKED_IN') {
      return NextResponse.json(
        {
          success: false,
          message: 'Khách đã vào tòa nhà (Check-In), không thể tự hủy thẻ. Vui lòng liên hệ Lễ tân hoặc Ban Quản Lý.',
        },
        { status: 409 }
      );
    }
  } else if (existing.status === 'CHECKED_IN') {
    return NextResponse.json(
      {
        success: false,
        message: 'Khách hiện đang ở trong tòa nhà. Vui lòng xác nhận Khách Ra Về (Check-Out) trước khi xóa thẻ.',
      },
      { status: 409 }
    );
  }

  const deleted = await deleteVisitorPassDb(existing.id);
  if (!deleted) {
    return NextResponse.json({ success: false, message: 'Không tìm thấy mã thẻ khách.' }, { status: 404 });
  }

  return NextResponse.json({
    success: true,
    message: isResident ? 'Đã hủy thẻ mời khách thành công.' : 'Đã hủy và xóa thẻ khách thành công.',
  });
}
