import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { type ApartmentMember } from '@/lib/userStore';
import {
  listApartmentMembersDb,
  upsertApartmentMemberDb,
  updateApartmentMemberDb,
  removeApartmentMemberDb,
  findUserByIdentifierDb,
  updateUserProfileDb,
} from '@/lib/server/userDb';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { submitEkycRequestDb } from '@/lib/server/ekycDb';
import { sanitizePostgrestValue } from '@/lib/server/postgrestSafe';
import { checkDuplicateCccdDb } from '@/lib/server/cccdGuard';
import {
  cleanCccdNumber,
  cleanLicensePlate,
  cleanPhoneNumber,
  getCccdValidationError,
  getFullNameValidationError,
  getLicensePlateValidationError,
  getPhoneValidationError,
} from '@/lib/validationUtils';

const MAX_FAMILY_MEMBERS_PER_APARTMENT = 10;

function resolveTowerFromAptCode(aptCode: string): string {
  const upper = (aptCode || '').toUpperCase();
  if (upper.startsWith('BS08') || upper.startsWith('BS-08')) return 'The Tropical (BS-08)';
  if (upper.startsWith('BS09') || upper.startsWith('BS-09')) return 'The Tropical (BS-09)';
  if (upper.startsWith('BS10') || upper.startsWith('BS-10')) return 'The Tropical (BS-10)';
  return 'The Tropical (BS-07)';
}

/**
 * Lọc tài khoản cư dân hợp lệ để thêm người nhà:
 * 1. TRỪ các tài khoản quản trị viên / nhân viên kỹ thuật (ADMIN, TECHNICIAN, STAFF)
 * 2. TRỪ tài khoản của chính Chủ Hộ đang đăng nhập
 * 3. Chỉ giữ lại các tài khoản cư dân / người nhà phù hợp (TENANT, OWNER, RESIDENT)
 */
function isEligibleFamilyAccount(u: any, hostUser?: any): boolean {
  if (!u) return false;
  const username = (u.username || '').toLowerCase().trim();
  const email = (u.email || '').toLowerCase().trim();
  const role = (u.role || '').toUpperCase().trim();

  // Loại trừ tài khoản quản lý / kỹ thuật / chủ hộ khác
  if (
    role === 'ADMIN' ||
    role === 'TECHNICIAN' ||
    role === 'RECEPTIONIST' ||
    role === 'STAFF' ||
    role === 'OWNER'
  ) {
    return false;
  }

  // Loại trừ chính tài khoản Chủ Hộ đang đăng nhập
  if (hostUser) {
    if (u.id && hostUser.id && String(u.id) === String(hostUser.id)) return false;
    if (u.phone && hostUser.phone && u.phone === hostUser.phone) return false;
    if (username && hostUser.username && username === hostUser.username.toLowerCase()) return false;
  }

  return true;
}

/**
 * GET /api/user/family
 * 1. Returns apartment members list
 * 2. Returns pre-verified family accounts from database for this apartment
 * 3. Supports ?search=... to lookup user profile from system database by phone, CCCD, or username
 */
