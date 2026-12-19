import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { parseVietnameseCccdQr, parseCccdText } from '@/lib/ocrParser';
import { validateCccdCard } from '@/lib/ekycValidator';
import {
  isValidCccdNumber,
  getFullNameValidationError,
  getDobValidationError,
  getIdDateValidationError,
} from '@/lib/validationUtils';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import { createWorker } from 'tesseract.js';

export const dynamic = 'force-dynamic';

const FRONT_CCCD_MARKERS =
  /căn\s*cước|can\s*cuoc|cộng\s*hòa|cong\s*hoa|socialist\s*republic|citizen\s*identity|họ\s*và\s*tên|full\s*name|ngày\s*sinh|date\s*of\s*birth|quê\s*quán|place\s*of\s*origin/i;
const BACK_CCCD_MARKERS =
  /đặc\s*điểm\s*nhận\s*dạng|dac\s*diem\s*nhan\s*dang|personal\s*identification|cục\s*cảnh\s*sát|cuc\s*canh\s*sat|giám\s*đốc|director\s*general|idvnm|ngón\s*trỏ|left\s*index|right\s*index|ngày.*tháng.*năm/i;

function cleanBase64(base64Data: string): Buffer | null {
  try {
    const raw = base64Data.replace(/^data:.*?;base64,/i, '').replace(/\s+/g, '');
    if (!raw) return null;
    return Buffer.from(raw, 'base64');
  } catch {
    return null;
  }
}

function hashImage(base64Data?: string): string | null {
  if (!base64Data) return null;
  const buf = cleanBase64(base64Data);
  if (!buf || buf.length === 0) return null;
  return createHash('sha256').update(buf).digest('hex');
}

