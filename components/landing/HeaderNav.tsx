'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { KeyRound, X, LogOut, LayoutDashboard, Sun, Moon, ChevronDown } from 'lucide-react';
import SkylineLogo from '@/components/shared/SkylineLogo';
import { useAuth } from '@/lib/authContext';
import { useTheme } from '@/lib/themeContext';
import { useLanguage } from '@/lib/languageContext';
import { getUserApiAvatar } from '@/lib/avatarHelper';

interface HeaderNavProps {
  onOpenLogin: () => void;
}

export default function HeaderNav({ onOpenLogin }: HeaderNavProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const { currentUser, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t, isEn } = useLanguage();

  const isDark = theme === 'dark';

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [accountMenuOpen]);

  const portalHref =
    currentUser?.role === 'ADMIN'
      ? '/portal?tab=admin-dashboard'
      : currentUser?.role === 'TECHNICIAN'
        ? '/portal?tab=admin-kanban'
        : currentUser?.role === 'RECEPTIONIST'
          ? '/portal?tab=admin-visitors'
          : '/portal?tab=resident-home';

  const roleBadgeLabel = !currentUser
    ? ''
    : currentUser.role === 'ADMIN'
      ? t('Ban Quản Lý Skyline', 'Skyline Management')
      : currentUser.role === 'TECHNICIAN'
        ? t('role.technician', 'Kỹ Thuật Viên')
        : currentUser.role === 'RECEPTIONIST'
          ? t('Lễ Tân & An Ninh', 'Reception & Security')
          : `${t('Căn', 'Unit')} ${currentUser.apartment_code || t('Chưa gán', 'Unassigned')} · ${t(currentUser.role)}`;

  const compactIdentityTag = !currentUser
    ? ''
    : currentUser.role === 'ADMIN'
      ? 'BQL'
      : currentUser.role === 'TECHNICIAN'
        ? 'KTV'
        : currentUser.role === 'RECEPTIONIST'
          ? (isEn ? 'STAFF' : 'LỄ TÂN')
          : currentUser.apartment_code || 'CƯ DÂN';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 backdrop-blur-md border-b transition-colors duration-300 ${
        isDark
          ? 'bg-[#0D1117]/95 border-[#222B35] text-white'
          : 'bg-white/95 border-[#D6CFC2] text-[#141920] shadow-sm'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4 lg:gap-6">
        {/* Left: Brand Logo */}
        <Link href="/" className="group flex-shrink-0">
          <SkylineLogo variant="full" size="md" theme={isDark ? 'dark' : 'light'} />
        </Link>

        {/* Center: Balanced Desktop Navigation */}
        <nav
          suppressHydrationWarning
          className={`hidden lg:flex flex-1 items-center justify-center gap-5 xl:gap-9 text-[11px] xl:text-[11.5px] uppercase tracking-[0.12em] xl:tracking-[0.16em] font-medium transition-colors whitespace-nowrap min-w-0 ${
            isDark ? 'text-gray-300' : 'text-[#2D3748]'
          }`}
        >
          <a href="#concept" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#7C5E36]'}`}>
            <span suppressHydrationWarning>{t('nav.about', 'Tổng Quan')}</span>
          </a>
          <a href="#floorplans" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#7C5E36]'}`}>
            <span suppressHydrationWarning>{t('nav.apartments', 'Mặt Bằng Căn Hộ')}</span>
          </a>
          <a href="#amenities" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#7C5E36]'}`}>
            <span suppressHydrationWarning>{t('nav.amenities', 'Tiện Ích 5 Sao')}</span>
          </a>
          <a href="#smart-tech" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#7C5E36]'}`}>
            <span suppressHydrationWarning>{t('nav.services', 'Lõi Công Nghệ AI')}</span>
          </a>
        </nav>

        {/* Right: Uniform h-9 Architectural Controls (language switcher floats at bottom-left) */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          {/* Sleek Square Theme Toggle (matches Portal Topbar) */}
          <button
            onClick={toggleTheme}
            type="button"
            role="switch"
            aria-checked={!isDark}
            aria-label={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            title={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            className={`h-9 w-9 flex items-center justify-center border cursor-pointer select-none transition-colors rounded-none shrink-0 ${
              isDark
                ? 'bg-[#141B24] border-[#2D3748] hover:border-[#C5A880] text-amber-400'
                : 'bg-[#F4F1EA] border-[#D6CFC2] hover:border-[#7C5E36] text-[#7C5E36]'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {isAuthenticated && currentUser ? (
            <>
              {/* Compact Primary Portal CTA (constant width, never wraps) */}
              <Link
                href={portalHref}
                className={`h-9 px-3.5 text-[11px] uppercase tracking-[0.14em] font-bold transition-colors inline-flex items-center gap-1.5 rounded-none whitespace-nowrap shrink-0 shadow-sm ${
                  isDark
                    ? 'bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0D1117]'
                    : 'bg-[#C5A880] hover:bg-[#B59569] text-[#0D1117]'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Open Portal' : 'Vào Cổng'}</span>
              </Link>

              {/* Bounded Account Pill + Dropdown (safe for arbitrarily long names) */}
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-expanded={accountMenuOpen}
                  aria-label={currentUser.full_name}
                  className={`h-9 pl-1.5 pr-2.5 border inline-flex items-center gap-2 transition-colors rounded-none cursor-pointer shrink-0 ${
                    isDark
                      ? 'bg-[#141B24] border-[#2D3748] hover:border-[#C5A880] text-gray-200'
                      : 'bg-[#FFFFFF] border-[#D6CFC2] hover:border-[#7C5E36] text-[#141920]'
                  }`}
                >
                  <div className="w-6 h-6 overflow-hidden border border-[#C5A880]/70 shrink-0 bg-[#0E131A]">
                    <img
                      decoding="async"
                      src={getUserApiAvatar(currentUser)}
                      alt={currentUser.full_name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <span className="hidden xl:inline-block text-xs font-semibold truncate max-w-[108px]">
                    {currentUser.full_name}
                  </span>
                  <span
                    className={`xl:hidden text-[10px] font-mono font-bold uppercase tracking-wider truncate max-w-[68px] ${
                      isDark ? 'text-[#C5A880]' : 'text-[#7C5E36]'
                    }`}
                  >
                    {compactIdentityTag}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      accountMenuOpen ? 'rotate-180' : ''
                    } ${isDark ? 'text-gray-400' : 'text-[#5F6B7A]'}`}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    className={`absolute right-0 top-full mt-2 w-64 border p-3.5 shadow-2xl z-50 space-y-3 rounded-none ${
                      isDark
                        ? 'bg-[#121820] border-[#C5A880]/70 text-white'
                        : 'bg-white border-[#C5A880] text-[#141920]'
                    }`}
                  >
                    <div className={`flex items-start gap-2.5 pb-3 border-b ${isDark ? 'border-[#222B35]' : 'border-[#E5E0D5]'}`}>
                      <div className="w-9 h-9 overflow-hidden border border-[#C5A880] shrink-0 bg-[#0E131A]">
                        <img
                          decoding="async"
                          src={getUserApiAvatar(currentUser)}
                          alt={currentUser.full_name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold leading-snug break-words">
                          {currentUser.full_name}
                        </div>
                        <div className={`text-[10px] font-mono uppercase font-semibold mt-0.5 break-words ${isDark ? 'text-[#C5A880]' : 'text-[#7C5E36]'}`}>
                          {roleBadgeLabel}
                        </div>
                        {(currentUser.email || currentUser.username) && (
                          <div className={`text-[10px] truncate mt-0.5 ${isDark ? 'text-gray-400' : 'text-[#5F6B7A]'}`}>
                            {currentUser.email || currentUser.username}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Link
                        href={portalHref}
                        onClick={() => setAccountMenuOpen(false)}
                        className="w-full h-9 px-3 bg-[#C5A880] hover:bg-[#B59569] text-[#0D1117] text-[11px] uppercase tracking-wider font-bold flex items-center justify-center gap-1.5 rounded-none transition-colors"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('nav.dashboard', 'Vào Bảng Điều Khiển')}</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          logout();
                        }}
                        className={`w-full h-9 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 rounded-none border transition-colors cursor-pointer ${
                          isDark
                            ? 'border-[#2D3748] text-rose-400 hover:bg-rose-950/50 hover:border-rose-500/50'
                            : 'border-[#E5E0D5] text-rose-700 hover:bg-rose-50 hover:border-rose-300'
                        }`}
                      >
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('nav.logout', 'Đăng Xuất')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <button
              onClick={onOpenLogin}
              className={`h-9 px-5 text-[11px] uppercase tracking-[0.16em] transition-colors inline-flex items-center gap-2 font-bold shadow-sm rounded-none cursor-pointer whitespace-nowrap shrink-0 ${
                isDark
                  ? 'bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0D1117]'
                  : 'bg-[#C5A880] hover:bg-[#B59569] text-[#0D1117]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              {t('nav.login', 'Đăng Nhập')}
            </button>
          )}
        </div>

        {/* Mobile controls: Theme toggle + menu trigger */}
        <div className="flex items-center gap-2 lg:hidden">
          <button
            onClick={toggleTheme}
            type="button"
            role="switch"
            aria-checked={!isDark}
            aria-label={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            title={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            className={`h-9 w-9 flex items-center justify-center border cursor-pointer select-none transition-colors rounded-none shrink-0 ${
              isDark
                ? 'bg-[#141B24] border-[#2D3748] text-amber-400'
                : 'bg-[#F4F1EA] border-[#D6CFC2] text-[#7C5E36]'
            }`}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className={`p-2 transition-colors rounded-none ${isDark ? 'text-gray-300 hover:text-[#C5A880]' : 'text-[#2D3748] hover:text-[#7C5E36]'}`}
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : (
              <div className="space-y-1.5 w-6">
                <div className="w-6 h-0.5 bg-[#C5A880]"></div>
                <div className={`w-4 h-0.5 ${isDark ? 'bg-gray-300' : 'bg-[#4A5568]'}`}></div>
                <div className={`w-6 h-0.5 ${isDark ? 'bg-gray-300' : 'bg-[#4A5568]'}`}></div>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className={`lg:hidden border-b px-6 py-6 space-y-4 transition-colors ${
            isDark ? 'bg-[#0D1117] border-[#222B35]' : 'bg-white border-[#D6CFC2] shadow-xl'
          }`}
        >
          <nav
            suppressHydrationWarning
            className={`flex flex-col space-y-3 text-[13px] uppercase tracking-[0.15em] font-medium ${
              isDark ? 'text-gray-300' : 'text-[#2D3748]'
            }`}
          >
            <a href="#concept" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.about', 'Tổng Quan')}</span></a>
            <a href="#floorplans" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.apartments', 'Mặt Bằng Căn Hộ')}</span></a>
            <a href="#amenities" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.amenities', 'Tiện Ích 5 Sao')}</span></a>
            <a href="#smart-tech" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.services', 'Lõi Công Nghệ AI')}</span></a>
          </nav>

          <div className={`pt-4 border-t space-y-2.5 ${isDark ? 'border-[#222B35]' : 'border-[#E5E0D5]'}`}>
            {isAuthenticated && currentUser ? (
              <>
                <div className="flex items-center gap-2.5 pb-1">
                  <div className="w-8 h-8 overflow-hidden border border-[#C5A880] shrink-0 bg-[#0E131A]">
                    <img decoding="async" src={getUserApiAvatar(currentUser)} alt={currentUser.full_name} className="w-full h-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <div className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-[#141920]'}`}>{currentUser.full_name}</div>
                    <div className={`text-[10px] font-mono uppercase ${isDark ? 'text-[#C5A880]' : 'text-[#7C5E36]'}`}>{roleBadgeLabel}</div>
                  </div>
                </div>
                <Link
                  href={portalHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full py-2.5 bg-[#C5A880] text-[#0D1117] text-xs uppercase tracking-wider font-bold text-center block rounded-none"
                >
                  {t('nav.dashboard', 'Vào Bảng Điều Khiển')}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className={`w-full py-2 text-xs font-semibold flex items-center justify-center gap-1.5 border rounded-none ${
                    isDark ? 'border-[#2D3748] text-rose-400' : 'border-[#E5E0D5] text-rose-700'
                  }`}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t('nav.logout', 'Đăng Xuất')}
                </button>
              </>
            ) : (
              <button
                onClick={() => { setMobileMenuOpen(false); onOpenLogin(); }}
                className="w-full py-2.5 bg-[#C5A880] text-[#0D1117] text-xs uppercase tracking-wider font-bold flex items-center justify-center gap-2 rounded-none shadow-md"
              >
                <KeyRound className="w-4 h-4" />
                {t('nav.login', 'Đăng Nhập Hệ Thống')}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
