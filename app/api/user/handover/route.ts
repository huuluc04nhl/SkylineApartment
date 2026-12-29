import { getInitialsAvatar } from '@/lib/avatarHelper';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { registerOwnerUserDb } from '@/lib/server/userDb';
import {
  assignApartmentResidentDb,
  createApartmentDb,
  getApartmentByCodeDb,
} from '@/lib/server/apartmentDb';
import { checkDuplicateCccdDb } from '@/lib/server/cccdGuard';
import { ApartmentHandoverProtocol } from '@/lib/apartmentStore';
import {
  cleanCccdNumber,
  cleanPhoneNumber,
  formatToIsoDate,
  getCccdValidationError,
  getEmailValidationError,
  getFullNameValidationError,
  getPhoneValidationError,
} from '@/lib/validationUtils';

const HANDOVER_BLOCK_ID_MAP: Record<string, number> = {
  'BS-07': 880,
  'BS-08': 883,
  'BS-09': 886,
  'BS-10': 889,
};

const ALLOWED_APT_TYPES = new Set(['STUDIO', '1PN', '2PN', '3PN', 'DUPLEX_PENTHOUSE']);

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
      unitMeta,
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

    // Kiểm tra căn hộ có tồn tại trong hệ thống; nếu là căn trống hợp lệ trên mặt bằng tầng chưa có bản ghi DB -> tự khởi tạo trước khi bàn giao
    let existingApt = await getApartmentByCodeDb(cleanCode);
    let pendingCreateInput: Parameters<typeof createApartmentDb>[0] | null = null;

    if (!existingApt) {
      const metaTower = typeof unitMeta?.towerCode === 'string'
        ? unitMeta.towerCode.trim().toUpperCase()
        : '';
      const metaFloor = Number(unitMeta?.floorNumber ?? 0);

      if (HANDOVER_BLOCK_ID_MAP[metaTower] && Number.isFinite(metaFloor) && metaFloor >= 1 && metaFloor <= 45) {
        const rawType = String(unitMeta?.aptType || '2PN').trim().toUpperCase();
        const aptType = ALLOWED_APT_TYPES.has(rawType) ? rawType : '2PN';
        const clearArea = Math.max(15, Math.min(500, Number(unitMeta?.area) || 68));
        const wallArea = Math.max(clearArea, Math.min(600, Number(unitMeta?.wallArea) || Math.round(clearArea * 1.08 * 10) / 10));
        const priceBillion = Math.max(0.5, Math.min(200, Number(unitMeta?.priceBillion) || 4.2));
        const bedrooms = Math.max(0, Math.min(10, Math.floor(Number(unitMeta?.bedrooms ?? 2))));
        const bathrooms = Math.max(1, Math.min(10, Math.floor(Number(unitMeta?.bathrooms ?? 2))));

        pendingCreateInput = {
          id: `apt-${metaTower.toLowerCase()}-${cleanCode.toLowerCase()}`,
          apt_code: cleanCode,
          block_id: HANDOVER_BLOCK_ID_MAP[metaTower],
          tower_code: metaTower,
          floor_number: Math.floor(metaFloor),
          wing: 'NORTH',
          apt_type: aptType,
          type_label: String(unitMeta?.typeLabel || aptType),
          wall_area: wallArea,
          clear_area: clearArea,
          bedrooms,
          bathrooms,
          balcony_direction: String(unitMeta?.direction || 'Đông Nam'),
          main_door_direction: String(unitMeta?.mainDoorDirection || 'Tây Bắc'),
          price_billion: priceBillion,
          price_vnd: Math.round(priceBillion * 1_000_000_000),
          status: 'VACANT',
          owner_id: null,
          handover_date: null,
          handover_protocol: null,
          description: `Căn hộ ${cleanCode} tầng ${Math.floor(metaFloor)} tòa The Tropical ${metaTower}.`,
          vehicles: [],
        };
      } else {
        return NextResponse.json(
          { success: false, message: `Không tìm thấy căn hộ ${cleanCode} trong hệ thống.` },
          { status: 404 }
        );
      }
    }

    // Bẫy lỗi trùng số CCCD với tài khoản/thành viên cư dân khác trên hệ thống (chạy trước khi khởi tạo căn hộ để không để lại rác)
    const cccdDup = await checkDuplicateCccdDb(cleanIdCard, [cleanPhone, cleanEmail, existingApt?.owner_id]);
    if (cccdDup.conflict) {
      return NextResponse.json(
        { success: false, code: 'DUPLICATE_CCCD', message: cccdDup.message },
        { status: 409 }
      );
    }

    if (!existingApt && pendingCreateInput) {
      existingApt = await createApartmentDb(pendingCreateInput);
    }

    const cleanAvatar = avatarUrl || getInitialsAvatar('Skyline Resident');
    const normalizedDob = formatToIsoDate(dob, '1992-06-15') || '1992-06-15';

    // 2. Cấp tài khoản Cư Dân chính thức trên Supabase Auth + profiles + users
    const provisionedUser = await registerOwnerUserDb({
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      cccd: cleanIdCard,
      apartmentCode: cleanCode,
      dob: normalizedDob,
      pob: pob?.trim() || 'TP. Hồ Chí Minh',
      avatarUrl: cleanAvatar,
    });

    // 3. Chuẩn hóa Biên bản bàn giao kỹ thuật (Handover Protocol)
    const todayStr = new Date().toLocaleDateString('vi-VN');
    const todayIso = new Date().toISOString().slice(0, 10);
    const dateCode = todayIso.replace(/-/g, '');
    const protocolCode = handoverProtocol?.protocolCode || `BBBG-SKYLINE-${cleanCode}-${dateCode}`;
    const handoverDateIso = formatToIsoDate(handoverProtocol?.handoverDate, todayIso) || todayIso;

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
    const assignedApt = await assignApartmentResidentDb({
      aptCode: cleanCode,
      ownerId: provisionedUser.id,
      handoverDate: handoverDateIso,
      protocolCode: finalProtocol.protocolCode,
    });
    if (!assignedApt) {
      throw new Error(`Không thể cập nhật trạng thái bàn giao cho căn hộ ${cleanCode}.`);
    }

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
