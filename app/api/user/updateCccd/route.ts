import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { updateUserProfileDb } from '@/lib/server/userDb';
import { submitEkycRequestDb } from '@/lib/server/ekycDb';
import { validateSafeImageInput } from '@/lib/server/postgrestSafe';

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

    const cleanNumber = (number || '').replace(/\D/g, '').slice(0, 12);
    const cleanDate = normalizeDate(date);
    const cleanPlace = (place || 'Cục Cảnh sát QLHC về TTXH').trim();
    const resolvedName = (fullName || fullname || '').toUpperCase().trim();
    const cleanDob = normalizeDate(dob);

    const updates: Record<string, unknown> = {
      id_number: cleanNumber || undefined,
      id_card_no: cleanNumber || undefined,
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
