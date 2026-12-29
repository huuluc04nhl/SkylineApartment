'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { User as UserType } from '@/lib/dataStore';
import { getCommunityPosts, syncCommunityPostsFromApi } from '@/lib/communityStore';
import ResidentSmartCard from './ResidentSmartCard';
import { 
  QrCode, 
  UserCheck, 
  Wrench, 
  CreditCard, 
  CalendarCheck, 
  Sparkles, 
  Send, 
  ShieldCheck, 
  Clock, 
  CheckCircle2,
  Users,
  Building,
  KeyRound,
  SunMedium,
  Wind,
  Droplets,
  Home,
  Moon,
  Tv,
  Eye,
  ArrowRight,
  Flame, 
  Crown,
  ScanFace,
  Camera,
  AlertCircle,
  BookOpen,
  SlidersHorizontal
} from 'lucide-react';
import { getApartmentByCode } from '@/lib/apartmentStore';
import { applyScene, getSmartHomeState, syncSmartHomeFromDb, SceneType } from '@/lib/smartHomeStore';
import ResidentApartmentModal from './ResidentApartmentModal';
import { getEnrolledFaceProfile, getAllEnrolledFaceProfiles } from '@/lib/faceEnrollStore';
import { useLanguage } from '@/lib/languageContext';
import { getVietnamNow, type VietnamNowInfo } from '@/lib/realtimeClock';

interface ResidentHomeProps {
  currentUser: UserType;
  onNavigate: (moduleId: string) => void;
  onOpenVisitorModal: () => void;
  onOpenAllServices?: () => void;
}

