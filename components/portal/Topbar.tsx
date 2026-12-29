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
  KeyRound,
  Sun,
  Moon
} from 'lucide-react';
import { UserRole, User as UserType } from '@/lib/dataStore';
import SkylineLogo from '@/components/shared/SkylineLogo';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { useTheme } from '@/lib/themeContext';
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
  const { theme, toggleTheme } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchSuggestions, setShowSearchSuggestions] = useState(false);
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [liveAvatar, setLiveAvatar] = useState<string>(() => getUserApiAvatar(currentUser));
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    Array<{ id: string; title: string; subtitle: string; action: string; tone: 'gold' | 'amber' | 'rose' | 'emerald' }>
  >([]);
  const [hasSeenNotifications, setHasSeenNotifications] = useState(false);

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

  // Live role-aware notifications from real operational endpoints
  useEffect(() => {
    let active = true;
    const role = currentUser.role;

    const loadLiveNotifications = async () => {
      const items: Array<{ id: string; title: string; subtitle: string; action: string; tone: 'gold' | 'amber' | 'rose' | 'emerald' }> = [];
      try {
        if (role === 'ADMIN') {
          const [ekycRes, ticketRes, billRes] = await Promise.all([
            fetch('/api/ekyc', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch('/api/tickets', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch('/api/billing', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          ]);
          const pendingEkyc = Array.isArray(ekycRes?.requests)
            ? ekycRes.requests.filter((r: any) => r.status === 'PENDING').length
            : 0;
          if (pendingEkyc > 0) {
            items.push({
              id: 'admin-ekyc-pending',
              title: isEn ? `${pendingEkyc} e-KYC profiles pending approval` : `${pendingEkyc} hồ sơ định danh e-KYC chờ duyệt`,
              subtitle: isEn ? 'Tap to inspect CCCD & activate FaceID' : 'Bấm để đối chiếu CCCD & kích hoạt FaceID',
              action: 'admin-ekyc',
              tone: 'amber',
            });
          }

          const openTickets = Array.isArray(ticketRes?.tickets)
            ? ticketRes.tickets.filter((tk: any) => tk.status === 'Open').length
            : 0;
          if (openTickets > 0) {
            items.push({
              id: 'admin-tickets-open',
              title: isEn ? `${openTickets} new resident requests waiting` : `${openTickets} yêu cầu cư dân chờ phân công`,
              subtitle: isEn ? 'Dispatch technician or respond directly' : 'Điều phối kỹ thuật viên hoặc phản hồi cư dân',
              action: 'admin-kanban',
              tone: 'rose',
            });
          }

          const pendingVerifyBills = Array.isArray(billRes?.bills)
            ? billRes.bills.filter((b: any) => b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid').length
            : 0;
          if (pendingVerifyBills > 0) {
            items.push({
              id: 'admin-billing-verify',
              title: isEn ? `${pendingVerifyBills} bank transfers awaiting verification` : `${pendingVerifyBills} giao dịch chuyển khoản chờ xác nhận`,
              subtitle: isEn ? 'Review transfer statement & clear debt' : 'Đối soát sao kê & gạch nợ hóa đơn',
              action: 'admin-billing',
              tone: 'gold',
            });
          }
        } else if (role === 'TECHNICIAN') {
          const ticketRes = await fetch('/api/tickets', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          const assignedCount = Array.isArray(ticketRes?.tickets)
            ? ticketRes.tickets.filter((tk: any) => tk.status === 'Assigned' || tk.status === 'In_Progress').length
            : 0;
          if (assignedCount > 0) {
            items.push({
              id: 'tech-tickets',
              title: isEn ? `${assignedCount} active work orders assigned` : `${assignedCount} ca kỹ thuật đang phân công cho bạn`,
              subtitle: isEn ? 'Open dispatch board to process' : 'Mở bảng điều phối để nhận ca và nghiệm thu',
              action: 'admin-kanban',
              tone: 'amber',
            });
          }
        } else if (role === 'RECEPTIONIST') {
          const visRes = await fetch('/api/visitor', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          const activePasses = Array.isArray(visRes?.passes)
            ? visRes.passes.filter((p: any) => p.status === 'ACTIVE' || p.status === 'CHECKED_IN').length
            : 0;
          if (activePasses > 0) {
            items.push({
              id: 'reception-visitors',
              title: isEn ? `${activePasses} active visitor passes today` : `${activePasses} thẻ khách đang hiệu lực tại sảnh`,
              subtitle: isEn ? 'Lobby QR & PIN access control' : 'Kiểm soát QR & mã PIN ra vào sảnh',
              action: 'admin-visitors',
              tone: 'gold',
            });
          }
        } else {
          const [billRes, ticketRes] = await Promise.all([
            fetch('/api/billing', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch('/api/tickets', { credentials: 'include' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          ]);
          const unpaidBills = Array.isArray(billRes?.bills)
            ? billRes.bills.filter((b: any) => b.status === 'Unpaid' || b.status === 'Overdue' || b.status === 'Partial')
            : [];
          if (unpaidBills.length > 0) {
            const first = unpaidBills[0];
            items.push({
              id: `res-bill-${first.id}`,
              title: isEn ? `${unpaidBills.length} unpaid service invoice(s)` : `${unpaidBills.length} hóa đơn phí dịch vụ chưa thanh toán`,
              subtitle: `${isEn ? 'Unit' : 'Căn'} ${first.apt_code || currentUser.apartment_code || ''}: ${Number(first.total_amount || 0).toLocaleString('vi-VN')} đ`,
              action: 'resident-finance',
              tone: 'gold',
            });
          }
          const activeTickets = Array.isArray(ticketRes?.tickets)
            ? ticketRes.tickets.filter((tk: any) => tk.status !== 'Resolved')
            : [];
          if (activeTickets.length > 0) {
            items.push({
              id: 'res-tickets-active',
              title: isEn ? `${activeTickets.length} request(s) in progress` : `${activeTickets.length} yêu cầu hỗ trợ đang xử lý`,
              subtitle: isEn ? 'View technician progress & responses' : 'Xem tiến độ kỹ thuật viên & phản hồi BQL',
              action: 'resident-tickets',
              tone: 'emerald',
            });
          }
        }
      } catch {
        // Ignore transient network errors
      }
      if (active) {
        setNotifications(items);
        setHasSeenNotifications(false);
      }
    };

    void loadLiveNotifications();
    const refreshHandler = () => void loadLiveNotifications();
    window.addEventListener('skyline_tickets_updated', refreshHandler);
    window.addEventListener('skyline_billing_updated', refreshHandler);
    window.addEventListener('skyline_ekyc_updated', refreshHandler);
    return () => {
      active = false;
      window.removeEventListener('skyline_tickets_updated', refreshHandler);
      window.removeEventListener('skyline_billing_updated', refreshHandler);
      window.removeEventListener('skyline_ekyc_updated', refreshHandler);
    };
  }, [currentUser.role, currentUser.apartment_code, isEn]);

  // Role-filtered quick search suggestions so clicking never lands on an unauthorized/blank module
  const semanticSuggestions = currentUser.role === 'ADMIN'
    ? [
        { query: 'dashboard an ninh pccc camera', action: 'admin-dashboard', label: t('Trung tâm giám sát vận hành & PCCC', 'BMS Operations & Fire Safety Dashboard') },
        { query: 'sơ đồ tầng căn hộ bàn giao cư dân', action: 'admin-apartments', label: t('Sơ đồ tầng & quản lý căn hộ', 'Floor Plans & Apartment Management') },
        { query: 'duyệt ekyc cccd faceid khuôn mặt', action: 'admin-ekyc', label: t('Duyệt định danh e-KYC & cấp quyền FaceID', 'e-KYC Verification & FaceID Approval') },
        { query: 'khách thăm quét qr sảnh lễ tân pin', action: 'admin-visitors', label: t('Kiểm soát thẻ khách & quét QR sảnh', 'Visitor Pass & Lobby QR Scanner') },
        { query: 'sự cố sửa chữa kỹ thuật viên kanban lương', action: 'admin-kanban', label: t('Điều phối yêu cầu kỹ thuật & thù lao KTV', 'Service Request Dispatch & Payroll') },
        { query: 'hóa đơn thu phí công nợ điện nước vnpay', action: 'admin-billing', label: t('Sổ cái thu phí, gạch nợ & báo cáo AI', 'Service Fee Ledger & AI Billing Report') },
        { query: 'thiết bị bms thang máy máy bơm bảo trì', action: 'admin-devices', label: t('Quản lý thiết bị & sức khỏe hạ tầng BMS', 'BMS Equipment Health & Maintenance') },
        { query: 'bãi đỗ xe hầm b1 b2 biển số rfid', action: 'admin-parking', label: t('Điều phối bãi đỗ xe thông minh B1/B2', 'Smart Parking Management B1/B2') },
        { query: 'cộng đồng thông báo biểu quyết khảo sát', action: 'admin-community', label: t('Bảng tin BQL & khảo sát biểu quyết cư dân', 'Announcements & Community Polls') },
        { query: 'phân tích ai vận hành công nợ rủi ro báo cáo bql', action: 'admin-ai-analytics', label: t('Phân tích AI điều hành & rủi ro toàn khu BQL', 'Management AI Operations & Risk Analytics') },
      ]
    : currentUser.role === 'TECHNICIAN'
    ? [
        { query: 'ca sửa chữa nghiệm thu phiếu kỹ thuật', action: 'admin-kanban', label: t('Bảng điều phối công việc kỹ thuật', 'Technical Work Order Board') },
        { query: 'thiết bị bms bảo trì thang máy máy bơm', action: 'admin-devices', label: t('Kiểm tra sức khỏe thiết bị BMS', 'BMS Equipment Health') },
      ]
    : currentUser.role === 'RECEPTIONIST'
    ? [
        { query: 'khách thăm quét qr cấp thẻ tại quầy pin', action: 'admin-visitors', label: t('Kiểm soát khách thăm & quét QR sảnh', 'Lobby Visitor Control & QR Scanner') },
      ]
    : [
        { query: t('nhà bị rò rỉ nước'), action: 'resident-tickets', label: t('Báo sửa chữa & gửi yêu cầu hỗ trợ', 'Report Repair & Service Request') },
        { query: t('hóa đơn tháng này vnpay'), action: 'resident-finance', label: t('Hóa đơn phí dịch vụ & thanh toán VNPAY', 'Service Invoices & VNPAY Payment') },
        { query: t('quẹt thẻ hồ bơi bbq gym'), action: 'resident-facilities', label: t('Thẻ cư dân & đặt lịch tiện ích', 'Resident Pass & Facility Booking') },
        { query: t('điều khiển smart home'), action: 'resident-smarthome', label: t('Thiết bị nhà thông minh căn hộ', 'Apartment Smart Home Controls') },
        { query: 'ekyc faceid hồ sơ cá nhân', action: 'resident-profile', label: t('Hồ sơ cư dân & đăng ký FaceID', 'Resident Profile & FaceID Enrollment') },
        { query: 'cộng đồng biểu quyết thông báo', action: 'resident-community', label: t('Bảng tin cộng đồng & biểu quyết', 'Community Feed & Polls') },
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
  const isTechnician = currentUser.role === 'TECHNICIAN';
  const isReceptionist = currentUser.role === 'RECEPTIONIST';
  const isStaff = isAdmin || isTechnician || isReceptionist;
  const staffTitle = isAdmin
    ? 'Ban Quản Lý Skyline'
    : isTechnician
    ? t('Kỹ Thuật Viên Tòa Nhà', 'Building Technician')
    : t('Lễ Tân & An Ninh Sảnh', 'Lobby Reception & Security');
  const userName = currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân';
  const unreadCount = hasSeenNotifications ? 0 : notifications.length;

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
          <SkylineLogo variant="full" size="sm" theme={theme} className="hidden sm:inline-flex" />
          <SkylineLogo variant="icon-only" size="sm" theme={theme} className="sm:hidden" />
          {currentUser?.apartment_code && (
            <span className="sm:hidden text-[10px] font-mono px-1.5 py-0.5 bg-[#C5A880]/15 text-[#C5A880] border border-[#C5A880]/40 font-bold tracking-wider inline-flex items-center whitespace-nowrap">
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
            placeholder={isEn ? "Search services (water, bill, pool)..." : "Tìm dịch vụ (sửa nước, hóa đơn, hồ bơi)..."}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearchSuggestions(true);
            }}
            onFocus={() => setShowSearchSuggestions(true)}
            className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white pl-10 pr-24 py-2 focus:outline-none focus:border-[#C5A880] transition-colors placeholder-gray-500"
          />
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-gray-400 bg-[#222B35] px-1.5 py-0.5 border border-gray-600 inline-flex items-center whitespace-nowrap">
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

        {/* Theme Toggle (Dark / Light Mode) inside Portal */}
        <button
          type="button"
          onClick={toggleTheme}
          className="h-8 w-8 sm:h-9 sm:w-9 flex items-center justify-center bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-[#C5A880] transition-colors rounded-none cursor-pointer flex-shrink-0"
          aria-label={theme === 'dark' ? t('Bật Chế độ Sáng', 'Switch to Light Mode') : t('Bật Chế độ Tối', 'Switch to Dark Mode')}
          title={theme === 'dark' ? t('Bật Chế độ Sáng', 'Switch to Light Mode') : t('Bật Chế độ Tối', 'Switch to Dark Mode')}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#9E8057]" />}
        </button>

        {/* Notification Icon */}
        <div className="relative">
          <button
            onClick={() => {
              const next = !showNotifications;
              setShowNotifications(next);
              if (next) setHasSeenNotifications(true);
            }}
            className="p-2 text-gray-400 hover:text-[#C5A880] relative transition-colors"
            aria-label={t('Thông báo')}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <>
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full"></span>
              </>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 max-w-[calc(100vw-24px)] bg-[#121820] border border-[#2D3748] p-4 shadow-2xl z-50 text-xs space-y-3 rounded-none">
              <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
                <span className="font-semibold text-white uppercase tracking-wider text-[11px]">{t('Thông Báo Vận Hành', 'Live Notifications')}</span>
                <span className="text-[10px] text-[#C5A880] font-mono">
                  {notifications.length > 0 ? `${notifications.length} ${t('Mục', 'Items')}` : t('Đã cập nhật', 'Up to date')}
                </span>
              </div>
              {notifications.length === 0 ? (
                <div className="py-4 text-center text-gray-400 text-[11px]">
                  {t('Hiện không có cảnh báo hoặc công việc tồn đọng cần xử lý.', 'No pending alerts or tasks right now.')}
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (onSemanticSearchSelect) onSemanticSearchSelect(item.action);
                        setShowNotifications(false);
                      }}
                      className={`w-full text-left p-2.5 bg-[#1C2533] hover:bg-[#232F41] transition-colors border-l-2 space-y-0.5 rounded-none ${
                        item.tone === 'rose'
                          ? 'border-rose-500'
                          : item.tone === 'amber'
                          ? 'border-amber-500'
                          : item.tone === 'emerald'
                          ? 'border-emerald-500'
                          : 'border-[#C5A880]'
                      }`}
                    >
                      <div className={`font-semibold text-[11px] ${
                        item.tone === 'rose'
                          ? 'text-rose-400'
                          : item.tone === 'amber'
                          ? 'text-amber-300'
                          : item.tone === 'emerald'
                          ? 'text-emerald-400'
                          : 'text-[#C5A880]'
                      }`}>
                        {item.title}
                      </div>
                      <div className="text-gray-400 text-[10px]">{item.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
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
                {isStaff ? staffTitle : `${t('Căn')} ${currentUser.apartment_code || t('Chưa gán căn hộ', 'Unassigned')} (${t(currentUser.role)})`}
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
                      isStaff 
                        ? 'bg-[#C5A880]/20 text-[#C5A880] border-[#C5A880]/60' 
                        : isOwner 
                        ? 'bg-amber-950 text-amber-300 border-amber-600' 
                        : 'bg-blue-950 text-blue-300 border-blue-600'
                    } inline-flex items-center whitespace-nowrap`}>
                      {isStaff ? `🛡️ ${staffTitle}` : isOwner ? `👑 ${t('role.owner', 'Chủ Hộ Căn Hộ')}` : `👤 ${t('role.family', 'Người Nhà Căn Hộ')}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Account Quick Details */}
              <div className="space-y-1.5 text-[11px] text-gray-300 bg-[#161D26] p-2.5 rounded-none border border-[#222B35]">
                <div className="flex justify-between">
                  <span className="text-gray-400">{t('Vị trí:')}</span>
                  <span className="font-mono font-bold text-white">{currentUser.apartment_code || (isStaff ? 'BQL_OFFICE' : t('Chưa gán căn hộ', 'Unassigned'))}</span>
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
                {!isStaff && onSemanticSearchSelect && (
                  <button
                    type="button"
                    onClick={() => {
                      onSemanticSearchSelect('resident-profile');
                      setShowRoleDropdown(false);
                    }}
                    className="w-full py-2 px-2.5 bg-[#1C2533] hover:bg-[#253245] text-white text-xs font-semibold rounded-none flex items-center justify-between border border-[#2D3748] transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Hồ Sơ Cá Nhân & e-KYC', 'Resident Profile & e-KYC')}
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
                    <KeyRound className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Đổi Mật Khẩu Cá Nhân', 'Change Password')}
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
