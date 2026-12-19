import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { updateUserProfileDb } from '@/lib/server/userDb';
import { submitEkycRequestDb } from '@/lib/server/ekycDb';
import { checkDuplicateCccdDb } from '@/lib/server/cccdGuard';
import { validateSafeImageInput } from '@/lib/server/postgrestSafe';
import { validateCccdCard } from '@/lib/ekycValidator';
import {
  cleanCccdNumber,
  getCccdValidationError,
  getDobValidationError,
  getIdDateValidationError,
  getFullNameValidationError,
  getPlaceTextValidationError,
} from '@/lib/validationUtils';

function normalizeDate(d?: string): string {
  if (!d) return '';
  const clean = d.replace(/[^\d\/\-\.]/g, '');
  const parts = clean.split(/[\/\-\.]/);
  if (parts.length === 3) {
    if (parts[2].length === 4) {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      const year = parts[2];
      return `${year}-${month}-${day}`;
    }
    if (parts[0].length === 4) {
      const year = parts[0];
      const month = parts[1].padStart(2, '0');
      const day = parts[2].padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  }
  return d;
}

function hashDataImage(val?: string): string | null {
  if (!val || !val.startsWith('data:image/')) return null;
  const raw = val.replace(/^data:.*?;base64,/i, '').replace(/\s+/g, '');
  if (!raw) return null;
  return createHash('sha256').update(Buffer.from(raw, 'base64')).digest('hex');
}

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Chưa đăng nhập' }, { status: 401 });
    }
    const body = await req.json();
    const { front, back, number, date, place, fullName, fullname, dob, gender, pob } = body;

    const frontCheck = validateSafeImageInput(front);
    if (!frontCheck.ok) {
      return NextResponse.json({ success: false, message: frontCheck.message }, { status: 400 });
    }
    const backCheck = validateSafeImageInput(back);
    if (!backCheck.ok) {
      return NextResponse.json({ success: false, message: backCheck.message }, { status: 400 });
    }

    // Kiểm định kích thước/tỷ lệ thẻ CCCD khi client tải ảnh mới (base64 data URL)
    if (frontCheck.value && frontCheck.value.startsWith('data:image/')) {
      const cardFront = validateCccdCard(frontCheck.value, 'FRONT');
      if (!cardFront.valid) {
        return NextResponse.json(
          { success: false, message: cardFront.error || 'Ảnh mặt trước thẻ CCCD không đạt tiêu chuẩn.' },
          { status: 400 }
        );
      }
    }
    if (backCheck.value && backCheck.value.startsWith('data:image/')) {
      const cardBack = validateCccdCard(backCheck.value, 'BACK');
      if (!cardBack.valid) {
        return NextResponse.json(
          { success: false, message: cardBack.error || 'Ảnh mặt sau thẻ CCCD không đạt tiêu chuẩn.' },
          { status: 400 }
        );
      }
    }
    if (frontCheck.value && backCheck.value) {
      const h1 = hashDataImage(frontCheck.value);
      const h2 = hashDataImage(backCheck.value);
      if (frontCheck.value.trim() === backCheck.value.trim() || (h1 && h2 && h1 === h2)) {
        return NextResponse.json(
          { success: false, message: 'Ảnh mặt trước và mặt sau bị trùng lặp. Vui lòng tải đúng 2 mặt thẻ CCCD.' },
          { status: 400 }
        );
      }
    }

    const cleanNumber = cleanCccdNumber(number || '');
    const cccdErr = getCccdValidationError(cleanNumber);
    if (cccdErr) {
      return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
    }

    // Bẫy lỗi trùng số CCCD với tài khoản/thành viên cư dân khác trên hệ thống
    const dupCccd = await checkDuplicateCccdDb(cleanNumber, [
      session.authUserId,
      session.profile?.id,
      session.email,
      session.profile?.email,
      session.profile?.phone,
    ]);
    if (dupCccd.conflict) {
      return NextResponse.json(
        { success: false, code: 'DUPLICATE_CCCD', message: dupCccd.message },
        { status: 409 }
      );
    }

    const cleanDob = normalizeDate(dob);
    if (dob && String(dob).trim()) {
      const dobErr = getDobValidationError(cleanDob, false, { required: false });
      if (dobErr) {
        return NextResponse.json({ success: false, message: dobErr }, { status: 400 });
      }
    }

    const cleanDate = normalizeDate(date);
    if (date && String(date).trim()) {
      const idDateErr = getIdDateValidationError(cleanDate, cleanDob, false, { required: false });
      if (idDateErr) {
        return NextResponse.json({ success: false, message: idDateErr }, { status: 400 });
      }
    }

    const resolvedName = (fullName || fullname || '').toUpperCase().trim();
    if (resolvedName) {
      const nameErr = getFullNameValidationError(resolvedName, false, { required: false });
      if (nameErr) {
        return NextResponse.json({ success: false, message: nameErr }, { status: 400 });
      }
    }

    const cleanPlace = (place || 'Cục Cảnh sát QLHC về TTXH').trim();
    const placeErr = getPlaceTextValidationError(cleanPlace, 'nơi cấp CCCD', 'ID issue place', false, { required: false });
    if (placeErr) {
      return NextResponse.json({ success: false, message: placeErr }, { status: 400 });
    }

    if (pob && String(pob).trim()) {
      const pobErr = getPlaceTextValidationError(String(pob), 'quê quán', 'hometown', false, { required: false });
      if (pobErr) {
        return NextResponse.json({ success: false, message: pobErr }, { status: 400 });
      }
    }

    const updates: Record<string, unknown> = {
      id_number: cleanNumber,
      id_card_no: cleanNumber,
      id_date: cleanDate || undefined,
      id_place: cleanPlace,
      cccd_front_url: frontCheck.value || undefined,
      cccd_back_url: backCheck.value || undefined,
    };

    if (resolvedName) {
      updates.fullname = resolvedName;
      updates.full_name = resolvedName;
    }
    if (cleanDob) updates.dob = cleanDob;
    if (gender !== undefined) updates.gender = Number(gender) === 0 ? 0 : 1;
    if (pob) updates.pob = pob.trim();

    const updated = await updateUserProfileDb(session.authUserId, updates);
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy hồ sơ người dùng.' }, { status: 404 });
    }

    const reviewStatus = session.role === 'TENANT' ? 'PENDING_OWNER' : 'PENDING';
    if (session.apartment_code && cleanNumber) {
      try {
        await submitEkycRequestDb({
          userId: session.profile.id,
          fullName: resolvedName || updated.fullname || 'Cư Dân Skyline',
          roleLabel: session.role === 'OWNER' ? 'Chủ Hộ' : 'Người Nhà / Khách Thuê',
          apartmentCode: session.apartment_code,
          phone: updated.phone || '',
          email: updated.email,
          idCardNo: cleanNumber,
          idDate: cleanDate || undefined,
          idPlace: cleanPlace,
          dob: cleanDob || undefined,
          pob: pob?.trim() || undefined,
          avatarUrl: updated.avatar_url || '',
          idCardFrontUrl: frontCheck.value || updated.cccd_front_url || '',
          idCardBackUrl: backCheck.value || updated.cccd_back_url || '',
          status: reviewStatus,
        });
      } catch (ekycErr) {
        console.warn('Sync eKYC submission on updateCccd error:', ekycErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Đã lưu thông tin CCCD 2 mặt và chuyển hồ sơ chờ xác minh e-KYC.',
      user: updated,
      cccd: {
        number: updated.id_number,
        date: updated.id_date,
        place: updated.id_place,
        front_url: frontCheck.value || updated.cccd_front_url,
        back_url: backCheck.value || updated.cccd_back_url,
        status: reviewStatus,
        ocr_engine: 'AI Dual-Side Vision Parser',
        verified_at: null,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi cập nhật CCCD từ máy chủ.' },
      { status: 500 }
    );
  }
}