export default function ResidentHome({ currentUser, onNavigate, onOpenVisitorModal, onOpenAllServices }: ResidentHomeProps) {
  const { t, isEn } = useLanguage();
  const isOwner = currentUser.role === 'OWNER';
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);

  const [activeScene, setActiveScene] = useState<SceneType>(() => getSmartHomeState(aptCode).activeScene);
  const [sceneMessage, setSceneMessage] = useState<string | null>(null);
  const [isAptDetailOpen, setIsAptDetailOpen] = useState(false);
  const [pendingConfirmCount, setPendingConfirmCount] = useState(0);
  const [liveNow, setLiveNow] = useState<VietnamNowInfo | null>(null);

  useEffect(() => {
    const tick = () => setLiveNow(getVietnamNow());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const [userFaceStatus, setUserFaceStatus] = useState<'NONE' | 'PENDING_OWNER' | 'PENDING' | 'ACTIVE'>('NONE');
  const [ownerEkycStatus, setOwnerEkycStatus] = useState<'LOADING' | 'VERIFIED' | 'PENDING' | 'REJECTED' | 'DRAFT'>('LOADING');
  const [communityFeed, setCommunityFeed] = useState(() => getCommunityPosts());
  const [latestBillTotal, setLatestBillTotal] = useState<number | null>(null);
  const [allBillsPaid, setAllBillsPaid] = useState<boolean>(false);

  const checkFaceStatuses = useCallback(() => {
    const p = getEnrolledFaceProfile(currentUser.phone || currentUser.id || currentUser.username || '');
    if (p) {
      if (p.status === 'ACTIVE') setUserFaceStatus('ACTIVE');
      else if (p.status === 'PENDING_OWNER') setUserFaceStatus('PENDING_OWNER');
      else if (p.status === 'PENDING') setUserFaceStatus('PENDING');
      else setUserFaceStatus('NONE');
    }

    if (isOwner) {
      try {
        const allProfiles = getAllEnrolledFaceProfiles();
        const count = allProfiles.filter(prof => 
          prof.apartmentCode === aptCode && 
          prof.status === 'PENDING_OWNER' && 
          prof.userId !== currentUser.id && 
          prof.phone !== currentUser.phone
        ).length;
        if (count > 0) setPendingConfirmCount(count);
      } catch (e) {
        console.warn('Lỗi tải số lượng yêu cầu e-KYC chờ duyệt:', e);
      }
    }
  }, [aptCode, isOwner, currentUser]);

  useEffect(() => {
    checkFaceStatuses();
    let active = true;
    fetch('/api/user/face-enroll', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.profiles)) return;
        const profiles = json.profiles as any[];
        const own = profiles.find(
          (pr) => pr.user_id === currentUser.id || pr.phone === currentUser.phone
        ) || (!isOwner ? profiles[0] : null);
        if (own) {
          if (own.status === 'APPROVED' || own.status === 'ACTIVE') setUserFaceStatus('ACTIVE');
          else if (own.status === 'PENDING_OWNER') setUserFaceStatus('PENDING_OWNER');
          else if (own.status === 'PENDING') setUserFaceStatus('PENDING');
        }
        if (isOwner) {
          const pendingCnt = profiles.filter(
            (pr) =>
              pr.status === 'PENDING_OWNER' &&
              pr.user_id !== currentUser.id &&
              pr.phone !== currentUser.phone
          ).length;
          setPendingConfirmCount(pendingCnt);
        }
      })
      .catch(() => {});

    void syncCommunityPostsFromApi().then((list) => {
      if (active) setCommunityFeed(list);
    });

    if (isOwner) {
      const userKey = currentUser.phone || currentUser.email || currentUser.username || currentUser.id;
      fetch(`/api/ekyc?userId=${encodeURIComponent(userKey)}`, { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active) return;
          const st = json?.ekyc?.status;
          if (st === 'APPROVED' || st === 'VERIFIED') setOwnerEkycStatus('VERIFIED');
          else if (st === 'PENDING') setOwnerEkycStatus('PENDING');
          else if (st === 'REJECTED') setOwnerEkycStatus('REJECTED');
          else setOwnerEkycStatus('DRAFT');
        })
        .catch(() => {
          if (active) setOwnerEkycStatus('DRAFT');
        });
    }

    if (aptCode && isOwner) {
      fetch(`/api/billing?aptCode=${encodeURIComponent(aptCode)}`, { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (!active || !Array.isArray(json?.bills)) return;
          if (json.bills.length === 0) {
            setLatestBillTotal(null);
            setAllBillsPaid(false);
            return;
          }
          const unpaid = json.bills.find((b: any) => b.status === 'Unpaid' || b.status === 'Overdue');
          if (unpaid && typeof unpaid.total_amount === 'number') {
            setLatestBillTotal(unpaid.total_amount);
            setAllBillsPaid(false);
          } else {
            setLatestBillTotal(0);
            setAllBillsPaid(true);
          }
        })
        .catch(() => {});
    }

    const handleFaceUpdate = () => checkFaceStatuses();
    const handleCommunityUpdate = () => setCommunityFeed(getCommunityPosts());
    window.addEventListener('skyline_faceid_enrolled', handleFaceUpdate);
    window.addEventListener('skyline_community_updated', handleCommunityUpdate);
    return () => {
      active = false;
      window.removeEventListener('skyline_faceid_enrolled', handleFaceUpdate);
      window.removeEventListener('skyline_community_updated', handleCommunityUpdate);
    };
  }, [aptCode, isOwner, currentUser, checkFaceStatuses]);

  useEffect(() => {
    const handleUpdate = (e: any) => {
      if (e.detail?.activeScene) {
        setActiveScene(e.detail.activeScene);
      }
    };
    window.addEventListener('skyline_smarthome_update', handleUpdate);
    if (aptCode) syncSmartHomeFromDb(aptCode).then((s) => setActiveScene(s.activeScene)).catch(() => {});
    return () => window.removeEventListener('skyline_smarthome_update', handleUpdate);
  }, [aptCode]);

  const handleActivateScene = (scene: SceneType) => {
    const { state, message } = applyScene(aptCode, scene);
    setActiveScene(state.activeScene);
    setSceneMessage(message);
    setTimeout(() => setSceneMessage(null), 3000);
  };

  const userName = currentUser?.full_name || (currentUser as any)?.fullname || 'Cư Dân SKYLINE';

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className="space-y-6 w-full animate-fadeIn">
      {/* Top Welcome & Environmental Widget Header */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#161D26] via-[#121820] to-[#0D1117] border border-[#C5A880]/70 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-2xl">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#C5A880] font-bold flex flex-wrap items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('Cư Dân')} • {t('Căn')} {aptCode}</span>
            {liveNow && (
              <>
                <span className="text-gray-600">•</span>
                <span className="font-mono text-gray-300 font-normal normal-case inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#C5A880]" />
                  {liveNow.timeFullVi} · {isEn ? liveNow.weekdayEn : liveNow.weekdayVi}, {liveNow.dateVi}
                </span>
              </>
            )}
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl text-white font-bold mt-1 tracking-wide">
            {liveNow ? (isEn ? liveNow.greetingEn : liveNow.greetingVi) : t('Xin Chào')}, {userName}
          </h2>
          <div className="text-xs text-gray-300 mt-2.5 flex flex-wrap items-center gap-2">
            {/* Căn Hộ & Chi Tiết (Tương Tác Đơn Điểm, Không Lặp Button) */}
            <button
              type="button"
              onClick={() => setIsAptDetailOpen(true)}
              className="h-8 flex items-center gap-1.5 bg-[#161B22] hover:bg-[#1C2533] border border-[#2D3748] hover:border-[#C5A880] px-2.5 shadow-sm text-gray-300 hover:text-white transition-all cursor-pointer group rounded-none"
              title={t('Mở Chi Tiết Căn Hộ')}
            >
              <Building className="w-3.5 h-3.5 text-[#C5A880]" />
              <span className="text-[11px] text-gray-400">{t('Căn:')}</span>
              <strong className="text-white font-mono text-xs group-hover:text-[#C5A880]">{aptCode}</strong>
              <span className="text-[10px] text-gray-400 group-hover:text-[#C5A880] font-mono ml-0.5">({t('Chi Tiết')})</span>
            </button>

            {/* Vai Trò */}
            <div className="h-8 flex items-center gap-1.5 px-2.5 bg-[#C5A880]/15 border border-[#C5A880]/50 text-[#C5A880] text-[11px] font-semibold shadow-sm">
              <Crown className="w-3.5 h-3.5 text-[#C5A880]" />
              <span>{t(currentUser.role)}</span>
            </div>

            {/* Trạng Thái e-KYC (Chủ Hộ) — Đồng bộ trực tiếp với /api/ekyc */}
            {isOwner && ownerEkycStatus === 'VERIFIED' && (
              <button
                type="button"
                onClick={() => onNavigate('resident-profile')}
                className="h-8 flex items-center gap-1.5 px-2.5 bg-emerald-950/60 hover:bg-emerald-950/90 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-medium shadow-sm transition-colors cursor-pointer rounded-none"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('e-KYC Đã Xác Thực')}</span>
              </button>
            )}
            {isOwner && ownerEkycStatus === 'PENDING' && (
              <button
                type="button"
                onClick={() => onNavigate('resident-profile')}
                className="h-8 flex items-center gap-1.5 px-2.5 bg-amber-950/60 hover:bg-amber-950/90 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-medium shadow-sm transition-colors cursor-pointer rounded-none"
              >
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>{isEn ? 'e-KYC Pending Review' : 'e-KYC Chờ BQL Duyệt'}</span>
              </button>
            )}
            {isOwner && ownerEkycStatus === 'REJECTED' && (
              <button
                type="button"
                onClick={() => onNavigate('resident-profile')}
                className="h-8 flex items-center gap-1.5 px-2.5 bg-rose-950/60 hover:bg-rose-950/90 border border-rose-500/40 text-rose-300 text-[11px] font-mono font-medium shadow-sm transition-colors cursor-pointer rounded-none"
              >
                <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                <span>{isEn ? 'e-KYC Resubmit Needed' : 'e-KYC Cần Chụp Lại'}</span>
              </button>
            )}
            {isOwner && ownerEkycStatus === 'DRAFT' && (
              <button
                type="button"
                onClick={() => onNavigate('resident-profile')}
                className="h-8 flex items-center gap-1.5 px-2.5 bg-[#161B22] hover:bg-[#1C2533] border border-[#C5A880]/40 text-gray-300 hover:text-[#C5A880] text-[11px] font-mono font-medium shadow-sm transition-colors cursor-pointer rounded-none"
              >
                <AlertCircle className="w-3.5 h-3.5 text-[#C5A880]" />
                <span>{isEn ? 'e-KYC Not Submitted' : 'Chưa Định Danh e-KYC'}</span>
              </button>
            )}

            {/* Trạng Thái FaceID Cho Thành Viên Người Nhà */}
            {!isOwner && (
              <>
                {userFaceStatus === 'ACTIVE' && (
                  <div className="h-8 flex items-center gap-1.5 px-2.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-medium shadow-sm">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('FaceID Đã Kích Hoạt')}</span>
                  </div>
                )}
                {userFaceStatus === 'PENDING_OWNER' && (
                  <div className="h-8 flex items-center gap-1.5 px-2.5 bg-amber-950/60 border border-amber-500/40 text-amber-300 text-[11px] font-mono font-medium shadow-sm animate-pulse">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t('FaceID: Chờ Chủ Hộ Duyệt')}</span>
                  </div>
                )}
                {userFaceStatus === 'PENDING' && (
                  <div className="h-8 flex items-center gap-1.5 px-2.5 bg-cyan-950/60 border border-cyan-500/40 text-cyan-300 text-[11px] font-mono font-medium shadow-sm animate-pulse">
                    <Clock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{t('FaceID: Chờ Ban Quản Lý Skyline Phê Duyệt')}</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Live Weather & Indoor Air Quality Widget */}
        <div className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-4 bg-[#0D1117]/80 border border-[#222B35] p-2.5 sm:p-3 text-xs font-mono w-full md:w-auto overflow-x-auto">
          <div className="flex items-center gap-2 pr-2.5 sm:pr-4 border-r border-[#222B35] shrink-0">
            <SunMedium className="w-5 h-5 text-amber-400" />
            <div>
              <div className="text-white font-bold text-sm">28°C</div>
              <div className="text-[10px] text-gray-400">{t('Nắng nhẹ')}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 pr-2.5 sm:pr-4 border-r border-[#222B35] shrink-0">
            <Wind className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-emerald-400 font-bold text-sm">AQI 32</div>
              <div className="text-[10px] text-gray-400">{t('Không khí sạch')}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Droplets className="w-5 h-5 text-blue-400" />
            <div>
              <div className="text-white font-bold text-sm">65%</div>
              <div className="text-[10px] text-gray-400">{t('Độ ẩm')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Alert Banner for Owner when family members are waiting for FaceID confirmation */}
      {isOwner && pendingConfirmCount > 0 && (
        <div className="p-4 bg-gradient-to-r from-amber-950/80 via-[#1A1810] to-[#121820] border border-amber-500/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-amber-500/20 border border-amber-500 flex items-center justify-center text-amber-300 flex-shrink-0">
              <ScanFace className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                {isEn ? `${pendingConfirmCount} FaceID profiles awaiting confirmation` : `Có ${pendingConfirmCount} hồ sơ FaceID cần xác nhận`}
              </div>
              <p className="text-xs text-gray-300 mt-0.5">
                {t('Người nhà đã quét FaceID. Vui lòng xác nhận bảo lãnh để gửi Ban Quản Lý Skyline duyệt.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('resident-family')}
            className="px-4 py-2 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-all shadow-lg flex-shrink-0 cursor-pointer active:scale-95 flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" /> {t('Xác Nhận Ngay')}
          </button>
        </div>
      )}

      {/* 1-Tap Smart Home Scene Shortcuts Bar */}
      <div className="p-4 bg-[#121820] border border-[#222B35] space-y-2.5 shadow-lg">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-[#C5A880] font-bold flex items-center gap-1.5">
            <Home className="w-3.5 h-3.5" /> {t('Ngữ Cảnh Nhanh:')}
          </span>
          {sceneMessage && (
            <span className="text-xs font-mono text-emerald-400 animate-fadeIn">
              {t(sceneMessage)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => handleActivateScene('WELCOME')}
            className={`p-2.5 text-left border transition-all text-xs flex items-center justify-between ${
              activeScene === 'WELCOME'
                ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880]'
                : 'bg-[#161B22] border-[#222B35] text-gray-400 hover:border-gray-500 hover:text-white'
            }`}
          >
            <div>
              <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                <SunMedium className="w-3.5 h-3.5 text-amber-400" /> {t('Về Nhà')}
              </div>
              <div className="hidden sm:block text-[10px] text-gray-400">{t('Bật đèn • ĐH 24°C • Mở rèm')}</div>
            </div>
            {activeScene === 'WELCOME' && <span className="w-2 h-2 rounded-full bg-[#C5A880]"></span>}
          </button>

          <button
            type="button"
            onClick={() => handleActivateScene('AWAY')}
            className={`p-2.5 text-left border transition-all text-xs flex items-center justify-between ${
              activeScene === 'AWAY'
                ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880]'
                : 'bg-[#161B22] border-[#222B35] text-gray-400 hover:border-gray-500 hover:text-white'
            }`}
          >
            <div>
              <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-blue-400" /> {t('Ra Ngoài')}
              </div>
              <div className="hidden sm:block text-[10px] text-gray-400">{t('Tắt điện • Khóa cửa • Đóng rèm')}</div>
            </div>
            {activeScene === 'AWAY' && <span className="w-2 h-2 rounded-full bg-[#C5A880]"></span>}
          </button>

          <button
            type="button"
            onClick={() => handleActivateScene('SLEEP')}
            className={`p-2.5 text-left border transition-all text-xs flex items-center justify-between ${
              activeScene === 'SLEEP'
                ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880]'
                : 'bg-[#161B22] border-[#222B35] text-gray-400 hover:border-gray-500 hover:text-white'
            }`}
          >
            <div>
              <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-indigo-400" /> {t('Đi Ngủ')}
              </div>
              <div className="hidden sm:block text-[10px] text-gray-400">{t('ĐH 26°C • Khóa cửa • Đóng rèm')}</div>
            </div>
            {activeScene === 'SLEEP' && <span className="w-2 h-2 rounded-full bg-[#C5A880]"></span>}
          </button>

          <button
            type="button"
            onClick={() => handleActivateScene('CINEMA')}
            className={`p-2.5 text-left border transition-all text-xs flex items-center justify-between ${
              activeScene === 'CINEMA'
                ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880]'
                : 'bg-[#161B22] border-[#222B35] text-gray-400 hover:border-gray-500 hover:text-white'
            }`}
          >
            <div>
              <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                <Tv className="w-3.5 h-3.5 text-rose-400" /> {t('Xem Phim')}
              </div>
              <div className="hidden sm:block text-[10px] text-gray-400">{t('ĐH 23°C • Đèn 15% • Đóng rèm')}</div>
            </div>
            {activeScene === 'CINEMA' && <span className="w-2 h-2 rounded-full bg-[#C5A880]"></span>}
          </button>

          <button
            type="button"
            onClick={() => handleActivateScene('DINING')}
            className={`p-2.5 text-left border transition-all text-xs flex items-center justify-between col-span-2 sm:col-span-4 lg:col-span-1 ${
              activeScene === 'DINING'
                ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880]'
                : 'bg-[#161B22] border-[#222B35] text-gray-400 hover:border-gray-500 hover:text-white'
            }`}
          >
            <div>
              <div className="font-bold text-[11px] text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> {t('Ăn Tối')}
              </div>
              <div className="hidden sm:block text-[10px] text-gray-400">{t('Bật đèn bếp • View phố')}</div>
            </div>
            {activeScene === 'DINING' && <span className="w-2 h-2 rounded-full bg-[#C5A880]"></span>}
          </button>
        </div>
      </div>

      {/* Main Grid: VIP 3D Card on Left (Chỉ hiển thị cho Chủ Hộ), Quick Business Action Cards on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: 3D Flip Smart Business Card & Tap Simulator (CHỦ HỘ ONLY) */}
        {isOwner && (
          <div className="lg:col-span-5 bg-[#121820] border border-[#222B35] p-5 space-y-4 shadow-2xl">
            <div className="border-b border-[#222B35] pb-2 text-left">
              <div className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-bold">
                {t('Thẻ Cư Dân Điện Tử')}
              </div>
              <p className="text-xs text-gray-400">
                {t('Chạm để lật thẻ • Dùng mở cổng sảnh & thang máy')}
              </p>
            </div>

            <ResidentSmartCard currentUser={currentUser} />
          </div>
        )}

        {/* Right Column: Quick Action Grid & Notification Snippets */}
        <div className={`${isOwner ? 'lg:col-span-7' : 'lg:col-span-12'} space-y-6`}>
          {/* 1. MOBILE NATIVE APP LAUNCHER (Chỉ hiển thị trên điện thoại - Icon ngắn gọn, trực quan như App Native) */}
          <div className="sm:hidden grid grid-cols-4 gap-2 p-3 bg-[#121820] border border-[#222B35] shadow-lg">
            {/* 1. QR Đón Khách */}
            <button
              type="button"
              onClick={onOpenVisitorModal}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-[#C5A880] active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-[#C5A880] flex items-center justify-center border border-[#2E3D52]">
                <QrCode className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Mã QR')}</span>
            </button>

            {/* 2. Báo Hỏng */}
            <button
              type="button"
              onClick={() => onNavigate('resident-tickets')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-amber-400 active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-amber-400 flex items-center justify-center border border-[#2E3D52]">
                <Wrench className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Báo Hỏng')}</span>
            </button>

            {/* 3. Hóa Đơn (Chủ Hộ) hoặc Trợ Lý AI (Thành Viên) */}
            {isOwner ? (
              <button
                type="button"
                onClick={() => onNavigate('resident-finance')}
                className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-emerald-400 active:scale-95 transition-all text-center relative rounded-none"
              >
                <div className="w-10 h-10 bg-[#1C2533] text-emerald-400 flex items-center justify-center border border-[#2E3D52]">
                  <CreditCard className="w-5 h-5" />
                </div>
                <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Hóa Đơn')}</span>
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('resident-ai-assistant')}
                className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-purple-400 active:scale-95 transition-all text-center rounded-none"
              >
                <div className="w-10 h-10 bg-[#1C2533] text-purple-400 flex items-center justify-center border border-[#2E3D52]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('AI Concierge')}</span>
              </button>
            )}

            {/* 4. Tiện Ích */}
            <button
              type="button"
              onClick={() => onNavigate('resident-facilities')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-blue-400 active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-blue-400 flex items-center justify-center border border-[#2E3D52]">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Tiện Ích')}</span>
            </button>

            {/* 5. Dịch Vụ Căn Hộ */}
            <button
              type="button"
              onClick={() => onNavigate('resident-services')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-amber-400 active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-amber-400 flex items-center justify-center border border-[#2E3D52]">
                <Sparkles className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Dịch Vụ')}</span>
            </button>

            {/* 6. Smart Home */}
            <button
              type="button"
              onClick={() => onNavigate('resident-smarthome')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-cyan-400 active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-cyan-400 flex items-center justify-center border border-[#2E3D52]">
                <Home className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Smart Home')}</span>
            </button>

            {/* 7. Sổ Tay Cư Dân */}
            <button
              type="button"
              onClick={() => onNavigate('resident-handbook')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-emerald-400 active:scale-95 transition-all text-center rounded-none"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-emerald-400 flex items-center justify-center border border-[#2E3D52]">
                <BookOpen className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-medium text-gray-200 truncate w-full">{t('Sổ Tay')}</span>
            </button>

            {/* 8. Tất Cả Tính Năng (Mobile App Sheet) */}
            <button
              type="button"
              onClick={onOpenAllServices ? onOpenAllServices : () => onNavigate('resident-family')}
              className="flex flex-col items-center gap-1.5 p-2 bg-[#161B22] border border-[#263548] active:border-[#C5A880] active:scale-95 transition-all text-center rounded-none group"
            >
              <div className="w-10 h-10 bg-[#1C2533] text-[#C5A880] group-hover:bg-[#C5A880] group-hover:text-[#0D1117] flex items-center justify-center border border-[#2E3D52] transition-colors">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <span className="text-[10.5px] font-bold text-[#C5A880] truncate w-full">{t('Tất Cả')}</span>
            </button>
          </div>

          {/* 2. DESKTOP / TABLET QUICK ACTIONS CARDS (Chi tiết khi màn hình lớn) */}
          <div className="hidden sm:grid sm:grid-cols-2 gap-4">
            {/* Action 1: QR Đón Khách */}
            <div
              onClick={onOpenVisitorModal}
              className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
            >
              <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-[#C5A880] group-hover:bg-[#C5A880] group-hover:text-[#0D1117] transition-colors">
                <Users className="w-4 h-4" />
              </div>
              <div className="font-serif text-sm font-bold text-white group-hover:text-[#C5A880] flex items-center justify-between">
                <span>{t('Tạo QR Đón Khách')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('Tạo mã QR cho khách quét mở sảnh và thang máy.')}
              </p>
            </div>

            {/* Action 2: Báo Hỏng Hóc */}
            <div
              onClick={() => onNavigate('resident-tickets')}
              className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
            >
              <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-amber-400 group-hover:bg-amber-500 group-hover:text-[#0D1117] transition-colors">
                <Wrench className="w-4 h-4" />
              </div>
              <div className="font-serif text-sm font-bold text-white group-hover:text-amber-400 flex items-center justify-between">
                <span>{t('Báo Hỏng & Sửa Chữa')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-amber-400" />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('Gửi yêu cầu kiểm tra và sửa chữa thiết bị căn hộ.')}
              </p>
            </div>

            {/* Action 3: Hóa Đơn Điện Nước (Owner Only) */}
            {isOwner && (
              <div
                onClick={() => onNavigate('resident-finance')}
                className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
              >
                <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-emerald-400 group-hover:bg-emerald-500 group-hover:text-[#0D1117] transition-colors">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div className="font-serif text-sm font-bold text-white group-hover:text-emerald-400 flex items-center justify-between">
                  <span>{t('Hóa Đơn Dịch Vụ')}</span>
                  {latestBillTotal !== null && latestBillTotal > 0 ? (
                    <span className="text-[10px] font-mono bg-emerald-950 text-emerald-300 px-1.5 py-0.5 border border-emerald-500 inline-flex items-center whitespace-nowrap">
                      {isEn ? `${latestBillTotal.toLocaleString('en-US')} VND` : `${latestBillTotal.toLocaleString('vi-VN')} đ`}
                    </span>
                  ) : allBillsPaid ? (
                    <span className="text-[10px] font-mono bg-emerald-950/60 text-emerald-300 px-1.5 py-0.5 border border-emerald-500/50 inline-flex items-center whitespace-nowrap">
                      {isEn ? 'Paid ✓' : 'Đã thanh toán ✓'}
                    </span>
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-emerald-400" />
                  )}
                </div>
                <p className="text-[11px] text-gray-400">
                  {t('Thanh toán tiền điện, nước và phí quản lý.')}
                </p>
              </div>
            )}

            {/* Action 4: Tiện Ích */}
            <div
              onClick={() => onNavigate('resident-facilities')}
              className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
            >
              <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-blue-400 group-hover:bg-blue-500 group-hover:text-[#0D1117] transition-colors">
                <CalendarCheck className="w-4 h-4" />
              </div>
              <div className="font-serif text-sm font-bold text-white group-hover:text-blue-400 flex items-center justify-between">
                <span>{t('Tiện Ích Cư Dân')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-blue-400" />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('Đặt lịch hồ bơi, phòng gym, sân BBQ.')}
              </p>
            </div>

            {/* Action 5: Dịch Vụ Đời Sống */}
            <div
              onClick={() => onNavigate('resident-services')}
              className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
            >
              <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-amber-400 group-hover:bg-amber-500 group-hover:text-[#0D1117] transition-colors">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="font-serif text-sm font-bold text-white group-hover:text-amber-400 flex items-center justify-between">
                <span>{t('Dịch Vụ Căn Hộ')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-amber-400" />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('Dọn dẹp, giặt ủi, rửa xe và hỗ trợ kỹ thuật.')}
              </p>
            </div>

            {/* Action 6: Sổ Tay & Nội Quy Cư Dân */}
            <div
              onClick={() => onNavigate('resident-handbook')}
              className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880] cursor-pointer transition-all space-y-2 group shadow-md"
            >
              <div className="w-9 h-9 bg-[#1C2533] border border-[#2D3748] flex items-center justify-center text-[#C5A880] group-hover:bg-[#C5A880] group-hover:text-[#0D1117] transition-colors">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="font-serif text-sm font-bold text-white group-hover:text-[#C5A880] flex items-center justify-between">
                <span>{t('Sổ Tay & Nội Quy')}</span>
                <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
              </div>
              <p className="text-[11px] text-gray-400">
                {t('Nội quy tiếng ồn, gửi xe, thú cưng & PCCC.')}
              </p>
            </div>
          </div>

          {/* Official Newsfeed Stream */}
          <div className="bg-[#121820] border border-[#222B35] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <span className="text-xs uppercase tracking-wider text-[#C5A880] font-semibold flex items-center gap-2">
                <Building className="w-4 h-4" /> {t('Bảng Tin Chung Cư')}
              </span>
              <span className="text-[10px] text-emerald-400 font-mono">{t('Chính Thức BQL ✓')}</span>
            </div>

            <div className="space-y-3">
              {communityFeed.length === 0 ? (
                <div className="p-4 bg-[#161B22] border border-[#222B35] text-xs text-gray-400 text-center">
                  {t('Chưa có thông báo mới từ Ban Quản Lý.')}
                </div>
              ) : (
                communityFeed.slice(0, 4).map((post) => (
                  <div key={post.id} className="p-3.5 bg-[#161B22] border border-[#222B35] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs">{t(post.authorName)}</span>
                      <span className="text-[10px] text-gray-400 font-mono">
                        {post.createdAt ? new Date(post.createdAt).toLocaleDateString('vi-VN') : ''}
                      </span>
                    </div>
                    <h4 className="font-semibold text-gray-200">{t(post.title)}</h4>
                    <p className="text-gray-400 text-[11px] font-light leading-relaxed line-clamp-2">{t(post.content)}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Sổ Tay Căn Hộ Thượng Lưu Của Cư Dân */}
      <ResidentApartmentModal
        isOpen={isAptDetailOpen}
        onClose={() => setIsAptDetailOpen(false)}
        apartmentCode={aptCode}
        onNavigateToSmartHome={() => onNavigate('resident-smarthome')}
      />
    </div>
  );
}
