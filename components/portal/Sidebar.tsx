'use client';

import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Building, 
  UserCheck, 
  KanbanSquare, 
  Receipt, 
  Activity, 
  Car, 
  CalendarCheck, 
  MessageSquareQuote, 
  QrCode, 
  Cpu, 
  CreditCard, 
  Wrench, 
  Vote, 
  Users, 
  Bot, 
  Shield, 
  User, 
  LogOut,
  Sparkles,
  Waves,
  X
} from 'lucide-react';
import { UserRole, User as UserType } from '@/lib/dataStore';
import { getUserApiAvatar, formatApiAvatarUrl } from '@/lib/avatarHelper';
import { skylineGetUserInfo } from '@/lib/skylineApiClient';
import { useLanguage } from '@/lib/languageContext';

interface SidebarProps {
  currentUser: UserType;
  activeModule: string;
  onSelectModule: (moduleId: string) => void;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

/**
 * 🍔 Custom SVG: Hamburger nguyên vẹn & Hamburger bị cắn (Bitten Hamburger)
 */
function HamburgerBittenIcon({ isCollapsed }: { isCollapsed: boolean }) {
  if (!isCollapsed) {
    // 🍔 Normal Full Hamburger (Expanded)
    return (
      <svg
        className="w-3.5 h-3.5 transition-all duration-300 transform group-hover:scale-110"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </svg>
    );
  }

  // 🍔 "Hamburger Bị Cắn" (Bitten Hamburger with bite mark notch on the right)
  return (
    <svg
      className="w-3.5 h-3.5 transition-all duration-300 transform group-hover:scale-110"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Top line with bite cut */}
      <path d="M 3 6 L 16.5 6" />
      {/* Middle line with deep bite cut */}
      <path d="M 3 12 L 10.5 12" />
      {/* Bottom line with bite cut */}
      <path d="M 3 18 L 15.5 18" />
      {/* Bite notch curve indicator */}
      <path
        d="M 16.5 6 C 12 9, 12 15, 15.5 18"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="2 1.5"
        className="opacity-70"
      />
    </svg>
  );
}

