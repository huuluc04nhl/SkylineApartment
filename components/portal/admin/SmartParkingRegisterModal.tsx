'use client';

import React from 'react';
import { Car, Bike, Check, X } from 'lucide-react';
import type { SmartParkingContext } from './useSmartParking';
import { cleanLicensePlate, getLicensePlateValidationError } from '@/lib/validationUtils';

export default function SmartParkingRegisterModal({ ctx }: { ctx: SmartParkingContext }) {
  const {
    t,
    isEn,
    apartments,
    setIsRegisterModalOpen,
    regAptCode,
    regType,
    setRegType,
    regPlate,
    setRegPlate,
    regBrand,
    setRegBrand,
    regCustomSlot,
    setRegCustomSlot,
    setRegActionType,
    regFormError,
    regSuccessMsg,
    activeApartmentUnit,
    hasResident,
    computeOptimalSlot,
    handleApartmentSelect,
    handleRegisterVehicle,
  } = ctx;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0E14]/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0E131B] border border-[#C5A880] p-6 space-y-4 text-gray-200 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
          <h3 className="font-serif text-lg font-bold text-white">
            {t('Đăng Ký Thẻ Gửi Xe Cư Dân', 'Register Resident Vehicle')}
          </h3>
          <button
            type="button"
            onClick={() => setIsRegisterModalOpen(false)}
            className="text-gray-400 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {regFormError && (
          <div className="p-2.5 bg-rose-950/60 border border-rose-500/60 text-rose-200 text-xs">
            {regFormError}
          </div>
        )}

        {regSuccessMsg && (
          <div className="p-2.5 bg-emerald-950/60 border border-emerald-500/60 text-emerald-200 text-xs">
            {regSuccessMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            setRegActionType('DIRECT_ISSUE');
            handleRegisterVehicle(e);
          }}
          className="space-y-3.5 text-xs"
        >
          {/* 1. Chọn căn hộ */}
          <div>
            <label className="block text-gray-300 font-medium mb-1">
              {t('Căn Hộ Cư Dân:', 'Apartment Unit:')} <span className="text-rose-400">*</span>
            </label>
            <select
              value={regAptCode}
              onChange={(e) => handleApartmentSelect(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-white outline-none font-mono font-bold"
              required
            >
              {apartments.map((apt) => (
                <option key={apt.code} value={apt.code}>
                  {t('Căn', 'Unit')} {apt.code} — {t('Tầng', 'Fl')} {apt.floor}{' '}
                  {apt.owner?.name ? `(${apt.owner.name})` : apt.status === 'OCCUPIED' ? '' : `(${t('Trống', 'Vacant')})`}
                </option>
              ))}
            </select>
            {!hasResident && (
              <div className="mt-1 text-[11px] text-amber-400">
                {t('Căn hộ hiện đang trống, chưa có cư dân nhận bàn giao.', 'Apartment is vacant with no resident.')}
              </div>
            )}
          </div>

          {/* 2. Loại xe */}
          <div>
            <label className="block text-gray-300 font-medium mb-1">{t('Loại Phương Tiện:', 'Vehicle Type:')}</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRegType('CAR');
                  const wing = activeApartmentUnit?.wing || 'SOUTH';
                  setRegCustomSlot(computeOptimalSlot('CAR', 'FIXED_B2', wing));
                }}
                className={`py-2 px-3 border text-left flex items-center gap-2 cursor-pointer ${
                  regType === 'CAR'
                    ? 'border-[#C5A880] bg-[#C5A880]/15 text-white'
                    : 'border-[#2D3748] bg-[#161B22] text-gray-400'
                }`}
              >
                <Car className="w-4 h-4 text-[#C5A880]" />
                <div>
                  <div className="font-bold">{t('Ô Tô (Hầm B2)', 'Car (B2)')}</div>
                  <div className="text-[10px] text-gray-400 font-mono">1.200.000 đ/{t('tháng', 'mo')}</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRegType('MOTORBIKE');
                  const wing = activeApartmentUnit?.wing || 'SOUTH';
                  setRegCustomSlot(computeOptimalSlot('MOTORBIKE', 'FIXED_B2', wing));
                }}
                className={`py-2 px-3 border text-left flex items-center gap-2 cursor-pointer ${
                  regType === 'MOTORBIKE'
                    ? 'border-cyan-400 bg-cyan-950/30 text-white'
                    : 'border-[#2D3748] bg-[#161B22] text-gray-400'
                }`}
              >
                <Bike className="w-4 h-4 text-cyan-400" />
                <div>
                  <div className="font-bold">{t('Xe Máy (Hầm B1)', 'Motorbike (B1)')}</div>
                  <div className="text-[10px] text-gray-400 font-mono">120.000 đ/{t('tháng', 'mo')}</div>
                </div>
              </button>
            </div>
          </div>

          {/* 3. Biển số & Hãng xe */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-300 font-medium mb-1">
                {t('Biển Số Xe:', 'License Plate:')} <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={15}
                placeholder="51K-889.99"
                value={regPlate}
                onChange={(e) => setRegPlate(cleanLicensePlate(e.target.value))}
                className={`w-full px-3 py-2 bg-[#161B22] border focus:border-[#C5A880] text-[#C5A880] font-mono font-bold outline-none rounded-none ${
                  regPlate.trim() && getLicensePlateValidationError(regPlate, isEn)
                    ? 'border-rose-500/80'
                    : 'border-[#2D3748]'
                }`}
              />
              {regPlate.trim() && getLicensePlateValidationError(regPlate, isEn) && (
                <div className="mt-1 text-[10px] text-rose-400 leading-snug">
                  {getLicensePlateValidationError(regPlate, isEn)}
                </div>
              )}
            </div>

            <div>
              <label className="block text-gray-300 font-medium mb-1">{t('Hãng / Dòng Xe:', 'Brand / Model:')}</label>
              <input
                type="text"
                placeholder="Honda, Mazda..."
                value={regBrand}
                onChange={(e) => setRegBrand(e.target.value)}
                className="w-full px-3 py-2 bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-white outline-none"
              />
            </div>
          </div>

          {/* 4. Mã ô đỗ */}
          <div>
            <label className="block text-gray-300 font-medium mb-1">{t('Mã Vị Trí Ô Đỗ:', 'Parking Bay Code:')}</label>
            <input
              type="text"
              value={regCustomSlot}
              onChange={(e) => setRegCustomSlot(e.target.value.toUpperCase())}
              placeholder={regType === 'CAR' ? 'B2-A06' : 'B1-M08'}
              className="w-full px-3 py-2 bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-[#C5A880] font-mono font-bold outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#222B35]">
            <button
              type="button"
              onClick={() => setIsRegisterModalOpen(false)}
              className="px-4 py-2 bg-[#161B22] text-gray-300 border border-[#2D3748] cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <button
              type="submit"
              disabled={!hasResident || Boolean(regPlate.trim() && getLicensePlateValidationError(regPlate, isEn))}
              className="px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed rounded-none"
            >
              <Check className="w-4 h-4" />
              <span>{t('Lưu & Cấp Thẻ Xe', 'Save & Issue Card')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
