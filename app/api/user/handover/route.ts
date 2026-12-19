import { getInitialsAvatar } from '@/lib/avatarHelper';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { registerOwnerUserDb } from '@/lib/server/userDb';
import { assignApartmentResidentDb, getApartmentByCodeDb } from '@/lib/server/apartmentDb';
import { checkDuplicateCccdDb } from '@/lib/server/cccdGuard';
import { ApartmentHandoverProtocol } from '@/lib/apartmentStore';
import {
  cleanCccdNumber,
  cleanPhoneNumber,
  getCccdValidationError,
  getEmailValidationError,
  getFullNameValidationError,
  getPhoneValidationError,
} from '@/lib/validationUtils';

/**
 * POST /api/user/handover
 * API Cấp tài khoản Cư Dân & Bàn Giao Căn Hộ Chính Thức (Chỉ ADMIN)
 */
export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const body = await req.json().catch(() => ({}));
    const {
      apartmentCode,
      fullName,
      phone,
      email,
      idCard,
      dob,
      pob,
      avatarUrl,
      handoverProtocol,
    } = body;

    // 1. Kiểm tra chặt tính hợp lệ của dữ liệu đầu vào
    const cleanCode = typeof apartmentCode === 'string' ? apartmentCode.trim().toUpperCase() : '';
    if (!cleanCode || !/^[A-Z0-9-]{2,20}$/.test(cleanCode)) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng cung cấp mã căn hộ cần bàn giao hợp lệ.' },
        { status: 400 }
      );
    }

    const cleanName = typeof fullName === 'string' ? fullName.trim().replace(/\s+/g, ' ') : '';
    const nameErr = getFullNameValidationError(cleanName, false);
    if (nameErr) {
      return NextResponse.json({ success: false, message: `Họ tên chủ hộ không hợp lệ: ${nameErr}` }, { status: 400 });
    }

    const cleanPhone = typeof phone === 'string' ? cleanPhoneNumber(phone) : '';
    const phoneErr = getPhoneValidationError(cleanPhone, false);
    if (phoneErr) {
      return NextResponse.json({ success: false, message: phoneErr }, { status: 400 });
    }

    const cleanIdCard = typeof idCard === 'string' ? cleanCccdNumber(idCard) : '';
    const cccdErr = getCccdValidationError(cleanIdCard, false);
    if (cccdErr) {
      return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
    }

    const cleanEmail =
      typeof email === 'string' && email.trim()
        ? email.trim().toLowerCase()
        : `${cleanPhone}@skyline.residence.vn`;
    const emailErr = getEmailValidationError(cleanEmail, false);
    if (emailErr) {
      return NextResponse.json({ success: false, message: emailErr }, { status: 400 });
    }

    // Kiểm tra thông số kỹ thuật bàn giao (không cho phép số âm / phi thực tế)
    const keysCount = handoverProtocol?.keysCount !== undefined ? Number(handoverProtocol.keysCount) : 3;
    const cardsCount = handoverProtocol?.cardsCount !== undefined ? Number(handoverProtocol.cardsCount) : 2;
    const initialElectric =
      handoverProtocol?.initialElectricMeter !== undefined ? Number(handoverProtocol.initialElectricMeter) : 0;
    const initialWater =
      handoverProtocol?.initialWaterMeter !== undefined ? Number(handoverProtocol.initialWaterMeter) : 0;

    if (!Number.isFinite(keysCount) || keysCount < 0 || keysCount > 20) {
      return NextResponse.json({ success: false, message: 'Số lượng chìa khóa bàn giao phải từ 0 đến 20.' }, { status: 400 });
    }
    if (!Number.isFinite(cardsCount) || cardsCount < 0 || cardsCount > 20) {
      return NextResponse.json({ success: false, message: 'Số lượng thẻ từ cư dân bàn giao phải từ 0 đến 20.' }, { status: 400 });
    }
    if (!Number.isFinite(initialElectric) || initialElectric < 0 || initialElectric > 999999) {
      return NextResponse.json({ success: false, message: 'Chỉ số công tơ điện bàn giao không được âm.' }, { status: 400 });
    }
    if (!Number.isFinite(initialWater) || initialWater < 0 || initialWater > 999999) {
      return NextResponse.json({ success: false, message: 'Chỉ số đồng hồ nước bàn giao không được âm.' }, { status: 400 });
    }

    // Kiểm tra căn hộ có tồn tại trong hệ thống
    const existingApt = await getApartmentByCodeDb(cleanCode);
    if (!existingApt) {
      return NextResponse.json(
        { success: false, message: `Không tìm thấy căn hộ ${cleanCode} trong hệ thống.` },
        { status: 404 }
      );
    }

    // Bẫy lỗi trùng số CCCD với tài khoản/thành viên cư dân khác trên hệ thống
    const cccdDup = await checkDuplicateCccdDb(cleanIdCard, [cleanPhone, cleanEmail, existingApt.owner_id]);
    if (cccdDup.conflict) {
      return NextResponse.json(
        { success: false, code: 'DUPLICATE_CCCD', message: cccdDup.message },
        { status: 409 }
      );
    }

    const cleanAvatar = avatarUrl || getInitialsAvatar('Skyline Resident');

    // 2. Cấp tài khoản Cư Dân chính thức trên Supabase Auth + profiles + users
    const provisionedUser = await registerOwnerUserDb({
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      cccd: cleanIdCard,
      apartmentCode: cleanCode,
      dob: dob?.trim() || '1992-06-15',
      pob: pob?.trim() || 'TP. Hồ Chí Minh',
      avatarUrl: cleanAvatar,
    });

    // 3. Chuẩn hóa Biên bản bàn giao kỹ thuật (Handover Protocol)
    const todayStr = new Date().toLocaleDateString('vi-VN');
    const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const protocolCode = handoverProtocol?.protocolCode || `BBBG-SKYLINE-${cleanCode}-${dateCode}`;

    const finalProtocol: ApartmentHandoverProtocol = {
      protocolCode,
      handoverDate: handoverProtocol?.handoverDate || todayStr,
      handoverOfficer: handoverProtocol?.handoverOfficer || 'Ban Quản Lý Skyline',
      keysCount: Math.floor(keysCount),
      cardsCount: Math.floor(cardsCount),
      initialElectricMeter: initialElectric,
      initialWaterMeter: initialWater,
      notes:
        handoverProtocol?.notes ||
        'Đã nghiệm thu kỹ thuật bàn giao căn hộ, bàn giao chìa khóa cơ và cấp thẻ từ cư dân.',
    };

    // 4. Cập nhật hồ sơ căn hộ trong Supabase sang trạng thái OCCUPIED
    await assignApartmentResidentDb({
      aptCode: cleanCode,
      ownerId: provisionedUser.id,
      handoverDate: new Date().toISOString().slice(0, 10),
      protocolCode: finalProtocol.protocolCode,
    });

    return NextResponse.json({
      success: true,
      message: `Đã cấp tài khoản cư dân chính thức cho chủ hộ ${cleanName} và bàn giao căn hộ ${cleanCode} thành công.`,
      account: {
        id: provisionedUser.id,
        username: provisionedUser.username,
        fullName: provisionedUser.fullname || provisionedUser.full_name,
        phone: provisionedUser.phone,
        email: provisionedUser.email,
        idCard: provisionedUser.id_number || provisionedUser.id_card_no,
        apartmentCode: provisionedUser.apartment_code,
        role: 'OWNER',
        initialPassword: '•••••••• (Được cấp qua email/đặt lại mật khẩu)',
        provisionedAt: new Date().toISOString(),
      },
      protocol: finalProtocol,
    });
  } catch (error: unknown) {
    console.error('Handover provision API error:', error);
    return NextResponse.json(
      {
        success: false,
        message:
          'Lỗi máy chủ khi xử lý cấp tài khoản bàn giao: ' +
          ((error instanceof Error ? error.message : String(error)) || ''),
      },
      { status: 500 }
    );
  }
}
