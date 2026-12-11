import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sanitizePostgrestValue, validateSafeImageInput } from '@/lib/server/postgrestSafe';
import { updateApartmentMemberDb } from '@/lib/server/userDb';
import { submitEkycRequestDb } from '@/lib/server/ekycDb';
import { consumeFaceChallengeDb } from '@/lib/server/faceChallenge';
import {
  DESCRIPTOR_MODEL,
  computeAverageDescriptor,
  validateDescriptor,
} from '@/lib/server/faceMatch';

function sanitizeFaceEnrollmentRow(row: Record<string, unknown> | null) {
  if (!row) return null;
  const { descriptor: _omitDescriptor, metadata, ...rest } = row;
  const safeMeta =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? (() => {
          const { descriptorsByAngle: _omitAngles, ...otherMeta } = metadata as Record<string, unknown>;
          return otherMeta;
        })()
      : null;

  return {
    ...rest,
    metadata: safeMeta,
    needs_re_enroll: row.descriptor_model !== DESCRIPTOR_MODEL,
  };
}

/**
 * GET /api/user/face-enroll?userId=...
 * Chỉ cho phép khi đã đăng nhập; trả hồ sơ từ bảng face_enrollments (KHÔNG BAO GIỜ trả descriptor).
 */
export async function GET(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Chưa đăng nhập' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (userId) {
      const safeUid = sanitizePostgrestValue(userId);
      if (!safeUid) {
        return NextResponse.json({ success: true, profile: null });
      }
      if (
        session.role !== 'ADMIN' &&
        session.role !== 'OWNER' &&
        userId !== session.profile.id &&
        userId !== session.authUserId
      ) {
        return NextResponse.json({ success: false, message: 'Không có quyền xem hồ sơ này' }, { status: 403 });
      }
      const { data, error } = await supabaseAdmin
        .from('face_enrollments')
        .select('*')
        .or(`user_id.eq.${safeUid},auth_user_id.eq.${safeUid}`)
        .maybeSingle();
      if (error) throw new Error(error instanceof Error ? error.message : String(error));
      if (
        data &&
        session.role === 'OWNER' &&
        userId !== session.profile.id &&
        userId !== session.authUserId &&
        String(data.apartment_code || '').trim().toUpperCase() !==
          String(session.apartment_code || '').trim().toUpperCase()
      ) {
        return NextResponse.json({ success: false, message: 'Không có quyền xem hồ sơ này' }, { status: 403 });
      }
      return NextResponse.json({
        success: true,
        profile: sanitizeFaceEnrollmentRow(data as Record<string, unknown> | null),
      });
    }

    let query = supabaseAdmin.from('face_enrollments').select('*');
    if (session.role === 'OWNER' && session.apartment_code) {
      query = query.ilike('apartment_code', session.apartment_code.trim());
    } else if (session.role !== 'ADMIN') {
      query = query.eq('auth_user_id', session.authUserId);
    }
    const { data, error } = await query;
    if (error) throw new Error(error instanceof Error ? error.message : String(error));
    const safeProfiles = (data || []).map((r) =>
      sanitizeFaceEnrollmentRow(r as unknown as Record<string, unknown>)
    );
    return NextResponse.json({ success: true, profiles: safeProfiles });
  } catch (error: unknown) {
    console.error('Lỗi GET face-enroll:', error);
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) || 'Lỗi tải thông tin FaceID.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Vui lòng đăng nhập trước khi đăng ký FaceID.' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      action,
      userId: requestedUserId,
      fullName,
      apartmentCode,
      phone,
      email,
      samples,
      descriptorsByAngle,
      challengeToken,
      isFamilyMemberSelfEnroll,
      submittedByRole,
    } = body;

    const isSelfTarget =
      !requestedUserId ||
      requestedUserId === session.profile.id ||
      requestedUserId === session.authUserId;

    if (!isSelfTarget && session.role !== 'ADMIN' && session.role !== 'OWNER') {
      return NextResponse.json(
        { success: false, message: 'Chỉ được đăng ký FaceID cho chính tài khoản của bạn.' },
        { status: 403 }
      );
    }

    const userId = isSelfTarget ? session.profile.id : String(requestedUserId).trim();

    if (action === 'CONFIRM_BY_OWNER') {
      if (session.role !== 'OWNER' && session.role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, message: 'Chỉ Chủ hộ hoặc Ban Quản Lý mới được xác nhận hồ sơ người nhà.' },
          { status: 403 }
        );
      }

      const { data: existingProfile, error: findErr } = await supabaseAdmin
        .from('face_enrollments')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (findErr) throw new Error(findErr.message);
      if (!existingProfile) {
        return NextResponse.json(
          { success: false, message: 'Không tìm thấy hồ sơ mẫu FaceID cần xác nhận.' },
          { status: 404 }
        );
      }

      const ownerApt = (session.apartment_code || '').trim().toUpperCase();
      const profileApt = (existingProfile.apartment_code || '').trim().toUpperCase();
      if (session.role !== 'ADMIN' && (!ownerApt || ownerApt !== profileApt)) {
        return NextResponse.json(
          { success: false, message: 'Không có quyền xác nhận hồ sơ thuộc căn hộ khác.' },
          { status: 403 }
        );
      }

      const { data: updatedProfile, error: updateErr } = await supabaseAdmin
        .from('face_enrollments')
        .update({ status: 'PENDING' })
        .eq('user_id', existingProfile.user_id)
        .select('*')
        .single();

      if (updateErr) throw new Error(updateErr.message);

      const targetApt = (existingProfile.apartment_code || session.apartment_code || '').trim();
      if (!targetApt) {
        return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
      }
      await updateApartmentMemberDb(targetApt, userId, {
        faceStatus: 'Đang Chờ BQL Phê Duyệt',
      });

      try {
        const samplesObj = (updatedProfile.samples as Record<string, string> | null) || undefined;
        await submitEkycRequestDb({
          userId: existingProfile.user_id,
          fullName: existingProfile.full_name || 'Thành Viên Gia Đình',
          roleLabel: `Người Nhà (Căn ${targetApt}) - Chủ Hộ Xác Nhận`,
          apartmentCode: targetApt,
          phone: existingProfile.phone || '',
          email: existingProfile.email || undefined,
          idCardNo: '',
          avatarUrl: existingProfile.avatar_url || samplesObj?.front || '',
          faceSamples: samplesObj as any,
          faceScore: existingProfile.face_score ?? 95,
          status: 'PENDING',
          allowApartmentOverride: session.role === 'ADMIN',
        });
      } catch (e) {
        console.warn('Sync eKYC on CONFIRM_BY_OWNER error:', e);
      }

      return NextResponse.json({
        success: true,
        message: `Chủ hộ đã xác nhận hồ sơ FaceID cho thành viên "${existingProfile.full_name}" và gửi Ban Quản Lý phê duyệt thành công!`,
        profile: sanitizeFaceEnrollmentRow(updatedProfile as unknown as Record<string, unknown>),
      });
    }

    // Bắt buộc 4 vector neural hợp lệ cho front / left / right / smile
    if (!descriptorsByAngle || typeof descriptorsByAngle !== 'object') {
      return NextResponse.json(
        {
          success: false,
          message: 'Bắt buộc gửi đủ 4 vector đặc trưng neural (front, left, right, smile).',
        },
        { status: 400 }
      );
    }

    const frontVec = validateDescriptor(descriptorsByAngle.front);
    const leftVec = validateDescriptor(descriptorsByAngle.left);
    const rightVec = validateDescriptor(descriptorsByAngle.right);
    const smileVec = validateDescriptor(descriptorsByAngle.smile);

    if (!frontVec.valid || !leftVec.valid || !rightVec.valid || !smileVec.valid) {
      return NextResponse.json(
        {
          success: false,
          message: 'Một hoặc nhiều vector đặc trưng 4 góc mặt không hợp lệ.',
        },
        { status: 400 }
      );
    }

    const ensureBase64DataUrl = (str: unknown): string => {
      if (!str || typeof str !== 'string') return '';
      const trimmed = str.trim();
      if (!trimmed) return '';
      const candidate = trimmed.startsWith('data:image/') || trimmed.startsWith('https://')
        ? trimmed
        : `data:image/jpeg;base64,${trimmed}`;
      return validateSafeImageInput(candidate).ok ? candidate : '';
    };

    const normalizedSamples = {
      front: ensureBase64DataUrl(samples?.front),
      left: ensureBase64DataUrl(samples?.left),
      right: ensureBase64DataUrl(samples?.right),
      smile: ensureBase64DataUrl(samples?.smile),
    };

    const existingUser = session.profile;
    const targetApt = (
      session.role === 'ADMIN'
        ? apartmentCode || existingUser.apartment_code
        : session.apartment_code || existingUser.apartment_code
    )?.trim();
    if (!targetApt) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }

    let resolvedTargetAuthId: string | null = isSelfTarget ? session.authUserId : null;
    let targetMemberRow: {
      id: string;
      user_id: string | null;
      full_name: string;
      phone: string;
      email: string | null;
      id_card: string | null;
      id_date: string | null;
      id_place: string | null;
      avatar_url: string | null;
    } | null = null;
    if (!isSelfTarget && session.role === 'OWNER') {
      const { data: memberRow } = await supabaseAdmin
        .from('apartment_members')
        .select('id, user_id, full_name, phone, email, id_card, id_date, id_place, avatar_url')
        .ilike('apartment_code', targetApt)
        .or(`id.eq.${sanitizePostgrestValue(userId)},user_id.eq.${sanitizePostgrestValue(userId)}`)
        .limit(1)
        .maybeSingle();
      if (!memberRow) {
        return NextResponse.json(
          { success: false, message: 'Thành viên không thuộc căn hộ của bạn.' },
          { status: 403 }
        );
      }
      targetMemberRow = memberRow;
      const { data: targetProf } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('legacy_user_id', memberRow.user_id || userId)
        .maybeSingle();
      resolvedTargetAuthId = targetProf?.id || null;
    }

    // Chỉ đánh dấu livenessVerified=true khi có challengeToken hợp lệ đã tiêu thụ một lần
    let livenessVerified = false;
    if (typeof challengeToken === 'string' && challengeToken.trim()) {
      const challengeCheck = await consumeFaceChallengeDb(challengeToken);
      livenessVerified = challengeCheck.ok;
    }

    const customComposite = validateDescriptor(body.descriptor);
    const finalDescriptor = customComposite.valid
      ? customComposite.vector
      : computeAverageDescriptor([frontVec.vector, leftVec.vector, rightVec.vector, smileVec.vector]);

    const validatedAngles = {
      front: frontVec.vector,
      left: leftVec.vector,
      right: rightVec.vector,
      smile: smileVec.vector,
    };

    const isPendingOwner =
      session.role === 'TENANT' ||
      Boolean(isFamilyMemberSelfEnroll && session.role !== 'OWNER' && session.role !== 'ADMIN');
    const finalStatus = isPendingOwner ? 'PENDING_OWNER' : 'PENDING';
    const finalEmail = (isSelfTarget ? session.email || email : email || targetMemberRow?.email || '').toLowerCase();
    const finalFullName =
      (isSelfTarget ? existingUser.fullname || fullName : fullName || targetMemberRow?.full_name) ||
      'Cư Dân Skyline';
    const finalPhone =
      (isSelfTarget ? existingUser.phone || phone : phone || targetMemberRow?.phone) || '';
    const finalAvatar = isSelfTarget
      ? existingUser.avatar_url || normalizedSamples.front || null
      : targetMemberRow?.avatar_url || normalizedSamples.front || null;
    const finalFaceScore = typeof body.faceScore === 'number' ? body.faceScore : 95;
    const enrolledAt = new Date().toISOString();

    const { error: upsertErr } = await supabaseAdmin.from('face_enrollments').upsert({
      user_id: userId,
      auth_user_id: resolvedTargetAuthId,
      phone: finalPhone,
      email: finalEmail,
      full_name: finalFullName,
      apartment_code: targetApt,
      avatar_url: finalAvatar,
      descriptor: finalDescriptor,
      descriptor_model: DESCRIPTOR_MODEL,
      face_score: finalFaceScore,
      status: finalStatus,
      enrolled_at: enrolledAt,
      samples: normalizedSamples,
      metadata: {
        descriptorsByAngle: validatedAngles,
        confirmedByOwner: !isPendingOwner,
        livenessVerified,
      },
    });
    if (upsertErr) {
      throw new Error(`Không thể lưu hồ sơ FaceID vào Supabase: ${upsertErr.message}`);
    }

    await updateApartmentMemberDb(targetApt, userId, {
      faceStatus: isPendingOwner ? 'Chờ Chủ Hộ Xác Nhận' : 'Đang Chờ BQL Phê Duyệt',
    });

    if (!isPendingOwner) {
      try {
        await submitEkycRequestDb({
          userId,
          fullName: finalFullName,
          roleLabel: isSelfTarget && existingUser?.role === 'OWNER' ? 'Chủ Hộ' : 'Người Nhà / Cư Dân',
          apartmentCode: targetApt,
          phone: finalPhone,
          email: finalEmail || undefined,
          idCardNo: isSelfTarget ? existingUser?.id_card_no || '' : targetMemberRow?.id_card || '',
          idDate: isSelfTarget ? existingUser?.id_date || '' : targetMemberRow?.id_date || '',
          idPlace: isSelfTarget ? existingUser?.id_place || '' : targetMemberRow?.id_place || '',
          avatarUrl: finalAvatar || '',
          idCardFrontUrl: isSelfTarget ? existingUser?.cccd_front_url || '' : '',
          idCardBackUrl: isSelfTarget ? existingUser?.cccd_back_url || '' : '',
          faceSamples: normalizedSamples,
          faceScore: finalFaceScore,
          allowApartmentOverride: session.role === 'ADMIN',
        });
      } catch (e) {
        console.warn('Sync ekyc request error:', e);
      }
    }

    const message = isPendingOwner
      ? 'Đã thu thập 4 mẫu FaceID thành công! Hồ sơ đang chờ Chủ Hộ căn hộ xác nhận trước khi chuyển tới Ban Quản Lý.'
      : 'Thu thập 4 mẫu FaceID thành công! Hồ sơ đã được chuyển đến Ban Quản Lý để thẩm định và phê duyệt.';

    return NextResponse.json({
      success: true,
      message,
      status: finalStatus,
      profile: {
        userId,
        fullName: finalFullName,
        apartmentCode: targetApt,
        status: finalStatus,
        enrolledAt,
        confirmedByOwner: !isPendingOwner,
        faceScore: finalFaceScore,
        livenessVerified,
        descriptorModel: DESCRIPTOR_MODEL,
      },
    });
  } catch (error: unknown) {
    console.error('Lỗi đăng ký FaceID API:', error);
    return NextResponse.json(
      { success: false, message: 'Lỗi máy chủ khi xử lý đăng ký sinh trắc học 4 góc độ.' },
      { status: 500 }
    );
  }
}
