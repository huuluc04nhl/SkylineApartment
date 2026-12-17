'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { KeyRound, X, LogOut, LayoutDashboard, UserCheck, Sun, Moon } from 'lucide-react';
import SkylineLogo from '@/components/shared/SkylineLogo';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { useAuth } from '@/lib/authContext';
import { useTheme } from '@/lib/themeContext';
import { useLanguage } from '@/lib/languageContext';

interface HeaderNavProps {
  onOpenLogin: () => void;
}

export default function HeaderNav({ onOpenLogin }: HeaderNavProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { currentUser, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t } = useLanguage();

  const isDark = theme === 'dark';

  return (
    <header className={`fixed top-0 left-0 right-0 z-50 backdrop-blur-md border-b transition-colors duration-300 ${
      isDark 
        ? 'bg-[#0D1117]/95 border-[#222B35] text-white' 
        : 'bg-white/95 border-gray-200 text-gray-800 shadow-sm'
    }`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
        {/* Logo */}
        <Link href="/" className="group flex-shrink-0">
          <SkylineLogo variant="full" size="md" theme={isDark ? 'dark' : 'light'} />
        </Link>

        {/* Desktop Menu */}
        <nav suppressHydrationWarning className={`hidden lg:flex items-center gap-5 xl:gap-8 text-[11px] xl:text-[12px] uppercase tracking-[0.14em] xl:tracking-[0.18em] font-medium transition-colors whitespace-nowrap ${
          isDark ? 'text-gray-300' : 'text-gray-700'
        }`}>
          <a href="#concept" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#9E8057]'}`}><span suppressHydrationWarning>{t('nav.about', 'Tổng Quan')}</span></a>
          <a href="#floorplans" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#9E8057]'}`}><span suppressHydrationWarning>{t('nav.apartments', 'Mặt Bằng Căn Hộ')}</span></a>
          <a href="#amenities" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#9E8057]'}`}><span suppressHydrationWarning>{t('nav.amenities', 'Tiện Ích 5 Sao')}</span></a>
          <a href="#smart-tech" suppressHydrationWarning className={`whitespace-nowrap transition-colors ${isDark ? 'hover:text-[#C5A880]' : 'hover:text-[#9E8057]'}`}><span suppressHydrationWarning>{t('nav.services', 'Lõi Công Nghệ AI')}</span></a>
        </nav>

        {/* Action Controls & Authentication */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          <LanguageSwitcher variant="inline" />
          {/* CÔNG TẮC BẬT SÁNG / TỐI (TOGGLE SWITCH - KHÔNG BORDER-RADIUS) */}
          <button
            onClick={toggleTheme}
            type="button"
            role="switch"
            aria-checked={!isDark}
            aria-label={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            className={`relative inline-flex items-center h-8 w-[62px] border cursor-pointer select-none transition-colors duration-200 rounded-none shrink-0 ${
              isDark
                ? 'bg-[#121820] border-[#C5A880]/60'
                : 'bg-slate-200 border-gray-400'
            }`}
            title={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
          >
            {/* 2 Icon cố định bên trong track */}
            <span className="w-full flex items-center justify-between px-2 pointer-events-none">
              <Sun className={`w-3.5 h-3.5 ${isDark ? 'text-gray-500' : 'text-amber-500'}`} />
              <Moon className={`w-3.5 h-3.5 ${isDark ? 'text-[#C5A880]' : 'text-slate-400'}`} />
            </span>

            {/* Khối trượt sắc nét (Thumb) - KHÔNG BORDER-RADIUS */}
            <span
              className={`absolute top-[2px] bottom-[2px] w-[28px] flex items-center justify-center transition-all duration-300 ease-in-out rounded-none shadow-sm ${
                isDark
                  ? 'left-[32px] bg-[#C5A880] text-[#0D1117]'
                  : 'left-[2px] bg-white text-amber-600 border border-gray-300'
              }`}
            >
              {isDark ? (
                <Moon className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Sun className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              )}
            </span>
          </button>

          {isAuthenticated && currentUser ? (
            <div className={`flex items-center gap-3 p-1.5 pl-3 border rounded-none shrink-0 whitespace-nowrap ${
              isDark ? 'bg-[#121820] border-[#C5A880]/60' : 'bg-slate-50 border-gray-300'
            }`}>
              <div className="text-left shrink-0">
                <div className={`text-xs font-semibold truncate max-w-[130px] ${isDark ? 'text-white' : 'text-gray-900'}`}>
                  {currentUser.full_name}
                </div>
                <div className="text-[10px] text-[#C5A880] font-mono uppercase font-bold whitespace-nowrap">
                  {currentUser.role === 'ADMIN' ? t('Ban Quản Lý Skyline', 'Skyline Management') : `${t('Căn', 'Unit')} ${currentUser.apartment_code || t('Chưa gán', 'Unassigned')} (${t(currentUser.role)})`}
                </div>
              </div>

              <Link
                href={currentUser.role === 'ADMIN' ? '/portal?tab=admin-dashboard' : currentUser.role === 'TECHNICIAN' ? '/portal?tab=admin-kanban' : '/portal?tab=resident-home'}
                className="px-3 py-1.5 bg-[#C5A880] hover:bg-white text-[#0D1117] text-[11px] uppercase tracking-wider font-bold transition-colors flex items-center gap-1.5 rounded-none whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                {t('nav.dashboard', 'Vào Bảng Điều Khiển')}
              </Link>

              <button aria-label={t('nav.logout', 'Đăng xuất')}
                onClick={logout}
                className="p-1.5 text-gray-400 hover:text-red-400 transition-colors rounded-none shrink-0"
                title={t('nav.logout', 'Đăng xuất')}
              >
                <LogOut className="w-4 h-4 shrink-0" />
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenLogin}
              className="px-5 py-2 bg-[#C5A880] hover:bg-[#D4AF37] text-[#0D1117] text-[11px] uppercase tracking-[0.18em] transition-all flex items-center gap-2 font-bold shadow-md rounded-none cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              {t('nav.login', 'Đăng Nhập')}
            </button>
          )}
        </div>

        {/* Mobile controls: Theme toggle switch + menu trigger */}
        <div className="flex items-center gap-2 lg:hidden">
          {/* Mobile Theme Toggle Switch (Không border-radius) */}
          <button
            onClick={toggleTheme}
            type="button"
            role="switch"
            aria-checked={!isDark}
            aria-label={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
            className={`relative inline-flex items-center h-7 w-[52px] border cursor-pointer select-none transition-colors duration-200 rounded-none shrink-0 ${
              isDark
                ? 'bg-[#121820] border-[#C5A880]/60'
                : 'bg-slate-200 border-gray-400'
            }`}
            title={isDark ? t('nav.theme_light', 'Bật Chế độ Sáng') : t('nav.theme_dark', 'Bật Chế độ Tối')}
          >
            <span className="w-full flex items-center justify-between px-1.5 pointer-events-none">
              <Sun className={`w-3 h-3 ${isDark ? 'text-gray-500' : 'text-amber-500'}`} />
              <Moon className={`w-3 h-3 ${isDark ? 'text-[#C5A880]' : 'text-slate-400'}`} />
            </span>
            <span
              className={`absolute top-[2px] bottom-[2px] w-[24px] flex items-center justify-center transition-all duration-300 ease-in-out rounded-none ${
                isDark
                  ? 'left-[26px] bg-[#C5A880] text-[#0D1117]'
                  : 'left-[2px] bg-white text-amber-600 border border-gray-300'
              }`}
            >
              {isDark ? (
                <Moon className="w-2.5 h-2.5 fill-current" />
              ) : (
                <Sun className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
              )}
            </span>
          </button>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className={`p-2 transition-colors rounded-none ${isDark ? 'text-gray-300 hover:text-[#C5A880]' : 'text-gray-700 hover:text-[#9E8057]'}`}
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : (
              <div className="space-y-1.5 w-6">
                <div className="w-6 h-0.5 bg-[#C5A880]"></div>
                <div className={`w-4 h-0.5 ${isDark ? 'bg-gray-300' : 'bg-gray-600'}`}></div>
                <div className={`w-6 h-0.5 ${isDark ? 'bg-gray-300' : 'bg-gray-600'}`}></div>
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className={`lg:hidden border-b px-6 py-6 space-y-4 transition-colors ${
          isDark ? 'bg-[#0D1117] border-[#222B35]' : 'bg-white border-gray-200 shadow-xl'
        }`}>
          <nav suppressHydrationWarning className={`flex flex-col space-y-3 text-[13px] uppercase tracking-[0.15em] font-medium ${
            isDark ? 'text-gray-300' : 'text-gray-700'
          }`}>
            <a href="#concept" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.about', 'Tổng Quan')}</span></a>
            <a href="#floorplans" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.apartments', 'Mặt Bằng Căn Hộ')}</span></a>
            <a href="#amenities" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.amenities', 'Tiện Ích 5 Sao')}</span></a>
            <a href="#smart-tech" suppressHydrationWarning onClick={() => setMobileMenuOpen(false)} className="py-1"><span suppressHydrationWarning>{t('nav.services', 'Lõi Công Nghệ AI')}</span></a>
          </nav>

          <div className={`pt-4 border-t ${isDark ? 'border-[#222B35]' : 'border-gray-200'}`}>
            {isAuthenticated && currentUser ? (
              <Link
                href={currentUser.role === 'ADMIN' ? '/portal?tab=admin-dashboard' : currentUser.role === 'TECHNICIAN' ? '/portal?tab=admin-kanban' : '/portal?tab=resident-home'}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full py-2.5 bg-[#C5A880] text-[#0D1117] text-xs uppercase tracking-wider font-bold text-center block rounded-none"
              >
                {t('nav.dashboard', 'Vào Bảng Điều Khiển')} ({currentUser.role === 'ADMIN' ? t('Ban Quản Lý Skyline', 'Skyline Management') : currentUser.role === 'TECHNICIAN' ? t('role.technician', 'Kỹ Thuật') : t('role.resident', 'Cư Dân')})
              </Link>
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
