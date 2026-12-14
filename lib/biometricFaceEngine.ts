/**
 * Skyline Smart Residence - Biometric Facial Types & Camera Utilities
 *
 * Lưu ý kiến trúc:
 * - Xác thực sinh trắc học thật sử dụng mạng nơ-ron ResNet-128 tại `lib/realtimeFaceVision.ts` (client)
 *   và `lib/server/faceMatch.ts` (server).
 * - File này chỉ chứa kiểu dữ liệu hồ sơ FaceID dùng chung, bộ đo độ sáng khung camera (`analyzeVideoLighting`)
 *   và âm báo phản hồi Web Audio (`playBiometricChime`).
 */

export interface FaceBiometricSamples {
  front: string;   // Ảnh nhìn thẳng chính diện
  left: string;    // Ảnh nghiêng nhẹ sang trái (20-30 độ)
  right: string;   // Ảnh nghiêng nhẹ sang phải (20-30 độ)
  smile: string;   // Ảnh bước 4 (Tiến lại gần camera - 3D Depth Liveness)
  closer?: string; // Tương thích ngược alias
}

export interface EnrolledFaceProfile {
  userId: string;
  fullName: string;
  apartmentCode: string;
  phone?: string;
  email?: string;
  account?: string;
  avatarUrl: string;
  samples: FaceBiometricSamples;
  descriptor: number[]; // 128-D vector đặc trưng ResNet-128 chuẩn hóa
  descriptorsByAngle?: {
    front: number[];
    left: number[];
    right: number[];
    smile: number[];
  };
  enrolledAt: string;
  status: 'ACTIVE' | 'APPROVED' | 'PENDING' | 'PENDING_OWNER' | 'REVOKED';
  faceScore: number;
  confirmedByOwner?: boolean;
  confirmedByOwnerAt?: string;
  livenessVerified?: boolean;
}

export interface Biometric4AngleAnalysisResult {
  valid: boolean;
  error?: string;
  livenessPassed: boolean;
  poseVarianceScore: number;
  faceScore: number;
  compositeDescriptor: number[];
  descriptorsByAngle: {
    front: number[];
    left: number[];
    right: number[];
    smile: number[];
  };
  details: {
    frontLeftSim: number;
    frontRightSim: number;
    frontSmileSim: number;
    leftRightSim: number;
  };
}

export interface LightingAnalysisResult {
  luminance: number;       // Thang đo độ chói trung bình 0 - 255
  scorePercent: number;    // Phần trăm độ sáng 0 - 100%
  status: 'TOO_DARK' | 'OPTIMAL' | 'TOO_BRIGHT';
  label: string;
  message: string;
  isOptimal: boolean;
  underexposedRatio: number;
  overexposedRatio: number;
}

export function analyzeVideoLighting(
  video: HTMLVideoElement,
  customCanvas?: HTMLCanvasElement
): LightingAnalysisResult {
  if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
    return {
      luminance: 128,
      scorePercent: 50,
      status: 'OPTIMAL',
      label: 'Ánh sáng đạt chuẩn',
      message: 'Ánh sáng tối ưu cho nhận diện khuôn mặt.',
      isOptimal: true,
      underexposedRatio: 0,
      overexposedRatio: 0,
    };
  }

  try {
    const sampleCanvas = customCanvas || document.createElement('canvas');
    const sampleW = 48;
    const sampleH = 48;
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;

    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return {
        luminance: 128,
        scorePercent: 50,
        status: 'OPTIMAL',
        label: 'Ánh sáng đạt chuẩn',
        message: 'Ánh sáng đạt chuẩn.',
        isOptimal: true,
        underexposedRatio: 0,
        overexposedRatio: 0,
      };
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const cropX = srcW * 0.2;
    const cropY = srcH * 0.15;
    const cropW = srcW * 0.6;
    const cropH = srcH * 0.7;

    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, sampleW, sampleH);
    const imgData = ctx.getImageData(0, 0, sampleW, sampleH).data;

    let totalLum = 0;
    const totalPixels = sampleW * sampleH;
    let overexposedCount = 0;
    let underexposedCount = 0;

    for (let i = 0; i < imgData.length; i += 4) {
      const r = imgData[i];
      const g = imgData[i + 1];
      const b = imgData[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      totalLum += lum;

      if (lum > 225) overexposedCount++;
      if (lum < 45) underexposedCount++;
    }

    const avgLum = Math.round(totalLum / totalPixels);
    const scorePercent = Math.min(100, Math.max(0, Math.round((avgLum / 255) * 100)));
    const underexposedRatio = Number((underexposedCount / totalPixels).toFixed(2));
    const overexposedRatio = Number((overexposedCount / totalPixels).toFixed(2));

    if (avgLum < 55 || underexposedRatio > 0.60) {
      return {
        luminance: avgLum,
        scorePercent,
        status: 'TOO_DARK',
        label: 'Môi trường quá tối',
        message: 'Ánh sáng quá yếu. Vui lòng di chuyển đến nơi sáng hơn hoặc bật đèn để khuôn mặt rõ nét.',
        isOptimal: false,
        underexposedRatio,
        overexposedRatio,
      };
    }

    if (avgLum > 215 || overexposedRatio > 0.38) {
      return {
        luminance: avgLum,
        scorePercent,
        status: 'TOO_BRIGHT',
        label: 'Ánh sáng quá chói / Ngược sáng',
        message: 'Camera bị chói sáng hoặc ngược sáng mạnh. Vui lòng tránh nguồn sáng chiếu thẳng vào ống kính.',
        isOptimal: false,
        underexposedRatio,
        overexposedRatio,
      };
    }

    return {
      luminance: avgLum,
      scorePercent,
      status: 'OPTIMAL',
      label: 'Ánh sáng đạt chuẩn',
      message: 'Điều kiện ánh sáng tối ưu để nhận diện sinh trắc học chính xác.',
      isOptimal: true,
      underexposedRatio,
      overexposedRatio,
    };
  } catch {
    return {
      luminance: 128,
      scorePercent: 50,
      status: 'OPTIMAL',
      label: 'Ánh sáng đạt chuẩn',
      message: 'Ánh sáng đạt chuẩn.',
      isOptimal: true,
      underexposedRatio: 0,
      overexposedRatio: 0,
    };
  }
}

export function playBiometricChime(type: 'step' | 'success' | 'warn') {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'step') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (type === 'success') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else if (type === 'warn') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    }
  } catch {
    // Không ném lỗi nếu trình duyệt hạn chế autoplay
  }
}
