'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Search, 
  Bell, 
  Shield, 
  User, 
  Sparkles, 
  ChevronDown, 
  Check, 
  Home, 
  Menu, 
  X,
  LogOut,
  Clock,
  PhoneCall,
  Flame,
  Radio,
  SlidersHorizontal,
  ArrowRight,
  KeyRound
} from 'lucide-react';
import { UserRole, User as UserType } from '@/lib/dataStore';
import SkylineLogo from '@/components/shared/SkylineLogo';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { getUserApiAvatar, formatApiAvatarUrl } from '@/lib/avatarHelper';
import { skylineGetUserInfo } from '@/lib/skylineApiClient';
import AccountPasswordModal from './shared/AccountPasswordModal';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';

interface TopbarProps {
  currentUser: UserType;
  onSemanticSearchSelect?: (action: string) => void;
  onToggleMobileSidebar?: () => void;
}

export default function Topbar({ 
  currentUser, 
  onSemanticSearchSelect,
  onToggleMobileSidebar
}: TopbarProps) {
  const router = useRouter();
  const { logout } = useAuth();
  const { t, language, isEn } = useLanguage();

  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [liveAvatar, setLiveAvatar] = useState<string>(() => getUserApiAvatar(currentUser));
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

  // Dynamic live clock running every second
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const locale = language === 'en' ? 'en-US' : 'vi-VN';
      const timeStr = now.toLocaleTimeString(locale, { hour12: false });
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      setCurrentTime(`${timeStr} • ${day}/${month}/${year}`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [language]);

  useEffect(() => {
    // 1. Initial sync from currentUser
    setLiveAvatar(getUserApiAvatar(currentUser));

    // 2. Fetch live data from Skyline API endpoint
    skylineGetUserInfo().then((apiUser) => {
      if (apiUser?.avatar_url || apiUser?.avatar) {
        setLiveAvatar(formatApiAvatarUrl(apiUser.avatar_url || apiUser.avatar));
      }
    }).catch(() => {});

    // 3. Listen to live avatar update events across tabs / modals
    const handleAvatarUpdate = (e: any) => {
      if (e?.detail?.avatar) {
        setLiveAvatar(formatApiAvatarUrl(e.detail.avatar));
      } else {
        setLiveAvatar(getUserApiAvatar(currentUser));
      }
    };

    window.addEventListener('skyline_avatar_updated', handleAvatarUpdate);
    window.addEventListener('skyline_user_updated', handleAvatarUpdate);

    return () => {
      window.removeEventListener('skyline_avatar_updated', handleAvatarUpdate);
      window.removeEventListener('skyline_user_updated', handleAvatarUpdate);
    };
  }, [currentUser]);

  // Semantic search suggestions
  const semanticSuggestions = [
    { query: t('nhà bị rò rỉ nước'), action: 'resident-tickets', label: t('Báo sửa chữa đường ống nước') },
    { query: t('hóa đơn tháng 8'), action: 'resident-finance', label: t('Hóa đơn điện nước tháng này') },
    { query: t('quẹt thẻ hồ bơi'), action: 'resident-facilities', label: t('Thẻ cư dân & tiện ích') },
    { query: t('điều khiển smart home'), action: 'resident-smarthome', label: t('Thiết bị nhà thông minh') },
    { query: t('cảnh báo camera khói lửa'), action: 'admin-dashboard', label: t('Bản đồ an ninh & cảnh báo') },
    { query: t('báo cáo bất thường điện nước'), action: 'admin-billing', label: t('Kiểm tra bất thường điện nước') },
  ];

  const filteredSuggestions = searchQuery.trim() === ''
    ? semanticSuggestions
    : semanticSuggestions.filter(s => s.query.toLowerCase().includes(searchQuery.toLowerCase()) || s.label.toLowerCase().includes(searchQuery.toLowerCase()));

  const handleSelectSuggestion = (action: string) => {
    if (onSemanticSearchSelect) {
      onSemanticSearchSelect(action);
    }
    setShowSearchSuggestions(false);
    setSearchQuery('');
  };

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const isOwner = currentUser.role === 'OWNER';
  const isAdmin = currentUser.role === 'ADMIN';
  const userName = currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân';

  return (
    <header className="h-16 bg-[#0D1117] border-b border-[#222B35] px-3 sm:px-6 flex items-center justify-between text-white fixed top-0 left-0 right-0 z-40 select-none shadow-md">
      {/* Left: Mobile Menu Trigger + Brand / Home Link */}
      <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
        {onToggleMobileSidebar && (currentUser.role === 'ADMIN' || currentUser.role === 'TECHNICIAN' || currentUser.role === 'RECEPTIONIST') && (
          <button
            onClick={onToggleMobileSidebar}
            className="md:hidden p-2 -ml-1 text-gray-300 hover:text-[#C5A880] focus:outline-none flex items-center justify-center active:scale-95"
            aria-label="Toggle menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        <Link href="/" className="group flex-shrink-0 flex items-center gap-2">
          <SkylineLogo variant="full" size="sm" theme="dark" className="hidden sm:inline-flex" />
          <SkylineLogo variant="icon-only" size="sm" theme="dark" className="sm:hidden" />
          {currentUser?.apartment_code && (
            <span className="sm:hidden text-[10px] font-mono px-1.5 py-0.5 bg-[#C5A880]/15 text-[#C5A880] border border-[#C5A880]/40 font-bold tracking-wider">
              {currentUser.apartment_code}
            </span>
          )}
        </Link>

        {/* Live System Time */}
        <div className="hidden xl:flex items-center gap-2 text-[11px] text-gray-400 font-mono pl-4 border-l border-[#222B35]">
          <Clock className="w-3.5 h-3.5 text-[#C5A880]" />
          <span>{currentTime || '--:--:-- • --/--/----'}</span>
        </div>
      </div>

      {/* Center: Module Smart Search */}
      <div className="relative flex-1 max-w-xs sm:max-w-sm md:max-w-md lg:max-w-lg hidden sm:block mx-2 sm:mx-6">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={isEn ? "Quick search services (e.g. 'water repair', 'billing', 'pool')..." : "Tìm nhanh dịch vụ (VD: 'sửa nước', 'hóa đơn', 'hồ bơi')..."}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearchSuggestions(true);
            }}
            onFocus={() => setShowSearchSuggestions(true)}
            className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white pl-10 pr-16 py-2 focus:outline-none focus:border-[#C5A880] transition-colors placeholder-gray-500"
          />
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-gray-400 bg-[#222B35] px-1.5 py-0.5 border border-gray-600">
            {isEn ? 'SEARCH' : 'TÌM NHANH'}
          </span>
        </div>

        {/* Semantic Suggestions Dropdown */}
        {showSearchSuggestions && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-[#121820] border border-[#C5A880]/60 p-2 shadow-2xl z-50">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] uppercase tracking-wider text-[#C5A880] font-semibold border-b border-[#222B35]">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> {isEn ? 'Search Suggestions' : 'Gợi ý tìm kiếm'}
              </span>
              <button
                onClick={() => setShowSearchSuggestions(false)}
                className="text-gray-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1 mt-1 max-h-56 overflow-y-auto">
              {filteredSuggestions.map((item, idx) => (
                <div
                  key={idx}
                  onClick={() => handleSelectSuggestion(item.action)}
                  className="p-2 hover:bg-[#1E2631] cursor-pointer text-xs flex items-center justify-between text-gray-200 hover:text-[#C5A880] transition-colors"
                >
                  <span className="truncate">{item.label}</span>
                  <span className="text-[10px] text-gray-500 font-mono ml-2 flex-shrink-0">{t('→ Mở')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: Hotline Alert, Language Switcher, Notifications & User Badge */}
      <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
        {/* Emergency Hotline Button */}
        <a
          href="tel:19008899"
          className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-red-950/60 border border-red-500/80 text-red-300 text-[11px] font-mono hover:bg-red-900 transition-colors rounded-none flex-shrink-0"
          title={t('Hotline An Ninh & Khẩn Cấp 24/7')}
        >
          <span className="w-1.5 h-1.5 rounded-none bg-red-500 animate-ping"></span>
          <PhoneCall className="w-3 h-3 text-red-400" />
          <span>1900 8899</span>
        </a>

        {/* Inline Language Switcher inside Topbar */}
        <LanguageSwitcher variant="inline" className="inline-flex" />

        {/* Notification Icon */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="p-2 text-gray-400 hover:text-[#C5A880] relative transition-colors"
            aria-label={t('Thông báo')}
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full"></span>
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 max-w-[calc(100vw-24px)] bg-[#121820] border border-[#2D3748] p-4 shadow-2xl z-50 text-xs space-y-3">
              <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
                <span className="font-semibold text-white uppercase tracking-wider text-[11px]">{t('Thông Báo Thời Gian Thực')}</span>
                <span className="text-[10px] text-[#C5A880] font-mono">{t('2 Mới')}</span>
              </div>
              <div className="space-y-2">
                <div className="p-2 bg-[#1C2533] border-l-2 border-red-500 space-y-0.5">
                  <div className="text-red-400 font-semibold text-[11px] flex items-center gap-1">
                    <Flame className="w-3 h-3" /> {t('[Camera AI] Khói mỏng Hầm B1')}
                  </div>
                  <div className="text-gray-400 text-[10px]">{t('Độ tin cậy: 96% • Vừa ghi nhận')}</div>
                </div>
                <div className="p-2 bg-[#1C2533] border-l-2 border-[#C5A880] space-y-0.5">
                  <div className="text-[#C5A880] font-semibold text-[11px]">{t('Hóa đơn T08 đã phát hành')}</div>
                  <div className="text-gray-400 text-[10px]">{t('Căn CH-06: 2.193.000 đ • Hạn: 30/08')}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Authentic User Profile Menu (No Fake Role Switcher) */}
        <div className="relative">
          <button
            onClick={() => setShowRoleDropdown(!showRoleDropdown)}
            className="px-2.5 sm:px-3 py-1.5 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-xs flex items-center gap-2 text-gray-200 transition-colors shadow rounded-none active:scale-95"
          >
            <div className="w-6 h-6 rounded-none overflow-hidden border border-[#C5A880]/60 flex-shrink-0 bg-[#0E131A]">
              <img decoding="async"
                src={liveAvatar || getUserApiAvatar(currentUser)}
                alt={userName}
                onError={(e) => {
                  e.currentTarget.src = 'https://ui-avatars.com/api/?name=User&background=1C2533&color=C5A880&bold=true';
                }}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="text-left hidden sm:block">
              <div className="text-[11px] font-bold text-white truncate max-w-[120px] leading-tight">
                {userName}
              </div>
              <div className="text-[9px] text-[#C5A880] font-mono uppercase font-bold tracking-wider">
                {isAdmin ? 'Ban Quản Lý Skyline' : `${t('Căn')} ${currentUser.apartment_code || t('Chưa gán căn hộ', 'Unassigned')} (${t(currentUser.role)})`}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-gray-400 ml-1" />
          </button>

          {showRoleDropdown && (
            <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] bg-[#121820] border border-[#C5A880] p-3 shadow-2xl z-50 space-y-3 rounded-none animate-fadeIn">
              {/* Profile Summary Header */}
              <div className="flex items-center gap-3 pb-3 border-b border-[#222B35]">
                <div className="w-10 h-10 rounded-none overflow-hidden border border-[#C5A880] flex-shrink-0 bg-[#0E131A]">
                  <img decoding="async"
                    src={liveAvatar || getUserApiAvatar(currentUser)}
                    alt={userName}
                    onError={(e) => {
                      e.currentTarget.src = 'https://ui-avatars.com/api/?name=User&background=1C2533&color=C5A880&bold=true';
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-white text-xs truncate">{userName}</div>
                  <div className="text-[10px] text-gray-400 truncate">{currentUser.email || currentUser.username}</div>
                  <div className="mt-1">
                    <span className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded-none border ${
                      isAdmin 
                        ? 'bg-purple-950 text-purple-300 border-purple-600' 
                        : isOwner 
                        ? 'bg-amber-950 text-amber-300 border-amber-600' 
                        : 'bg-blue-950 text-blue-300 border-blue-600'
                    }`}>
                      {isAdmin ? `🛡️ Ban Quản Lý Skyline` : isOwner ? `👑 ${t('role.owner', 'Chủ Hộ Căn Hộ')}` : `👤 ${t('role.family', 'Người Nhà Căn Hộ')}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Account Quick Details */}
              <div className="space-y-1.5 text-[11px] text-gray-300 bg-[#161D26] p-2.5 rounded-none border border-[#222B35]">
                <div className="flex justify-between">
                  <span className="text-gray-400">{t('Vị trí:')}</span>
                  <span className="font-mono font-bold text-white">{currentUser.apartment_code || (isAdmin ? 'BQL_OFFICE' : t('Chưa gán căn hộ', 'Unassigned'))}</span>
                </div>
                {currentUser.phone && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Số điện thoại:')}</span>
                    <span className="font-mono text-gray-200">{currentUser.phone}</span>
                  </div>
                )}
                {currentUser.id_card_no && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Số CCCD:')}</span>
                    <span className="font-mono text-[#C5A880]">{currentUser.id_card_no}</span>
                  </div>
                )}
              </div>

              {/* Quick Navigation to Profile & Password Change */}
              <div className="space-y-1.5">
                {!isAdmin && onSemanticSearchSelect && (
                  <button
                    type="button"
                    onClick={() => {
                      onSemanticSearchSelect('resident-profile');
                      setShowRoleDropdown(false);
                    }}
                    className="w-full py-2 px-2.5 bg-[#1C2533] hover:bg-[#253245] text-white text-xs font-semibold rounded-none flex items-center justify-between border border-[#2D3748] transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Hồ Sơ Cư Dân', 'Hồ Sơ Cá Nhân & e-KYC')}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-gray-400" />
                  </button>
                )}

                {/* Self-service Password Change for ANY account */}
                <button
                  type="button"
                  onClick={() => {
                    setIsPasswordModalOpen(true);
                    setShowRoleDropdown(false);
                  }}
                  className="w-full py-2 px-2.5 bg-[#1C2533] hover:bg-[#253245] text-white text-xs font-semibold rounded-none flex items-center justify-between border border-[#2D3748] hover:border-[#C5A880] transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Đổi Mật Khẩu', 'Đổi Mật Khẩu Cá Nhân')}
                  </span>
                  <span className="text-[10px] text-[#C5A880] font-mono">24/7</span>
                </button>
              </div>

              {/* Logout Button */}
              <div className="pt-2 border-t border-[#222B35]">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full p-2 text-left text-xs text-rose-400 hover:bg-rose-950/50 flex items-center gap-2 transition-colors font-semibold rounded-none"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t('nav.logout', 'Đăng Xuất Tài Khoản')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Universal Password Change Modal for Any Account */}
      <AccountPasswordModal
        currentUser={currentUser}
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
      />
    </header>
  );
}