export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER']);
    if (!guard.ok) return guard.response;
    const session = guard.session;
    const localUser = session.profile;
    if (!localUser) {
      return NextResponse.json({ success: false, message: 'Không tìm thấy hồ sơ người dùng.' }, { status: 404 });
    }
    const url = new URL(req.url);
    const paramApt = url.searchParams.get('apartment') || url.searchParams.get('aptCode');
    const rawApt = (
      session.role === 'ADMIN'
        ? paramApt || localUser?.apartment_code || ''
        : session.apartment_code || ''
    ).trim();
    if (!rawApt) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }
    const aptCode = rawApt;
    const ownerName = localUser?.fullname || localUser?.full_name || 'Chủ Hộ';
    const searchQuery = url.searchParams.get('search')?.trim().toLowerCase();
    const actionQuery = url.searchParams.get('action');

    // Hỗ trợ xóa sạch dữ liệu người nhà ở căn hộ để đồng bộ lại
    if (actionQuery === 'CLEAR_LOCAL') {
      const members = await listApartmentMembersDb(aptCode);
      return NextResponse.json({
        success: true,
        message: `Đã đồng bộ danh sách thành viên Căn hộ ${aptCode} từ Database.`,
        members,
        bqlAccounts: []
      });
    }

    // 1. If searching for an account by exact Phone / CCCD / Email / Username
    if (searchQuery) {
      const qRaw = searchQuery.toLowerCase().trim();
      const qDigits = searchQuery.replace(/\D/g, '');
      const safeRaw = sanitizePostgrestValue(qRaw);
      const safeDigits = sanitizePostgrestValue(qDigits);

      if (qDigits.length < 9 && qRaw.length < 4) {
        return NextResponse.json({
          success: true,
          found: false,
          message: 'Vui lòng nhập đầy đủ số điện thoại (10 số), số CCCD (12 số) hoặc tên tài khoản chính xác để tìm kiếm.',
        });
      }

      const orFilters: string[] = [];
      if (safeDigits.length >= 9) {
        orFilters.push(`phone.eq.${safeDigits}`, `id_card_no.eq.${safeDigits}`);
        if (safeDigits.startsWith('84') && safeDigits.length === 11) {
          orFilters.push(`phone.eq.0${safeDigits.slice(2)}`, `phone.eq.+${safeDigits}`);
        } else if (safeDigits.startsWith('0') && safeDigits.length === 10) {
          orFilters.push(`phone.eq.+84${safeDigits.slice(1)}`);
        }
      }
      if (safeRaw.length >= 4) {
        orFilters.push(`username.ilike.${safeRaw}`, `email.ilike.${safeRaw}`);
      }

      const { data: dbUsersData, error: usersErr } = await supabaseAdmin
        .from('users')
        .select('*')
        .or(orFilters.join(','))
        .limit(10);
      if (usersErr) throw new Error(`Supabase users select error: ${usersErr.message}`);
      const dbUsers = dbUsersData || [];
      const currentMembers = await listApartmentMembersDb(aptCode);

      const matchedList = dbUsers.filter((u) => {
        if (!isEligibleFamilyAccount(u, localUser)) return false;
        // Không trả tài khoản đang thuộc căn hộ khác
        if (u.apartment_code && u.apartment_code.trim().toUpperCase() !== aptCode.toUpperCase()) {
          return false;
        }

        const phoneDigits = (u.phone || '').replace(/\D/g, '');
        const idCardClean = (u.id_card_no || '').replace(/\s/g, '').toLowerCase();
        const username = (u.username || '').toLowerCase();
        const email = (u.email || '').toLowerCase();

        return (
          (qDigits.length >= 9 && (phoneDigits === qDigits || phoneDigits.endsWith(qDigits.slice(-9)))) ||
          (qDigits.length >= 9 && idCardClean === qDigits) ||
          (qRaw.length >= 4 && (username === qRaw || email === qRaw))
        );
      }).map((matched) => {
        const cleanAvatar = matched.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(matched.full_name)}&background=1C2533&color=C5A880`;
        const maskedCccd = matched.id_card_no
          ? `${'*'.repeat(Math.max(0, matched.id_card_no.length - 4))}${matched.id_card_no.slice(-4)}`
          : '';
        return {
          id: matched.id,
          username: matched.username,
          fullName: matched.full_name,
          phone: matched.phone,
          idCard: session.role === 'ADMIN' ? (matched.id_card_no || '') : maskedCccd,
          avatarUrl: cleanAvatar,
          licensePlate: matched.license_plate || '',
          role: 'Family',
          relationship: matched.relationship || 'Người Thân',
          dob: matched.dob || '',
          gender: matched.gender === 0 ? 'Nữ' : 'Nam',
          pob: matched.pob || '',
          apartmentCode: matched.apartment_code || aptCode,
          isAlreadyInUnit: currentMembers.some(
            (m) => m.id === matched.id || m.phone === matched.phone || m.username === matched.username
          ),
        };
      });

      if (matchedList.length > 0) {
        return NextResponse.json({
          success: true,
          found: true,
          account: matchedList[0],
          accounts: matchedList,
        });
      }

      return NextResponse.json({
        success: true,
        found: false,
        message: `Không tìm thấy tài khoản người nhà nào khớp với "${searchQuery}" trên hệ thống.`
      });
    }

    // 2. Fetch current registered members for this apartment (KHÔNG trả danh sách PII toàn chung cư cho cư dân)
    const members = await listApartmentMembersDb(aptCode);
    const bqlAccounts: unknown[] = [];

    const owner = {
      id: localUser.id || '',
      fullName: ownerName,
      phone: localUser.phone || '',
      email: localUser.email || '',
      idCard: localUser.id_number || localUser.id_card_no || '',
      licensePlate: localUser.license_plate || '',
      avatarUrl: localUser.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(ownerName)}&background=1C2533&color=C5A880`,
      role: 'OWNER',
      relationship: 'Chủ Hộ (Chủ Sở Hữu)',
      faceStatus: 'Đã Kích Hoạt FaceID',
    };

    return NextResponse.json({
      success: true,
      apartment_code: aptCode,
      owner_name: ownerName,
      owner,
      members,
      bqlAccounts,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi tải danh sách thành viên gia đình từ Database.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/user/family
 * Add a family member strictly verified from database user records
 */
export async function POST(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER']);
    if (!guard.ok) return guard.response;
    const session = guard.session;
    const currentUser = session.profile;
    const body = await req.json();
    const rawApt = (
      session.role === 'ADMIN'
        ? body.apartmentCode || currentUser?.apartment_code || ''
        : session.apartment_code || ''
    ).trim();
    if (!rawApt) {
      return NextResponse.json({ success: false, message: 'Tài khoản chưa được gán căn hộ hợp lệ.' }, { status: 400 });
    }
    const aptCode = rawApt;
    const ownerName = currentUser?.fullname || currentUser?.full_name || 'Chủ Hộ';
    const ownerPhone = currentUser?.phone || '';

    const {
      accountId,
      username,
      phone,
      fullName,
      relationship = 'Vợ / Chồng',
      licensePlate,
      idCard,
      avatarUrl,
      dob,
      gender,
      pob,
      idDate,
      idPlace,
      residenceType = 'Thường trú cùng chủ hộ',
      temporaryResidenceStatus = 'Đang Làm Thủ Tục',
      relationshipProof = 'Giấy xác nhận cư trú / Chủ hộ bảo lãnh',
      accessLevel = 'Toàn quyền (Căn hộ + Thang máy + Tiện ích VIP)',
      emergencyContact,
      vehicleType,
      note
    } = body;

    const identifier = accountId || username || phone;
    if (!identifier && !fullName) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng chọn tài khoản hợp lệ từ hệ thống.' },
        { status: 400 }
      );
    }

    // 1. Resolve user from Database
    let resolvedUser: any = undefined;
    if (identifier) {
      const safeIdent = sanitizePostgrestValue(String(identifier));
      if (safeIdent) {
        const { data: candidates, error: candErr } = await supabaseAdmin
          .from('users')
          .select('*')
          .or(`id.eq.${safeIdent},username.eq.${safeIdent},phone.eq.${safeIdent}`);
        if (candErr) throw new Error(`Supabase user lookup error: ${candErr.message}`);
        resolvedUser = (candidates || []).find((u) => isEligibleFamilyAccount(u, currentUser)) || candidates?.[0];
      }
    }

    // Kiểm tra tính hợp lệ: Không cho phép thêm tài khoản admin/kỹ thuật/chủ hộ hoặc tài khoản đã thuộc căn hộ khác
    if (resolvedUser && !isEligibleFamilyAccount(resolvedUser, currentUser)) {
      return NextResponse.json(
        { success: false, message: 'Tài khoản Ban Quản Lý / Kỹ Thuật hoặc tài khoản Chủ Hộ không thể đăng ký làm người nhà.' },
        { status: 400 }
      );
    }
    if (
      resolvedUser?.apartment_code &&
      resolvedUser.apartment_code.trim().toUpperCase() !== aptCode.toUpperCase()
    ) {
      return NextResponse.json(
        { success: false, message: 'Tài khoản này đang gắn với một căn hộ khác, không thể tự ý chuyển căn hộ.' },
        { status: 409 }
      );
    }

    // 2. Build & strictly validate member object
    const finalFullName = (resolvedUser?.full_name || fullName || '').trim().replace(/\s+/g, ' ');
    const rawFinalPhone = (resolvedUser?.phone || phone || '').trim();
    const finalPhone = rawFinalPhone ? cleanPhoneNumber(rawFinalPhone) : '';
    const rawFinalIdCard = (resolvedUser?.id_card_no || idCard || '').trim();
    const finalIdCard = rawFinalIdCard ? cleanCccdNumber(rawFinalIdCard) : '';
    const finalAvatar = resolvedUser?.avatar_url || avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(finalFullName)}&background=1C2533&color=C5A880`;
    const finalLicense = cleanLicensePlate(licensePlate || resolvedUser?.license_plate || '').trim();

    const nameErr = getFullNameValidationError(finalFullName, false);
    if (nameErr) {
      return NextResponse.json({ success: false, message: `Họ tên thành viên không hợp lệ: ${nameErr}` }, { status: 400 });
    }
    const phoneErr = getPhoneValidationError(finalPhone, false);
    if (phoneErr) {
      return NextResponse.json({ success: false, message: phoneErr }, { status: 400 });
    }
    if (finalIdCard) {
      const cccdErr = getCccdValidationError(finalIdCard, false);
      if (cccdErr) {
        return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
      }
    }
    if (finalLicense) {
      const plateErr = getLicensePlateValidationError(finalLicense, false);
      if (plateErr) {
        return NextResponse.json({ success: false, message: plateErr }, { status: 400 });
      }
    }

    // Bẫy trùng thông tin Chủ Hộ (SĐT / CCCD)
    const cleanOwnerPhone = ownerPhone ? cleanPhoneNumber(ownerPhone) : '';
    const cleanOwnerCccd = cleanCccdNumber(currentUser?.id_card_no || currentUser?.id_number || '');
    if (cleanOwnerPhone && finalPhone === cleanOwnerPhone) {
      return NextResponse.json(
        { success: false, message: 'Số điện thoại này trùng với số của Chủ Hộ. Vui lòng nhập số điện thoại riêng của người nhà.' },
        { status: 409 }
      );
    }
    if (cleanOwnerCccd && finalIdCard && finalIdCard === cleanOwnerCccd) {
      return NextResponse.json(
        { success: false, message: 'Số CCCD này trùng với CCCD của Chủ Hộ. Vui lòng nhập đúng CCCD của thành viên.' },
        { status: 409 }
      );
    }

    // Bẫy giới hạn tối đa thành viên & trùng thành viên trong cùng căn hộ
    const existingMembers = await listApartmentMembersDb(aptCode);
    const duplicateInUnit = existingMembers.find((m) => {
      const mPhone = m.phone ? cleanPhoneNumber(m.phone) : '';
      const mCccd = m.idCard ? cleanCccdNumber(m.idCard) : '';
      return (
        (resolvedUser?.id && (m.id === resolvedUser.id || m.userId === resolvedUser.id)) ||
        (mPhone && mPhone === finalPhone) ||
        (finalIdCard && mCccd && mCccd === finalIdCard)
      );
    });
    if (duplicateInUnit) {
      return NextResponse.json(
        {
          success: false,
          message: `Thành viên "${duplicateInUnit.fullName}" (SĐT/CCCD trùng lặp) đã có trong danh sách Căn hộ ${aptCode}.`,
        },
        { status: 409 }
      );
    }
    if (existingMembers.length >= MAX_FAMILY_MEMBERS_PER_APARTMENT) {
      return NextResponse.json(
        {
          success: false,
          message: `Căn hộ ${aptCode} đã đạt giới hạn tối đa ${MAX_FAMILY_MEMBERS_PER_APARTMENT} thành viên người nhà.`,
        },
        { status: 409 }
      );
    }

    // Bẫy trùng số CCCD trên toàn hệ thống
    if (finalIdCard) {
      const cccdDup = await checkDuplicateCccdDb(finalIdCard, [
        resolvedUser?.id,
        resolvedUser?.email,
        finalPhone,
      ]);
      if (cccdDup.conflict) {
        return NextResponse.json({ success: false, message: cccdDup.message }, { status: 409 });
      }
    }

    // 3. Update User Record in Database
    if (resolvedUser) {
      await updateUserProfileDb(resolvedUser.id, {
        apartment_code: aptCode,
        relationship: relationship,
        license_plate: finalLicense || resolvedUser.license_plate,
        dob: dob || resolvedUser.dob,
        pob: pob || resolvedUser.pob,
      });
    }

    const isBqlAutoApproved = session.role === 'ADMIN' && Boolean(body.autoApprove);

    // 4. Register in apartment member store
    const newMember: ApartmentMember = {
      id: resolvedUser?.id || `mem-${Date.now()}`,
      userId: resolvedUser?.id || undefined,
      username: resolvedUser?.username || username || finalPhone,
      fullName: finalFullName,
      role: 'Family',
      relationship: relationship,
      phone: finalPhone,
      email: resolvedUser?.email || body.email || '',
      idCard: finalIdCard,
      idDate: idDate || resolvedUser?.id_date || '',
      idPlace: idPlace || resolvedUser?.id_place || '',
      dob: dob || resolvedUser?.dob || '',
      gender: gender || (resolvedUser?.gender === 0 ? 'Nữ' : 'Nam'),
      pob: pob || resolvedUser?.pob || '',
      licensePlate: finalLicense,
      vehicleType: vehicleType || (finalLicense ? 'Xe máy' : 'Không có'),
      faceStatus: isBqlAutoApproved ? 'Đã Kích Hoạt FaceID' : 'Đang Chờ BQL Phê Duyệt',
      avatarUrl: finalAvatar,
      addedDate: new Date().toLocaleDateString('vi-VN'),

      // Thông tin đồng bộ chuẩn phù hợp với Chủ Hộ bảo lãnh:
      apartmentCode: aptCode,
      tower: resolveTowerFromAptCode(aptCode),
      sponsorName: ownerName,
      sponsorPhone: ownerPhone,
      residenceType: residenceType,
      temporaryResidenceStatus: isBqlAutoApproved ? 'Đã Đăng Ký Tạm Trú' : temporaryResidenceStatus,
      relationshipProof: relationshipProof,
      accessLevel: accessLevel,
      startDate: new Date().toLocaleDateString('vi-VN'),
      emergencyContact: emergencyContact || ownerPhone,
      note: note || '',
    };

    const updated = await upsertApartmentMemberDb(aptCode, newMember);

    // 5. Automatically create/sync e-KYC dossier for BQL to review and approve
    if (!isBqlAutoApproved) {
      try {
        await submitEkycRequestDb({
          userId: newMember.id,
          fullName: finalFullName,
          roleLabel: `Người Nhà (${relationship} - Căn ${aptCode}) - Chủ Hộ ${ownerName} Bảo Lãnh`,
          apartmentCode: aptCode,
          phone: finalPhone,
          idCardNo: finalIdCard,
          avatarUrl: finalAvatar,
          dob: newMember.dob,
          pob: newMember.pob,
          idDate: newMember.idDate,
          idPlace: newMember.idPlace,
          status: 'PENDING',
        });
      } catch (ekycErr) {
        console.warn('Auto create eKYC request for new member error:', ekycErr);
      }
    }

    return NextResponse.json({
      success: true,
      message: isBqlAutoApproved
        ? `Đã thêm thành viên "${finalFullName}" (${relationship}) và kích hoạt FaceID tại Căn hộ ${aptCode} thành công.`
        : `Đã thêm thành viên "${finalFullName}" (${relationship}) vào Căn hộ ${aptCode} thành công. Hồ sơ đang chờ Ban Quản Lý phê duyệt quyền ra vào.`,
      members: updated,
      member: newMember,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi khi xử lý thêm thành viên vào hệ thống.' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/user/family
 * Unlink and revoke access of an apartment member
 */
export async function DELETE(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER']);
    if (!guard.ok) return guard.response;
    const session = guard.session;
    const body = await req.json();
    const rawApt = (
      session.role === 'ADMIN'
        ? body.apartmentCode || session.apartment_code || ''
        : session.apartment_code || ''
    ).trim();
    if (!rawApt) {
      return NextResponse.json({ success: false, message: 'Tài khoản chưa được gán căn hộ hợp lệ.' }, { status: 400 });
    }
    const aptCode = rawApt;
    const { memberId } = body;

    if (!memberId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu ID thành viên cần hủy liên kết.' },
        { status: 400 }
      );
    }

    if (
      String(memberId).trim() === String(session.profile?.id || '').trim() ||
      String(memberId).trim() === String(session.authUserId || '').trim()
    ) {
      return NextResponse.json(
        { success: false, message: 'Không thể tự xóa tài khoản Chủ Hộ khỏi căn hộ.' },
        { status: 403 }
      );
    }

    const currentMembers = await listApartmentMembersDb(aptCode);
    const targetToDelete = currentMembers.find(
      (m) => m.id === memberId || m.userId === memberId
    );
    if (!targetToDelete) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy thành viên này trong căn hộ.' },
        { status: 404 }
      );
    }
    if (String(targetToDelete.role || '').toUpperCase() === 'OWNER') {
      return NextResponse.json(
        { success: false, message: 'Không thể xóa tài khoản Chủ Hộ (chủ sở hữu) khỏi căn hộ.' },
        { status: 403 }
      );
    }

    const updated = await removeApartmentMemberDb(aptCode, targetToDelete.id);

    return NextResponse.json({
      success: true,
      message: 'Đã hủy liên kết tài khoản thành viên khỏi căn hộ.',
      members: updated,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi xóa thành viên gia đình.' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/user/family
 * Update member details (relationship, licensePlate, phone, CCCD, fullName)
 */
export async function PUT(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER']);
    if (!guard.ok) return guard.response;
    const session = guard.session;
    const body = await req.json();
    const rawApt = (
      session.role === 'ADMIN'
        ? body.apartmentCode || session.apartment_code || ''
        : session.apartment_code || ''
    ).trim();
    if (!rawApt) {
      return NextResponse.json({ success: false, message: 'Tài khoản chưa được gán căn hộ hợp lệ.' }, { status: 400 });
    }
    const aptCode = rawApt;
    const {
      memberId,
      relationship,
      licensePlate,
      fullName,
      phone,
      idCard
    } = body;

    if (!memberId) {
      return NextResponse.json(
        { success: false, message: 'Thiếu ID thành viên cần cập nhật.' },
        { status: 400 }
      );
    }

    // 0. Verify target member belongs to this apartment before updating anything (prevent IDOR!)
    const currentMembers = await listApartmentMembersDb(aptCode);
    const targetMember = currentMembers.find(
      (m) => m.id === memberId || m.userId === memberId || m.phone === memberId
    );
    if (!targetMember) {
      return NextResponse.json(
        { success: false, message: 'Không tìm thấy thành viên thuộc căn hộ của bạn.' },
        { status: 404 }
      );
    }

    const updates: Partial<ApartmentMember> = {};
    if (relationship !== undefined) updates.relationship = String(relationship).trim();
    if (licensePlate !== undefined) {
      const cleanedPlate = cleanLicensePlate(String(licensePlate)).trim();
      if (cleanedPlate) {
        const plateErr = getLicensePlateValidationError(cleanedPlate, false);
        if (plateErr) return NextResponse.json({ success: false, message: plateErr }, { status: 400 });
      }
      updates.licensePlate = cleanedPlate;
    }
    if (fullName !== undefined && String(fullName).trim()) {
      const cleanName = String(fullName).trim().replace(/\s+/g, ' ');
      const nameErr = getFullNameValidationError(cleanName, false);
      if (nameErr) return NextResponse.json({ success: false, message: nameErr }, { status: 400 });
      updates.fullName = cleanName;
    }
    if (phone !== undefined && String(phone).trim()) {
      const cleanPh = cleanPhoneNumber(String(phone));
      const phoneErr = getPhoneValidationError(cleanPh, false);
      if (phoneErr) return NextResponse.json({ success: false, message: phoneErr }, { status: 400 });
      const ownerPh = session.profile?.phone ? cleanPhoneNumber(session.profile.phone) : '';
      if (ownerPh && cleanPh === ownerPh) {
        return NextResponse.json({ success: false, message: 'Số điện thoại thành viên không được trùng số Chủ Hộ.' }, { status: 409 });
      }
      const dupPh = currentMembers.find((m) => m.id !== targetMember.id && cleanPhoneNumber(m.phone || '') === cleanPh);
      if (dupPh) {
        return NextResponse.json({ success: false, message: `Số điện thoại này đã thuộc về thành viên "${dupPh.fullName}".` }, { status: 409 });
      }
      updates.phone = cleanPh;
    }
    if (idCard !== undefined && String(idCard).trim()) {
      const cleanId = cleanCccdNumber(String(idCard));
      const cccdErr = getCccdValidationError(cleanId, false);
      if (cccdErr) return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
      const ownerId = cleanCccdNumber(session.profile?.id_card_no || session.profile?.id_number || '');
      if (ownerId && cleanId === ownerId) {
        return NextResponse.json({ success: false, message: 'Số CCCD thành viên không được trùng số CCCD của Chủ Hộ.' }, { status: 409 });
      }
      const dupUnitId = currentMembers.find((m) => m.id !== targetMember.id && cleanCccdNumber(m.idCard || '') === cleanId);
      if (dupUnitId) {
        return NextResponse.json({ success: false, message: `Số CCCD này đã thuộc về thành viên "${dupUnitId.fullName}".` }, { status: 409 });
      }
      const cccdDup = await checkDuplicateCccdDb(cleanId, [
        targetMember.id,
        targetMember.userId,
        targetMember.email,
        targetMember.phone,
      ]);
      if (cccdDup.conflict) {
        return NextResponse.json({ success: false, message: cccdDup.message }, { status: 409 });
      }
      updates.idCard = cleanId;
    }
    if (session.role === 'ADMIN' && body.faceStatus !== undefined && String(body.faceStatus).trim()) {
      updates.faceStatus = String(body.faceStatus).trim() as ApartmentMember['faceStatus'];
    }

    // 1. Update apartment member in Supabase
    const updated = await updateApartmentMemberDb(aptCode, memberId, updates);

    // 2. Also update in user/profiles ONLY if matched user is a TENANT of this apartment
    try {
      const targetLookupId = targetMember.userId || targetMember.id;
      const liveUser = targetLookupId ? await findUserByIdentifierDb(targetLookupId) : null;
      if (
        liveUser &&
        liveUser.id &&
        liveUser.role === 'TENANT' &&
        (!liveUser.apartment_code || liveUser.apartment_code.trim().toUpperCase() === aptCode.toUpperCase())
      ) {
        await updateUserProfileDb(liveUser.id, {
          relationship: updates.relationship || liveUser.relationship,
          license_plate: updates.licensePlate !== undefined ? updates.licensePlate : liveUser.license_plate,
          full_name: updates.fullName || liveUser.full_name,
          phone: updates.phone || liveUser.phone,
          id_card_no: updates.idCard || liveUser.id_card_no,
        });
      }
    } catch {
      // ignore optional sync error
    }

    return NextResponse.json({
      success: true,
      message: 'Cập nhật thông tin thành viên thành công.',
      members: updated,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi khi cập nhật thông tin thành viên.' },
      { status: 500 }
    );
  }
}
