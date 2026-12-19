import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import {
  listEkycSubmissionsDb,
  getEkycForUserDb,
  submitEkycRequestDb,
  approveEkycRequestDb,
  rejectEkycRequestDb,
  revokeEkycRequestDb,
  confirmEkycByOwnerDb,
  updateEnrolledFaceStatusDb,
  EkycRpcError,
} from '@/lib/server/ekycDb';
import { updateUserProfileDb, updateApartmentMemberDb } from '@/lib/server/userDb';
import { checkDuplicateCccdDb } from '@/lib/server/cccdGuard';
import { verifyFaceWithCccd, validateCccdCard } from '@/lib/ekycValidator';
import { verifyFaceLivenessAndCccdWithGemini } from '@/lib/geminiClient';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { DESCRIPTOR_MODEL } from '@/lib/server/faceMatch';
import {
  cleanCccdNumber,
  getCccdValidationError,
  getDobValidationError,
  getIdDateValidationError,
  getPlaceTextValidationError,
} from '@/lib/validationUtils';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ekyc
 * Returns e-KYC requests for BQL or own user
 */
export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId');

    if (guard.session.role !== 'ADMIN') {
      const ownEkyc =
        (await getEkycForUserDb(guard.session.profile.id)) ||
        (guard.session.profile.phone ? await getEkycForUserDb(guard.session.profile.phone) : null) ||
        (guard.session.email ? await getEkycForUserDb(guard.session.email) : null);
      return NextResponse.json({
        success: true,
        ekyc: ownEkyc || null,
      });
    }

    if (userId) {
      const userEkyc = await getEkycForUserDb(userId);
      return NextResponse.json({
        success: true,
        ekyc: userEkyc || null,
      });
    }

    const allRequests = await listEkycSubmissionsDb();
    return NextResponse.json({
      success: true,
      requests: allRequests,
    });
  } catch (err: unknown) {
    console.error('[GET /api/ekyc] Error:', err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { success: false, message: 'Không thể tải danh sách hồ sơ e-KYC.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/ekyc
 * Submits e-KYC or handles BQL approve/reject/confirm
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action } = body;

    let sessionRole: string | undefined;
    let sessionApt: string | null = null;
    let sessionProfileId = '';
    let sessionRegisteredCccd = '';

    if (action === 'APPROVE' || action === 'REJECT' || action === 'REVOKE') {
      const adminGuard = await requireAuth(['ADMIN']);
      if (!adminGuard.ok) return adminGuard.response;
      sessionRole = adminGuard.session.role;
      sessionApt = adminGuard.session.apartment_code;
      sessionProfileId = adminGuard.session.profile.id;
      sessionRegisteredCccd = cleanCccdNumber(adminGuard.session.profile.id_card_no || '');
    } else if (action === 'CONFIRM_BY_OWNER') {
      const ownerGuard = await requireAuth(['ADMIN', 'OWNER']);
      if (!ownerGuard.ok) return ownerGuard.response;
      sessionRole = ownerGuard.session.role;
      sessionApt = ownerGuard.session.apartment_code;
      sessionProfileId = ownerGuard.session.profile.id;
      sessionRegisteredCccd = cleanCccdNumber(ownerGuard.session.profile.id_card_no || '');
    } else {
      const userGuard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
      if (!userGuard.ok) return userGuard.response;
      sessionRole = userGuard.session.role;
      sessionApt = userGuard.session.apartment_code;
      sessionProfileId = userGuard.session.profile.id;
      sessionRegisteredCccd = cleanCccdNumber(userGuard.session.profile.id_card_no || '');
    }

    // 1. Resident Submits e-KYC
    if (action === 'SUBMIT') {
      const {
        userId,
        fullName,
        roleLabel,
        apartmentCode,
        phone,
        email,
        idCardNo,
        idDate,
        idPlace,
        dob,
        pob,
        avatarUrl,
        idCardFrontUrl,
        idCardBackUrl,
        faceSamples,
        isFamilyMemberSelfEnroll,
        submittedByRole
      } = body;

      const resolvedApt = (
        sessionRole === 'ADMIN'
          ? apartmentCode
          : sessionApt
      )?.trim();

      if (!resolvedApt) {
        return NextResponse.json(
          { success: false, message: 'Vui lòng cung cấp mã căn hộ hợp lệ khi gửi hồ sơ e-KYC.' },
          { status: 400 }
        );
      }

      const cleanIdCardNo = cleanCccdNumber(idCardNo || '');
      const cccdErr = getCccdValidationError(cleanIdCardNo);
      if (cccdErr) {
        return NextResponse.json({ success: false, message: cccdErr }, { status: 400 });
      }
      const dupCheck = await checkDuplicateCccdDb(cleanIdCardNo, [
        userId,
        sessionProfileId,
        email,
        phone,
      ]);
      if (dupCheck.conflict) {
        return NextResponse.json(
          { success: false, code: 'DUPLICATE_CCCD', message: dupCheck.message },
          { status: 409 }
        );
      }
      if (dob && String(dob).trim()) {
        const dobErr = getDobValidationError(String(dob), false, { required: false });
        if (dobErr) {
          return NextResponse.json({ success: false, message: dobErr }, { status: 400 });
        }
      }
      if (idDate && String(idDate).trim()) {
        const idDateErr = getIdDateValidationError(String(idDate), dob ? String(dob) : undefined, false, { required: false });
        if (idDateErr) {
          return NextResponse.json({ success: false, message: idDateErr }, { status: 400 });
        }
      }
      if (idPlace && String(idPlace).trim()) {
        const placeErr = getPlaceTextValidationError(String(idPlace), 'nơi cấp CCCD', 'ID issue place', false, { required: false });
        if (placeErr) {
          return NextResponse.json({ success: false, message: placeErr }, { status: 400 });
        }
      }
      if (pob && String(pob).trim()) {
        const pobErr = getPlaceTextValidationError(String(pob), 'quê quán', 'hometown', false, { required: false });
        if (pobErr) {
          return NextResponse.json({ success: false, message: pobErr }, { status: 400 });
        }
      }
      if (typeof idCardFrontUrl === 'string' && idCardFrontUrl.startsWith('data:image/')) {
        const frontCard = validateCccdCard(idCardFrontUrl, 'FRONT');
        if (!frontCard.valid) {
          return NextResponse.json(
            { success: false, message: frontCard.error || 'Ảnh mặt trước thẻ CCCD không hợp lệ.' },
            { status: 400 }
          );
        }
      }
      if (typeof idCardBackUrl === 'string' && idCardBackUrl.startsWith('data:image/')) {
        const backCard = validateCccdCard(idCardBackUrl, 'BACK');
        if (!backCard.valid) {
          return NextResponse.json(
            { success: false, message: backCard.error || 'Ảnh mặt sau thẻ CCCD không hợp lệ.' },
            { status: 400 }
          );
        }
      }
      if (
        typeof idCardFrontUrl === 'string' &&
        typeof idCardBackUrl === 'string' &&
        idCardFrontUrl.trim() &&
        idCardFrontUrl.trim() === idCardBackUrl.trim()
      ) {
        return NextResponse.json(
          { success: false, message: 'Ảnh mặt trước và mặt sau CCCD không được trùng lặp.' },
          { status: 400 }
        );
      }

      // Không dùng isSimulation và faceScore do client gửi: tự tính điểm phía server
      const faceSource = faceSamples?.front || avatarUrl || '';
      const serverBio = verifyFaceWithCccd(faceSource, idCardFrontUrl || '');
      let verifiedServerScore = !serverBio.isSimulation ? serverBio.similarity : 0;

      const isPendingOwner =
        sessionRole === 'TENANT' ||
        Boolean(isFamilyMemberSelfEnroll && sessionRole !== 'OWNER' && sessionRole !== 'ADMIN');
      const targetStatus = isPendingOwner ? 'PENDING_OWNER' : 'PENDING';
      const effectiveUserId =
        sessionRole === 'TENANT'
          ? sessionProfileId || phone
          : userId || sessionProfileId || phone;

      // =========================================================================
      // PHÂN LUỒNG TỰ DUYỆT e-KYC 3 TẦNG (AI ANTI-SPOOFING + ĐỐI CHIẾU CCCD)
      // - Tầng 3 (TENANT): Luôn chờ Chủ hộ xác nhận trước (PENDING_OWNER).
      // - Tầng 1 (OWNER đủ 4 điều kiện cứng): AI tự duyệt APPROVED + ghi ai_action_logs.
      // - Tầng 2 (Rủi ro/đổi CCCD mới/điểm trung bình): Chuyển BQL duyệt tay (PENDING).
      // - Chặn cứng (spoofRisk = HIGH): Từ chối 422 ngay lập tức.
      // =========================================================================
      let aiVerification: Awaited<ReturnType<typeof verifyFaceLivenessAndCccdWithGemini>> | null = null;
      const hasLiveFaceSample = typeof faceSamples?.front === 'string' && faceSamples.front.startsWith('data:image/');
      const hasBothCardSides =
        typeof idCardFrontUrl === 'string' &&
        idCardFrontUrl.trim().length > 0 &&
        typeof idCardBackUrl === 'string' &&
        idCardBackUrl.trim().length > 0;

      if (hasLiveFaceSample && typeof idCardFrontUrl === 'string' && idCardFrontUrl.startsWith('data:image/')) {
        try {
          aiVerification = await verifyFaceLivenessAndCccdWithGemini(
            faceSamples.front,
            idCardFrontUrl,
            typeof faceSamples?.left === 'string' && faceSamples.left.startsWith('data:image/')
              ? faceSamples.left
              : undefined
          );
          if (aiVerification.available && aiVerification.spoofRisk === 'HIGH') {
            try {
              await supabaseAdmin.from('ai_action_logs').insert({
                feature: 'ekyc_anti_spoofing',
                entity_type: 'ekyc',
                entity_id: effectiveUserId,
                input_summary: `Chặn hồ sơ nghi giả mạo FaceID (${resolvedApt} · ${fullName || effectiveUserId})`,
                output: {
                  blocked: true,
                  spoofRisk: aiVerification.spoofRisk,
                  spoofReason: aiVerification.spoofReason,
                  summary: aiVerification.summary,
                },
                confidence: 0.95,
                applied: true,
                fallback: false,
              });
            } catch {
              // non-fatal audit logging
            }
            return NextResponse.json(
              {
                success: false,
                code: 'SPOOF_DETECTED',
                message:
                  aiVerification.spoofReason ||
                  'AI chống giả mạo phát hiện ảnh khuôn mặt không phải người thật (nghi chụp qua màn hình điện thoại, ảnh in hoặc mặt nạ). Vui lòng chụp trực tiếp bằng camera.',
              },
              { status: 422 }
            );
          }
          if (aiVerification.available && aiVerification.matchConfidence > 0) {
            verifiedServerScore = aiVerification.matchConfidence;
          }
        } catch (aiErr) {
          console.warn('Gemini e-KYC anti-spoofing check fallback to BQL:', aiErr);
        }
      }

      const newRequest = await submitEkycRequestDb({
        userId: effectiveUserId,
        fullName,
        roleLabel,
        apartmentCode: resolvedApt,
        phone,
        email,
        idCardNo: cleanIdCardNo,
        idDate,
        idPlace,
        dob,
        pob,
        avatarUrl,
        idCardFrontUrl: idCardFrontUrl || '',
        idCardBackUrl: idCardBackUrl || '',
        faceSamples,
        faceScore: verifiedServerScore,
        status: targetStatus,
        isSimulation: false,
        algorithm: aiVerification?.available
          ? 'GEMINI_VISION_LIVENESS_AND_RESNET128'
          : serverBio.isSimulation
            ? 'MANUAL_BQL_VERIFICATION'
            : 'PERCEPTUAL_COSINE_SIMILARITY',
        allowApartmentOverride: sessionRole === 'ADMIN',
      });

      // Kiểm tra 4 điều kiện cứng để AI tự động phê duyệt Tầng 1 cho Chủ hộ (OWNER)
      let autoApproved = false;
      let finalEkyc = newRequest;
      let escalationReason = isPendingOwner
        ? 'Thành viên căn hộ cần Chủ hộ xác nhận quyền cư trú trước.'
        : 'Chuyển Ban Quản Lý thẩm định thủ công.';

      if (!isPendingOwner && sessionRole === 'OWNER' && aiVerification?.available) {
        const cccdMatchesRegistered =
          Boolean(sessionRegisteredCccd) && sessionRegisteredCccd === cleanIdCardNo;

        let hasValidNeuralEnrollment = false;
        try {
          const { data: faceRow } = await supabaseAdmin
            .from('face_enrollments')
            .select('descriptor_model, metadata')
            .eq('user_id', effectiveUserId)
            .maybeSingle();
          const meta = (faceRow?.metadata ?? null) as { livenessVerified?: boolean } | null;
          hasValidNeuralEnrollment =
            faceRow?.descriptor_model === DESCRIPTOR_MODEL &&
            (meta?.livenessVerified === true || Boolean(faceSamples?.left && faceSamples?.right));
        } catch {
          hasValidNeuralEnrollment = false;
        }

        if (!cccdMatchesRegistered) {
          escalationReason = 'Số CCCD thay đổi so với hợp đồng đăng ký ban đầu — chuyển BQL duyệt tay.';
        } else if (!hasBothCardSides) {
          escalationReason = 'Chưa đủ 2 mặt ảnh CCCD — chuyển BQL duyệt tay.';
        } else if (!hasValidNeuralEnrollment) {
          escalationReason = 'Chưa có mẫu FaceID 4 góc chuẩn ResNet-128 — chuyển BQL duyệt tay.';
        } else if (!aiVerification.isLivePerson || aiVerification.spoofRisk !== 'LOW') {
          escalationReason = `AI chống giả mạo chưa đạt mức an toàn tuyệt đối (${aiVerification.spoofRisk}) — chuyển BQL kiểm tra.`;
        } else if (!aiVerification.matchesCccdPortrait || aiVerification.matchConfidence < 85) {
          escalationReason = `Độ khớp khuôn mặt với chân dung CCCD đạt ${aiVerification.matchConfidence}% (< 85%) — chuyển BQL đối chiếu.`;
        } else {
          // Đủ 4 tiêu chí cứng -> AI tự duyệt ngay & kích hoạt FaceID atomically
          try {
            const approved = await approveEkycRequestDb(newRequest.id, 'Skyline AI e-KYC Engine');
            if (approved) {
              autoApproved = true;
              finalEkyc = approved;
              await updateApartmentMemberDb(resolvedApt, effectiveUserId, {
                faceStatus: 'Đã Kích Hoạt FaceID',
                avatarUrl: avatarUrl,
                idCard: cleanIdCardNo,
              });
            }
          } catch (autoErr) {
            console.warn('AI auto-approval fallback to PENDING:', autoErr);
          }
        }

        try {
          await supabaseAdmin.from('ai_action_logs').insert({
            feature: 'ekyc_auto_approval',
            entity_type: 'ekyc',
            entity_id: finalEkyc.id,
            input_summary: `${resolvedApt} · ${fullName || effectiveUserId} · Khớp CCCD ${aiVerification.matchConfidence}% · SpoofRisk ${aiVerification.spoofRisk}`,
            output: {
              autoApproved,
              spoofRisk: aiVerification.spoofRisk,
              isLivePerson: aiVerification.isLivePerson,
              matchesCccdPortrait: aiVerification.matchesCccdPortrait,
              matchConfidence: aiVerification.matchConfidence,
              reason: autoApproved ? aiVerification.summary : escalationReason,
            },
            confidence: Math.min(1, Math.max(0, aiVerification.matchConfidence / 100)),
            applied: autoApproved,
            fallback: false,
          });
        } catch {
          // non-fatal audit logging
        }
      }

      if (!autoApproved) {
        // Synchronize apartment member face status for manual review flow
        try {
          await updateApartmentMemberDb(resolvedApt, effectiveUserId, {
            faceStatus: isPendingOwner ? 'Chờ Chủ Hộ Xác Nhận' : 'Đang Chờ BQL Phê Duyệt',
            avatarUrl: avatarUrl,
            idCard: cleanIdCardNo,
          });
          await updateEnrolledFaceStatusDb(effectiveUserId, targetStatus, resolvedApt);
        } catch (memErr) {
          console.warn('Sync member face status on submit error:', memErr);
        }
      }

      return NextResponse.json({
        success: true,
        autoApproved,
        aiVerification,
        message: autoApproved
          ? `✨ Skyline AI đã thẩm định đạt chuẩn (người thật · khớp chân dung CCCD ${aiVerification?.matchConfidence ?? verifiedServerScore}%) và tự động kích hoạt FaceID ngay lập tức! Ban Quản Lý vẫn có quyền hậu kiểm.`
          : isPendingOwner
            ? 'Hồ sơ định danh e-KYC đã được gửi tới Chủ Hộ để xác nhận trước khi chuyển Ban Quản Lý.'
            : `Hồ sơ định danh e-KYC đã được gửi đến Ban Quản Lý thẩm duyệt (${escalationReason}).`,
        ekyc: finalEkyc,
      });
    }

    // 1b. Owner Confirms Family Member e-KYC (chỉ xác nhận cho thành viên cùng apartment_code từ phiên)
    if (action === 'CONFIRM_BY_OWNER') {
      const { userId, phone } = body;
      const targetId = userId || phone;
      const actorApt = sessionRole === 'ADMIN' ? null : (sessionApt || '__NONE__');
      const confirmed = await confirmEkycByOwnerDb(targetId, actorApt);

      if (confirmed) {
        try {
          await updateApartmentMemberDb(confirmed.apartmentCode, confirmed.userId, {
            faceStatus: 'Đang Chờ BQL Phê Duyệt',
          });
        } catch (e) {
          console.warn('Sync confirm by owner error:', e);
        }
      }

      return NextResponse.json({
        success: true,
        message: 'Chủ Hộ đã xác nhận hồ sơ của thành viên và gửi tới Ban Quản Lý thành công.',
        ekyc: confirmed,
      });
    }

    // 2. BQL Approves e-KYC (cập nhật đồng thời ekyc_submissions + face_enrollments trong 1 RPC transaction)
    if (action === 'APPROVE') {
      const { id, approverName } = body;
      if (typeof id !== 'string' || !id.trim()) {
        return NextResponse.json({ success: false, message: 'Thiếu mã hồ sơ e-KYC cần phê duyệt.' }, { status: 400 });
      }
      const approved = await approveEkycRequestDb(id.trim(), approverName || 'Ban Quản Lý Skyline');
      if (!approved) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy hồ sơ e-KYC' }, { status: 404 });
      }

      try {
        await updateUserProfileDb(approved.userId, {
          fullname: approved.fullName,
          full_name: approved.fullName,
          id_number: approved.idCardNo,
          id_card_no: approved.idCardNo,
          id_date: approved.idDate,
          id_place: approved.idPlace,
          dob: approved.dob,
          pob: approved.pob,
        });
        if (approved.apartmentCode) {
          await updateApartmentMemberDb(approved.apartmentCode, approved.userId, {
            faceStatus: 'Đã Kích Hoạt FaceID',
            idCard: approved.idCardNo,
          });
        }
      } catch (err) {
        console.warn('Sync userStore on ekyc approve error:', err);
      }

      return NextResponse.json({
        success: true,
        message: `Đã phê duyệt hồ sơ e-KYC của cư dân ${approved.fullName} & Cấp quyền FaceID thành công.`,
        ekyc: approved,
      });
    }

    // 3. BQL Rejects e-KYC
    if (action === 'REJECT') {
      const { id, reason, approverName } = body;
      if (typeof id !== 'string' || !id.trim()) {
        return NextResponse.json({ success: false, message: 'Thiếu mã hồ sơ e-KYC cần từ chối.' }, { status: 400 });
      }
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (!cleanReason || cleanReason.length < 5) {
        return NextResponse.json(
          { success: false, message: 'Vui lòng nhập lý do từ chối rõ ràng (tối thiểu 5 ký tự) để cư dân biết cách bổ sung.' },
          { status: 400 }
        );
      }
      const rejected = await rejectEkycRequestDb(id.trim(), cleanReason, approverName);
      if (!rejected) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy hồ sơ e-KYC' }, { status: 404 });
      }

      try {
        if (rejected.apartmentCode) {
          await updateApartmentMemberDb(rejected.apartmentCode, rejected.userId, {
            faceStatus: 'BQL Yêu Cầu Chụp Lại',
          });
        }
      } catch (memErr) {
        console.warn('Sync member face status on reject error:', memErr);
      }

      return NextResponse.json({
        success: true,
        message: `Đã từ chối hồ sơ e-KYC của cư dân ${rejected.fullName}.`,
        ekyc: rejected,
      });
    }

    // 4. BQL Revokes e-KYC (Tạm khóa / Thu hồi quyền sau khi đã duyệt - Chỉ ADMIN)
    if (action === 'REVOKE') {
      const { id, reason, approverName } = body;
      if (typeof id !== 'string' || !id.trim()) {
        return NextResponse.json({ success: false, message: 'Thiếu mã hồ sơ e-KYC cần thu hồi.' }, { status: 400 });
      }
      const revoked = await revokeEkycRequestDb(
        id.trim(),
        reason || 'Ban Quản Lý đã tạm khóa / thu hồi quyền ra vào FaceID theo quy định vận hành.',
        approverName || 'Ban Quản Lý Skyline'
      );
      if (!revoked) {
        return NextResponse.json({ success: false, message: 'Không tìm thấy hồ sơ e-KYC' }, { status: 404 });
      }

      try {
        if (revoked.apartmentCode) {
          await updateApartmentMemberDb(revoked.apartmentCode, revoked.userId, {
            faceStatus: 'BQL Tạm Khóa / Thu Hồi Quyền',
          });
        }
      } catch (memErr) {
        console.warn('Sync member face status on revoke error:', memErr);
      }

      return NextResponse.json({
        success: true,
        message: `Đã thu hồi quyền ra vào FaceID của cư dân ${revoked.fullName}.`,
        ekyc: revoked,
      });
    }

    return NextResponse.json({ success: false, message: 'Action không hợp lệ' }, { status: 400 });
  } catch (error: unknown) {
    if (error instanceof EkycRpcError) {
      return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: error.status });
    }
    return NextResponse.json({ success: false, message: (error instanceof Error ? error.message : String(error)) }, { status: 500 });
  }
}
