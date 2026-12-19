'use client';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  X,
  Lock,
  Mail,
  Smartphone,
  ScanFace,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Camera,
  Timer,
  ArrowRight,
  Upload,
  ShieldCheck,
  UserCheck,
  Video,
  VideoOff,
  Laptop,
  Image as ImageIcon,
  Sun,
  Moon,
  SunMedium,
  Check,
  Zap,
  Info
} from 'lucide-react';
import SkylineLogo from '@/components/shared/SkylineLogo';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { useTheme } from '@/lib/themeContext';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { analyzeVideoLighting, LightingAnalysisResult } from '@/lib/biometricFaceEngine';
import { loadFaceVisionModels, detectRealtimeFacePose } from '@/lib/realtimeFaceVision';
import { cleanPhoneNumber, isValidPhoneNumber, getPhoneValidationError } from '@/lib/validationUtils';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultAccount?: string;
}

type AuthMethod = 'CREDENTIALS' | 'PHONE_OTP' | 'FACE_ID';

export default function LoginModal({ isOpen, onClose, defaultAccount = '' }: LoginModalProps) {
  useEscapeKey(isOpen, onClose);
  const router = useRouter();
  const { login, faceLogin, refreshUser } = useAuth();
  const { t, language, isEn } = useLanguage();
  const { theme } = useTheme();

  const [authMethod, setAuthMethod] = useState<AuthMethod>('CREDENTIALS');

  // 1. Unified Credentials state (Email / Username / Password)
  const [account, setAccount] = useState(defaultAccount);
  useEffect(() => {
    if (defaultAccount) setAccount(defaultAccount);
  }, [defaultAccount]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // 2. Phone OTP state
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [devOtpCode, setDevOtpCode] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [isCounting, setIsCounting] = useState(false);

  // 3. FaceID & Webcam Stream State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isConnectingCamera, setIsConnectingCamera] = useState(false);
  const [isShutterFlash, setIsShutterFlash] = useState(false);
  const [matchedFaceResult, setMatchedFaceResult] = useState<{ name: string; apt: string; score: number } | null>(null);
  const [faceScanStatus, setFaceScanStatus] = useState<'IDLE' | 'SCANNING' | 'LIVENESS' | 'MATCHING' | 'SUCCESS' | 'FAILED'>('IDLE');
  const [scanStepText, setScanStepText] = useState<string>('');
  const [requireFaceIdentifier, setRequireFaceIdentifier] = useState(false);
  const [faceDisambiguateId, setFaceDisambiguateId] = useState('');
  const [lighting, setLighting] = useState<LightingAnalysisResult | null>(null);
  const [deviceType, setDeviceType] = useState<'LAPTOP' | 'MOBILE'>('LAPTOP');

  // Auto-detect device type (Laptop/Desktop vs Mobile)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const isMob = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || window.innerWidth < 768;
      setDeviceType(isMob ? 'MOBILE' : 'LAPTOP');
    }
  }, []);

  // Status & Error
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Reset toàn bộ trạng thái đăng nhập / FaceID khi đóng hoặc mở lại Modal để không rò rỉ dữ liệu người dùng trước
  useEffect(() => {
    if (!isOpen) {
      setAccount(defaultAccount || '');
      setPassword('');
      setShowPassword(false);
      setFaceScanStatus('IDLE');
      setScanStepText('');
      setMatchedFaceResult(null);
      setRequireFaceIdentifier(false);
      setFaceDisambiguateId('');
      setErrorMessage(null);
      setSuccessMessage(null);
      setIsOtpSent(false);
      setOtpCode('');
      setDevOtpCode('');
    }
  }, [isOpen, defaultAccount]);

  // Countdown timer for OTP
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isCounting && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    } else if (countdown === 0) {
      setIsCounting(false);
    }
    return () => clearInterval(timer);
  }, [isCounting, countdown]);

  // Helper: Redirect based on role
  const handleRoleRedirect = (loggedUser: {
    role?: string;
    full_name?: string;
    fullname?: string;
    name?: string;
    apartment_code?: string | null;
  }) => {
    const role = loggedUser.role;
    const name = loggedUser.full_name || loggedUser.fullname || loggedUser.name || '';
    const rawApt = loggedUser.apartment_code || '';
    const cleanApt = rawApt;
    const apt = cleanApt ? `${t('Căn')} ${cleanApt}` : '';
    let roleNotice = t('Đăng nhập thành công!');
    let redirectTab = 'resident-home';

    if (role === 'ADMIN') {
      roleNotice = `${t('Chào mừng Quản trị viên')}: Ban Quản Lý Skyline`;
      redirectTab = 'admin-dashboard';
    } else if (role === 'TECHNICIAN') {
      roleNotice = `${t('Chào mừng Kỹ thuật viên')}: ${name}`;
      redirectTab = 'admin-kanban';
    } else if (role === 'RECEPTIONIST') {
      roleNotice = `${t('Chào mừng Lễ tân')}: ${name}`;
      redirectTab = 'admin-visitors';
    } else if (role === 'OWNER') {
      roleNotice = `${t('Chào mừng Chủ hộ')} ${apt ? `${apt}: ` : ''}${name}`;
      redirectTab = 'resident-home';
    } else {
      roleNotice = `${t('Chào mừng Cư dân')} ${apt ? `${apt}: ` : ''}${name}`;
      redirectTab = 'resident-home';
    }

    setSuccessMessage(roleNotice);

    setTimeout(() => {
      onClose();
      router.push(`/portal?tab=${redirectTab}`);
    }, 600);
  };

  // 1. Handle Credentials Login (Email / Username + Password)
  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account.trim()) {
      setErrorMessage('Vui lòng nhập Email hoặc Tên tài khoản.');
      return;
    }
    if (!password) {
      setErrorMessage('Vui lòng nhập mật khẩu tài khoản.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const loggedUser = await login(account.trim(), password);
      if (loggedUser) {
        handleRoleRedirect(loggedUser);
      } else {
        setErrorMessage('Tài khoản hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.');
      }
    } catch (err: unknown) {
      setErrorMessage((err instanceof Error ? err.message : '') || 'Lỗi kết nối máy chủ xác thực.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 2. Handle Send Phone OTP (Server-managed)
  const handleSendOtp = async () => {
    const cleanPhone = cleanPhoneNumber(phone);
    const phoneErr = getPhoneValidationError(cleanPhone);
    if (phoneErr) {
      setErrorMessage(phoneErr);
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsSendingOtp(true);

    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        setErrorMessage(data?.message || 'Không gửi được tin nhắn, vui lòng thử lại');
        return;
      }

      const echoedCode = typeof data.devCode === 'string' ? data.devCode : '';
      setDevOtpCode(echoedCode);
      setIsOtpSent(true);
      setCountdown(60);
      setIsCounting(true);
      setOtpCode(echoedCode || '');
      setSuccessMessage(data?.message || 'Nếu số điện thoại hợp lệ, mã đã được gửi.');
    } catch {
      setErrorMessage('Không gửi được tin nhắn, vui lòng thử lại');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // 2b. Handle Verify Phone OTP (Server-managed)
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = cleanPhoneNumber(phone);
    if (!cleanPhone) {
      setErrorMessage('Vui lòng nhập số điện thoại.');
      return;
    }
    const trimmedCode = otpCode.trim();
    if (!/^\d{6}$/.test(trimmedCode)) {
      setErrorMessage('Vui lòng nhập đủ 6 chữ số mã OTP.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, code: trimmedCode }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success || !data?.user) {
        setErrorMessage(data?.message || 'Mã xác thực không hợp lệ hoặc đã hết hạn.');
        return;
      }

      await refreshUser();
      handleRoleRedirect(data.user);
    } catch {
      setErrorMessage('Lỗi xác thực OTP từ máy chủ.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================================================================
  // CAMERA LIFECYCLE MANAGEMENT (ELIMINATES BLACK SCREEN BUG)
  // =========================================================================

  // Callback ref: As soon as the <video> DOM node attaches, bind active stream immediately
  const setVideoElementRef = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
    if (element && streamRef.current) {
      if (element.srcObject !== streamRef.current) {
        element.srcObject = streamRef.current;
      }
      element.play().then(() => {
        setIsCameraActive(true);
      }).catch(() => { });
    }
  }, []);

  // Initialize Camera Stream with high-res ideal and robust fallback
  const startCamera = useCallback(async () => {
    setCameraError(null);
    setIsConnectingCamera(true);

    if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt không hỗ trợ truy cập Camera trực tiếp.');
      setIsConnectingCamera(false);
      return;
    }

    try {
      // Clear any prior stream tracks to prevent hardware camera lock
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (firstErr) {
        console.warn('High-res camera constraints failed, falling back to basic camera:', firstErr);
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }

      streamRef.current = stream;
      setCameraStream(stream);

      // Attach immediately to videoRef if element is already mounted
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          await videoRef.current.play();
          setIsCameraActive(true);
        } catch (playErr) {
          console.warn('Video auto-play delayed until user interaction:', playErr);
          setIsCameraActive(true);
        }
      } else {
        setIsCameraActive(true);
      }
    } catch (err: unknown) {
      console.warn('Camera start failed:', err);
      setIsCameraActive(false);
      setCameraStream(null);
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError('Quyền truy cập Camera bị từ chối trên trình duyệt. Bạn có thể bấm vào ổ khóa cạnh URL để Cấp quyền Camera (Allow) và bấm "Thử Lại Camera".');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraError('Không tìm thấy thiết bị webcam trên máy tính của bạn.');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setCameraError('Camera đang bị ứng dụng khác (Zoom, Teams, Meet...) chiếm dụng. Vui lòng tắt các ứng dụng đó rồi bấm "Thử Lại Camera".');
      } else {
        setCameraError('Không thể kết nối Camera phần cứng trên thiết bị. Vui lòng kiểm tra kết nối Camera và bấm "Thử lại Camera".');
      }
    } finally {
      setIsConnectingCamera(false);
    }
  }, []);

  // Gracefully stop all tracks and reset references
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraStream(null);
    setIsCameraActive(false);
    setIsConnectingCamera(false);
    setLighting(null);
  }, []);

  // Synchronize cameraStream state with videoRef whenever stream changes
  useEffect(() => {
    if (videoRef.current && cameraStream) {
      if (videoRef.current.srcObject !== cameraStream) {
        videoRef.current.srcObject = cameraStream;
      }
      videoRef.current.play().then(() => {
        setIsCameraActive(true);
      }).catch((e) => {
        console.warn('Video play error in stream effect:', e);
      });
    }
  }, [cameraStream]);

  // Manage camera lifecycle strictly according to modal state & active tab
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (authMethod === 'FACE_ID' && isOpen) {
      timer = setTimeout(() => {
        startCamera();
      }, 60);
    } else {
      stopCamera();
    }
    return () => {
      clearTimeout(timer);
      stopCamera();
    };
  }, [authMethod, isOpen, startCamera, stopCamera]);

  // Browser tab visibility change listener (fixes black camera when switching browser tabs)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && authMethod === 'FACE_ID' && isOpen) {
        if (videoRef.current && streamRef.current) {
          if (videoRef.current.paused) {
            videoRef.current.play().catch(() => { });
          }
        } else {
          startCamera();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [authMethod, isOpen, startCamera]);

  // Real-time environmental lighting analysis (cycle: 380ms)
  useEffect(() => {
    if (authMethod !== 'FACE_ID' || !isOpen || !isCameraActive) {
      setLighting(null);
      return;
    }

    const interval = setInterval(() => {
      if (videoRef.current && videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
        try {
          const result = analyzeVideoLighting(videoRef.current);
          setLighting(result);
        } catch (e) {
          console.warn('Lighting analysis error:', e);
        }
      }
    }, 380);

    return () => clearInterval(interval);
  }, [authMethod, isOpen, isCameraActive]);

  // 3. Main FaceID Biometric Scan & Recognition Execution (1:1 Neural ResNet-128 + 2-Pose Challenge)
  const handleStartFaceScan = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    // Chỉ gửi identifier khi hệ thống yêu cầu xác nhận 1:1 (chặn trường hợp email cũ ở tab Mật khẩu rò sang tab FaceID)
    const identifier = requireFaceIdentifier ? faceDisambiguateId.trim() : '';

    if (!isCameraActive || !videoRef.current || videoRef.current.readyState < 2) {
      setFaceScanStatus('FAILED');
      setErrorMessage('Camera đang chuẩn bị khung hình. Vui lòng đợi trong giây lát hoặc bấm "Thử lại Camera".');
      return;
    }

    if (lighting) {
      if (lighting.status === 'TOO_DARK' && lighting.luminance < 35) {
        setFaceScanStatus('FAILED');
        setErrorMessage('Môi trường đang quá tối để nhận diện. Vui lòng bật đèn hoặc di chuyển đến nơi có ánh sáng tốt hơn.');
        return;
      }
      if (lighting.status === 'TOO_BRIGHT' && lighting.luminance > 235) {
        setFaceScanStatus('FAILED');
        setErrorMessage('Camera đang bị chói sáng hoặc ngược sáng mạnh. Vui lòng tránh nguồn sáng rọi thẳng vào ống kính.');
        return;
      }
    }

    setFaceScanStatus('SCANNING');
    setScanStepText('Đang nạp mô hình nhận diện...');

    const modelsReady = await loadFaceVisionModels();
    if (!modelsReady) {
      setFaceScanStatus('FAILED');
      setScanStepText('');
      setErrorMessage('Không thể tải mô hình nhận diện khuôn mặt AI. Vui lòng kiểm tra kết nối mạng và thử lại.');
      return;
    }

    let challengeToken = '';
    let turnDirection: 'turn_left' | 'turn_right' = 'turn_left';
    try {
      const chRes = await fetch('/api/user/face-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(identifier ? { identifier } : {}),
      });
      const chData = await chRes.json().catch(() => ({}));
      if (!chRes.ok || !chData?.challengeToken) {
        setFaceScanStatus('FAILED');
        setScanStepText('');
        setErrorMessage(chData?.message || 'Không thể khởi tạo phiên xác thực sống. Vui lòng thử lại.');
        return;
      }
      challengeToken = chData.challengeToken;
      turnDirection = chData.actions?.[1] === 'turn_right' ? 'turn_right' : 'turn_left';
    } catch {
      setFaceScanStatus('FAILED');
      setScanStepText('');
      setErrorMessage('Không thể kết nối máy chủ xác thực. Vui lòng thử lại.');
      return;
    }

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const calcDist = (a: number[], b: number[]) => {
      let sum = 0;
      for (let i = 0; i < 128; i++) {
        const d = a[i] - b[i];
        sum += d * d;
      }
      return Math.sqrt(sum);
    };
    const averageDescriptors = (vecs: number[][]): number[] => {
      const avg = new Array<number>(128).fill(0);
      for (const v of vecs) {
        for (let i = 0; i < 128; i++) avg[i] += v[i] / vecs.length;
      }
      return avg;
    };

    // Bước 1: Đợi nhận đủ trọn gương mặt & giữ ổn định ~1.2 giây (nhịp chuẩn ngân hàng, không chụp vội)
    setFaceScanStatus('SCANNING');
    setScanStepText('Bước 1/2: Đưa toàn bộ gương mặt vào giữa khung và nhìn thẳng...');
    await sleep(650);

    const FRONT_REQUIRED_FRAMES = 6;
    const frontSamples: number[][] = [];
    let prevFrontYaw: number | null = null;
    const frontDeadline = Date.now() + 14000;

    while (Date.now() < frontDeadline) {
      const video = videoRef.current;
      if (!video || video.readyState < 2) break;
      const pose = await detectRealtimeFacePose(video, true);

      if (!pose.hasFace || !pose.isNeuralVision) {
        frontSamples.length = 0;
        prevFrontYaw = null;
        setScanStepText('Bước 1/2: Vui lòng đưa toàn bộ gương mặt vào giữa khung hình...');
      } else if (pose.isFullFaceFramed === false) {
        frontSamples.length = 0;
        prevFrontYaw = null;
        setScanStepText(`Bước 1/2: ${pose.framingHint || 'Căn chỉnh toàn bộ gương mặt vào giữa khung...'}`);
      } else if (pose.faceCoverage < 22) {
        frontSamples.length = 0;
        setScanStepText('Bước 1/2: Bạn đang hơi xa, vui lòng tiến gần camera hơn một chút...');
      } else if (Math.abs(pose.yawDegrees) > 10 || Math.abs(pose.pitchDegrees) > 18) {
        frontSamples.length = 0;
        prevFrontYaw = pose.yawDegrees;
        setScanStepText('Bước 1/2: Vui lòng nhìn thẳng chính diện vào camera...');
      } else if (pose.landmarks && pose.descriptor && pose.descriptor.length === 128) {
        const steady = prevFrontYaw === null || Math.abs(pose.yawDegrees - prevFrontYaw) <= 5;
        prevFrontYaw = pose.yawDegrees;
        if (!steady) {
          frontSamples.length = 0;
          setScanStepText('Bước 1/2: Đã thấy mặt — Giữ yên đầu để lấy nét rõ...');
        } else {
          frontSamples.push(Array.from(pose.descriptor));
          const pct = Math.min(100, Math.round((frontSamples.length / FRONT_REQUIRED_FRAMES) * 100));
          setScanStepText(`Bước 1/2: Giữ yên nhìn thẳng... (${pct}%)`);
          if (frontSamples.length >= FRONT_REQUIRED_FRAMES) break;
        }
      }
      await sleep(180);
    }

    const frontVec = frontSamples.length >= FRONT_REQUIRED_FRAMES ? averageDescriptors(frontSamples) : null;

    if (!frontVec) {
      setFaceScanStatus('FAILED');
      setScanStepText('');
      setErrorMessage('Chưa ghi nhận đủ khuôn mặt nhìn thẳng rõ nét. Vui lòng đưa trọn mặt vào khung, giữ yên 1 giây và thử lại.');
      return;
    }

    setIsShutterFlash(true);
    setTimeout(() => setIsShutterFlash(false), 180);
    setScanStepText('Đã nhận diện góc chính diện ✓ — Chuẩn bị Bước 2/2...');
    await sleep(850);

    // Bước 2: Quay đầu từ từ theo hướng thử thách ngẫu nhiên & giữ ổn định ~1 giây
    setFaceScanStatus('LIVENESS');
    const dirLabel = turnDirection === 'turn_left' ? 'TRÁI' : 'PHẢI';
    setScanStepText(`Bước 2/2: Từ từ quay nhẹ đầu sang ${dirLabel} và giữ yên...`);

    const TURN_REQUIRED_FRAMES = 5;
    const turnSamples: number[][] = [];
    let prevTurnYaw: number | null = null;
    const turnDeadline = Date.now() + 14000;

    while (Date.now() < turnDeadline) {
      const video = videoRef.current;
      if (!video || video.readyState < 2) break;
      const pose = await detectRealtimeFacePose(video, true);
      const yawOk =
        turnDirection === 'turn_left' ? pose.yawDegrees >= 7 : pose.yawDegrees <= -7;

      if (!pose.hasFace || !pose.isNeuralVision) {
        turnSamples.length = 0;
        prevTurnYaw = null;
        setScanStepText(`Bước 2/2: Giữ mặt trong khung và quay nhẹ sang ${dirLabel}...`);
      } else if (pose.isFullFaceFramed === false) {
        turnSamples.length = 0;
        setScanStepText(`Bước 2/2: ${pose.framingHint || 'Giữ trọn khuôn mặt trong khung hình...'}`);
      } else if (!yawOk) {
        turnSamples.length = 0;
        prevTurnYaw = pose.yawDegrees;
        setScanStepText(`Bước 2/2: Từ từ quay nhẹ đầu sang ${dirLabel}...`);
      } else if (pose.landmarks && pose.descriptor && pose.descriptor.length === 128) {
        const candidate = Array.from(pose.descriptor);
        const steady = prevTurnYaw === null || Math.abs(pose.yawDegrees - prevTurnYaw) <= 5;
        prevTurnYaw = pose.yawDegrees;
        if (calcDist(frontVec, candidate) > 0.025 && steady) {
          turnSamples.push(candidate);
          const pct = Math.min(100, Math.round((turnSamples.length / TURN_REQUIRED_FRAMES) * 100));
          setScanStepText(`Bước 2/2: Giữ nhẹ góc ${dirLabel}... (${pct}%)`);
          if (turnSamples.length >= TURN_REQUIRED_FRAMES) break;
        } else if (!steady) {
          setScanStepText(`Bước 2/2: Giữ yên ở góc ${dirLabel} để xác thực...`);
        }
      }
      await sleep(180);
    }

    const turnVec = turnSamples.length >= TURN_REQUIRED_FRAMES ? averageDescriptors(turnSamples) : null;

    if (!turnVec) {
      setFaceScanStatus('FAILED');
      setScanStepText('');
      setErrorMessage('Chưa hoàn tất bước quay đầu xác thực sống theo hướng dẫn. Vui lòng xoay từ từ và giữ yên 1 giây.');
      return;
    }

    setFaceScanStatus('MATCHING');
    setScanStepText('Đang đối chiếu sinh trắc học 128-D & kiểm tra chống giả mạo...');
    await sleep(400);

    try {
      const result = await faceLogin({
        ...(identifier ? { identifier } : {}),
        challengeToken,
        vectors: {
          front: frontVec,
          turn: turnVec,
        },
      });

      if (result.success && result.user) {
        setRequireFaceIdentifier(false);
        setFaceScanStatus('SUCCESS');
        setScanStepText('Xác thực thành công');
        const cleanApt = result.user.apartment_code || '';
        setMatchedFaceResult({
          name: result.user.full_name || '',
          apt: cleanApt,
          score: result.matchScore || 0,
        });

        setTimeout(() => {
          stopCamera();
          if (result.user) {
            onClose();
            const role = result.user.role;
            const redirectTab =
              role === 'ADMIN'
                ? 'admin-dashboard'
                : role === 'TECHNICIAN'
                  ? 'admin-kanban'
                  : role === 'RECEPTIONIST'
                    ? 'admin-visitors'
                    : 'resident-home';
            router.push(`/portal?tab=${redirectTab}`);
          }
        }, 650);
      } else {
        setFaceScanStatus('FAILED');
        setScanStepText('');
        if (result.requireIdentifier || result.code === 'AMBIGUOUS_FACE_MATCH') {
          setRequireFaceIdentifier(true);
        }
        setErrorMessage(result.message || 'Xác thực khuôn mặt không thành công.');
      }
    } catch (err: unknown) {
      setFaceScanStatus('FAILED');
      setScanStepText('');
      setErrorMessage((err instanceof Error ? err.message : '') || 'Xác thực khuôn mặt không thành công.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="portal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0E14]/85 backdrop-blur-md animate-fadeIn">
      <div key={language} className="relative w-full max-w-md bg-[#0D1117] border border-[#C5A880]/80 p-5 sm:p-7 shadow-2xl text-white space-y-4 select-none rounded-none max-h-[92vh] overflow-y-auto">

        {/* Language Switcher */}
        <div className="absolute top-4 left-4 z-10">
          <LanguageSwitcher variant="inline" />
        </div>

        {/* Close Button */}
        <button
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-none hover:bg-[#161B22] transition-colors"
          title={isEn ? 'Close window' : 'Đóng cửa sổ'}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header Brand */}
        <div className="text-center space-y-1 border-b border-[#222B35] pb-3">
          <SkylineLogo variant="stacked" size="md" theme={theme} className="mx-auto" />
          <h3 className="font-serif text-lg text-white font-bold tracking-wide">
            {t('Cổng SKYLINE Smart Residence')}
          </h3>
          <p className="text-[11px] text-gray-400 font-light">
            {t('Cổng đăng nhập hệ thống dành cho Cư Dân & Ban Quản Lý')}
          </p>
        </div>

        {/* 3-Tab Selector: Email / Password | SĐT OTP | FaceID AI */}
        <div className="grid grid-cols-3 gap-1 bg-[#121820] p-1 border border-[#222B35] rounded-none text-xs">
          <button
            type="button"
            onClick={() => {
              setAuthMethod('CREDENTIALS');
              setErrorMessage(null);
              setSuccessMessage(null);
              stopCamera();
            }}
            className={`py-2 px-1 text-center font-medium transition-all rounded-none flex flex-col items-center justify-center gap-1 min-w-0 ${authMethod === 'CREDENTIALS'
              ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow'
              : 'text-gray-400 hover:text-white hover:bg-[#1A2330]'
              }`}
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[10px] sm:text-[11px] leading-tight text-center break-words min-w-0">{t('Email / Mật Khẩu')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMethod('PHONE_OTP');
              setErrorMessage(null);
              setSuccessMessage(null);
              stopCamera();
            }}
            className={`py-2 px-1 text-center font-medium transition-all rounded-none flex flex-col items-center justify-center gap-1 min-w-0 ${authMethod === 'PHONE_OTP'
              ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow'
              : 'text-gray-400 hover:text-white hover:bg-[#1A2330]'
              }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[10px] sm:text-[11px] leading-tight text-center break-words min-w-0">{t('SĐT & Mã OTP')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMethod('FACE_ID');
              setErrorMessage(null);
              setSuccessMessage(null);
              setFaceScanStatus('IDLE');
              setMatchedFaceResult(null);
            }}
            className={`py-2 px-1 text-center font-medium transition-all rounded-none flex flex-col items-center justify-center gap-1 relative min-w-0 ${authMethod === 'FACE_ID'
              ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow'
              : 'text-gray-400 hover:text-white hover:bg-[#1A2330]'
              }`}
          >
            <ScanFace className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[10px] sm:text-[11px] leading-tight text-center break-words min-w-0">{t('FaceID AI')}</span>
            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3 bg-rose-950/80 border border-rose-500 text-rose-300 text-xs flex items-center justify-between gap-2 rounded-none animate-fadeIn">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            {authMethod === 'FACE_ID' && faceScanStatus === 'FAILED' && (
              <button
                type="button"
                onClick={() => {
                  setFaceScanStatus('IDLE');
                  setErrorMessage(null);
                  if (!isCameraActive) {
                    startCamera();
                  }
                }}
                className="px-2 py-0.5 bg-rose-500/30 hover:bg-rose-500/50 text-rose-200 text-[10px] uppercase font-bold border border-rose-400/40 rounded-none whitespace-nowrap"
              >
                Thử lại
              </button>
            )}
          </div>
        )}

        {/* Success Alert */}
        {successMessage && (
          <div className="p-3 bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-xs flex items-center gap-2 rounded-none animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
            <span className="font-semibold">{successMessage}</span>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 1: EMAIL / TÀI KHOẢN & MẬT KHẨU                           */}
        {/* ------------------------------------------------------------- */}
        {authMethod === 'CREDENTIALS' && (
          <form onSubmit={handleCredentialsLogin} className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-gray-300 text-[11px] flex items-center justify-between font-medium">
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Email / Tài Khoản:')}
                </span>
                <span className="text-[10px] text-gray-400 font-mono">{t('Cư dân & Quản lý')}</span>
              </label>
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder={t('Nhập email tài khoản (VD: resident@example.com)...')}
                className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white text-xs font-mono rounded-none focus:outline-none focus:border-[#C5A880] transition-colors"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-gray-300 text-[11px] flex items-center justify-between font-medium">
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Mật Khẩu:')}
                </span>
                <span className="text-[10px] text-gray-400 font-mono">{t('Bảo mật hệ thống')}</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('Nhập mật khẩu...')}
                  className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 pr-10 text-white text-xs rounded-none focus:outline-none focus:border-[#C5A880] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !account.trim() || !password}
              className={`w-full py-2.5 text-xs uppercase tracking-widest font-bold transition-all flex items-center justify-center gap-2 rounded-none shadow-lg ${account.trim() && password && !isSubmitting
                ? 'bg-[#C5A880] hover:bg-white text-[#0D1117]'
                : 'bg-gray-800 text-gray-500 cursor-not-allowed border border-gray-700'
                }`}
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> {t('Đang Xác Thực Tài Khoản...')}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> {t('Đăng Nhập Hệ Thống')}
                </>
              )}
            </button>
          </form>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 2: SỐ ĐIỆN THOẠI & MÃ OTP                                 */}
        {/* ------------------------------------------------------------- */}
        {authMethod === 'PHONE_OTP' && (
          <div className="space-y-3.5">
            <div className="space-y-1">
              <label className="text-gray-300 flex items-center justify-between text-[11px] font-medium">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Số Điện Thoại Cư Dân:')}
                </span>
                <span className="text-[10px] text-gray-400 font-mono">{t('Đã đăng ký')}</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="tel"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(cleanPhoneNumber(e.target.value))}
                  placeholder={t('Nhập số điện thoại 10 số (VD: 0901234567)')}
                  className="flex-1 bg-[#161B22] border border-[#2D3748] p-2.5 text-white text-xs font-mono rounded-none focus:outline-none focus:border-[#C5A880]"
                  required
                />
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={isCounting || isSendingOtp}
                  className={`px-3 py-2 text-xs font-semibold uppercase tracking-wider rounded-none transition-all flex items-center gap-1.5 whitespace-nowrap ${isCounting || isSendingOtp
                    ? 'bg-gray-800 text-gray-500 cursor-not-allowed border border-gray-700'
                    : 'bg-[#C5A880] text-[#0D1117] hover:bg-white font-bold shadow'
                    }`}
                >
                  {isSendingOtp ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {t('Đang gửi...')}
                    </>
                  ) : isCounting ? (
                    <>
                      <Timer className="w-3.5 h-3.5 animate-spin" />
                      {countdown}s
                    </>
                  ) : (
                    t('Gửi Mã OTP')
                  )}
                </button>
              </div>
            </div>

            {/* OTP Dev Echo (chỉ hiển thị khi server trả devCode trong môi trường dev/demo) */}
            {isOtpSent && devOtpCode && (
              <div className="p-3 bg-[#121E2A] border border-[#C5A880]/70 rounded-none text-xs space-y-1.5 animate-fadeIn">
                <div className="flex items-center justify-between text-[#C5A880] font-bold">
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> {t('Mã OTP gửi tới')} {phone}:
                  </span>
                  <span className="font-mono bg-[#C5A880] text-[#0D1117] px-2 py-0.5 text-xs font-bold rounded-none">
                    {devOtpCode}
                  </span>
                </div>
                <div className="text-[11px] text-gray-400">
                  {t('Mã OTP có hiệu lực trong 5 phút.')}
                </div>
                <button
                  type="button"
                  onClick={() => setOtpCode(devOtpCode)}
                  className="text-[10px] text-[#C5A880] underline hover:text-white font-semibold"
                >
                  {t('Bấm để tự động điền mã')}: {devOtpCode}
                </button>
              </div>
            )}

            {/* Submit OTP Form */}
            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <div className="space-y-1">
                <label className="text-gray-300 text-[11px] flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Nhập mã OTP 6 chữ số:')}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="------"
                  className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-center text-lg font-mono tracking-[0.35em] text-[#C5A880] rounded-none focus:outline-none focus:border-[#C5A880]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !isOtpSent || otpCode.length < 6}
                className={`w-full py-2.5 text-xs uppercase tracking-widest font-bold rounded-none transition-all flex items-center justify-center gap-2 ${isOtpSent && otpCode.length === 6
                  ? 'bg-[#C5A880] hover:bg-white text-[#0D1117] shadow-lg'
                  : 'bg-gray-800 text-gray-500 cursor-not-allowed border border-gray-700'
                  }`}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> {t('Đang Xác Thực OTP...')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" /> {t('Xác Thực OTP & Đăng Nhập')}
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TAB 3: BIOMETRIC FACEID SCAN (MINIMALIST & STREAMLINED)       */}
        {/* ------------------------------------------------------------- */}
        {authMethod === 'FACE_ID' && (
          <div className="space-y-3 animate-fadeIn">
            <canvas ref={canvasRef} className="hidden" />

            {/* Chỉ hiện ô xác nhận 1:1 khi hệ thống phát hiện xung đột/mơ hồ nhiều tài khoản trùng mặt */}
            {requireFaceIdentifier && (
              <div className="p-2.5 bg-amber-950/60 border border-amber-500/70 space-y-1.5 rounded-none">
                <label className="text-[11px] font-semibold text-amber-300 block">
                  {t('Nhập Email hoặc SĐT tài khoản để xác thực 1:1:')}
                </label>
                <input
                  type="text"
                  value={faceDisambiguateId}
                  onChange={(e) => setFaceDisambiguateId(e.target.value)}
                  placeholder={isEn ? 'Email or 10-digit phone number...' : 'Nhập email hoặc số điện thoại...'}
                  className="w-full bg-[#0D1117] border border-amber-500/60 px-3 py-2 text-xs text-white font-mono rounded-none focus:outline-none focus:border-[#C5A880]"
                />
              </div>
            )}

            {/* Central Biometric Viewport */}
            <div className={`relative w-full h-60 sm:h-64 bg-[#0A0E14] border rounded-none overflow-hidden transition-all duration-300 flex items-center justify-center ${
              faceScanStatus === 'SUCCESS'
                ? 'border-emerald-500/80'
                : faceScanStatus === 'FAILED'
                  ? 'border-rose-500/80'
                  : 'border-[#C5A880]/40'
            }`}>
              {isShutterFlash && (
                <div className="absolute inset-0 bg-white z-30 pointer-events-none animate-fadeOut" />
              )}

              <video
                ref={setVideoElementRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => {
                  setIsCameraActive(true);
                  videoRef.current?.play().catch(() => { });
                }}
                className={`w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-300 ${
                  isCameraActive && !cameraError ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Connecting Overlay */}
              {(!isCameraActive || isConnectingCamera) && !cameraError && (
                <div className="absolute inset-0 bg-[#0A0E14] flex flex-col items-center justify-center p-5 text-center space-y-2 z-10">
                  <Camera className="w-6 h-6 text-[#C5A880] animate-pulse" />
                  <div className="text-xs text-gray-300 font-medium">
                    {t('Đang kết nối Camera...')}
                  </div>
                </div>
              )}

              {/* Camera Error Overlay */}
              {cameraError && (
                <div className="absolute inset-0 bg-[#0A0E14]/95 flex flex-col items-center justify-center p-5 text-center space-y-2.5 z-10">
                  <VideoOff className="w-6 h-6 text-rose-400" />
                  <div className="text-xs text-rose-300 max-w-xs leading-relaxed">
                    {cameraError}
                  </div>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-3 py-1.5 bg-[#C5A880] text-[#0A0E14] text-xs font-bold rounded-none hover:bg-white transition-all flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> {t('Thử lại Camera')}
                  </button>
                </div>
              )}

              {/* Biometric Face Guide Oval */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className={`w-36 h-48 sm:w-40 sm:h-50 border rounded-[50%] transition-all duration-300 ${
                  faceScanStatus === 'SUCCESS'
                    ? 'border-emerald-400'
                    : faceScanStatus === 'FAILED'
                      ? 'border-rose-400'
                      : (faceScanStatus === 'SCANNING' || faceScanStatus === 'LIVENESS' || faceScanStatus === 'MATCHING')
                        ? 'border-[#C5A880] animate-pulse'
                        : 'border-[#C5A880]/40'
                }`} />
              </div>

              {/* Single Concise Guidance Pill (no duplicate spinner or duplicate error text) */}
              {faceScanStatus !== 'FAILED' && !cameraError && isCameraActive && (
                <div className="absolute bottom-3 inset-x-4 flex justify-center pointer-events-none z-20">
                  <div className="px-3 py-1 bg-[#0E131B]/85 backdrop-blur-xl border border-[#C5A880]/30 rounded-none text-[11px] font-medium flex items-center gap-1.5 shadow-lg">
                    {(faceScanStatus === 'SCANNING' || faceScanStatus === 'LIVENESS' || faceScanStatus === 'MATCHING') && (
                      <span className="text-[#C5A880] font-semibold">
                        {scanStepText || t('Đang kiểm tra')}
                      </span>
                    )}
                    {faceScanStatus === 'IDLE' && (
                      <span className={
                        lighting?.status === 'TOO_DARK'
                          ? 'text-rose-300 flex items-center gap-1.5'
                          : lighting?.status === 'TOO_BRIGHT'
                            ? 'text-amber-300 flex items-center gap-1.5'
                            : 'text-gray-300'
                      }>
                        {lighting?.status === 'TOO_DARK' ? (
                          <>
                            <Moon className="w-3 h-3 text-rose-400" />
                            <span>{t('Ánh sáng yếu — vui lòng thêm ánh sáng')}</span>
                          </>
                        ) : lighting?.status === 'TOO_BRIGHT' ? (
                          <>
                            <Sun className="w-3 h-3 text-amber-400" />
                            <span>{t('Ngược sáng — vui lòng tránh ánh sáng gắt')}</span>
                          </>
                        ) : (
                          t('Căn khuôn mặt vào khung để quét')
                        )}
                      </span>
                    )}
                    {faceScanStatus === 'SUCCESS' && (
                      <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          {matchedFaceResult?.name
                            ? `${t('Xin chào')}, ${matchedFaceResult.name}`
                            : t('Xác thực thành công')}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Single Primary Action Button */}
            <button
              type="button"
              onClick={handleStartFaceScan}
              disabled={faceScanStatus === 'SCANNING' || faceScanStatus === 'LIVENESS' || faceScanStatus === 'MATCHING' || faceScanStatus === 'SUCCESS'}
              className={`w-full py-3 text-xs uppercase tracking-widest font-bold transition-all flex items-center justify-center gap-2 rounded-none shadow-lg ${
                faceScanStatus === 'IDLE' || faceScanStatus === 'FAILED'
                  ? 'bg-[#C5A880] hover:bg-white text-[#0A0E14] cursor-pointer'
                  : 'bg-[#C5A880] text-[#0A0E14] opacity-90 cursor-wait'
              }`}
            >
              {faceScanStatus === 'SCANNING' || faceScanStatus === 'LIVENESS' || faceScanStatus === 'MATCHING' ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-[#0A0E14]" />
                  <span>{faceScanStatus === 'MATCHING' ? t('Đang kiểm tra') : (scanStepText || t('Đang kiểm tra'))}</span>
                </>
              ) : (
                <>
                  <ScanFace className="w-4 h-4" />
                  <span>
                    {faceScanStatus === 'FAILED'
                      ? t('Quét Lại Khuôn Mặt')
                      : t('Bắt Đầu Nhận Diện Khuôn Mặt')}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
