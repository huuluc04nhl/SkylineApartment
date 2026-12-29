'use client';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';
import { inferTowerFromAptCode } from '@/lib/hooks/useResidentApartment';

import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import QrImage from '@/components/ui/QrImage';
import { 
  X, 
  QrCode, 
  Share2, 
  Copy, 
  Check, 
  Clock, 
  ShieldCheck, 
  KeyRound, 
  Sparkles,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  UserCheck,
  Send,
  Scan,
  RefreshCw,
  Lock,
  Unlock,
  Building,
  Car,
  XCircle,
  Camera,
  ShieldAlert,
  Info,
  Download,
  Link,
  MessageSquare,
  ExternalLink,
  Phone,
  Trash2
} from 'lucide-react';
import {
  GeneratedVisitorPass,
  PassEntryType,
  VerificationScanResult,
  buildVisitorPassQrUrl,
  formatVisitorPassQrText,
  maskIdCard,
} from '@/lib/visitorStore';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { User as UserType } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';
import {
  cleanCccdNumber,
  cleanPhoneNumber,
  getCccdValidationError,
  getPhoneValidationError,
  getFullNameValidationError,
  cleanLicensePlate,
  getLicensePlateValidationError,
  getEffectiveVisitorPassStatus,
  isVisitorPassOverstay,
} from '@/lib/validationUtils';

// Custom Zalo Brand Icon
const ZaloIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 48 48" className={className} fill="none">
    <rect width="48" height="48" rx="10" fill="#0068FF" />
    <path
      d="M37 24C37 31.1797 31.1797 37 24 37C21.603 37 19.3499 36.3533 17.4172 35.2281L11 37L13.1252 31.3323C11.8021 29.1878 11 26.6896 11 24C11 16.8203 16.8203 11 24 11C31.1797 11 37 16.8203 37 24Z"
      fill="white"
    />
    <path
      d="M20.5 19H29.5V21.5L23.5 28.5H29.5V31H20.5V28.5L26.5 21.5H20.5V19Z"
      fill="#0068FF"
    />
  </svg>
);

// Custom Facebook Messenger Brand Icon
const MessengerIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none">
    <circle cx="12" cy="12" r="12" fill="url(#messenger-gradient)" />
    <path
      d="M12 4C7.58172 4 4 7.37896 4 11.5459C4 13.9189 5.16335 16.0321 6.98565 17.4246V20L9.4678 18.6369C10.2741 18.8994 11.123 19.0357 12 19.0357C16.4183 19.0357 20 15.6567 20 11.4898C20 7.32284 16.4183 4 12 4ZM12.8767 14.0483L10.7495 11.7807L6.59828 14.0483L11.1609 9.20846L13.3106 11.476L17.4393 9.20846L12.8767 14.0483Z"
      fill="white"
    />
    <defs>
      <linearGradient id="messenger-gradient" x1="12" y1="0" x2="12" y2="24" gradientUnits="userSpaceOnUse">
        <stop stopColor="#00B2FE" />
        <stop offset="0.5" stopColor="#006AFF" />
        <stop offset="1" stopColor="#A033FF" />
      </linearGradient>
    </defs>
  </svg>
);

interface VisitorQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  apartmentCode: string;
  currentUser?: UserType;
}

