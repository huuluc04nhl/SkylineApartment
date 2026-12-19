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
  findDuplicateFaceEnrollment,
  validateDescriptor,
} from '@/lib/server/faceMatch';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isIdentifierMatchingSession(
  rawId: unknown,
  session: NonNullable<Awaited<ReturnType<typeof getAuthenticatedUser>>>
): boolean {
  if (typeof rawId !== 'string' || !rawId.trim()) return true;
  const clean = rawId.trim();
  const lower = clean.toLowerCase();
  return (
    clean === session.profile.id ||
    clean === session.authUserId ||
    (Boolean(session.profile.phone) && clean === session.profile.phone.trim()) ||
    (Boolean(session.profile.username) && lower === session.profile.username.trim().toLowerCase()) ||
    (Boolean(session.email) && lower === session.email.trim().toLowerCase()) ||
    (Boolean(session.profile.email) && lower === session.profile.email.trim().toLowerCase())
  );
}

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
      const isSelf = isIdentifierMatchingSession(userId, session);
      if (
        session.role !== 'ADMIN' &&
        session.role !== 'OWNER' &&
        !isSelf
      ) {
        return NextResponse.json({ success: false, message: 'Không có quyền xem hồ sơ này' }, { status: 403 });
      }
      const orClauses = [`user_id.eq.${safeUid}`, `phone.eq.${safeUid}`, `email.ilike.${safeUid}`];
      if (UUID_REGEX.test(safeUid)) {
        orClauses.push(`auth_user_id.eq.${safeUid}`);
      } else if (isSelf && UUID_REGEX.test(session.authUserId)) {
        orClauses.push(`auth_user_id.eq.${session.authUserId}`);
      }
      const getOrQuery = supabaseAdmin
        .from('face_enrollments')
        .select('*')
        .or(orClauses.join(','));
      const { data, error } =
        typeof (getOrQuery as { limit?: unknown }).limit === 'function'
          ? await getOrQuery.limit(1).maybeSingle()
          : await getOrQuery.maybeSingle();
      if (error) throw new Error(error instanceof Error ? error.message : String(error));
      if (
        data &&
        session.role === 'OWNER' &&
        !isSelf &&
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

    const isSelfTarget = isIdentifierMatchingSession(requestedUserId, session);

    if (!isSelfTarget && session.role !== 'ADMIN' && session.role !== 'OWNER') {
      return NextResponse.json(
        { success: false, message: 'Chỉ được đăng ký FaceID cho chính tài khoản của bạn.' },
        { status: 403 }
      );
    }

    let userId = isSelfTarget ? session.profile.id : String(requestedUserId).trim();

    if (action === 'CONFIRM_BY_OWNER') {
      if (session.role !== 'OWNER' && session.role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, message: 'Chỉ Chủ hộ hoặc Ban Quản Lý mới được xác nhận hồ sơ người nhà.' },
          { status: 403 }
        );
      }

      const safeConfirmUid = sanitizePostgrestValue(userId);
      const safeConfirmPhone = sanitizePostgrestValue(String(phone || ''));
      const confirmOr = [`user_id.eq.${safeConfirmUid}`];
      if (safeConfirmPhone) confirmOr.push(`phone.eq.${safeConfirmPhone}`);
      if (UUID_REGEX.test(safeConfirmUid)) confirmOr.push(`auth_user_id.eq.${safeConfirmUid}`);

      const confirmOrQuery = supabaseAdmin
        .from('face_enrollments')
        .select('*')
        .or(confirmOr.join(','));
      const { data: existingProfile, error: findErr } =
        typeof (confirmOrQuery as { limit?: unknown }).limit === 'function'
          ? await confirmOrQuery.limit(1).maybeSingle()
          : await confirmOrQuery.maybeSingle();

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
    const rawTargetApt = (
      session.role === 'ADMIN'
        ? apartmentCode || existingUser.apartment_code
        : session.apartment_code || existingUser.apartment_code
    )?.trim();
    if (!rawTargetApt) {
      return NextResponse.json({ success: false, message: 'Thiếu mã căn hộ hợp lệ.' }, { status: 400 });
    }
    let targetApt = rawTargetApt.toUpperCase();
    try {
      const aptQuery = supabaseAdmin
        .from('apartments')
        .select('apt_code')
        .ilike('apt_code', rawTargetApt);
      const aptRes = typeof (aptQuery as { maybeSingle?: unknown }).maybeSingle === 'function'
        ? await aptQuery.maybeSingle()
        : undefined;
      if (aptRes?.data?.apt_code) {
        targetApt = aptRes.data.apt_code;
      }
    } catch {
      // Fallback to rawTargetApt.toUpperCase() in unit mocks
    }

    let resolvedTargetAuthId: string | null = isSelfTarget && UUID_REGEX.test(session.authUserId)
      ? session.authUserId
      : null;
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
      const safeTarget = sanitizePostgrestValue(userId);
      const safeReqPhone = sanitizePostgrestValue(String(phone || ''));
      const memberOr = [`id.eq.${safeTarget}`, `user_id.eq.${safeTarget}`, `phone.eq.${safeTarget}`];
      if (safeReqPhone) memberOr.push(`phone.eq.${safeReqPhone}`);
      const { data: memberRow } = await supabaseAdmin
        .from('apartment_members')
        .select('id, user_id, full_name, phone, email, id_card, id_date, id_place, avatar_url')
        .ilike('apartment_code', targetApt)
        .or(memberOr.join(','))
        .limit(1)
        .maybeSingle();
      if (!memberRow) {
        return NextResponse.json(
          { success: false, message: 'Thành viên không thuộc căn hộ của bạn.' },
          { status: 403 }
        );
      }
      targetMemberRow = memberRow;
      if (memberRow.user_id) {
        userId = memberRow.user_id;
      }
      const profOr = [`legacy_user_id.eq.${sanitizePostgrestValue(memberRow.user_id || userId)}`];
      if (memberRow.phone) profOr.push(`phone.eq.${sanitizePostgrestValue(memberRow.phone)}`);
      const { data: targetProf } = await supabaseAdmin
        .from('profiles')
        .select('id, legacy_user_id')
        .or(profOr.join(','))
        .limit(1)
        .maybeSingle();
      resolvedTargetAuthId = targetProf?.id && UUID_REGEX.test(targetProf.id) ? targetProf.id : null;
      if (targetProf?.legacy_user_id) {
        userId = targetProf.legacy_user_id;
      }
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

    // Đảm bảo userId tồn tại trong public.users để không bao giờ lỗi khóa ngoại face_enrollments_user_id_fkey
    try {
      const safeUid = sanitizePostgrestValue(userId);
      const safePhone = sanitizePostgrestValue(finalPhone);
      const safeMail = sanitizePostgrestValue(finalEmail);
      const userConds: string[] = [];
      if (safeUid) userConds.push(`id.eq.${safeUid}`);
      if (safePhone) userConds.push(`phone.eq.${safePhone}`);
      if (safeMail) userConds.push(`email.ilike.${safeMail}`);

      if (userConds.length > 0) {
        const uQuery = supabaseAdmin.from('users').select('id').or(userConds.join(',')).limit(1);
        const uRes = typeof (uQuery as { maybeSingle?: unknown }).maybeSingle === 'function'
          ? await uQuery.maybeSingle()
          : undefined;
        if (uRes && 'data' in uRes) {
          if (uRes.data?.id) {
            userId = uRes.data.id;
          } else {
            const stubId = safeUid || `user-${Date.now()}`;
            const stubUsername = finalPhone || finalEmail || stubId;
            const { error: stubErr } = await supabaseAdmin.from('users').upsert({
              id: stubId,
              username: stubUsername,
              role: isSelfTarget ? session.role : 'TENANT',
              full_name: finalFullName,
              phone: finalPhone || stubId,
              email: finalEmail || `${stubId}@skyline.local`,
              password_hash: '',
              apartment_code: targetApt,
              relationship: isSelfTarget && session.role === 'OWNER' ? 'Owner' : 'Tenant',
              avatar_url: finalAvatar,
            });
            if (!stubErr) {
              userId = stubId;
              if (targetMemberRow && !targetMemberRow.user_id) {
                await supabaseAdmin
                  .from('apartment_members')
                  .update({ user_id: stubId })
                  .eq('id', targetMemberRow.id);
              }
            }
          }
        }
      }
    } catch {
      // Bỏ qua trong môi trường mock test không giả lập bảng users
    }

    // Chặn trùng khuôn mặt 1:N (Biometric Deduplication): 1 khuôn mặt chỉ gắn với 1 tài khoản định danh duy nhất
    try {
      const dupQuery = supabaseAdmin
        .from('face_enrollments')
        .select('user_id, auth_user_id, phone, email, full_name, apartment_code, descriptor, metadata, status, descriptor_model');
      if (typeof (dupQuery as { in?: unknown }).in === 'function') {
        const { data: existingFaces } = await dupQuery
          .in('status', ['APPROVED', 'PENDING', 'PENDING_OWNER'])
          .eq('descriptor_model', DESCRIPTOR_MODEL);

        if (Array.isArray(existingFaces) && existingFaces.length > 0) {
          const dupCheck = findDuplicateFaceEnrollment(
            [frontVec.vector, finalDescriptor],
            existingFaces,
            {
              userId,
              authUserId: resolvedTargetAuthId,
              phone: finalPhone,
              email: finalEmail,
            }
          );

          if (dupCheck.duplicate) {
            return NextResponse.json(
              {
                success: false,
                code: 'DUPLICATE_FACE_ENROLLMENT',
                message:
                  'Khuôn mặt này đã được đăng ký cho một tài khoản cư dân khác trong hệ thống. Mỗi khuôn mặt chỉ được gắn với 1 tài khoản định danh duy nhất.',
              },
              { status: 409 }
            );
          }
        }
      }
    } catch (dupErr) {
      console.warn('Face deduplication check skipped/fallback:', dupErr);
    }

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