function decodeQrFromBase64(base64Data: string): string | null {
  try {
    const buf = cleanBase64(base64Data);
    if (!buf) return null;
    const decoded = jpeg.decode(buf, { useTArray: true });
    if (!decoded || !decoded.data) return null;

    // 1. Scan tight top-right quadrant (where the CCCD QR code is located)
    const cropX = Math.floor(decoded.width * 0.5);
    const cropW = Math.max(1, decoded.width - cropX);
    const cropH = Math.max(1, Math.floor(decoded.height * 0.5));

    const cropped = new Uint8ClampedArray(cropW * cropH * 4);
    for (let y = 0; y < cropH; y++) {
      for (let x = 0; x < cropW; x++) {
        const srcIdx = ((y * decoded.width) + (cropX + x)) * 4;
        const dstIdx = ((y * cropW) + x) * 4;
        cropped[dstIdx] = decoded.data[srcIdx];
        cropped[dstIdx + 1] = decoded.data[srcIdx + 1];
        cropped[dstIdx + 2] = decoded.data[srcIdx + 2];
        cropped[dstIdx + 3] = decoded.data[srcIdx + 3];
      }
    }
    let code = jsQR(cropped, cropW, cropH, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) return code.data;

    // 2. Scan full image
    const fullClamped = new Uint8ClampedArray(decoded.data);
    code = jsQR(fullClamped, decoded.width, decoded.height, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) return code.data;

    return null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireAuth(['ADMIN', 'OWNER', 'TENANT']);
    if (!guard.ok) return guard.response;

    const allowed = await checkRateLimit(`ai:${guard.session.authUserId}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Bạn gửi quá nhiều yêu cầu AI. Vui lòng thử lại sau 1 phút.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { success: false, error: 'Payload JSON không hợp lệ.' },
        { status: 400 }
      );
    }
    const { frontImage, backImage } = body as { frontImage?: string; backImage?: string };

    if (!frontImage || typeof frontImage !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Thiếu ảnh mặt trước thẻ CCCD.' },
        { status: 400 }
      );
    }

    // 0. Kiểm định kỹ thuật hình ảnh (định dạng, dung lượng, độ phân giải, tỷ lệ thẻ chuẩn 1.58:1)
    const frontCheck = validateCccdCard(frontImage, 'FRONT');
    if (!frontCheck.valid) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_FRONT_IMAGE',
          error: frontCheck.error || 'Ảnh mặt trước thẻ CCCD không đạt chuẩn kích thước/tỷ lệ.',
        },
        { status: 400 }
      );
    }

    if (backImage && typeof backImage === 'string') {
      const backCheck = validateCccdCard(backImage, 'BACK');
      if (!backCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            code: 'INVALID_BACK_IMAGE',
            error: backCheck.error || 'Ảnh mặt sau thẻ CCCD không đạt chuẩn kích thước/tỷ lệ.',
          },
          { status: 400 }
        );
      }

      const frontHash = hashImage(frontImage);
      const backHash = hashImage(backImage);
      if (frontHash && backHash && frontHash === backHash) {
        return NextResponse.json(
          {
            success: false,
            code: 'DUPLICATE_SIDES',
            error: 'Ảnh mặt trước và mặt sau bị trùng lặp nhau. Vui lòng tải đúng 2 mặt khác nhau của thẻ CCCD.',
          },
          { status: 400 }
        );
      }
    }

    // 1. Quét mã QR bảo mật trên thẻ CCCD gắn chip (chỉ chấp nhận khi đúng cấu trúc CCCD VN)
    let qrParsedData: ReturnType<typeof parseVietnameseCccdQr> = null;
    try {
      let qrData = decodeQrFromBase64(frontImage);
      if (!qrData && backImage) {
        qrData = decodeQrFromBase64(backImage);
      }
      if (qrData) {
        const parsed = parseVietnameseCccdQr(qrData);
        if (parsed && isValidCccdNumber(parsed.idNumber) && !getFullNameValidationError(parsed.fullName)) {
          qrParsedData = parsed;
        }
      }
    } catch (qrErr) {
      console.warn('QR parse on server failed:', qrErr);
    }

    // 2. Xác thực tính thật của thẻ CCCD & nhận diện 2 mặt qua Google Gemini Vision AI
    let geminiExplicitlyRejected = false;
    try {
      const { parseCccdWithGeminiVision } = await import('@/lib/geminiClient');
      const visionResult = await parseCccdWithGeminiVision(frontImage, backImage);

      if (visionResult.frontBackSameImage) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'DUPLICATE_SIDES',
            error:
              visionResult.rejectionReason ||
              'Ảnh mặt trước và mặt sau đang chụp cùng một mặt thẻ. Vui lòng chụp đúng Mặt Trước và Mặt Sau của thẻ CCCD.',
          },
          { status: 422 }
        );
      }

      // Bẫy đổi nhầm vị trí 2 mặt (Mặt Sau úp vào ô Mặt Trước hoặc Mặt Trước úp vào ô Mặt Sau)
      if (visionResult.detectedFrontSide === 'BACK' && backImage && visionResult.detectedBackSide === 'FRONT') {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'SWAPPED_SIDES',
            error:
              'Bạn đang tải ngược vị trí 2 mặt thẻ (Mặt Sau ở ô Mặt Trước và Mặt Trước ở ô Mặt Sau). Vui lòng đổi lại đúng vị trí.',
          },
          { status: 422 }
        );
      }
      if (visionResult.detectedFrontSide === 'BACK') {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'WRONG_FRONT_SIDE',
            error:
              visionResult.frontIssue ||
              'Ô Mặt Trước đang chứa ảnh Mặt Sau thẻ CCCD. Vui lòng tải đúng Mặt Trước (mặt có ảnh chân dung & 12 số CCCD).',
          },
          { status: 422 }
        );
      }
      if (backImage && visionResult.detectedBackSide === 'FRONT') {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'WRONG_BACK_SIDE',
            error:
              visionResult.backIssue ||
              'Ô Mặt Sau đang chứa ảnh Mặt Trước thẻ CCCD. Vui lòng tải đúng Mặt Sau (mặt có chip điện tử, ngày cấp & mã MRZ).',
          },
          { status: 422 }
        );
      }

      if (!visionResult.isValidFrontCccd || (backImage && !visionResult.isValidBackCccd)) {
        geminiExplicitlyRejected = true;
        const defaultReason = !visionResult.isValidFrontCccd
          ? visionResult.frontIssue ||
            'Ảnh mặt trước tải lên không phải thẻ Căn cước công dân Việt Nam hợp lệ. Vui lòng chụp đúng mặt trước thẻ CCCD.'
          : visionResult.backIssue ||
            'Ảnh mặt sau tải lên không phải mặt sau thẻ CCCD gắn chip (thiếu chip/MRZ hoặc chụp sai mặt). Vui lòng chụp lại mặt sau thẻ CCCD.';
        return NextResponse.json(
          {
            success: false,
            code: 'NOT_A_CCCD',
            error: visionResult.rejectionReason || defaultReason,
          },
          { status: 422 }
        );
      }

      // Bẫy ghép 2 mặt của 2 thẻ CCCD khác nhau (MRZ mặt sau không khớp mặt trước)
      if (backImage && visionResult.frontBackConsistent === false) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'SIDES_MISMATCH',
            error:
              visionResult.rejectionReason ||
              'Thông tin Mặt Trước và Mặt Sau không khớp nhau (mã MRZ/ngày sinh trên Mặt Sau không trùng Mặt Trước). Vui lòng chụp đúng 2 mặt của cùng một thẻ CCCD.',
          },
          { status: 422 }
        );
      }

      // Bẫy độ rõ nét riêng cho từng mặt (kể cả khi đúng thẻ nhưng bị mờ/lóa/che chữ)
      if (!visionResult.frontReadable) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'BLURRY_FRONT',
            error:
              visionResult.frontIssue ||
              'Ảnh Mặt Trước bị mờ, lóa sáng hoặc bị che khuất nên không đọc rõ chữ. Vui lòng chụp lại Mặt Trước rõ nét đủ 4 góc thẻ.',
          },
          { status: 422 }
        );
      }
      if (backImage && !visionResult.backReadable) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'BLURRY_BACK',
            error:
              visionResult.backIssue ||
              'Ảnh Mặt Sau bị mờ, lóa sáng hoặc không nhìn rõ chip/ngày cấp/mã MRZ. Vui lòng chụp lại Mặt Sau rõ nét đủ 4 góc thẻ.',
          },
          { status: 422 }
        );
      }

      // Nếu QR đã giải mã chuẩn từ mặt trước, ưu tiên ghép số liệu QR chính xác 100% kèm ngày/nơi cấp từ Vision
      const mergedVision = qrParsedData
        ? {
            ...visionResult,
            idNumber: qrParsedData.idNumber,
            fullName: qrParsedData.fullName,
            dob: qrParsedData.dob || visionResult.dob,
            gender: qrParsedData.gender || visionResult.gender,
            pob: qrParsedData.pob || visionResult.pob,
            residence: qrParsedData.residence || visionResult.residence,
            province: qrParsedData.province || visionResult.province,
            idDate: visionResult.idDate || qrParsedData.idDate,
            idPlace: visionResult.idPlace || qrParsedData.idPlace || 'Cục Cảnh sát QLHC về TTXH',
          }
        : {
            ...visionResult,
            idPlace: visionResult.idPlace || 'Cục Cảnh sát QLHC về TTXH',
          };

      const frontFieldsOk =
        isValidCccdNumber(mergedVision.idNumber) &&
        !getFullNameValidationError(mergedVision.fullName) &&
        !getDobValidationError(mergedVision.dob);
      if (!frontFieldsOk) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'BLURRY_FRONT',
            error:
              visionResult.frontIssue ||
              'Ảnh Mặt Trước chưa đọc rõ đầy đủ Số CCCD (12 số), Họ tên và Ngày sinh. Vui lòng chụp lại Mặt Trước rõ nét hơn.',
          },
          { status: 422 }
        );
      }

      if (backImage && getIdDateValidationError(mergedVision.idDate, mergedVision.dob)) {
        geminiExplicitlyRejected = true;
        return NextResponse.json(
          {
            success: false,
            code: 'BLURRY_BACK',
            error:
              visionResult.backIssue ||
              'Ảnh Mặt Sau chưa đọc rõ Ngày cấp thẻ hợp lệ (có thể bị mờ, lóa hoặc chụp sai góc). Vui lòng chụp lại Mặt Sau rõ nét hơn.',
          },
          { status: 422 }
        );
      }

      return NextResponse.json({
        success: true,
        data: mergedVision,
        source: qrParsedData
          ? 'CCCD Security QR + Gemini Vision AI (Dual-Side Verified)'
          : 'Google Gemini Vision AI (Dual-Side Verified)',
      });
    } catch (visionErr: unknown) {
      if (geminiExplicitlyRejected) throw visionErr;
      console.warn('Gemini Vision OCR attempt failed, checking fallback:', visionErr instanceof Error ? visionErr.message : String(visionErr));
    }

    // Nếu Gemini tạm thời không phản hồi nhưng QR bảo mật trên thẻ đã đọc chuẩn xác
    if (qrParsedData) {
      return NextResponse.json({
        success: true,
        data: qrParsedData,
        source: 'CCCD Security QR Code (Hardware Verified)',
      });
    }

    // 3. Fallback: Tesseract OCR dự phòng — CHỈ chấp nhận nếu xác nhận đúng dấu hiệu thẻ CCCD + 12 số hợp lệ
    try {
      let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
      const workerOpts = { cachePath: '/tmp' };
      try {
        try {
          worker = await createWorker(['vie', 'eng'], 1, workerOpts);
        } catch {
          worker = await createWorker('eng', 1, workerOpts);
        }

        let frontRawText = '';
        let parsedFront: ReturnType<typeof parseCccdText> = {};
        let frontConfidence = 0;
        const frontBuf = cleanBase64(frontImage);
        if (frontBuf) {
          const frontRet = await worker.recognize(frontBuf);
          frontRawText = frontRet.data.text || '';
          parsedFront = parseCccdText(frontRawText, false);
          frontConfidence = frontRet.data.confidence || 0;
        }

        let backRawText = '';
        let parsedBack: ReturnType<typeof parseCccdText> = {};
        let backConfidence = frontConfidence;
        if (backImage) {
          const backBuf = cleanBase64(backImage);
          if (backBuf) {
            const backRet = await worker.recognize(backBuf);
            backRawText = backRet.data.text || '';
            parsedBack = parseCccdText(backRawText, true);
            backConfidence = backRet.data.confidence || 0;
          }
        }

        const hasFrontMarkers = FRONT_CCCD_MARKERS.test(frontRawText);
        const frontLooksLikeBack = BACK_CCCD_MARKERS.test(frontRawText) && !hasFrontMarkers;
        const hasBackMarkers = backImage ? BACK_CCCD_MARKERS.test(backRawText) : true;
        const backLooksLikeFront = backImage ? FRONT_CCCD_MARKERS.test(backRawText) && !hasBackMarkers : false;

        if (frontLooksLikeBack && backLooksLikeFront) {
          return NextResponse.json(
            {
              success: false,
              code: 'SWAPPED_SIDES',
              error: 'Bạn đang tải ngược vị trí Mặt Trước và Mặt Sau thẻ CCCD. Vui lòng đổi lại đúng vị trí 2 mặt.',
            },
            { status: 422 }
          );
        }
        if (frontLooksLikeBack) {
          return NextResponse.json(
            {
              success: false,
              code: 'WRONG_FRONT_SIDE',
              error: 'Ô Mặt Trước đang chứa ảnh Mặt Sau thẻ CCCD. Vui lòng tải đúng Mặt Trước.',
            },
            { status: 422 }
          );
        }
        if (backLooksLikeFront) {
          return NextResponse.json(
            {
              success: false,
              code: 'WRONG_BACK_SIDE',
              error: 'Ô Mặt Sau đang chứa ảnh Mặt Trước thẻ CCCD. Vui lòng tải đúng Mặt Sau.',
            },
            { status: 422 }
          );
        }

        const merged = {
          idNumber: (parsedFront.idNumber || '').replace(/\D/g, '').slice(0, 12),
          fullName: (parsedFront.fullName || '').toUpperCase().trim(),
          dob: parsedFront.dob || '',
          gender: (parsedFront.gender || '1') as '1' | '0',
          pob: parsedFront.pob || '',
          residence: parsedFront.residence || parsedFront.pob || '',
          province: parsedFront.province || 'TP. Hồ Chí Minh',
          idDate: parsedBack.idDate || '',
          idPlace: parsedBack.idPlace || 'Cục Cảnh sát QLHC về TTXH',
          confidence: Math.round((frontConfidence + backConfidence) / 2),
        };

        const backReady = !backImage || (hasBackMarkers && !getIdDateValidationError(merged.idDate, merged.dob));
        if (
          hasFrontMarkers &&
          isValidCccdNumber(merged.idNumber) &&
          !getFullNameValidationError(merged.fullName) &&
          !getDobValidationError(merged.dob) &&
          backReady
        ) {
          return NextResponse.json({
            success: true,
            data: merged,
            source: 'Skyline OCR Dual-Side Engine (Card Verified)',
          });
        }
      } finally {
        if (worker) {
          await worker.terminate().catch(() => {});
        }
      }
    } catch (ocrErr: unknown) {
      console.warn('Server Tesseract OCR error:', ocrErr instanceof Error ? ocrErr.message : String(ocrErr));
    }

    // TỪ CHỐI NGHIÊM NGẶT: Không bao giờ trả success=true khi không xác minh được thẻ CCCD hợp lệ
    return NextResponse.json(
      {
        success: false,
        code: 'NOT_A_CCCD',
        error:
          'Không nhận diện được thẻ Căn cước công dân Việt Nam hợp lệ từ ảnh tải lên. Vui lòng chụp rõ nét đúng Mặt Trước và Mặt Sau thẻ CCCD (không tải ảnh phong cảnh, ảnh chụp màn hình hoặc giấy tờ khác).',
      },
      { status: 422 }
    );
  } catch (error: unknown) {
    console.error('Error in /api/ai/ocr-cccd:', error);
    return NextResponse.json(
      {
        success: false,
        code: 'OCR_SERVER_ERROR',
        error: 'Hệ thống kiểm định thẻ CCCD đang bận. Vui lòng thử quét lại sau ít phút.',
      },
      { status: 500 }
    );
  }
}
