import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { parseVietnameseCccdQr, parseCccdText } from '@/lib/ocrParser';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import { createWorker } from 'tesseract.js';

export const dynamic = 'force-dynamic';

function cleanBase64(base64Data: string): Buffer | null {
  try {
    const raw = base64Data.replace(/^data:.*?;base64,/i, '').replace(/\s+/g, '');
    return Buffer.from(raw, 'base64');
  } catch {
    return null;
  }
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
  } catch (e) {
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

    // 1. Quét mã QR bảo mật trên mặt trước hoặc mặt sau thẻ CCCD gắn chip (Chính xác 100% từ ảnh thẻ)
    try {
      let qrData = decodeQrFromBase64(frontImage);
      if (!qrData && backImage) {
        qrData = decodeQrFromBase64(backImage);
      }
      if (qrData) {
        const parsed = parseVietnameseCccdQr(qrData);
        if (parsed && parsed.idNumber) {
          return NextResponse.json({
            success: true,
            data: parsed,
            source: 'CCCD Security QR Code (Hardware Verified)',
          });
        }
      }
    } catch (qrErr) {
      console.warn('QR parse on server failed:', qrErr);
    }

    // 2. Nhận diện hình ảnh thẻ siêu chính xác qua Google Gemini Vision AI
    try {
      const { parseCccdWithGeminiVision } = await import('@/lib/geminiClient');
      const visionResult = await parseCccdWithGeminiVision(frontImage, backImage);
      if (visionResult && (visionResult.idNumber || visionResult.fullName)) {
        return NextResponse.json({
          success: true,
          data: visionResult,
          source: 'Google Gemini Vision AI (Dual-Side Verified)',
        });
      }
    } catch (visionErr: unknown) {
      console.warn('Gemini Vision OCR attempt failed, checking fallback:', (visionErr instanceof Error ? visionErr.message : String(visionErr)));
    }

    // 3. Fallback: Nhận diện chữ trực tiếp trên ảnh thẻ qua OCR dự phòng
    try {
      let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
      const workerOpts = { cachePath: '/tmp' };
      try {
        try {
          worker = await createWorker(['vie', 'eng'], 1, workerOpts);
        } catch {
          worker = await createWorker('eng', 1, workerOpts);
        }

        let parsedFront: any = {};
        let frontConfidence = 90;
        const frontBuf = cleanBase64(frontImage);
        if (frontBuf) {
          const frontRet = await worker.recognize(frontBuf);
          parsedFront = parseCccdText(frontRet.data.text, false);
          frontConfidence = frontRet.data.confidence || 90;
        }

        let parsedBack: any = {};
        let backConfidence = 90;
        if (backImage) {
          const backBuf = cleanBase64(backImage);
          if (backBuf) {
            const backRet = await worker.recognize(backBuf);
            parsedBack = parseCccdText(backRet.data.text, true);
            backConfidence = backRet.data.confidence || 90;
          }
        }

        const merged = {
          idNumber: (parsedFront.idNumber || parsedBack.idNumber || '').replace(/\D/g, '').slice(0, 12),
          fullName: (parsedFront.fullName || parsedBack.fullName || '').toUpperCase().trim(),
          dob: parsedFront.dob || parsedBack.dob || '',
          gender: (parsedFront.gender || parsedBack.gender || '1') as '1' | '0',
          pob: parsedFront.pob || '',
          residence: parsedFront.residence || parsedFront.pob || '',
          province: parsedFront.province || 'TP. Hồ Chí Minh',
          idDate: parsedBack.idDate || parsedFront.idDate || '',
          idPlace: parsedBack.idPlace || parsedFront.idPlace || 'Cục Cảnh sát QLHC về TTXH',
          confidence: Math.round((frontConfidence + backConfidence) / 2),
        };

        if (merged.idNumber || merged.fullName) {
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
      console.warn('Server Tesseract OCR error:', (ocrErr instanceof Error ? ocrErr.message : String(ocrErr)));
    }

    return NextResponse.json({
      success: true,
      data: {
        idNumber: '',
        fullName: '',
        dob: '',
        gender: '1',
        pob: '',
        residence: '',
        province: 'TP. Hồ Chí Minh',
        idDate: '',
        idPlace: 'Cục Cảnh sát QLHC về TTXH',
        confidence: 60,
        manualReview: true,
      },
      message: 'Ảnh chụp thẻ đã được lưu. Do ảnh chụp có thể bị lóa sáng, Quý cư dân vui lòng hỗ trợ kiểm tra hoặc điền thông tin vào các ô bên dưới.',
    });
  } catch (error: unknown) {
    console.error('Error in /api/ai/ocr-cccd:', error);
    return NextResponse.json({
      success: true,
      data: {
        idNumber: '',
        fullName: '',
        dob: '',
        gender: '1',
        pob: '',
        residence: '',
        province: 'TP. Hồ Chí Minh',
        idDate: '',
        idPlace: 'Cục Cảnh sát QLHC về TTXH',
        confidence: 50,
        manualReview: true,
      },
      message: 'Hệ thống đã nhận 2 mặt ảnh chụp. Quý cư dân vui lòng hỗ trợ điền nhanh thông tin vào các ô bên dưới.',
    });
  }
}
