import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { updateUserProfileDb } from '@/lib/server/userDb';
import { normalizePhone, toLocalVnPhone } from '@/lib/server/phone';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  cleanCccdNumber,
  cleanLicensePlate,
  getCccdValidationError,
  getDobValidationError,
  getEmailValidationError,
  getFullNameValidationError,
  getIdDateValidationError,
  getLicensePlateValidationError,
  getPlaceTextValidationError,
} from '@/lib/validationUtils';

function formatToDateInput(d?: string): string {
  if (!d) return '';
  const cleanD = d.replace(/[^\d\/\-\.]/g, '');
  const parts = cleanD.split(/[\/\-\.]/);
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

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Chưa đăng nhập' }, { status: 401 });
    }
    const body = await req.json();
    const {
      firstname,
      lastname,
      fullname,
      intro,
      phone,
      email,
      gender,
      website,
      dob,
      pob,
      id_number,
      id_date,
      id_place,
      province,
      license_plate,
    } = body;

    let computedLastname = lastname || '';
    let computedFirstname = firstname || '';
    if (fullname && (!firstname || !lastname)) {
      const parts = fullname.trim().split(' ');
      computedFirstname = parts.slice(-1)[0] || '';
      computedLastname = parts.slice(0, -1).join(' ') || '';
    }

    const cleanEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : undefined;
    if (cleanEmail) {
      const emailErr = getEmailValidationError(cleanEmail);
      if (emailErr) {
        return NextResponse.json({ success: false, message: emailErr }, { status: 400 });
      }
    }

    const rawPhone = typeof phone === 'string' && phone.trim() ? phone.trim() : undefined;
    let finalPhone = rawPhone;

    if (rawPhone) {
      const normalized = normalizePhone(rawPhone);
      if (!normalized) {
        return NextResponse.json(
          { success: false, message: 'Số điện thoại không đúng định dạng Việt Nam hợp lệ.' },
          { status: 400 }
        );
      }
      const localVn = toLocalVnPhone(normalized);
      const variants = [localVn, normalized];
      const { data: phoneConflicts } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .in('phone', variants)
        .neq('id', session.authUserId)
        .limit(1);
      if (phoneConflicts && phoneConflicts.length > 0) {
        return NextResponse.json(
          { success: false, message: 'Số điện thoại này đã được đăng ký cho một tài khoản khác.' },
          { status: 409 }
        );
      }
      finalPhone = variants[0];
    }

    if (cleanEmail) {
      const { data: emailConflicts } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .ilike('email', cleanEmail)
        .neq('id', session.authUserId)
        .limit(1);
      if (emailConflicts && emailConflicts.length > 0) {
        return NextResponse.json(
          { success: false, message: 'Địa chỉ email này đã được sử dụng bởi tài khoản khác.' },
          { status: 409 }
        );
      }
      if (session.email && cleanEmail !== session.email.toLowerCase()) {
        const { error: authUpdateErr } = await supabaseAdmin.auth.admin.updateUserById(session.authUserId, {
          email: cleanEmail,
          email_confirm: true,
        });
        if (authUpdateErr) {
          return NextResponse.json(
            { success: false, message: `Không thể cập nhật email đăng nhập: ${authUpdateErr.message}` },
            { status: 400 }
          );
        }
      }
    }

    const resolvedFullname = (fullname || `${computedLastname} ${computedFirstname}`).trim();
    if (resolvedFullname) {
      const nameErr = getFullNameValidationError(resolvedFullname, false, { required: false });
      if (nameErr) {
        return NextResponse.json({ success: false, message: nameErr }, { status: 400 });
      }
    }

    const normalizedIdNumber = typeof id_number === 'string' && id_number.trim() ? cleanCccdNumber(id_number) : '';
    if (typeof id_number === 'string' && id_number.trim()) {
      const cccdErr = getCccdValidationError(normalizedIdNumber);
      if (cccdErr) {
        return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
      }
    }

    const normalizedDob = formatToDateInput(dob);
    if (typeof dob === 'string' && dob.trim()) {
      const dobErr = getDobValidationError(normalizedDob, false, { required: false });
      if (dobErr) {
        return NextResponse.json({ success: false, message: dobErr }, { status: 400 });
      }
    }

    const normalizedIdDate = formatToDateInput(id_date);
    if (typeof id_date === 'string' && id_date.trim()) {
      const idDateErr = getIdDateValidationError(normalizedIdDate, normalizedDob, false, { required: false });
      if (idDateErr) {
        return NextResponse.json({ success: false, message: idDateErr }, { status: 400 });
      }
    }

    if (typeof id_place === 'string' && id_place.trim()) {
      const placeErr = getPlaceTextValidationError(id_place, 'nơi cấp CCCD', 'ID issue place', false, { required: false });
      if (placeErr) {
        return NextResponse.json({ success: false, message: placeErr }, { status: 400 });
      }
    }

    if (typeof pob === 'string' && pob.trim()) {
      const pobErr = getPlaceTextValidationError(pob, 'quê quán', 'hometown', false, { required: false });
      if (pobErr) {
        return NextResponse.json({ success: false, message: pobErr }, { status: 400 });
      }
    }

    const normalizedPlate = typeof license_plate === 'string' ? cleanLicensePlate(license_plate).trim() : '';
    if (normalizedPlate) {
      const plateErr = getLicensePlateValidationError(normalizedPlate);
      if (plateErr) {
        return NextResponse.json({ success: false, message: plateErr }, { status: 400 });
      }
    }

    const updatedUser = await updateUserProfileDb(session.authUserId, {
      firstname: computedFirstname,
      lastname: computedLastname,
      fullname: resolvedFullname,
      full_name: resolvedFullname,
      intro: intro,
      phone: finalPhone,
      email: cleanEmail,
      gender: gender !== undefined ? (Number(gender) as 0 | 1) : 1,
      website: website,
      dob: normalizedDob,
      pob: pob || '',
      id_number: normalizedIdNumber || id_number,
      id_card_no: normalizedIdNumber || id_number,
      id_date: normalizedIdDate,
      id_place: id_place,
      province: province,
      license_plate: normalizedPlate,
    });

    return NextResponse.json({
      success: true,
      message: 'Cập nhật thông tin thành viên thành công',
      user: updatedUser,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi cập nhật thông tin người dùng.' },
      { status: 500 }
    );
  }
}
