'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import QrImage from '@/components/ui/QrImage';
import { 
  ShieldCheck, 
  CheckCircle2, 
  Clock, 
  User, 
  Phone, 
  Car, 
  Building, 
  QrCode, 
  Copy, 
  Check, 
  ExternalLink, 
  AlertTriangle, 
  MapPin, 
  Sparkles, 
  Shield,
  ArrowRight,
  PhoneCall,
  XCircle,
  RefreshCw,
  Home,
  KeyRound,
  Search
} from 'lucide-react';
import { GeneratedVisitorPass, buildVisitorPassQrUrl } from '@/lib/visitorStore';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';

function VisitorPassViewer() {
  const { t, isEn } = useLanguage();
  const { currentUser } = useAuth();
  const canStaffCheckIn = currentUser?.role === 'ADMIN' || currentUser?.role === 'RECEPTIONIST';
  const router = useRouter();
  const searchParams = useSearchParams();
  const passIdParam = searchParams.get('id') || searchParams.get('passId') || '';
  const pinParam = searchParams.get('pin') || '';

  const [manualIdInput, setManualIdInput] = useState(passIdParam);
  const [manualPinInput, setManualPinInput] = useState(pinParam);
  const [pass, setPass] = useState<GeneratedVisitorPass | null>(null);
  const [loading, setLoading] = useState(Boolean(passIdParam && pinParam));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedPin, setCopiedPin] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [checkInSuccess, setCheckInSuccess] = useState(false);
  const [staffIdVerified, setStaffIdVerified] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  // Countdown timer state
  const [timeLeft, setTimeLeft] = useState<{ hours: number; minutes: number; seconds: number; isExpired: boolean }>({
    hours: 0,
    minutes: 0,
    seconds: 0,
    isExpired: false
  });

  // Fetch visitor pass from API
  const fetchPassData = useCallback(async (targetId = passIdParam, targetPin = pinParam) => {
    const cleanId = targetId.trim();
    const cleanPin = targetPin.trim();
    if (!cleanId && !cleanPin) {
      setLoading(false);
      setErrorMsg(null);
      setPass(null);
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);

      // Lễ tân / BQL đã đăng nhập có thể tra cứu chỉ bằng Mã PIN 6 số
      if (!cleanId && cleanPin && canStaffCheckIn) {
        const staffRes = await fetch(`/api/visitor?pin=${encodeURIComponent(cleanPin)}`, { credentials: 'include' });
        const staffData = await staffRes.json();
        if (staffRes.ok && staffData.success && staffData.pass) {
          setPass(staffData.pass);
          return;
        }
        setErrorMsg(
          staffData.message
            ? t(staffData.message)
            : t('Không tìm thấy thẻ khách khớp mã PIN này.', 'No visitor pass found matching this PIN.')
        );
        setPass(null);
        return;
      }

      if (!cleanId || !cleanPin) {
        setErrorMsg(
          t(
            'Quý khách vui lòng nhập đầy đủ Mã thẻ vé (VD: SKY-PASS-...) và Mã PIN 6 số.',
            'Please enter both the Pass ID (e.g. SKY-PASS-...) and the 6-digit PIN.'
          )
        );
        setPass(null);
        return;
      }

      const url = `/api/visitor/public?id=${encodeURIComponent(cleanId)}&pin=${encodeURIComponent(cleanPin)}`;
      const res = await fetch(url);
      const data = await res.json();

      if (data.success && data.pass) {
        setPass(data.pass);
      } else {
        setErrorMsg(
          data.message
            ? t(data.message)
            : t('Không tìm thấy thông tin thẻ khách thăm.', 'Visitor pass details not found.')
        );
        setPass(null);
      }
    } catch (err: any) {
      console.error('Fetch visitor pass error:', err);
      setErrorMsg(t('Lỗi kết nối máy chủ. Vui lòng thử lại sau.', 'Server connection error. Please try again later.'));
    } finally {
      setLoading(false);
    }
  }, [passIdParam, pinParam, canStaffCheckIn]);

  useEffect(() => {
    setManualIdInput(passIdParam);
    setManualPinInput(pinParam);
    void fetchPassData(passIdParam, pinParam);
  }, [passIdParam, pinParam, fetchPassData]);

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = manualIdInput.trim().toUpperCase();
    const cleanPin = manualPinInput.replace(/\D/g, '').slice(0, 6);
    if (cleanId && cleanPin) {
      router.replace(`/visitor-pass?id=${encodeURIComponent(cleanId)}&pin=${encodeURIComponent(cleanPin)}`);
    } else {
      fetchPassData(cleanId, cleanPin);
    }
  };

  // Real-time Countdown calculation
  useEffect(() => {
    if (!pass?.validUntil) return;

    const calculateTimeLeft = () => {
      const difference = new Date(pass.validUntil).getTime() - Date.now();
      if (difference <= 0) {
        setTimeLeft({ hours: 0, minutes: 0, seconds: 0, isExpired: true });
        return;
      }

      const hours = Math.floor(difference / (1000 * 60 * 60));
      const minutes = Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((difference % (1000 * 60)) / 1000);

      setTimeLeft({ hours, minutes, seconds, isExpired: false });
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);
    return () => clearInterval(timer);
  }, [pass?.validUntil]);

  // Copy PIN action
  const handleCopyPin = () => {
    if (!pass?.pinCode) return;
    navigator.clipboard.writeText(pass.pinCode);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 2500);
  };

  // Receptionist / Security check-in
  const handleConfirmCheckIn = async () => {
    if (!pass || !staffIdVerified) return;
    try {
      setIsCheckingIn(true);
      setCheckInError(null);
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CHECK_IN',
          passId: pass.id,
          idVerified: true,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.pass) {
        setPass(data.pass);
        setCheckInSuccess(true);
        setTimeout(() => setCheckInSuccess(false), 4000);
      } else {
        setCheckInError(data?.message || t('Không thể xác nhận Check-In.', 'Unable to confirm Check-In.'));
      }
    } catch (err) {
      console.error('Check-in error:', err);
      setCheckInError(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    } finally {
      setIsCheckingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="portal-shell min-h-screen bg-[#070A0E] flex flex-col items-center justify-center p-4 text-[#C5A880] space-y-3">
        <RefreshCw className="w-8 h-8 animate-spin" />
        <p className="text-xs font-mono uppercase tracking-widest text-gray-300">{t('Đang tải thẻ mời khách Skyline...', 'Loading Skyline visitor pass...')}</p>
      </div>
    );
  }

  if (!pass) {
    return (
      <div className="portal-shell min-h-screen bg-[#0A0E14] flex flex-col items-center justify-center p-4 text-white relative">
        <div className="absolute top-4 right-4"><LanguageSwitcher variant="inline" /></div>
        <div className="max-w-md w-full bg-[#0E131B] border border-[#C5A880]/60 p-6 space-y-5 shadow-2xl rounded-none">
          <div className="text-center space-y-1.5">
            <div className="w-12 h-12 bg-[#141B24] border border-[#C5A880]/60 text-[#C5A880] mx-auto flex items-center justify-center rounded-none">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="font-serif text-xl font-bold text-white">{t('Tra Cứu Thẻ Đón Khách & Mã PIN', 'Visitor Pass & PIN Lookup')}</h2>
            <p className="text-xs text-gray-400 leading-relaxed">
              {canStaffCheckIn
                ? t('Nhân viên Lễ tân / BQL có thể nhập trực tiếp Mã PIN 6 số (hoặc kèm Mã thẻ vé) để xác thực khách.', 'Reception / Management staff can enter the 6-digit PIN directly (or with Pass ID) to verify.')
                : t('Nhập Mã thẻ vé (SKY-PASS-...) và Mã PIN 6 số do Chủ hộ gửi để mở Thẻ Đón Khách Điện Tử.', 'Enter Pass ID (SKY-PASS-...) and 6-digit PIN from the owner to open your e-Pass.')}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-950/70 border border-rose-500/70 text-rose-200 text-xs flex items-start gap-2 rounded-none">
              <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleManualLookup} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-gray-300 font-medium mb-1">
                {t('Mã Thẻ Vé', 'Pass ID')} {canStaffCheckIn ? t('(Tùy chọn với Lễ tân)', '(Optional for Staff)') : '*'}
              </label>
              <input
                type="text"
                value={manualIdInput}
                onChange={(e) => setManualIdInput(e.target.value.toUpperCase())}
                placeholder={isEn ? 'e.g. SKY-PASS-ABCDEF23' : 'VD: SKY-PASS-ABCDEF23'}
                className="w-full bg-[#141B24] border border-[#2D3748] focus:border-[#C5A880] p-2.5 text-white font-mono uppercase rounded-none outline-none"
                required={!canStaffCheckIn}
              />
            </div>

            <div>
              <label className="block text-gray-300 font-medium mb-1">
                {t('Mã PIN 6 Số *', '6-Digit PIN *')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={manualPinInput}
                onChange={(e) => setManualPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder={isEn ? 'Enter 6 digits (e.g. 849201)' : 'Nhập 6 chữ số (VD: 849201)'}
                className="w-full bg-[#141B24] border border-[#2D3748] focus:border-[#C5A880] p-2.5 text-[#C5A880] text-base font-mono font-bold tracking-[0.25em] rounded-none outline-none"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-[#C5A880] hover:bg-white text-[#0A0E14] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors rounded-none cursor-pointer"
            >
              <Search className="w-4 h-4" /> {t('Mở Thẻ Đón Khách', 'Open Visitor Pass')}
            </button>
          </form>

          <div className="pt-2 border-t border-[#222B35] text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-[#C5A880]"
            >
              <Home className="w-3.5 h-3.5" /> {t('Về Trang Chủ Skyline', 'Back to Skyline Home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isExpired = timeLeft.isExpired || pass.status === 'EXPIRED';
  const isCheckedIn = pass.status === 'CHECKED_IN';
  const expDateObj = new Date(pass.validUntil);
  const expTimeStr = expDateObj.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  const expDateStr = expDateObj.toLocaleDateString('vi-VN');

  return (
    <div className="portal-shell min-h-screen bg-[#070A0E] text-white flex flex-col items-center justify-center p-3 sm:p-6 py-8 relative">
      {/* Background Ambience */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-[#1C2533]/40 via-[#070A0E] to-[#05070A] pointer-events-none" />

      <div className="absolute top-4 right-4 z-10"><LanguageSwitcher variant="inline" /></div>
      <div className="relative w-full max-w-lg space-y-4 sm:space-y-5 animate-fadeIn">
        {/* Luxury Brand Header */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#121820] border border-[#C5A880]/60 text-[#C5A880] text-[10.5px] uppercase tracking-[0.25em] font-semibold shadow">
            <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" /> Skyline Smart Residence
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-tight pt-1">
            {t('Thư Mời Đón Khách Điện Tử', 'Digital Visitor Pass')}
          </h1>
          <p className="text-xs text-gray-400">
            {t('Hệ thống an ninh tiếp đón tự động • Bảo lãnh chính thức từ Chủ hộ', 'Automated reception security • Sponsored by Apartment Owner')}
          </p>
        </div>

        {/* Main Digital Pass Card */}
        <div className="bg-[#121820] border-2 border-[#C5A880] shadow-2xl overflow-hidden relative">
          
          {/* Top Gold Corner Accents */}
          <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[#E2C799]" />
          <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[#E2C799]" />
          <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-[#E2C799]" />
          <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[#E2C799]" />

          {/* Status Banner */}
          <div className={`p-4 border-b flex items-center justify-between gap-3 ${
            isExpired 
              ? 'bg-rose-950/70 border-rose-500 text-rose-200' 
              : isCheckedIn
              ? 'bg-amber-950/60 border-amber-500 text-amber-200'
              : 'bg-emerald-950/70 border-emerald-500 text-emerald-200'
          }`}>
            <div className="flex items-center gap-2.5">
              {isExpired ? (
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
              ) : isCheckedIn ? (
                <Clock className="w-5 h-5 text-amber-400 shrink-0" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
              <div>
                <div className="font-bold text-xs uppercase tracking-wider font-mono">
                  {isExpired 
                    ? t('Thẻ Đón Khách Đã Hết Hạn', 'Visitor Pass Expired')
                    : isCheckedIn 
                    ? t('Khách Đã Check-In Tại Tòa Nhà', 'Visitor Checked In')
                    : t('Thẻ Hợp Lệ • Được Phép Vào Tòa Nhà', 'Valid Pass • Entry Authorized')}
                </div>
                <div className="text-[11px] opacity-90">
                  {isExpired 
                    ? (isEn ? `Expired at ${expTimeStr} on ${expDateStr}` : `Hết hạn lúc ${expTimeStr} ngày ${expDateStr}`)
                    : isCheckedIn 
                    ? (isEn ? `Verified at ${pass.checkedInAt || 'today'}` : `Đã xác thực lúc ${pass.checkedInAt || 'hôm nay'}`)
                    : (isEn ? `Valid until ${expTimeStr} on ${expDateStr}` : `Hiệu lực đến ${expTimeStr} ngày ${expDateStr}`)}
                </div>
              </div>
            </div>

            <span className="text-[10px] font-mono px-2 py-0.5 border border-current font-bold uppercase shrink-0 inline-flex items-center whitespace-nowrap">
              {pass.id}
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Countdown Clock (If Active) */}
            {!isExpired && (
              <div className="p-3 bg-[#0A0E14] border border-[#222B35] flex items-center justify-between gap-2">
                <div className="text-[11px] text-gray-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#C5A880]" />
                  <span>{t('Thời gian hiệu lực còn lại:', 'Remaining validity:')}</span>
                </div>
                <div className="font-mono text-sm font-bold text-emerald-400 flex items-center gap-1">
                  <span className="bg-[#161D26] px-1.5 py-0.5 border border-emerald-500/40 inline-flex items-center whitespace-nowrap">{String(timeLeft.hours).padStart(2, '0')}h</span>
                  <span>:</span>
                  <span className="bg-[#161D26] px-1.5 py-0.5 border border-emerald-500/40 inline-flex items-center whitespace-nowrap">{String(timeLeft.minutes).padStart(2, '0')}m</span>
                  <span>:</span>
                  <span className="bg-[#161D26] px-1.5 py-0.5 border border-emerald-500/40 inline-flex items-center whitespace-nowrap">{String(timeLeft.seconds).padStart(2, '0')}s</span>
                </div>
              </div>
            )}

            {/* Information Grid: Khách Thăm & Chủ Hộ Bảo Lãnh */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              
              {/* Box 1: Khách Thăm */}
              <div className="p-3.5 bg-[#0D1117] border border-[#222B35] space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-[#C5A880] font-bold flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> {t('Thông Tin Khách Thăm', 'Visitor Info')}
                </div>
                <div className="font-bold text-base text-white truncate" title={pass.visitorName}>
                  {pass.visitorName || t('Quý Khách', 'Guest')}
                </div>
                <div className="space-y-1 text-gray-300 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <Phone className="w-3 h-3 text-gray-400 shrink-0" />
                    <span>{pass.phoneNumber || t('Không cung cấp SĐT', 'No phone provided')}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Car className="w-3 h-3 text-gray-400 shrink-0" />
                    <span className="font-mono font-semibold text-white">
                      {pass.licensePlate ? `${t('Xe:', 'Plate:')} ${pass.licensePlate}` : t('Đi bộ / Taxi công nghệ', 'Walk-in / Rideshare')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Box 2: Điểm Đến & Chủ Hộ Bảo Lãnh */}
              <div className="p-3.5 bg-[#0D1117] border border-[#222B35] space-y-2">
                <div className="text-[10px] uppercase tracking-wider text-[#C5A880] font-bold flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5" /> {t('Điểm Đến & Bảo Lãnh', 'Destination & Host')}
                </div>
                <div className="font-bold text-base text-[#C5A880] flex items-center gap-1.5">
                  <span>{t('Căn', 'Unit')} {pass.apartmentCode}</span>
                  <span className="text-xs text-gray-400 font-normal">• {pass.towerName || 'Tropical BS-07'}</span>
                </div>
                <div className="space-y-1 text-gray-300 text-[11px]">
                  <div>
                    {t('Chủ hộ:', 'Host:')} <strong className="text-white">{pass.hostName || t('Chủ Hộ', 'Owner')}</strong>
                  </div>
                  {pass.hostPhone && (
                    <a
                      href={`tel:${pass.hostPhone}`}
                      className="inline-flex items-center gap-1 text-cyan-400 hover:underline pt-0.5"
                    >
                      <PhoneCall className="w-3 h-3" /> {t('Gọi chủ hộ', 'Call host')} ({pass.hostPhone})
                    </a>
                  )}
                </div>
              </div>

            </div>

            {/* QR Code + Giant PIN Box for Reception Check-in */}
            <div className="p-5 bg-gradient-to-r from-[#161D26] to-[#0E141D] border border-[#C5A880] text-center space-y-3 shadow-lg rounded-none">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-gray-300 flex items-center justify-center gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-[#C5A880]" />
                <span>{t('Mã QR & Mã PIN Xuất Trình Tại Lễ Tân / Cổng An Ninh', 'Present QR Code & PIN at Reception / Security Gate')}</span>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-5 pt-1">
                <div className="p-2.5 bg-white border border-[#C5A880]/60 rounded-none shadow-md shrink-0">
                  <QrImage
                    value={
                      pass.qrData && /^https?:\/\//i.test(pass.qrData.trim())
                        ? pass.qrData.trim()
                        : buildVisitorPassQrUrl(pass.id, pass.pinCode)
                    }
                    size={180}
                    alt={t('Mã QR Đón Khách', 'Visitor QR Code')}
                    className="w-40 h-40 object-contain"
                  />
                </div>
                <div className="space-y-2.5">
                  <div className="text-[10px] uppercase tracking-widest text-gray-400 font-mono">
                    {t('Mã PIN 6 Số Tra Cứu Nhanh', '6-Digit Quick Lookup PIN')}
                  </div>
                  <div className="font-mono text-4xl sm:text-5xl font-extrabold text-[#F0D4A3] tracking-[0.2em]">
                    {pass.pinCode}
                  </div>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleCopyPin}
                      className="px-3 py-1.5 bg-[#1C2533] hover:bg-[#2A374A] border border-[#C5A880] text-[#C5A880] hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                    >
                      {copiedPin ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPin ? t('Đã Sao Chép PIN', 'PIN Copied') : t('Sao Chép Mã PIN', 'Copy PIN')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Check-in Instructions */}
            <div className="p-4 bg-[#0A0E14] border border-[#222B35] space-y-2.5 text-xs text-gray-300">
              <div className="font-bold uppercase tracking-wider text-[#C5A880] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" /> {t('Hướng Dẫn Tiếp Đón Tại Tòa Nhà:', 'Building Check-in Guide:')}
              </div>
              <ol className="space-y-1.5 list-decimal list-inside text-gray-300 leading-relaxed text-[11.5px]">
                {isEn ? (
                  <>
                    <li>Present this pass or share <strong>PIN {pass.pinCode}</strong> at Reception / Lobby Security.</li>
                    <li>Staff will verify sponsorship from the owner of unit <strong>{pass.apartmentCode}</strong>.</li>
                    <li>Receive an elevator access card or lobby entry to the apartment.</li>
                  </>
                ) : (
                  <>
                    <li>Xuất trình màn hình thẻ mời này hoặc đọc <strong>mã PIN {pass.pinCode}</strong> tại Quầy Lễ Tân / Bốt An Ninh Sảnh Tòa Nhà.</li>
                    <li>Nhân viên lễ tân đối soát thông tin bảo lãnh hợp lệ từ chủ hộ căn <strong>{pass.apartmentCode}</strong>.</li>
                    <li>Nhận thẻ thang máy phân tầng hoặc được nhân viên an ninh mở cửa sảnh để lên căn hộ.</li>
                  </>
                )}
              </ol>
            </div>

            {/* Check-in Success / Error Banner */}
            {checkInSuccess && (
              <div className="p-3 bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-xs flex items-center gap-2 animate-fadeIn font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t('Xác nhận đối chiếu CCCD & check-in thành công! Khách đã được ghi nhận vào tòa nhà.', 'ID verified & Check-in confirmed! Visitor entry recorded.')}</span>
              </div>
            )}
            {checkInError && (
              <div className="p-3 bg-rose-950/80 border border-rose-500 text-rose-200 text-xs flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{checkInError}</span>
              </div>
            )}

            {canStaffCheckIn && !isCheckedIn && !isExpired && (
              <label className="p-3 bg-[#141B24] border border-[#C5A880]/50 flex items-start gap-2.5 text-xs text-gray-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={staffIdVerified}
                  onChange={(e) => {
                    setStaffIdVerified(e.target.checked);
                    if (checkInError) setCheckInError(null);
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#C5A880] cursor-pointer shrink-0"
                />
                <span>
                  {t(
                    'Lễ tân xác nhận đã đối chiếu CCCD/VNeID bản gốc của khách khớp với thẻ bảo lãnh',
                    'Reception confirms inspection of guest original ID / VNeID matching host pass'
                  )}
                  {pass.visitorIdCardMasked ? ` (${pass.visitorIdCardMasked})` : ''}.
                </span>
              </label>
            )}

            {/* Action Buttons: Hotline & Receptionist Check-in */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <a
                href="tel:19008899"
                className="py-3 px-3 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors rounded-none"
              >
                <PhoneCall className="w-3.5 h-3.5 text-[#C5A880]" />
                <span>{t('Hotline Lễ Tân: 1900 8899', 'Reception Hotline: 1900 8899')}</span>
              </a>

              {canStaffCheckIn && !isCheckedIn && !isExpired ? (
                <button
                  type="button"
                  onClick={handleConfirmCheckIn}
                  disabled={isCheckingIn || !staffIdVerified}
                  className="py-3 px-3 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isCheckingIn ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{t('Xác Nhận Check-In (Lễ Tân)', 'Confirm Check-In (Staff)')}</span>
                </button>
              ) : isCheckedIn ? (
                <div className="py-3 px-3 bg-[#161D26] border border-emerald-500/40 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-1.5 font-mono">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {t('Đã Vào Tòa Nhà', 'Checked In')}
                </div>
              ) : null}
            </div>

          </div>

          {/* Card Footer */}
          <div className="p-3 bg-[#0A0E14] border-t border-[#222B35] text-center text-[10.5px] text-gray-400">
            {t('Chung cư cao cấp Skyline Smart Residence • Xác thực mã hóa thời gian thực', 'Skyline Smart Residence • Real-time Encrypted Verification')}
          </div>

        </div>

        {/* Back Link */}
        <div className="text-center pt-1">
          <Link
            href="/"
            className="text-xs text-[#C5A880] hover:text-white hover:underline inline-flex items-center gap-1 transition-colors"
          >
            ← {t('Về Trang Chủ Chung Cư Skyline', 'Back to Skyline Residence Home')}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function VisitorPassPage() {
  const { t } = useLanguage();
  return (
    <Suspense fallback={
      <div className="portal-shell min-h-screen bg-[#070A0E] flex flex-col items-center justify-center p-4 text-[#C5A880] space-y-3">
        <RefreshCw className="w-8 h-8 animate-spin" />
        <p className="text-xs font-mono uppercase tracking-widest text-gray-300">
          {t('Đang khởi tạo thẻ mời khách...', 'Loading visitor e-Pass...')}
        </p>
      </div>
    }>
      <VisitorPassViewer />
    </Suspense>
  );
}