export default function Sidebar({ 
  currentUser, 
  activeModule, 
  onSelectModule, 
  onLogout,
  isCollapsed,
  onToggleCollapse,
  isOpenMobile = false,
  onCloseMobile
}: SidebarProps) {
  const { t, language, isEn } = useLanguage();
  const role = currentUser.role;
  const [liveAvatar, setLiveAvatar] = useState<string>(() => getUserApiAvatar(currentUser));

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

  // Define Navigation Items for ADMIN & RESIDENT (Owner/Tenant)
  const getNavItems = () => {
    switch (role) {
      case 'ADMIN':
        return [
          { id: 'admin-dashboard', label: 'Tổng Quan', shortLabel: 'Tổng Quan', icon: LayoutDashboard },
          { id: 'admin-apartments', label: 'Căn Hộ', shortLabel: 'Căn Hộ', icon: Building },
          { id: 'admin-ekyc', label: 'Xác Thực Cư Dân', shortLabel: 'Xác Thực', icon: UserCheck },
          { id: 'admin-visitors', label: 'Khách Thăm', shortLabel: 'Khách Thăm', icon: QrCode },
          { id: 'admin-kanban', label: 'Sửa Chữa', shortLabel: 'Sửa Chữa', icon: KanbanSquare },
          { id: 'admin-billing', label: 'Hóa Đơn', shortLabel: 'Hóa Đơn', icon: Receipt },
          { id: 'admin-devices', label: 'Thiết Bị', shortLabel: 'Thiết Bị', icon: Activity },
          { id: 'admin-parking', label: 'Bãi Đỗ Xe', shortLabel: 'Bãi Đỗ Xe', icon: Car },
          { id: 'admin-community', label: 'Diễn Đàn', shortLabel: 'Diễn Đàn', icon: MessageSquareQuote },
          { id: 'admin-ai-analytics', label: 'Phân Tích AI', shortLabel: 'Phân Tích AI', icon: Sparkles },
        ];

      case 'OWNER':
        return [
          { id: 'resident-home', label: 'Trang Chủ', shortLabel: 'Trang Chủ', icon: QrCode },
          { id: 'resident-profile', label: 'Hồ Sơ', shortLabel: 'Hồ Sơ', icon: UserCheck },
          { id: 'resident-family', label: 'Thành Viên', shortLabel: 'Thành Viên', icon: Users },
          { id: 'resident-smarthome', label: 'Nhà Thông Minh', shortLabel: 'Smart Home', icon: Cpu },
          { id: 'resident-facilities', label: 'Tiện Ích', shortLabel: 'Tiện Ích', icon: Waves },
          { id: 'resident-services', label: 'Dịch Vụ', shortLabel: 'Dịch Vụ', icon: Sparkles },
          { id: 'resident-finance', label: 'Hóa Đơn', shortLabel: 'Hóa Đơn', icon: CreditCard },
          { id: 'resident-tickets', label: 'Báo Hỏng', shortLabel: 'Báo Hỏng', icon: Wrench },
          { id: 'resident-surveys', label: 'Diễn Đàn & Biểu Quyết', shortLabel: 'Diễn Đàn', icon: MessageSquareQuote },
          { id: 'resident-ai-assistant', label: 'AI Concierge', shortLabel: 'AI Concierge', icon: Bot },
        ];

      case 'TENANT':
        return [
          { id: 'resident-home', label: 'Trang Chủ', shortLabel: 'Trang Chủ', icon: QrCode },
          { id: 'resident-profile', label: 'Hồ Sơ', shortLabel: 'Hồ Sơ', icon: UserCheck },
          { id: 'resident-smarthome', label: 'Nhà Thông Minh', shortLabel: 'Smart Home', icon: Cpu },
          { id: 'resident-facilities', label: 'Tiện Ích', shortLabel: 'Tiện Ích', icon: Waves },
          { id: 'resident-services', label: 'Dịch Vụ', shortLabel: 'Dịch Vụ', icon: Sparkles },
          { id: 'resident-finance', label: 'Hóa Đơn', shortLabel: 'Hóa Đơn', icon: CreditCard },
          { id: 'resident-tickets', label: 'Báo Hỏng', shortLabel: 'Báo Hỏng', icon: Wrench },
          { id: 'resident-surveys', label: 'Diễn Đàn & Biểu Quyết', shortLabel: 'Diễn Đàn', icon: MessageSquareQuote },
          { id: 'resident-ai-assistant', label: 'AI Concierge', shortLabel: 'AI Concierge', icon: Bot },
        ];

      case 'TECHNICIAN':
        return [
          { id: 'admin-kanban', label: 'Sửa Chữa', shortLabel: 'Sửa Chữa', icon: KanbanSquare },
          { id: 'admin-devices', label: 'Thiết Bị', shortLabel: 'Thiết Bị', icon: Activity },
        ];

      case 'RECEPTIONIST':
        return [
          { id: 'admin-visitors', label: 'Kiểm Soát Khách & Sảnh', shortLabel: 'Khách Thăm', icon: QrCode },
        ];

      default:
        return [];
    }
  };

  const navItems = getNavItems();

  const handleItemClick = (modId: string) => {
    onSelectModule(modId);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const renderSidebarInner = (isMobileMode: boolean) => {
    const collapsed = isMobileMode ? false : isCollapsed;

    return (
      <aside 
        className={`${
          isMobileMode ? 'w-full' : (collapsed ? 'w-20' : 'w-64')
        } transition-all duration-300 ease-in-out bg-[#0D1117] border-r border-[#222B35] text-white flex flex-col justify-between h-full select-none relative shadow-2xl`}
      >
        {/* ------------------------------------------------------------- */}
        {/* HAMBURGER & HAMBURGER BỊ CẮN TOGGLE BUTTON (Desktop only)    */}
        {/* ------------------------------------------------------------- */}
        {!isMobileMode && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="group hidden md:flex absolute -right-3.5 top-5 z-50 w-7 h-7 rounded-none bg-[#121820] border-2 border-[#C5A880] text-[#C5A880] hover:bg-[#C5A880] hover:text-[#0D1117] shadow-[0_2px_12px_rgba(0,0,0,0.85)] items-center justify-center transition-all duration-200 cursor-pointer transform hover:scale-110"
            title={collapsed ? 'Mở rộng Menu (Hamburger Bị Cắn 🍔)' : 'Thu gọn Menu (Hamburger Nguyên Vẹn 🍔)'}
            aria-label="Toggle Sidebar Hamburger"
          >
            <HamburgerBittenIcon isCollapsed={collapsed} />
          </button>
        )}

        {/* ------------------------------------------------------------- */}
        {/* TOP USER PROFILE HEADER                                       */}
        {/* ------------------------------------------------------------- */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className={`p-3.5 border-b border-[#222B35] bg-[#121820]/90 transition-all ${
            collapsed ? 'flex flex-col items-center py-3' : 'flex items-center justify-between'
          }`}>
            {!collapsed ? (
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="relative flex-shrink-0">
                  <img decoding="async"
                    src={liveAvatar || getUserApiAvatar(currentUser)}
                    alt="Avatar"
                    onError={(e) => {
                      e.currentTarget.src = 'https://ui-avatars.com/api/?name=User&background=1C2533&color=C5A880&bold=true';
                    }}
                    className="w-10 h-10 object-cover border border-[#C5A880]/70 rounded-none shadow-md"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-[#0D1117]"></span>
                </div>

                <div className="overflow-hidden min-w-0">
                  <div className="text-xs font-semibold text-white truncate max-w-[170px] leading-tight" title={currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân SKYLINE'}>
                    {currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân SKYLINE'}
                  </div>
                  <div className="text-[10px] text-[#C5A880] font-mono uppercase font-bold tracking-wider mt-0.5 truncate" title={role === 'ADMIN' ? 'Ban Quản Lý Skyline' : role === 'TECHNICIAN' ? t('Kỹ Thuật Viên Tòa Nhà', 'Building Technician') : role === 'RECEPTIONIST' ? t('Lễ Tân & An Ninh Sảnh', 'Lobby Reception') : `${t('Căn')} ${currentUser.apartment_code || t('Chưa gán căn hộ', 'Unassigned')} (${t(role)})`}>
                    {role === 'ADMIN' ? 'Ban Quản Lý Skyline' : role === 'TECHNICIAN' ? t('Kỹ Thuật Viên Tòa Nhà', 'Building Technician') : role === 'RECEPTIONIST' ? t('Lễ Tân & An Ninh Sảnh', 'Lobby Reception') : `${t('Căn')} ${currentUser.apartment_code || t('Chưa gán căn hộ', 'Unassigned')} (${t(role)})`}
                  </div>
                </div>
              </div>
            ) : (
              <button type="button" className="relative group cursor-pointer flex flex-col items-center bg-transparent border-0 p-0" onClick={onToggleCollapse} aria-label={t('Mở rộng thanh điều hướng', 'Expand sidebar')}>
                <div className="relative">
                  <img decoding="async"
                    src={liveAvatar || getUserApiAvatar(currentUser)}
                    alt="Avatar"
                    onError={(e) => {
                      e.currentTarget.src = 'https://ui-avatars.com/api/?name=User&background=1C2533&color=C5A880&bold=true';
                    }}
                    className="w-9 h-9 object-cover border border-[#C5A880] rounded-none shadow-md"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-[#0D1117]"></span>
                </div>

                {/* Flyout Tooltip when collapsed on Avatar */}
                <div className="fixed left-20 top-20 ml-2 px-3 py-2 bg-[#0D1117] text-white text-xs whitespace-nowrap border border-[#C5A880] shadow-2xl z-50 pointer-events-none hidden group-hover:block animate-fadeIn rounded-none">
                  <div className="font-bold text-white">{currentUser.full_name || t('Cư Dân', 'Resident')}</div>
                  <div className="text-[10px] text-[#C5A880] font-mono">{role === 'ADMIN' ? 'Ban Quản Lý Skyline' : role === 'TECHNICIAN' ? t('Kỹ Thuật Viên Tòa Nhà', 'Building Technician') : role === 'RECEPTIONIST' ? t('Lễ Tân & An Ninh Sảnh', 'Lobby Reception') : `${t('Căn')} ${currentUser.apartment_code || t('Chưa gán căn hộ', 'Unassigned')}`}</div>
                </div>
              </button>
            )}

            {/* Mobile Close Button */}
            {isMobileMode && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                className="text-gray-400 hover:text-white p-1.5 bg-[#161B22] border border-gray-700 hover:border-gray-500 active:scale-95 transition-all"
                aria-label={isEn ? 'Close menu' : 'Đóng menu'}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* ------------------------------------------------------------- */}
          {/* NAVIGATION ITEMS LIST                                        */}
          {/* ------------------------------------------------------------- */}
          <nav className="flex-1 p-2 space-y-1.5 overflow-y-auto overflow-x-hidden">
            {!collapsed && (
              <div className="px-3 py-1.5 text-[10px] uppercase tracking-[0.2em] text-gray-400 font-semibold truncate">
                {role === 'ADMIN'
                  ? 'Ban Quản Lý Skyline'
                  : role === 'TECHNICIAN'
                  ? t('Phân Hệ Kỹ Thuật', 'Technical Operations')
                  : role === 'RECEPTIONIST'
                  ? t('Phân Hệ Lễ Tân & An Ninh', 'Lobby & Visitor Control')
                  : t('Phân Hệ Cư Dân', 'Resident Portal')}
              </div>
            )}

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              const translatedLabel = t(item.label);

              return (
                <div key={item.id} className="relative group">
                  {collapsed ? (
                    /* Collapsed Icon-Only Button */
                    <button
                      type="button"
                      onClick={() => handleItemClick(item.id)}
                      className={`w-11 h-11 mx-auto flex items-center justify-center rounded-none transition-all relative ${
                        isActive
                          ? 'bg-[#C5A880]/15 text-[#C5A880] border border-[#C5A880]/70 shadow-[0_0_15px_rgba(197,168,128,0.25)]'
                          : 'text-gray-400 hover:text-white hover:bg-[#161B22]'
                      }`}
                    >
                      <Icon className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-[#C5A880]' : 'text-gray-400 group-hover:text-white'}`} />

                      {/* Fixed-Position Floating Flyout Tooltip */}
                      <div className="fixed left-20 ml-2 px-3 py-1.5 bg-[#0D1117] text-white text-xs font-semibold whitespace-nowrap border border-[#C5A880] shadow-[0_10px_25px_rgba(0,0,0,0.9)] z-50 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 rounded-none flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-[#C5A880]' : 'bg-gray-500'}`}></span>
                        <span>{translatedLabel}</span>
                      </div>
                    </button>
                  ) : (
                    /* Expanded Button with Full Text */
                    <button
                      type="button"
                      onClick={() => handleItemClick(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs text-left transition-all border-l-2 font-medium rounded-none active:scale-[0.98] ${
                        isActive
                          ? 'bg-[#1C2533] border-[#C5A880] text-[#C5A880] font-bold shadow-sm'
                          : 'border-transparent text-gray-300 hover:bg-[#161B22] hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-[#C5A880]' : 'text-gray-400'}`} />
                      <span className="truncate" title={translatedLabel}>{translatedLabel}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* FOOTER AREA                                                   */}
        {/* ------------------------------------------------------------- */}
        <div className={`p-3 border-t border-[#222B35] bg-[#121820]/60 space-y-2 ${
          collapsed ? 'flex flex-col items-center' : ''
        }`}>
          {!collapsed ? (
            <>
              <div className="text-[10px] text-gray-400 font-mono space-y-0.5 px-1">
                <div className="flex items-center justify-between">
                  <span>{t('Trạng thái:')}</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    Online FaceID
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 bg-[#161B22] hover:bg-red-950/80 border border-gray-700 hover:border-red-500 text-gray-300 hover:text-red-300 text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-2 rounded-none active:scale-95"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span>{t('nav.logout', 'Đăng Xuất')}</span>
              </button>
            </>
          ) : (
            <div className="relative group">
              <button aria-label="Đăng xuất"
                type="button"
                onClick={onLogout}
                className="w-10 h-10 flex items-center justify-center rounded-none bg-[#161B22] hover:bg-red-950/80 border border-gray-800 hover:border-red-500 text-gray-400 hover:text-red-300 transition-colors"
                title={t('nav.logout', 'Đăng Xuất')}
              >
                <LogOut className="w-4 h-4 text-rose-400" />
              </button>

              {/* Logout Tooltip */}
              <div className="fixed left-20 bottom-5 ml-2 px-2.5 py-1 bg-red-950 text-red-200 text-xs font-semibold whitespace-nowrap border border-red-600 shadow-xl z-50 pointer-events-none hidden group-hover:block animate-fadeIn rounded-none">
                {t('nav.logout', 'Đăng Xuất')}
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  };

  return (
    <>
      {/* Desktop Fixed Persistent Sidebar */}
      <div className="hidden md:block">
        <div className={`fixed top-16 left-0 bottom-0 z-30 ${isCollapsed ? 'w-20' : 'w-64'} transition-all duration-300 ease-in-out`}>
          {renderSidebarInner(false)}
        </div>
      </div>

      {/* Mobile Slide-Over Drawer with Backdrop */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-[#0A0E14]/80 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
          />
          {/* Drawer: Always expanded on mobile with high touch ergonomics */}
          <div className="relative z-10 w-72 sm:w-80 max-w-[85vw] h-full bg-[#0D1117] shadow-2xl flex flex-col animate-slideInLeft">
            {renderSidebarInner(true)}
          </div>
        </div>
      )}
    </>
  );
}
