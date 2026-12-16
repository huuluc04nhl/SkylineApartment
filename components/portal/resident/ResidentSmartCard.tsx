'use client';

import React, { useState, useEffect, useCallback } from 'react';
import QrImage from '@/components/ui/QrImage';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  ShieldCheck, 
  Wifi, 
  RotateCw, 
  QrCode, 
  Sparkles, 
  CreditCard, 
  Waves, 
  CheckCircle2, 
  Lock, 
  KeyRound,
  Building,
  User as UserIcon
} from 'lucide-react';
import SkylineLogo from '@/components/shared/SkylineLogo';
import { User } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';
import { addFacilityCheckinLog } from '@/lib/facilityStore';

interface ResidentSmartCardProps {
  currentUser: User;
  onTapSuccess?: (facilityName: string) => void;
  className?: string;
}

export default function ResidentSmartCard({ 
  currentUser, 
  onTapSuccess,
  className = '' 
}: ResidentSmartCardProps) {
  const { t, isEn } = useLanguage();
  const [isFlipped, setIsFlipped] = useState(false);
  const [isTapping, setIsTapping] = useState(false);
  const [tapMessage, setTapMessage] = useState<string | null>(null);
  const [cardToken, setCardToken] = useState<string>('');

  const fetchCardToken = useCallback(async () => {
    try {
      const res = await fetch('/api/user/card-token', { credentials: 'include' });
      if (!res.ok) return;
      const json = await res.json();
      if (typeof json?.token === 'string' && json.token) {
        setCardToken(json.token);
      }
    } catch {
      // Giữ trạng thái fallback nếu mất kết nối tạm thời
    }
  }, []);

  useEffect(() => {
    void fetchCardToken();
    const timer = setInterval(() => {
      void fetchCardToken();
    }, 45_000);
    return () => clearInterval(timer);
  }, [fetchCardToken]);

  const isOwner = currentUser.role === 'OWNER';
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const idSuffix = currentUser.id_card_no 
    ? currentUser.id_card_no.slice(-4) 
    : (currentUser.phone ? currentUser.phone.slice(-4) : '8899');
  const cardNumber = `8492 • ${aptCode} • ${idSuffix} • ${isOwner ? 'MSTR' : 'MBR'}`;
  const currentYear = new Date().getFullYear();
  const expiryDate = `12/${currentYear + 5}`;
  const cardHolder = (currentUser?.full_name || (currentUser as any)?.fullname || t('CƯ DÂN SKYLINE')).toUpperCase();
  const cardType = isOwner ? t('THẺ CHỦ HỘ KIM CƯƠNG', 'DIAMOND OWNER PASS') : t('THẺ CƯ DÂN GIA ĐÌNH', 'FAMILY RESIDENT PASS');

  const handleSimulateTap = () => {
    setIsTapping(true);
    setTapMessage(t('📡 Đang chạm thẻ...', '📡 Tapping card...'));

    setTimeout(() => {
      setIsTapping(false);
      setTapMessage(isEn ? `✓ Access Granted: Gate & Elevator T${aptCode.slice(0, 2)} (0.28s)` : `✓ Đã mở Cổng & Thang máy T${aptCode.slice(0, 2)} (0.28s)`);
      
      // Ghi nhận nhật ký thực tế vào facilityStore
      addFacilityCheckinLog(aptCode, {
        facilityId: 'fac-lobby-barrier',
        facilityName: 'Cổng Sảnh Chung Cư & Thang Máy',
        userName: currentUser.full_name || 'Cư Dân',
        role: isOwner ? 'Chủ Hộ (Master)' : 'Người Nhà',
        method: 'NFC_CARD',
        cardUid: `NFC-SKY-${aptCode}-01`,
        status: 'SUCCESS',
        detail: `Quẹt thẻ cư dân (${cardNumber}) tại đầu đọc sảnh • Cổng đã mở`
      });

      if (onTapSuccess) {
        onTapSuccess('Cổng Sảnh Chung Cư Skyline');
      }
      setTimeout(() => setTapMessage(null), 3500);
    }, 800);
  };

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className={`space-y-4 ${className}`}>
      {/* 3D Perspective Card Container - Exact Physical Card Aspect Ratio 85.6mm x 54mm */}
      <div className="relative mx-auto max-w-sm sm:max-w-md w-full aspect-[85.6/54] [perspective:1000px] select-none group">
        <div
          onClick={() => setIsFlipped(!isFlipped)}
          className={`relative w-full h-full duration-700 [transform-style:preserve-3d] cursor-pointer transition-transform ${
            isFlipped ? '[transform:rotateY(180deg)]' : ''
          }`}
        >
          {/* ----------------------------------------------------------- */}
          {/* MẶT TRƯỚC: THẺ KIM LOẠI ĐEN - VÀNG ÁNH KIM VIP (FRONT)      */}
          {/* ----------------------------------------------------------- */}
          <div className="absolute inset-0 w-full h-full [backface-visibility:hidden] [-webkit-backface-visibility:hidden] rounded-none border border-[#C5A880] bg-gradient-to-br from-[#161B22] via-[#0D1117] to-[#080B10] p-3.5 sm:p-5 text-white shadow-2xl flex flex-col justify-between overflow-hidden">
            {/* Hologram metallic sheen effect */}
            <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#C5A880]/10 rounded-full blur-2xl pointer-events-none"></div>
            <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-[#C5A880]/15 rounded-full blur-2xl pointer-events-none"></div>
            <div className="absolute inset-0 bg-[radial-gradient(#C5A880_1px,transparent_1px)] [background-size:16px_16px] opacity-10 pointer-events-none"></div>

            {/* Top Bar: Brand Logo + Contactless NFC Icon */}
            <div className="flex items-center justify-between relative z-10">
              <div className="flex items-center gap-2">
                <SkylineLogo variant="icon-only" size="sm" theme="dark" />
                <div>
                  <div className="font-serif text-xs sm:text-sm font-bold tracking-[0.2em] text-[#C5A880]">
                    SKYLINE
                  </div>
                  <div className="text-[8px] uppercase tracking-widest text-gray-400 font-mono">
                    SMART RESIDENCE
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-[#C5A880]/20 border border-[#C5A880] text-[#C5A880] text-[9px] font-mono font-bold tracking-widest uppercase inline-flex items-center whitespace-nowrap">
                  {cardType}
                </span>
                <Wifi className="w-4 h-4 text-[#C5A880] rotate-90" />
              </div>
            </div>

            {/* Middle Bar: Gold EMV Chip & Biometric FaceID badge */}
            <div className="flex items-center justify-between relative z-10 my-0.5 sm:my-1">
              {/* Metallic Gold EMV Chip */}
              <div className="w-9 h-6 sm:w-11 sm:h-8 bg-gradient-to-tr from-amber-600 via-yellow-400 to-amber-300 rounded-none border border-amber-300 p-1 flex flex-col justify-between shadow-md">
                <div className="h-[1px] bg-amber-800/60 w-full"></div>
                <div className="h-[1px] bg-amber-800/60 w-full"></div>
                <div className="h-[1px] bg-amber-800/60 w-full"></div>
              </div>

              <div className="text-right">
                <div className="text-[8.5px] sm:text-[9px] text-gray-400 font-mono uppercase">{t('Căn Hộ Định Danh')}</div>
                <div className="font-serif text-base sm:text-xl font-bold text-white tracking-wider">
                  {t('Căn')} {aptCode}
                </div>
              </div>
            </div>

            {/* Card Number */}
            <div className="font-mono text-xs sm:text-base font-bold tracking-[0.18em] sm:tracking-[0.25em] text-[#C5A880] relative z-10 drop-shadow truncate">
              {cardNumber}
            </div>

            {/* Bottom Bar: Resident Name + Expiry + Flip Hint */}
            <div className="flex items-end justify-between border-t border-[#222B35] pt-1.5 sm:pt-2 relative z-10 text-[9.5px] sm:text-[10px] font-mono">
              <div>
                <div className="text-gray-400 text-[7.5px] sm:text-[8px] uppercase">{t('Chủ Thẻ')}</div>
                <div className="font-bold text-white tracking-wider text-[11px] sm:text-xs truncate max-w-[150px] sm:max-w-[180px]">
                  {cardHolder}
                </div>
              </div>

              <div className="text-right">
                <div className="text-gray-400 text-[7.5px] sm:text-[8px] uppercase">{t('Thời Hạn Sử Dụng')}</div>
                <div className="text-gray-200 font-semibold">{expiryDate}</div>
              </div>
            </div>
          </div>

          {/* ----------------------------------------------------------- */}
          {/* MẶT SAU: DẢI TỪ TÍNH + MÃ QR SINH TRẮC HỌC (BACK)          */}
          {/* ----------------------------------------------------------- */}
          <div className="absolute inset-0 w-full h-full [backface-visibility:hidden] [-webkit-backface-visibility:hidden] [transform:rotateY(180deg)] rounded-none border border-[#C5A880] bg-[#0A0E14] text-white shadow-2xl flex flex-col justify-between overflow-hidden">
            {/* Magnetic Stripe - Obsidian gradient */}
            <div className="w-full h-8 sm:h-10 bg-gradient-to-r from-[#141A22] via-[#080B10] to-[#141A22] border-t border-b border-[#222B35] mt-2 sm:mt-3"></div>

            {/* Back Content */}
            <div className="px-3.5 sm:px-5 pb-3 sm:pb-4 space-y-1.5 sm:space-y-2 text-xs flex-1 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-3 sm:gap-4 pt-1">
                {/* Dynamic QR Code for Turnstiles */}
                <div className="p-1.5 bg-white border border-gray-400 flex-shrink-0 rounded-none">
                  <QrImage
                    value={cardToken || `SKYLINE-CARD:${aptCode}:${currentUser.id || 'RESIDENT'}`}
                    size={120}
                    alt="Card QR"
                    className="w-16 h-16 sm:w-18 sm:h-18 object-contain"
                  />
                </div>

                <div className="space-y-1 text-[10px] text-gray-300 font-mono flex-1">
                  <div className="text-[#C5A880] font-bold uppercase text-[11px]">
                    {t('Nhận Diện Khuôn Mặt Cư Dân')}
                  </div>
                  <div>{t('Phân Tầng:')} <strong>{t('Tầng 12 & Sky Pool T25')}</strong></div>
                  <div>{t('Bảo Mật:')} <strong>{t('Thẻ Chip Điện Tử Bảo Mật Cao')}</strong></div>
                  <div>{t('Hotline BQL 24/7:')} <strong>1900 8899</strong></div>
                </div>
              </div>

              {/* Digital Signature & Terms */}
              <div className="border-t border-[#222B35] pt-2 flex items-center justify-between text-[9px] text-gray-400 font-mono">
                <span>{t('Chữ ký điện tử BQL SKYLINE')}</span>
                <span className="text-[#C5A880] font-bold">VERIFIED VIP PASS</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Controls & Tap Simulator */}
      <div className="max-w-sm sm:max-w-md mx-auto space-y-2">
        <div className="flex items-center justify-between gap-2">
          {/* Button 1: Flip Card */}
          <button
            type="button"
            onClick={() => setIsFlipped(!isFlipped)}
            className="flex-1 h-10 bg-[#121820] hover:bg-[#1C2533] border border-[#222B35] hover:border-[#C5A880] text-gray-300 hover:text-white text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 rounded-none"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#C5A880]" />
            {t('Lật Thẻ')}
          </button>

          {/* Button 2: Quẹt Thẻ NFC (chỉ bật khi NEXT_PUBLIC_DEMO_MODE=true) */}
          {process.env.NEXT_PUBLIC_DEMO_MODE === 'true' && (
            <button
              type="button"
              onClick={handleSimulateTap}
              disabled={isTapping}
              className="flex-1 h-10 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-lg rounded-none"
            >
              <Wifi className="w-3.5 h-3.5 rotate-90" />
              {isTapping ? t('Đang Quẹt...') : t('Quẹt Thử NFC')}
            </button>
          )}
        </div>

        {/* Tap Feedback Notification */}
        {tapMessage && (
          <div className="p-2 bg-emerald-950/90 border border-emerald-500 text-emerald-300 text-xs font-mono text-center animate-fadeIn flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
            <span>{tapMessage}</span>
          </div>
        )}

        <div className="text-center text-[10px] text-gray-400 font-light">
          {t('Chạm thẻ hoặc nhận diện FaceID để mở cổng sảnh & thang máy.')}
        </div>
      </div>
    </div>
  );
}
