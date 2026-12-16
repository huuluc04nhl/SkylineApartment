'use client';

import React, { useState } from 'react';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  KeyRound, 
  Lock, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  Sparkles, 
  Copy, 
  Check, 
  Wand2, 
  SlidersHorizontal, 
  RefreshCw, 
  User as UserIcon, 
  Building,
  CheckCheck
} from 'lucide-react';
import { User } from '@/lib/dataStore';
import { getUserApiAvatar } from '@/lib/avatarHelper';
import { skylineUpdatePassword } from '@/lib/skylineApiClient';
import { useLanguage } from '@/lib/languageContext';

interface AccountPasswordSectionProps {
  currentUser: User;
  onSuccess?: () => void;
  isModal?: boolean;
}

export default function AccountPasswordSection({
  currentUser,
  onSuccess,
  isModal = false,
}: AccountPasswordSectionProps) {
  const { t, isEn } = useLanguage();
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const isAdmin = currentUser.role === 'ADMIN';
  const isOwner = currentUser.role === 'OWNER';

  // Form Inputs
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Visibility Toggles
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Status & Feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Password Generator State
  const [genLength, setGenLength] = useState<number>(14);
  const [genUppercase, setGenUppercase] = useState<boolean>(true);
  const [genLowercase, setGenLowercase] = useState<boolean>(true);
  const [genNumbers, setGenNumbers] = useState<boolean>(true);
  const [genSymbols, setGenSymbols] = useState<boolean>(true);
  const [showGenOptions, setShowGenOptions] = useState<boolean>(false);
  const [lastGeneratedPassword, setLastGeneratedPassword] = useState<string>('');
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  // Generate Cryptographically Strong Password
  const generateSecurePassword = (
    length = genLength,
    options = {
      uppercase: genUppercase,
      lowercase: genLowercase,
      numbers: genNumbers,
      symbols: genSymbols,
    }
  ) => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghjkmnpqrstuvwxyz';
    const nums = '23456789';
    const syms = '!@#$%^&*()-_=+[]{}|;:,.<>?';

    const secureRandInt = (max: number) => {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] % max;
    };

    let pool = '';
    const guaranteed: string[] = [];

    if (options.uppercase) {
      pool += upper;
      guaranteed.push(upper[secureRandInt(upper.length)]);
    }
    if (options.lowercase) {
      pool += lower;
      guaranteed.push(lower[secureRandInt(lower.length)]);
    }
    if (options.numbers) {
      pool += nums;
      guaranteed.push(nums[secureRandInt(nums.length)]);
    }
    if (options.symbols) {
      pool += syms;
      guaranteed.push(syms[secureRandInt(syms.length)]);
    }

    if (!pool) {
      pool = lower + nums;
      guaranteed.push(nums[0]);
    }

    const remaining = Math.max(0, length - guaranteed.length);
    const chars = [...guaranteed];
    for (let i = 0; i < remaining; i++) {
      chars.push(pool[secureRandInt(pool.length)]);
    }

    // Shuffle using Fisher-Yates
    for (let i = chars.length - 1; i > 0; i--) {
      const j = secureRandInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    return chars.join('');
  };

  // Trigger Generator & Auto-Fill
  const handleGenerate = (customLength?: number) => {
    const pwd = generateSecurePassword(customLength || genLength);
    setLastGeneratedPassword(pwd);
    setNewPassword(pwd);
    setConfirmPassword(pwd);
    setShowNewPassword(true);
    setShowConfirmPassword(true);
    setErrorMessage(null);
  };

  // Copy to Clipboard
  const handleCopy = async (text: string) => {
    if (!text) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedNotice(true);
        setTimeout(() => setCopiedNotice(false), 3000);
      }
    } catch (e) {
      console.warn('Copy failed:', e);
    }
  };

  // Password Strength Meter
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: t('Chưa nhập', 'Empty'), color: 'bg-gray-600 text-gray-400' };
    let score = 0;
    if (pass.length >= 6) score += 1;
    if (pass.length >= 8) score += 1;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 2) return { score: 25, label: t('Yếu', 'Weak'), color: 'bg-rose-500 text-rose-400' };
    if (score <= 3) return { score: 50, label: t('Trung bình', 'Medium'), color: 'bg-amber-500 text-amber-400' };
    if (score <= 4) return { score: 75, label: t('Khá mạnh', 'Strong'), color: 'bg-blue-500 text-blue-400' };
    return { score: 100, label: t('Rất an toàn', 'Very Strong'), color: 'bg-emerald-500 text-emerald-400' };
  };

  const passwordStrength = getPasswordStrength(newPassword);

  // Handle Form Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    if (!oldPassword.trim()) {
      setErrorMessage(t('Vui lòng nhập mật khẩu hiện tại để xác thực chủ tài khoản.', 'Please enter your current password to verify.'));
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setErrorMessage('Mật khẩu mới phải có độ dài tối thiểu 6 ký tự (khuyến nghị từ 8 ký tự trở lên).');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Mật khẩu xác nhận không khớp với mật khẩu mới đã nhập.');
      return;
    }

    if (oldPassword === newPassword) {
      setErrorMessage(t('Mật khẩu mới không được trùng với mật khẩu hiện tại.', 'New password must differ from current password.'));
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await skylineUpdatePassword(oldPassword, newPassword, {
        confirmPass: confirmPassword,
        targetUserId: currentUser.id,
        targetUsername: currentUser.username || currentUser.phone || currentUser.email,
      });

      setSuccessMessage(
        res.message || t('Đổi mật khẩu tài khoản thành công! Mật khẩu mới có hiệu lực ngay lập tức trên toàn hệ thống.', 'Password updated successfully! Your new password is active immediately.')
      );
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setLastGeneratedPassword('');

      if (onSuccess) {
        onSuccess();
      }
    } catch (err: any) {
      setErrorMessage(err?.message || t('Không thể cập nhật mật khẩu. Vui lòng kiểm tra lại mật khẩu hiện tại.', 'Unable to update password. Please verify your current password.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`space-y-6 animate-fadeIn ${isModal ? '' : 'w-full'}`}>
      {/* Top Banner: Sovereign Account Identification */}
      <div className="p-4 sm:p-6 bg-[#121820] border border-[#222B35] flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xl rounded-none">
        <div className="flex items-center gap-3 sm:gap-4">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-none overflow-hidden border-2 border-[#C5A880] flex-shrink-0 bg-[#0E131A] shadow-md">
            <img loading="lazy" decoding="async"
              src={getUserApiAvatar(currentUser)}
              alt={currentUser.full_name || currentUser.username}
              onError={(e) => {
                e.currentTarget.src = 'https://ui-avatars.com/api/?name=User&background=1C2533&color=C5A880&bold=true';
              }}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-[#C5A880] font-mono uppercase tracking-wider font-bold truncate">
                {isEn 
                  ? <>AUTONOMOUS ACCOUNT • <span className="hidden sm:inline">PERSONAL PASSWORD MANAGEMENT</span></>
                  : <>{isEn ? 'Self-service Account • ' : 'Tài Khoản Tự Chủ • '}<span className="hidden sm:inline">{isEn ? 'Personal Password Management' : 'Quyền Đổi Mật Khẩu Cá Nhân'}</span></>}
              </span>
            </div>
            <h2 className="font-serif text-base sm:text-xl font-bold text-white tracking-wide truncate">
              {currentUser.full_name || currentUser.username || (isEn ? 'Skyline User' : 'Người Dùng Skyline')}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
              <span className="font-mono text-gray-300 truncate max-w-[160px] sm:max-w-none">
                {currentUser.email || currentUser.phone || currentUser.username}
              </span>
              <span>•</span>
              <span className="text-[#C5A880] font-medium truncate">
                {isAdmin 
                  ? 'Ban Quản Lý Skyline' 
                  : isOwner 
                  ? (isEn ? `Apartment Owner (Unit ${aptCode || 'Unassigned'})` : `Chủ Hộ (Căn ${aptCode || 'Chưa gán'})`) 
                  : (isEn ? `Resident (Unit ${aptCode || 'Unassigned'})` : `Cư Dân (Căn ${aptCode || 'Chưa gán'})`)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="px-3 py-1.5 bg-[#161D26] border border-emerald-500/50 text-emerald-300 text-xs font-semibold rounded-none flex items-center gap-2 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-400" /> {isEn ? 'AES 256-bit Encryption' : 'Mã Hóa Chuẩn AES 256-bit'}
          </span>
        </div>
      </div>

      {/* Feedback Banners */}
      {successMessage && (
        <div className="p-4 bg-emerald-950/90 border border-emerald-500 text-emerald-200 text-xs flex items-center justify-between gap-3 animate-fadeIn shadow-xl rounded-none">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
            <span className="font-semibold">{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="text-emerald-400 hover:text-white text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-4 bg-rose-950/90 border border-rose-500 text-rose-200 text-xs flex items-center justify-between gap-3 animate-fadeIn shadow-xl rounded-none">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0" />
            <span className="font-semibold">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-rose-400 hover:text-white text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Form & Policy Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Input Form */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 p-4 sm:p-8 bg-[#121820] border border-[#222B35] space-y-5 sm:space-y-6 shadow-2xl rounded-none">
          {/* Section Subheading */}
          <div className="border-b border-[#222B35] pb-3">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#C5A880]" /> {t('Biểu Mẫu Thay Đổi Mật Khẩu', 'Change Password Form')}
            </h3>
            <p className="text-xs text-gray-400 mt-1 line-clamp-2 sm:line-clamp-none">
              {t('Bạn có thể tự đặt mật khẩu mới hoặc sử dụng tính năng tạo mật khẩu ngẫu nhiên an toàn ngay bên dưới.', 'Enter a new password or use the secure password generator below.')}
            </p>
          </div>

          {/* 1. Old Password */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-gray-400" /> {isEn ? 'Current Password' : 'Mật Khẩu Hiện Tại'} <span className="text-rose-400">*</span>
              </span>
            </label>
            <div className="relative">
              <input
                type={showOldPassword ? 'text' : 'password'}
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder={isEn ? "Enter your current password..." : "Nhập mật khẩu hiện tại của bạn..."}
                required
                className="w-full bg-[#161B22] border border-[#2D3748] p-3 pr-10 text-white text-xs focus:outline-none focus:border-[#C5A880] transition-colors rounded-none font-mono"
              />
              <button
                type="button"
                onClick={() => setShowOldPassword(!showOldPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                tabIndex={-1}
              >
                {showOldPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="text-[11px] text-gray-500 hidden sm:block">
              {isEn ? 'Authenticate account ownership before proceeding with a new password change.' : 'Xác thực quyền sở hữu tài khoản trước khi thực hiện đổi mật khẩu mới.'}
            </div>
          </div>

          {/* 2. New Password with Integrated Secure Generator */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#C5A880]" /> {isEn ? 'New Password' : 'Mật Khẩu Mới'} <span className="text-rose-400">*</span>
              </label>

              {/* Generator Actions Integrated in Field Header */}
              <div className="flex items-center gap-2">
                {newPassword && (
                  <span className={`text-[10px] font-mono font-bold ${passwordStrength.color.split(' ')[1]}`}>
                    • {passwordStrength.label}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleGenerate()}
                  className="h-8 sm:h-7 px-2.5 bg-[#1C2533] hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0D1117] border border-[#C5A880]/60 hover:border-[#C5A880] text-[11px] font-bold uppercase tracking-wider rounded-none flex items-center gap-1.5 transition-all shadow active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5" /> <span>{isEn ? <>Auto-Generate <span className="hidden sm:inline">Password</span></> : <>Tạo Mật Khẩu <span className="hidden sm:inline">Tự Động</span></>}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowGenOptions(!showGenOptions)}
                  title={isEn ? "Customize password length and character sets" : "Tùy chỉnh độ dài và các bộ ký tự sinh ngẫu nhiên"}
                  className={`h-8 sm:h-7 px-2 border text-[11px] font-semibold rounded-none flex items-center gap-1 transition-colors ${
                    showGenOptions
                      ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880]'
                      : 'bg-[#161B22] text-gray-400 hover:text-white border-[#2D3748]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isEn ? 'Options' : 'Tùy Chọn'}</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={isEn ? "Enter new password or click [Auto-Generate Password]..." : "Nhập mật khẩu mới hoặc bấm [Tạo Mật Khẩu Tự Động]..."}
                required
                minLength={6}
                className="w-full bg-[#161B22] border border-[#2D3748] p-3 pr-10 text-white text-xs focus:outline-none focus:border-[#C5A880] transition-colors rounded-none font-mono"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                tabIndex={-1}
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Password Strength Indicator Bar */}
            {newPassword && (
              <div className="space-y-1">
                <div className="w-full h-1.5 bg-[#161B22] border border-[#222B35] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${passwordStrength.color.split(' ')[0]}`}
                    style={{ width: `${passwordStrength.score}%` }}
                  ></div>
                </div>
              </div>
            )}

            {/* Integrated Showcase for Last Generated Password */}
            {lastGeneratedPassword && (
              <div className="p-3 bg-[#0E151D] border border-[#C5A880]/70 flex items-center justify-between gap-3 rounded-none animate-fadeIn shadow-inner">
                <div className="min-w-0">
                  <div className="text-[10px] text-gray-400 font-mono flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    <span className="truncate">{isEn ? 'Secure password generated & auto-filled into both fields:' : 'Đã sinh chuỗi an toàn 100% & tự động điền vào cả 2 ô:'}</span>
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-bold text-[#C5A880] tracking-wider truncate select-all mt-0.5">
                    {lastGeneratedPassword}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(lastGeneratedPassword)}
                    className="h-7 px-2.5 bg-[#161B22] hover:bg-[#202936] text-white border border-[#2D3748] hover:border-[#C5A880] text-[11px] font-medium rounded-none flex items-center gap-1 transition-colors"
                  >
                    {copiedNotice ? (
                      <>
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">{isEn ? 'Copied' : 'Đã chép'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#C5A880]" />
                        <span>{isEn ? 'Copy' : 'Sao chép'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGenerate()}
                    title={isEn ? 'Generate another random string' : 'Sinh lại chuỗi ngẫu nhiên khác'}
                    className="h-7 w-7 bg-[#161B22] hover:bg-[#202936] text-gray-300 hover:text-white border border-[#2D3748] flex items-center justify-center rounded-none transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Collapsible Advanced Generator Settings Inside Form */}
            {showGenOptions && (
              <div className="p-3.5 bg-[#0E151D] border border-[#222B35] space-y-3 rounded-none animate-fadeIn text-xs shadow-inner">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <span className="text-gray-300 text-[11px] font-semibold flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3 h-3 text-[#C5A880]" /> {t('Độ Dài Mật Khẩu:', 'Password Length:')}
                      <strong className="text-[#C5A880] font-mono text-xs">{genLength} {isEn ? 'characters' : 'ký tự'}</strong>
                    </span>
                    <span className="text-[10.5px] text-gray-500 block">{isEn ? 'Recommended 12 - 16 characters for maximum security.' : 'Khuyến nghị từ 12 - 16 ký tự để bảo mật tối ưu.'}</span>
                  </div>

                  <div className="w-full sm:w-48 flex items-center gap-2">
                    <span className="text-[10px] text-gray-500 font-mono">8</span>
                    <input
                      type="range"
                      min={8}
                      max={24}
                      value={genLength}
                      onChange={(e) => {
                        const len = Number(e.target.value);
                        setGenLength(len);
                        if (lastGeneratedPassword) handleGenerate(len);
                      }}
                      className="w-full h-1 bg-[#1E2631] rounded-none cursor-pointer accent-[#C5A880]"
                    />
                    <span className="text-[10px] text-gray-500 font-mono">24</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#1C2533] text-[11px]">
                  <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={genUppercase}
                      onChange={(e) => setGenUppercase(e.target.checked)}
                      className="rounded-none accent-[#C5A880] cursor-pointer"
                    />
                    <span>{isEn ? 'Uppercase (A-Z)' : 'Hoa (A-Z)'}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={genLowercase}
                      onChange={(e) => setGenLowercase(e.target.checked)}
                      className="rounded-none accent-[#C5A880] cursor-pointer"
                    />
                    <span>{isEn ? 'Lowercase (a-z)' : 'Thường (a-z)'}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={genNumbers}
                      onChange={(e) => setGenNumbers(e.target.checked)}
                      className="rounded-none accent-[#C5A880] cursor-pointer"
                    />
                    <span>{isEn ? 'Numbers (0-9)' : 'Số (0-9)'}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={genSymbols}
                      onChange={(e) => setGenSymbols(e.target.checked)}
                      className="rounded-none accent-[#C5A880] cursor-pointer"
                    />
                    <span>{isEn ? 'Symbols (!@#$)' : 'Ký tự (!@#$)'}</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 3. Confirm New Password */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-gray-400" /> {isEn ? 'Confirm New Password' : 'Nhập Lại Mật Khẩu Mới'} <span className="text-rose-400">*</span>
              </span>
              {confirmPassword && (
                <span className={`text-[10px] font-mono font-bold ${newPassword === confirmPassword ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {newPassword === confirmPassword ? t('✓ Khớp mật khẩu', '✓ Passwords match') : t('✕ Chưa khớp', '✕ Do not match')}
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={isEn ? 'Confirm new password...' : 'Xác nhận lại mật khẩu mới...'}
                required
                minLength={6}
                className={`w-full bg-[#161B22] border p-3 pr-10 text-white text-xs focus:outline-none transition-colors rounded-none font-mono ${
                  confirmPassword && newPassword !== confirmPassword
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-[#2D3748] focus:border-[#C5A880]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                tabIndex={-1}
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-[#222B35]">
            <button
              type="button"
              onClick={() => {
                setOldPassword('');
                setNewPassword('');
                setConfirmPassword('');
                setLastGeneratedPassword('');
                setErrorMessage(null);
                setSuccessMessage(null);
              }}
              className="w-full sm:w-auto px-5 py-3 sm:py-2.5 bg-[#161B22] hover:bg-[#1E2631] text-gray-300 hover:text-white text-xs font-semibold rounded-none border border-[#2D3748] transition-colors text-center"
            >
              Xóa Nhập Lại
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-3.5 sm:py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-xl rounded-none active:scale-[0.99] disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Đang Cập Nhật Mật Khẩu...
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" /> Lưu Mật Khẩu Mới
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Security Guidelines & Sync Status */}
        <div className="lg:col-span-5 space-y-4 sm:space-y-6">
          {/* Policy Checklist Card */}
          <div className="p-4 sm:p-6 bg-[#121820] border border-[#222B35] space-y-3 sm:space-y-4 shadow-xl rounded-none">
            <div className="flex items-center gap-2 text-white font-bold text-xs uppercase tracking-wider border-b border-[#222B35] pb-3">
              <ShieldCheck className="w-4 h-4 text-[#C5A880]" /> Tiêu Chuẩn Bảo Mật Khuyến Nghị
            </div>
            <div className="space-y-2.5 sm:space-y-3 text-xs">
              <div className={`flex items-center gap-2.5 ${newPassword.length >= 8 ? 'text-emerald-400' : 'text-gray-400'}`}>
                <Check className={`w-3.5 h-3.5 ${newPassword.length >= 8 ? 'text-emerald-400' : 'text-gray-500'}`} />
                <span>{isEn ? 'Length of 8+ characters (minimum 6 characters)' : 'Độ dài từ 8 ký tự trở lên (tối thiểu 6 ký tự)'}</span>
              </div>
              <div className={`flex items-center gap-2.5 ${/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) ? 'text-emerald-400' : 'text-gray-400'}`}>
                <Check className={`w-3.5 h-3.5 ${/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword) ? 'text-emerald-400' : 'text-gray-500'}`} />
                <span>{isEn ? 'Combination of uppercase (A-Z) and lowercase (a-z)' : 'Kết hợp chữ in hoa (A-Z) và chữ thường (a-z)'}</span>
              </div>
              <div className={`flex items-center gap-2.5 ${/\d/.test(newPassword) ? 'text-emerald-400' : 'text-gray-400'}`}>
                <Check className={`w-3.5 h-3.5 ${/\d/.test(newPassword) ? 'text-emerald-400' : 'text-gray-500'}`} />
                <span>{isEn ? 'At least one number (0-9)' : 'Chứa ít nhất một chữ số (0-9)'}</span>
              </div>
              <div className={`flex items-center gap-2.5 ${/[^A-Za-z0-9]/.test(newPassword) ? 'text-emerald-400' : 'text-gray-400'}`}>
                <Check className={`w-3.5 h-3.5 ${/[^A-Za-z0-9]/.test(newPassword) ? 'text-emerald-400' : 'text-gray-500'}`} />
                <span>{isEn ? 'Special characters (!@#$%^&*)' : 'Ký tự đặc biệt (!@#$%^&*)'}</span>
              </div>
            </div>
          </div>

          {/* Sync Notice (Desktop only to prevent mobile clutter) */}
          <div className="hidden sm:block p-5 bg-[#161D26] border border-[#222B35] space-y-3 text-xs rounded-none">
            <div className="flex items-center gap-2 text-[#C5A880] font-semibold text-[11px] uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" /> Tự Động Đồng Bộ Hệ Thống
            </div>
            <p className="text-gray-300 leading-relaxed text-[11.5px]">
              Sau khi cập nhật thành công, mật khẩu mới của bạn sẽ có hiệu lực đồng bộ trên toàn bộ nền tảng:
            </p>
            <ul className="space-y-1.5 text-gray-400 text-[11px] pl-4 list-disc">
              <li>{isEn ? 'Skyline Resident Web Portal' : 'Cổng dịch vụ số Skyline Web Portal'}</li>
              <li>{isEn ? 'Skyline Smart Resident Mobile App' : 'Ứng dụng cư dân Skyline Smart Resident Mobile App'}</li>
              <li>{isEn ? 'Smart lock system & FaceID identity verification' : 'Hệ thống khóa thông minh & xác thực danh tính FaceID'}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