export default function VisitorQrModal({ 
  isOpen, 
  onClose, 
  apartmentCode = '',
  currentUser,
}: VisitorQrModalProps) {
  const { t, isEn } = useLanguage();

  // Form State
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visitorIdCard, setVisitorIdCard] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [entryType, setEntryType] = useState<PassEntryType>('SINGLE');
  const [validHours, setValidHours] = useState('4');
  const [activePass, setActivePass] = useState<GeneratedVisitorPass | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  
  // Interaction states
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showScannedContent, setShowScannedContent] = useState(false);

  // URL ngắn gọn mã hóa vào ảnh QR (~33x33 modules -> quét cực nhạy trên mọi camera điện thoại / Zalo / Lễ tân)
  const getScannableQrUrl = (pass: GeneratedVisitorPass) => {
    const raw = (pass.qrData || '').trim();
    if (/^https?:\/\//i.test(raw)) return raw;
    return buildVisitorPassQrUrl(pass.id, pass.pinCode);
  };

  // Nội dung thẻ đầy đủ hiển thị rõ ràng khi bấm xem chi tiết
  const getReadablePassSummary = (pass: GeneratedVisitorPass) =>
    formatVisitorPassQrText({
      id: pass.id,
      apartmentCode: pass.apartmentCode,
      towerName: pass.towerName || `The Tropical ${inferTowerFromAptCode(pass.apartmentCode)}`,
      hostName: pass.hostName,
      visitorName: pass.visitorName,
      phoneNumber: pass.phoneNumber,
      visitorIdCard: pass.visitorIdCard,
      entryType: pass.entryType,
      licensePlate: pass.licensePlate,
      validHours: pass.validHours,
      validUntil: pass.validUntil,
      pinCode: pass.pinCode,
    });

  // Reset sạch toàn bộ form và mã QR cũ mỗi khi đóng hoặc mở lại modal
  const resetModalState = () => {
    setVisitorName('');
    setVisitorPhone('');
    setVisitorIdCard('');
    setLicensePlate('');
    setEntryType('SINGLE');
    setValidHours('4');
    setActivePass(null);
    setQrDataUrl('');
    setIsGenerating(false);
    setIsDownloading(false);
    setCancellingId(null);
    setSubmittedAttempt(false);
    setFormError(null);
    setToast(null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setCopiedLink(false);
    setShowScannedContent(false);
  };

  useEffect(() => {
    resetModalState();
  }, [isOpen, apartmentCode]);

  const handleModalClose = () => {
    resetModalState();
    onClose();
  };

  useEscapeKey(isOpen, handleModalClose);

  // Helper toast notification (phân biệt rõ thành công / cảnh báo lỗi)
  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message: msg, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  };

  // Generate QR Code data URL whenever activePass changes
  useEffect(() => {
    if (!activePass) {
      setQrDataUrl('');
      return;
    }
    const payload = getScannableQrUrl(activePass);
    QRCode.toDataURL(payload, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0D1117',
        light: '#FFFFFF',
      },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error('Error generating QR code:', err));
  }, [activePass]);

  const visitorPassesResource = useAsyncResource(async () => {
    if (!isOpen) return [];
    const res = await fetch('/api/visitor', { credentials: 'include' });
    if (!res.ok) throw new Error(isEn ? `Unable to load visitor passes (HTTP ${res.status})` : `Không thể tải danh sách thẻ khách (HTTP ${res.status})`);
    const json = await res.json();
    const passes: GeneratedVisitorPass[] = Array.isArray(json?.passes) ? json.passes : [];
    return passes;
  }, [isOpen]);

  if (!isOpen) return null;

  const apartmentPasses = visitorPassesResource.data ?? [];
  const livePasses = apartmentPasses.filter((p) => {
    const st = getEffectiveVisitorPassStatus(p);
    return st === 'ACTIVE' || st === 'CHECKED_IN';
  });
  const livePassesCount = livePasses.length;

  const normInputName = visitorName.trim().replace(/\s+/g, ' ').toLowerCase();
  const normInputPhone = visitorPhone.trim() ? cleanPhoneNumber(visitorPhone) : '';
  const normInputIdCard = visitorIdCard.trim() ? cleanCccdNumber(visitorIdCard) : '';
  const normInputPlate = licensePlate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const duplicateLivePass = livePasses.find((p) => {
    const pPhone = p.phoneNumber ? cleanPhoneNumber(p.phoneNumber) : '';
    const pIdCard = p.visitorIdCard ? cleanCccdNumber(p.visitorIdCard) : '';
    const pPlate = (p.licensePlate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const pName = (p.visitorName || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (normInputPhone.length === 10 && pPhone === normInputPhone) return true;
    if (normInputIdCard.length === 12 && pIdCard === normInputIdCard) return true;
    if (normInputPlate.length >= 6 && pPlate === normInputPlate) return true;
    if (normInputName.length >= 4 && pName === normInputName) {
      return !normInputPhone || !pPhone || pPhone === normInputPhone;
    }
    return false;
  });

  const nameError = submittedAttempt || visitorName.trim().length > 0
    ? getFullNameValidationError(visitorName, isEn)
    : null;
  const phoneError = submittedAttempt || visitorPhone.trim().length > 0
    ? getPhoneValidationError(visitorPhone, isEn)
    : null;
  const idCardError = submittedAttempt || visitorIdCard.trim().length > 0
    ? getCccdValidationError(visitorIdCard, isEn)
    : null;
  const plateError = licensePlate.trim().length > 0
    ? getLicensePlateValidationError(licensePlate, isEn)
    : null;

  // Handle Resident cancel own ACTIVE/EXPIRED visitor pass
  const handleCancelOwnPass = async (pass: GeneratedVisitorPass) => {
    const st = getEffectiveVisitorPassStatus(pass);
    if (st === 'CHECKED_IN') {
      showToast(
        isEn
          ? 'Guest is already checked in. Please contact Reception.'
          : 'Khách đã check-in vào tòa nhà, không thể tự hủy thẻ. Vui lòng liên hệ Lễ tân.',
        'error'
      );
      return;
    }
    setCancellingId(pass.id);
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'CANCEL', passId: pass.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.message ? t(data.message) : t('Không thể hủy thẻ mời khách.', 'Unable to cancel visitor pass.'), 'error');
        return;
      }
      if (activePass?.id === pass.id) {
        setActivePass(null);
      }
      visitorPassesResource.retry();
      showToast(t('Đã hủy thẻ mời khách thành công.', 'Visitor pass cancelled successfully.'), 'success');
    } catch {
      showToast(t('Lỗi kết nối khi hủy thẻ khách.', 'Connection error while cancelling pass.'), 'error');
    } finally {
      setCancellingId(null);
    }
  };

  // Handle Resident create/regenerate pass via /api/visitor
  const handleGeneratePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedAttempt(true);
    setFormError(null);

    const errName = getFullNameValidationError(visitorName, isEn);
    if (errName) {
      setFormError(errName);
      showToast(errName, 'error');
      return;
    }
    const errPhone = getPhoneValidationError(visitorPhone, isEn);
    if (errPhone) {
      setFormError(errPhone);
      showToast(errPhone, 'error');
      return;
    }
    const errIdCard = getCccdValidationError(visitorIdCard, isEn);
    if (errIdCard) {
      setFormError(errIdCard);
      showToast(errIdCard, 'error');
      return;
    }
    if (licensePlate.trim()) {
      const errPlate = getLicensePlateValidationError(licensePlate, isEn);
      if (errPlate) {
        setFormError(errPlate);
        showToast(errPlate, 'error');
        return;
      }
    }
    const parsedHours = parseInt(validHours, 10);
    if (!Number.isFinite(parsedHours) || parsedHours < 1 || parsedHours > 24) {
      const msg = isEn ? 'Validity duration must be between 1 and 24 hours.' : 'Thời hạn thẻ phải từ 1 đến 24 giờ.';
      setFormError(msg);
      showToast(msg, 'error');
      return;
    }
    if (livePassesCount >= 10) {
      const msg = isEn
        ? 'Maximum 10 active visitor passes reached for this apartment. Please cancel an unused pass first.'
        : 'Căn hộ đã đạt giới hạn tối đa 10 thẻ khách đang hoạt động. Vui lòng hủy bớt thẻ chưa dùng trước khi tạo mới.';
      setFormError(msg);
      showToast(msg, 'error');
      return;
    }

    setIsGenerating(true);

    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'GENERATE',
          apartmentCode,
          visitorName: visitorName.trim().replace(/\s+/g, ' '),
          phoneNumber: cleanPhoneNumber(visitorPhone),
          visitorIdCard: cleanCccdNumber(visitorIdCard),
          licensePlate: cleanLicensePlate(licensePlate).trim(),
          entryType,
          validHours: parsedHours,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.pass) {
        const errMsg = data?.message ? t(data.message) : t('Không thể tạo mã QR đón khách.', 'Unable to create visitor QR pass.');
        setFormError(errMsg);
        showToast(errMsg, 'error');
        return;
      }
      setFormError(null);
      setActivePass(data.pass);
      visitorPassesResource.retry();
      showToast(t('Đã tạo mã QR đón khách thành công!', 'Visitor QR pass created successfully!'), 'success');
    } catch {
      const msg = t('Lỗi kết nối khi tạo mã QR đón khách.', 'Connection error while creating visitor QR pass.');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  // Format full invitation text
  const getShareText = (pass: GeneratedVisitorPass) => {
    const expTime = new Date(pass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const expDate = new Date(pass.validUntil).toLocaleDateString('vi-VN');
    const towerName = pass.towerName || `Tòa Tropical ${inferTowerFromAptCode(pass.apartmentCode)}`;
    const passUrl = typeof window !== 'undefined' 
      ? `${window.location.origin}/visitor-pass?id=${pass.id}&pin=${pass.pinCode}`
      : `https://skyline.residence/visitor-pass?id=${pass.id}`;

    let text = `✨ [SKYLINE SMART RESIDENCE] THƯ MỜI ĐÓN KHÁCH ĐIỆN TỬ ✨\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `👤 Kính gửi Quý khách: ${pass.visitorName}\n`;
    if (pass.phoneNumber) text += `📞 Số điện thoại: ${pass.phoneNumber}\n`;
    if (pass.licensePlate) text += `🚗 Biển số xe: ${pass.licensePlate}\n`;
    text += `🏢 Điểm đến: Căn hộ ${pass.apartmentCode} - ${towerName}\n`;
    text += `🏠 Chủ hộ bảo lãnh: ${pass.hostName || 'Chủ Hộ'}${pass.hostPhone ? ' (' + pass.hostPhone + ')' : ''}\n`;
    text += `📍 Địa chỉ: Chung cư cao cấp Skyline Smart Residence\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `🔑 MÃ PIN TRA CỨU LỄ TÂN: ${pass.pinCode}\n`;
    text += `⏳ Thời hạn hiệu lực: Đến ${expTime} ngày ${expDate} (${pass.validHours} giờ)\n`;
    text += `Mã vé: ${pass.id}\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `📲 HƯỚNG DẪN TIẾP ĐÓN:\n`;
    text += `1. Quý khách xuất trình mã QR hoặc đọc mã PIN ${pass.pinCode} tại Bàn Lễ Tân / Bốt An Ninh để nhận thẻ thang máy lên căn hộ ${pass.apartmentCode}.\n`;
    text += `2. Nhân viên lễ tân sẽ xác thực thông tin bảo lãnh chính thức từ chủ hộ.\n`;
    text += `🌐 Xem thẻ online: ${passUrl}\n`;
    text += `Trân trọng đón tiếp!`;
    return text;
  };

  // Copy invitation text
  const handleCopyPass = () => {
    if (!activePass) return;
    const shareText = getShareText(activePass);
    navigator.clipboard.writeText(shareText);
  };

  // Copy PIN only
  const handleCopyPin = () => {
    if (!activePass) return;
    navigator.clipboard.writeText(activePass.pinCode);
    showToast(isEn ? `Copied PIN: ${activePass.pinCode}` : `Đã sao chép mã PIN: ${activePass.pinCode}`);
  };

  // Copy Direct Link
  const handleCopyLink = () => {
    if (!activePass) return;
    const shareUrl = typeof window !== 'undefined' 
      ? `${window.location.origin}/visitor-pass?id=${activePass.id}&pin=${activePass.pinCode}`
      : `https://skyline.residence/visitor-pass?id=${activePass.id}&pin=${activePass.pinCode}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
    showToast(t('Đã sao chép liên kết đón khách!', 'Guest access link copied!'));
  };

  // Share via Zalo
  const handleShareZalo = () => {
    if (!activePass) return;
    handleCopyPass();
    showToast(t('Đã sao chép thư mời! Đang mở Zalo để gửi...', 'Invitation copied! Opening Zalo...'));
    setTimeout(() => {
      const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (isMobile) {
        window.open('https://zalo.me', '_blank');
      } else {
        window.open('https://chat.zalo.me', '_blank');
      }
    }, 400);
  };

  // Share via Messenger
  const handleShareMessenger = () => {
    if (!activePass) return;
    handleCopyPass();
    showToast(t('Đã sao chép thư mời! Đang mở Messenger...', 'Invitation copied! Opening Messenger...'));
    setTimeout(() => {
      const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (isMobile) {
        window.open('fb-messenger://', '_blank');
      } else {
        window.open('https://www.facebook.com/messages/', '_blank');
      }
    }, 400);
  };

  // Native Web Share API
  const handleNativeShare = async () => {
    if (!activePass) return;
    const shareText = getShareText(activePass);
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

    if (navigator.share) {
      try {
        await navigator.share({
          title: isEn
            ? `Visitor Pass Apt ${activePass.apartmentCode} - Skyline Smart Residence`
            : `Thẻ Mời Khách Căn Hộ ${activePass.apartmentCode} - Skyline Smart Residence`,
          text: shareText,
          url: shareUrl,
        });
        showToast(t('Đã mở menu chia sẻ hệ thống!', 'System share sheet opened!'));
      } catch (e) {
        // User dismissed
      }
    } else {
      handleCopyPass();
    }
  };

  // Export & Download Card as PNG Image
  const handleDownloadCardImage = async () => {
    if (!activePass) return;
    setIsDownloading(true);

    try {
      // 1. Generate QR Code Image URL (scannable short URL)
      const qrUrl = await QRCode.toDataURL(getScannableQrUrl(activePass), {
        width: 440,
        margin: 2,
        color: { dark: '#0D1117', light: '#FFFFFF' }
      });

      // 2. Setup High-Res Canvas
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Cannot init canvas context');

      const W = 840;
      const H = 1140;
      canvas.width = W;
      canvas.height = H;

      // 3. Dark Luxury Gradient Background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, '#090D12');
      bgGrad.addColorStop(0.35, '#121922');
      bgGrad.addColorStop(0.75, '#0E141C');
      bgGrad.addColorStop(1, '#06090D');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // 4. Gold Outer & Inner Borders
      ctx.strokeStyle = '#C5A880';
      ctx.lineWidth = 3;
      ctx.strokeRect(30, 30, W - 60, H - 60);

      ctx.strokeStyle = 'rgba(197, 168, 128, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(40, 40, W - 80, H - 80);

      // Luxury Corner Highlights
      const cSize = 28;
      ctx.strokeStyle = '#E2C799';
      ctx.lineWidth = 4;
      // Top-Left
      ctx.beginPath();
      ctx.moveTo(28, 28 + cSize); ctx.lineTo(28, 28); ctx.lineTo(28 + cSize, 28);
      ctx.stroke();
      // Top-Right
      ctx.beginPath();
      ctx.moveTo(W - 28 - cSize, 28); ctx.lineTo(W - 28, 28); ctx.lineTo(W - 28, 28 + cSize);
      ctx.stroke();
      // Bottom-Left
      ctx.beginPath();
      ctx.moveTo(28, H - 28 - cSize); ctx.lineTo(28, H - 28); ctx.lineTo(28 + cSize, H - 28);
      ctx.stroke();
      // Bottom-Right
      ctx.beginPath();
      ctx.moveTo(W - 28 - cSize, H - 28); ctx.lineTo(W - 28, H - 28); ctx.lineTo(W - 28, H - 28 - cSize);
      ctx.stroke();

      // 5. Header Branding
      ctx.textAlign = 'center';
      ctx.fillStyle = '#C5A880';
      ctx.font = 'bold 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText('SKYLINE SMART RESIDENCE', W / 2, 85);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 28px serif';
      ctx.fillText('THẺ ĐÓN KHÁCH ĐIỆN TỬ', W / 2, 130);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px sans-serif';
      ctx.fillText('VIP VISITOR SMART PASS • HỆ THỐNG AN NINH TỰ ĐỘNG', W / 2, 160);

      // Gold divider line
      const divGrad = ctx.createLinearGradient(120, 0, W - 120, 0);
      divGrad.addColorStop(0, 'rgba(197, 168, 128, 0)');
      divGrad.addColorStop(0.5, 'rgba(197, 168, 128, 0.8)');
      divGrad.addColorStop(1, 'rgba(197, 168, 128, 0)');
      ctx.strokeStyle = divGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(100, 185);
      ctx.lineTo(W - 100, 185);
      ctx.stroke();

      // 6. Guest Information Card Box
      ctx.fillStyle = 'rgba(20, 27, 36, 0.85)';
      ctx.fillRect(80, 210, W - 160, 120);
      ctx.strokeStyle = 'rgba(197, 168, 128, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(80, 210, W - 160, 120);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#C5A880';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('KÍNH GỬI QUÝ KHÁCH THĂM:', 110, 242);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(activePass.visitorName || 'Khách Thăm Nhà', 110, 276);

      ctx.fillStyle = '#9FB1C7';
      ctx.font = '14px sans-serif';
      const towerText = activePass.towerName || `The Tropical ${inferTowerFromAptCode(activePass.apartmentCode)}`;
      ctx.fillText(`Điểm đến: Căn hộ ${activePass.apartmentCode} • ${towerText} • Chung cư Skyline`, 110, 304);
      ctx.fillStyle = '#C5A880';
      ctx.font = '13px sans-serif';
      ctx.fillText(`Chủ hộ bảo lãnh: ${activePass.hostName || 'Chủ hộ Căn ' + activePass.apartmentCode}${activePass.hostPhone ? ` • SĐT: ${activePass.hostPhone}` : ''}`, 110, 326);

      // 7. QR Code Card Container
      const qrBoxW = 340;
      const qrBoxH = 340;
      const qrBoxX = (W - qrBoxW) / 2;
      const qrBoxY = 360;

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.rect(qrBoxX, qrBoxY, qrBoxW, qrBoxH);
      ctx.fill();

      // Draw QR image
      const qrImg = new Image();
      await new Promise<void>((resolve, reject) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = reject;
        qrImg.src = qrUrl;
      });
      ctx.drawImage(qrImg, qrBoxX + 18, qrBoxY + 18, qrBoxW - 36, qrBoxH - 36);

      // 8. PIN Box below QR
      const pinBoxY = 730;
      ctx.fillStyle = 'rgba(16, 22, 30, 0.95)';
      ctx.fillRect(80, pinBoxY, W - 160, 115);
      ctx.strokeStyle = '#C5A880';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(80, pinBoxY, W - 160, 115);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '12px sans-serif';
      ctx.fillText('MÃ PIN TRA CỨU TẠI BÀN LỄ TÂN / CHỐT AN NINH', W / 2, pinBoxY + 35);

      ctx.fillStyle = '#F0D4A3';
      ctx.font = 'bold 38px monospace';
      ctx.fillText(activePass.pinCode, W / 2, pinBoxY + 82);

      // 9. Instructions & Validity
      const expTime = new Date(activePass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      const expDate = new Date(activePass.validUntil).toLocaleDateString('vi-VN');

      ctx.fillStyle = '#10B981';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(`Thời hạn hiệu lực: Đến ${expTime} ngày ${expDate} (${activePass.validHours} giờ)`, W / 2, 885);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px sans-serif';
      ctx.fillText('Quý khách vui lòng xuất trình mã QR tại Bàn Lễ Tân hoặc Chốt An Ninh.', W / 2, 920);
      ctx.fillText('Nhân viên an ninh sẽ xác thực thông tin và hướng dẫn lên căn hộ.', W / 2, 946);

      // 10. Watermark Footer
      ctx.fillStyle = 'rgba(197, 168, 128, 0.45)';
      ctx.font = '11px sans-serif';
      ctx.fillText('Chung cư Skyline Smart Residence • Mã hóa thời gian thực • Verified Pass', W / 2, 1070);

      // 11. Download trigger
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.download = `Skyline_The_Moi_Khach_${activePass.apartmentCode}_${(activePass.visitorName || 'VIP').replace(/\s+/g, '_')}.png`;
      a.href = dataUrl;
      a.click();
      showToast(t('Đã lưu ảnh Thẻ Mời Khách vào máy thành công!', 'Visitor pass PNG saved successfully!'), 'success');
    } catch (err) {
      console.error('Download card error:', err);
      showToast(t('Không thể lưu ảnh, vui lòng thử lại.', 'Unable to save image, please try again.'), 'error');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0A0E14]/85 backdrop-blur-sm animate-fadeIn">
      <div className={`bg-[#0D1117] border-t sm:border border-[#C5A880]/80 ${activePass ? 'sm:max-w-4xl lg:max-w-5xl' : 'sm:max-w-3xl'} w-full p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 text-white space-y-4 shadow-2xl rounded-none h-[100dvh] sm:h-auto sm:max-h-[94dvh] overflow-y-auto relative transition-[max-width] duration-200`}>
        
        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            className={`fixed top-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 bg-[#161D26] border text-xs font-bold rounded-none shadow-2xl flex items-center gap-2 animate-fadeIn max-w-[92vw] ${
              toast.type === 'error'
                ? 'border-rose-500/80 text-rose-200'
                : 'border-[#C5A880] text-[#C5A880]'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#222B35] pb-3 sm:pb-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-1.5 font-mono">
              <QrCode className="w-3.5 h-3.5" /> {isEn ? `Visitor Pass • Apt ${apartmentCode}` : `Đón Khách • Căn ${apartmentCode}`}
            </div>
            <h2 className="font-serif text-lg sm:text-2xl font-bold text-white mt-0.5">
              {isEn ? 'Visitor QR Access Pass' : 'Mã QR Đón Khách'}
            </h2>
          </div>

          <button aria-label={isEn ? 'Close' : 'Đóng'}
            onClick={handleModalClose}
            className="p-1.5 rounded-none text-gray-400 hover:text-white hover:bg-[#161B22] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Resident Pass Creation & Sharing */}
        <div className="space-y-4">
            {/* Building Policy & Privacy Guarantee Banner */}
            <div className="p-3 bg-[#121E2A] border border-[#1E3A5F] rounded-none flex items-start gap-2.5 text-xs text-cyan-200">
              <Info className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
              <div className="line-clamp-2 sm:line-clamp-none">
                {isEn
                  ? 'QR pass lets guests scan at the reception lobby and elevator to your apartment. Deliveries must be left at reception.'
                  : 'Mã QR dùng để khách quét qua sảnh lễ tân và thang máy lên căn hộ. Hàng shipper vui lòng gửi tại sảnh lễ tân.'}
              </div>
            </div>

            <div className={`grid grid-cols-1 md:grid-cols-2 ${activePass ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : ''} gap-4 sm:gap-5 items-start`}>
              
              {/* Form tạo mã thông tin khách */}
              <form onSubmit={handleGeneratePass} noValidate className="space-y-3.5 bg-[#121820] border border-[#222B35] p-3.5 sm:p-5 rounded-none text-xs min-w-0">
                <div className="text-xs font-bold uppercase tracking-wider text-[#C5A880] flex items-center justify-between gap-1.5 pb-2 border-b border-[#222B35]">
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5" /> {isEn ? 'Visitor Information' : 'Thông Tin Khách Thăm'}
                  </span>
                  <span className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-none ${livePassesCount >= 10 ? 'border-rose-500/60 bg-rose-950/50 text-rose-300' : 'border-[#2D3748] bg-[#161B22] text-gray-300'}`}>
                    {livePassesCount}/10
                  </span>
                </div>

                {formError && (
                  <div className="p-2.5 bg-rose-950/40 border border-rose-500/60 text-rose-200 text-[11px] flex items-start gap-2 rounded-none">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">{formError}</span>
                  </div>
                )}

                {!formError && duplicateLivePass && (
                  <div className="p-2.5 bg-amber-950/40 border border-amber-500/60 text-amber-200 text-[11px] flex items-center justify-between gap-2 rounded-none">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {isEn
                          ? `Guest "${duplicateLivePass.visitorName}" already has an active pass (#${duplicateLivePass.pinCode}).`
                          : `Khách "${duplicateLivePass.visitorName}" đang có thẻ còn hiệu lực (PIN #${duplicateLivePass.pinCode}).`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActivePass(duplicateLivePass)}
                      className="px-2 py-1 bg-[#C5A880] hover:bg-white text-[#0A0E14] font-bold text-[10px] shrink-0 cursor-pointer rounded-none"
                    >
                      {isEn ? 'Open QR' : 'Mở QR cũ'}
                    </button>
                  </div>
                )}

                {/* 1. Họ tên khách */}
                <div>
                  <label className="text-gray-300 font-medium block mb-1">
                    {isEn ? 'Visitor Full Name' : 'Họ Tên Khách Thăm'} <span className="text-rose-400">*</span>:
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={visitorName}
                    onChange={(e) => {
                      setVisitorName(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder={isEn ? 'e.g. John Doe, Nguyen Van An...' : 'VD: Nguyễn Văn An, Anh Minh...'}
                    className={`w-full bg-[#161B22] border p-2.5 text-white rounded-none focus:border-[#C5A880] outline-none font-sans ${
                      nameError ? 'border-rose-500/80' : 'border-[#2D3748]'
                    }`}
                    required
                  />
                  {nameError && (
                    <span className="text-[10.5px] text-rose-400 mt-1 block leading-snug">
                      {nameError}
                    </span>
                  )}
                </div>

                {/* 2. Số điện thoại & Số CCCD khách (Bắt buộc đối chiếu tại sảnh) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {isEn ? 'Visitor Phone (10 digits)' : 'Số Điện Thoại Khách'} <span className="text-rose-400">*</span>:
                    </label>
                    <div className="relative">
                      <input
                        type="tel"
                        maxLength={10}
                        required
                        value={visitorPhone}
                        onChange={(e) => {
                          setVisitorPhone(cleanPhoneNumber(e.target.value));
                          if (formError) setFormError(null);
                        }}
                        placeholder="0912345678"
                        className={`w-full bg-[#161B22] border p-2.5 pl-8 text-white rounded-none focus:border-[#C5A880] outline-none font-mono ${
                          phoneError ? 'border-rose-500/80' : 'border-[#2D3748]'
                        }`}
                      />
                      <Phone className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-3" />
                    </div>
                    {phoneError && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block leading-snug">
                        {phoneError}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {isEn ? 'Citizen ID / CCCD (12 digits)' : 'Số CCCD Khách (12 số)'} <span className="text-rose-400">*</span>:
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        required
                        value={visitorIdCard}
                        onChange={(e) => {
                          setVisitorIdCard(cleanCccdNumber(e.target.value));
                          if (formError) setFormError(null);
                        }}
                        placeholder="079092005566"
                        className={`w-full bg-[#161B22] border p-2.5 pl-8 text-white rounded-none focus:border-[#C5A880] outline-none font-mono ${
                          idCardError ? 'border-rose-500/80' : 'border-[#2D3748]'
                        }`}
                      />
                      <ShieldCheck className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-3" />
                    </div>
                    {idCardError && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block leading-snug">
                        {idCardError}
                      </span>
                    )}
                  </div>
                </div>

                {/* 3. Chế độ lượt ra vào (Mặc định 1 lượt chống chia sẻ QR) */}
                <div>
                  <label className="text-gray-300 font-medium block mb-1">
                    {isEn ? 'Entry Access Mode:' : 'Chế Độ Ra Vào An Ninh:'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEntryType('SINGLE')}
                      className={`p-2 border text-left rounded-none transition-colors cursor-pointer ${
                        entryType === 'SINGLE'
                          ? 'bg-[#C5A880]/15 border-[#C5A880] text-white'
                          : 'bg-[#161B22] border-[#2D3748] text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center gap-1">
                        <Lock className="w-3 h-3 text-[#C5A880]" />
                        {isEn ? 'Single Entry (Default)' : 'Vào 1 Lần (Mặc định)'}
                      </div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {isEn ? 'Expires immediately after check-out' : 'Tự khóa sau khi khách ra về'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryType('MULTI')}
                      className={`p-2 border text-left rounded-none transition-colors cursor-pointer ${
                        entryType === 'MULTI'
                          ? 'bg-[#C5A880]/15 border-[#C5A880] text-white'
                          : 'bg-[#161B22] border-[#2D3748] text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <div className="font-bold text-[11px] flex items-center gap-1">
                        <Unlock className="w-3 h-3 text-amber-400" />
                        {isEn ? 'Multi Entry' : 'Ra Vào Nhiều Lần'}
                      </div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {isEn ? 'Reusable within validity hours' : 'Dùng lại trong khung giờ hiệu lực'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* 3. Biển số xe & Thời gian hiệu lực */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {isEn ? 'License Plate (Optional):' : 'Biển Số Xe (Nếu Có):'}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        maxLength={15}
                        value={licensePlate}
                        onChange={(e) => {
                          setLicensePlate(cleanLicensePlate(e.target.value));
                          if (formError) setFormError(null);
                        }}
                        placeholder="51K-889.99"
                        className={`w-full bg-[#161B22] border p-2.5 pl-8 text-white font-mono uppercase rounded-none focus:border-[#C5A880] outline-none ${
                          plateError ? 'border-rose-500/80' : 'border-[#2D3748]'
                        }`}
                      />
                      <Car className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-3" />
                    </div>
                    {plateError && (
                      <span className="text-[10px] text-rose-400 mt-1 block leading-snug">
                        {plateError}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {isEn ? 'Validity Duration:' : 'Thời Gian Hiệu Lực:'}
                    </label>
                    <select
                      value={validHours}
                      onChange={(e) => setValidHours(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#2D3748] p-2.5 text-white rounded-none focus:border-[#C5A880] outline-none cursor-pointer"
                    >
                      <option value="1">{isEn ? '1 Hour (Quick visit)' : '1 Giờ (Gặp nhanh)'}</option>
                      <option value="2">{isEn ? '2 Hours (Casual visit)' : '2 Giờ (Tiếp khách)'}</option>
                      <option value="4">{isEn ? '4 Hours (Half day)' : '4 Giờ (Nửa ngày)'}</option>
                      <option value="8">{isEn ? '8 Hours (Full day)' : '8 Giờ (Trong ngày)'}</option>
                      <option value="24">{isEn ? '24 Hours (Overnight)' : '24 Giờ (Cả ngày)'}</option>
                    </select>
                  </div>
                </div>

                {/* Nút Tạo Mã */}
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="w-full py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] font-bold text-xs uppercase tracking-wider rounded-none shadow-lg transition-all flex items-center justify-center gap-2 mt-2 cursor-pointer active:scale-98"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {isEn ? 'Generating Pass...' : 'Đang Tạo Mã Mới...'}
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4" /> {isEn ? 'Generate Guest QR Pass' : 'Tạo Mã QR Mời Khách'}
                    </>
                  )}
                </button>
              </form>

              {/* Thẻ hiển thị mã QR & Bộ công cụ chia sẻ VIP */}
              {!activePass ? (
                <div className="bg-[#121820] border-2 border-dashed border-[#2D3748] p-5 sm:p-6 rounded-none flex flex-col items-center justify-center text-center h-full min-h-[300px] sm:min-h-[360px] space-y-3.5 shadow-inner">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-none bg-[#161D26] border border-[#2D3748] flex items-center justify-center text-[#C5A880]/70">
                    <QrCode className="w-7 h-7 sm:w-8 sm:h-8" />
                  </div>
                  <div className="space-y-1">
                    <div className="font-serif font-bold text-white text-base">{isEn ? 'No Visitor Pass Created Yet' : 'Chưa Tạo Thẻ Đón Khách'}</div>
                    <p className="text-xs text-gray-400 max-w-xs leading-relaxed">
                      {isEn ? <>Please fill in visitor information on the left and click <span className="text-[#C5A880] font-semibold">"Generate Guest QR Pass"</span> to export an official security QR pass.</> : <>Vui lòng điền thông tin khách thăm ở biểu mẫu bên trái và nhấn <span className="text-[#C5A880] font-semibold">"Tạo Mã QR Mời Khách"</span> để xuất thẻ QR bảo mật thực tế.</>}
                    </p>
                  </div>
                  <div className="text-[11px] text-gray-500 flex items-center gap-1.5 pt-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" /> {isEn ? '100% private — no personal visitor profile stored' : 'Hệ thống bảo mật 100% không lưu hồ sơ cá nhân'}
                  </div>
                </div>
              ) : (
                <div className="bg-gradient-to-b from-[#161D26] to-[#0E131A] border-2 border-[#C5A880] p-3.5 sm:p-4 rounded-none space-y-3 shadow-2xl flex flex-col justify-between min-w-0">
                  
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-[#222B35] pb-2.5">
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="font-serif font-bold text-white text-base truncate">
                        {activePass.visitorName || (isEn ? 'Guest Visitor' : 'Khách Thăm Nhà')}
                      </div>
                      <div className="text-[11px] text-[#C5A880]">
                        {isEn ? `Destination: Apt ${activePass.apartmentCode}` : `Điểm đến: Căn hộ ${activePass.apartmentCode}`} • {activePass.towerName || (isEn ? 'Skyline Residence' : 'Chung cư Skyline')}
                        {activePass.licensePlate && ` • ${isEn ? 'Plate:' : 'Xe:'} ${activePass.licensePlate}`}
                      </div>
                      <div className="text-[10px] text-gray-400">
                        {isEn ? 'Host:' : 'Chủ hộ:'} {activePass.hostName || (isEn ? 'Resident' : 'Chủ hộ')} {activePass.hostPhone ? `(${activePass.hostPhone})` : ''}
                      </div>
                    </div>
                    <div className="flex flex-col items-end shrink-0 ml-2 gap-1">
                      <span className="px-2 py-0.5 text-[9.5px] font-bold uppercase rounded-none border bg-emerald-950/80 text-emerald-300 border-emerald-500/60 font-mono inline-flex items-center whitespace-nowrap">
                        {activePass.entryType === 'MULTI'
                          ? (isEn ? 'MULTI ENTRY' : 'NHIỀU LƯỢT')
                          : (isEn ? '1-TIME PASS' : 'VÀO 1 LẦN')}
                      </span>
                      {activePass.visitorIdCard && (
                        <span className="text-[9.5px] text-[#C5A880] font-mono">
                          CCCD: {maskIdCard(activePass.visitorIdCard)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* QR Image Container */}
                  <div className="flex flex-col lg:flex-row items-center lg:items-start gap-3.5 bg-[#0A0E14] p-3 rounded-none border border-[#222B35] min-w-0">
                    <button type="button" className="bg-white p-2 rounded-none shadow-inner flex-shrink-0 group relative cursor-pointer" onClick={handleDownloadCardImage} title={isEn ? 'Click to save image' : 'Nhấn để lưu ảnh'} aria-label={isEn ? 'Save QR pass image' : 'Lưu ảnh mã QR khách thăm'}>
                      <QrImage
                        value={getScannableQrUrl(activePass)}
                        size={168}
                        alt={isEn ? 'Guest QR Pass' : 'QR Mời Khách'}
                        className="w-32 h-32 sm:w-36 sm:h-36 object-contain"
                      />
                      <div className="absolute inset-0 bg-[#0A0E14]/70 opacity-0 group-hover:opacity-100 transition-opacity rounded-none flex items-center justify-center text-white text-[10px] font-bold gap-1">
                        <Download className="w-3.5 h-3.5" /> {isEn ? 'Save' : 'Lưu ảnh'}
                      </div>
                    </button>

                    <div className="space-y-2 text-xs flex-1 min-w-0 w-full">
                      <div className="p-2.5 bg-[#121820] border border-[#222B35] rounded-none flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-gray-400 text-[10px] leading-snug">{isEn ? 'Reception Lookup PIN (6 digits):' : 'Mã PIN 6 Số Đọc Tại Lễ Tân:'}</div>
                          <div className="font-mono text-lg sm:text-xl font-bold text-[#C5A880] tracking-wider">
                            {activePass.pinCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyPin}
                          className="px-2.5 py-1.5 bg-[#1C2533] hover:bg-[#2A374A] text-gray-300 hover:text-white rounded-none text-[10px] inline-flex items-center gap-1 border border-gray-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                          title={isEn ? 'Copy PIN code' : 'Sao chép mã PIN'}
                        >
                          <Copy className="w-3 h-3 text-[#C5A880] shrink-0" /> {isEn ? 'Copy PIN' : 'Chép PIN'}
                        </button>
                      </div>

                      <div className="text-[10.5px] text-gray-300 bg-[#121820]/80 border border-[#222B35] p-2 leading-relaxed">
                        {isEn ? (
                          <>
                            <strong className="text-[#C5A880]">How to use:</strong> Visitor scans QR to open pass on mobile, or tells <strong className="text-white font-mono">{activePass.pinCode}</strong> to reception at <em>Visitor Control → Enter PIN</em>.
                          </>
                        ) : (
                          <>
                            <strong className="text-[#C5A880]">Cách dùng:</strong> Khách quét mã QR để mở thẻ mời trên điện thoại, hoặc đọc <strong className="text-white font-mono">{activePass.pinCode}</strong> cho Lễ tân nhập tại mục <em>Kiểm Soát Khách → Nhập PIN</em>.
                          </>
                        )}
                      </div>

                      <div className="text-[11px] text-gray-300 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-emerald-400">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{isEn ? `Valid duration: ${activePass.validHours} hours` : `Thời hạn hiệu lực: ${activePass.validHours} giờ`}</span>
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {isEn ? 'Until' : 'Đến'} {new Date(activePass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} ({new Date(activePass.validUntil).toLocaleDateString('vi-VN')})
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ======================================================= */}
                  {/* BỘ CÔNG CỤ CHIA SẺ, ZALO, MESSENGER, LƯU ẢNH THEO YÊU CẦU */}
                  {/* ======================================================= */}
                  <div className="space-y-2 pt-1 border-t border-[#222B35]">
                    <div className="text-[10px] uppercase tracking-wider font-bold text-gray-400 flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Share2 className="w-3 h-3 text-[#C5A880]" /> {isEn ? 'Share Pass to Visitor:' : 'Chia Sẻ Mã Đến Khách:'}
                      </span>
                      <span className="text-[9.5px] text-emerald-400 font-normal">{isEn ? 'Ready to share' : 'Sẵn sàng gửi'}</span>
                    </div>

                    {/* HÀNG 1: CÁC KÊNH CHIA SẺ TRỰC TIẾP */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {/* Nút Gửi Zalo */}
                      <button
                        type="button"
                        onClick={handleShareZalo}
                        className="py-2.5 px-2 bg-[#0068FF]/15 hover:bg-[#0068FF] text-[#60A5FA] hover:text-white border border-[#0068FF]/50 rounded-none text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer group"
                        title={isEn ? 'Copy invitation and open Zalo to send' : 'Sao chép lời mời và mở Zalo để gửi'}
                      >
                        <ZaloIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{isEn ? 'Send via Zalo' : 'Gửi Zalo'}</span>
                      </button>

                      {/* Nút Gửi Messenger */}
                      <button
                        type="button"
                        onClick={handleShareMessenger}
                        className="py-2.5 px-2 bg-[#0084FF]/15 hover:bg-[#0084FF] text-[#38BDF8] hover:text-white border border-[#0084FF]/50 rounded-none text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer group"
                        title={isEn ? 'Copy invitation and open Messenger' : 'Sao chép lời mời và mở Messenger'}
                      >
                        <MessengerIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">Messenger</span>
                      </button>

                      {/* Nút Lưu Ảnh Thẻ Mời PNG */}
                      <button
                        type="button"
                        onClick={handleDownloadCardImage}
                        disabled={isDownloading}
                        className="py-2.5 px-2 bg-[#C5A880]/20 hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0D1117] border border-[#C5A880] rounded-none text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
                        title={isEn ? 'Download VIP guest pass image as PNG' : 'Tải ảnh thẻ mời VIP định dạng PNG về máy'}
                      >
                        {isDownloading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span className="truncate">{isEn ? 'Save Image' : 'Lưu Ảnh'}</span>
                      </button>
                    </div>

                    {/* HÀNG 2: TIỆN ÍCH LIÊN KẾT & CHIA SẺ HỆ THỐNG */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {/* Sao chép link */}
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="py-2.5 px-3 bg-[#161B22] hover:bg-[#1E2530] text-gray-300 hover:text-white border border-[#2D3748] rounded-none text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400 font-bold truncate">{isEn ? 'Link Copied' : 'Đã Chép Link'}</span>
                          </>
                        ) : (
                          <>
                            <Link className="w-3.5 h-3.5 text-[#C5A880]" />
                            <span className="truncate">{isEn ? 'Copy Guest Access Link' : 'Sao Chép Link Đón Khách'}</span>
                          </>
                        )}
                      </button>

                      {/* Chia sẻ hệ thống / Khác */}
                      <button
                        type="button"
                        onClick={handleNativeShare}
                        className="py-2.5 px-3 bg-[#161B22] hover:bg-[#1E2530] text-gray-300 hover:text-white border border-[#2D3748] rounded-none text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#C5A880]" />
                        <span className="truncate">{isEn ? 'Other Share' : 'Chia Sẻ Khác'}</span>
                      </button>
                    </div>

                    {/* HÀNG 3: XEM TRƯỚC NỘI DUNG KHI KHÁCH QUÉT MÃ QR & TRANG WEB ONLINE */}
                    <div className="pt-2 border-t border-[#222B35] space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowScannedContent(!showScannedContent)}
                          className="text-[11px] text-[#C5A880] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer font-medium"
                        >
                          <Scan className="w-3.5 h-3.5" />
                          <span>{showScannedContent ? t('Thu gọn nội dung quét') : t('Xem nội dung hiển thị khi quét mã')}</span>
                        </button>

                        <a
                          href={`/visitor-pass?id=${activePass.id}&pin=${activePass.pinCode}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-1 transition-colors font-medium"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{t('Mở Thẻ Mời Online')}</span>
                        </a>
                      </div>

                      {showScannedContent && (
                        <div className="p-3 bg-[#0A0E14] border border-[#222B35] text-[11px] font-mono text-gray-300 whitespace-pre-wrap leading-relaxed animate-fadeIn select-all max-h-48 overflow-y-auto">
                          {getReadablePassSummary(activePass)}
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              )}
            </div>

            {/* Danh sách thẻ mời gần đây của căn hộ (xem lại QR / hủy thẻ chưa check-in) */}
            {apartmentPasses.length > 0 && (
              <div className="bg-[#121820] border border-[#222B35] p-3.5 sm:p-4 rounded-none space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222B35] pb-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#C5A880] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    {isEn
                      ? `Your Apartment Visitor Passes (${livePassesCount}/10 active)`
                      : `Thẻ Mời Khách Của Căn Hộ (${livePassesCount}/10 đang hoạt động)`}
                  </div>
                  <span className="text-[10px] text-gray-400">
                    {isEn ? 'Click a pass to re-open QR or cancel unused passes' : 'Chọn thẻ để mở lại QR hoặc hủy thẻ chưa sử dụng'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
                  {apartmentPasses.slice(0, 6).map((p) => {
                    const st = getEffectiveVisitorPassStatus(p);
                    const overstay = isVisitorPassOverstay(p);
                    const isSelected = activePass?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`p-2.5 bg-[#0D1117] border rounded-none flex items-center justify-between gap-2 transition-colors ${
                          isSelected ? 'border-[#C5A880]' : 'border-[#222B35] hover:border-[#2D3748]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActivePass(p)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-white truncate">{p.visitorName}</span>
                            <span className="font-mono text-[10px] text-[#C5A880] shrink-0">#{p.pinCode}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px]">
                            {st === 'ACTIVE' && (
                              <span className="text-emerald-400 font-semibold">{isEn ? 'Waiting' : 'Chờ đến'}</span>
                            )}
                            {st === 'CHECKED_IN' && !overstay && (
                              <span className="text-cyan-400 font-semibold">{isEn ? 'Checked In' : 'Trong tòa'}</span>
                            )}
                            {overstay && (
                              <span className="text-rose-400 font-semibold">{isEn ? 'Overstay' : 'Quá giờ'}</span>
                            )}
                            {st === 'COMPLETED' && (
                              <span className="text-gray-400">{isEn ? 'Checked Out' : 'Đã ra về'}</span>
                            )}
                            {st === 'EXPIRED' && (
                              <span className="text-rose-400">{isEn ? 'Expired' : 'Hết hạn'}</span>
                            )}
                            <span className="text-gray-500">
                              • {new Date(p.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {p.licensePlate && <span className="text-gray-400 font-mono">• {p.licensePlate}</span>}
                          </div>
                        </button>

                        {st !== 'CHECKED_IN' && (
                          <button
                            type="button"
                            disabled={cancellingId === p.id}
                            onClick={() => handleCancelOwnPass(p)}
                            title={isEn ? 'Cancel this visitor pass' : 'Hủy thẻ mời này'}
                            aria-label={isEn ? `Cancel pass for ${p.visitorName}` : `Hủy thẻ mời của ${p.visitorName}`}
                            className="p-1.5 bg-rose-950/30 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/40 rounded-none transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            {cancellingId === p.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

      </div>
    </div>
  );
}
