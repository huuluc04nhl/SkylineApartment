'use client';

import React from 'react';
import {
  Car,
  Bike,
  Plus,
  LayoutGrid,
  CreditCard,
  Video,
} from 'lucide-react';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';
import { ResourceSkeleton, ResourceError } from '@/components/ui/ResourceState';
import { useSmartParking } from './useSmartParking';
import SmartParkingMatrixTabView from './SmartParkingMatrixTabView';
import SmartParkingRegistryTabView from './SmartParkingRegistryTabView';
import SmartParkingCameraTabView from './SmartParkingCameraTabView';
import SmartParkingRegisterModal from './SmartParkingRegisterModal';

export default function SmartParking() {
  const ctx = useSmartParking();
  const {
    t,
    isEn,
    apartments,
    isLoadingParking,
    parkingError,
    activeMainTab,
    setActiveMainTab,
    selectedFloorMap,
    setSelectedFloorMap,
    revokeVehicleTarget,
    setRevokeVehicleTarget,
    isRegisterModalOpen,
    setIsRegisterModalOpen,
    regAptCode,
    setRegCustomSlot,
    setRegActionType,
    loadParkingData,
    registeredVehicles,
    TOTAL_B2_CAR_SLOTS,
    MAX_MOTO_SLOTS,
    registeredCars,
    registeredMotos,
    totalMonthlyRevenue,
    handleApartmentSelect,
    confirmRevokeVehicle,
    filteredVehicles,
  } = ctx;

  const effectiveTab = activeMainTab === 'WAITLIST' ? 'REGISTRY' : activeMainTab;

  return (
    <div className="space-y-5 animate-fadeIn select-none">
      {/* 1. Header gọn gàng */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.22em] text-[#C5A880] font-semibold">
            {t('HẦM ĐỖ XE B1 & B2 • CHUNG CƯ THE TROPICAL', 'BASEMENT B1 & B2 • THE TROPICAL')}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-0.5">
            {t('Quản Lý Bãi Xe Thông Minh', 'Smart Parking Management')}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            setRegCustomSlot('');
            const defaultUnit =
              apartments.find((a) => a.code === regAptCode) ||
              apartments.find((a) => a.status === 'OCCUPIED') ||
              apartments[0];
            if (defaultUnit) handleApartmentSelect(defaultUnit.code);
            setRegActionType('DIRECT_ISSUE');
            setIsRegisterModalOpen(true);
          }}
          className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{t('Đăng Ký Thẻ Xe Mới', 'Register Vehicle')}</span>
        </button>
      </div>

      {isLoadingParking && registeredVehicles.length === 0 && (
        <ResourceSkeleton label={t('Đang tải dữ liệu bãi đỗ xe...', 'Loading parking data...')} />
      )}
      {!isLoadingParking && parkingError && <ResourceError message={parkingError} onRetry={loadParkingData} />}

      {/* 2. 3 Thẻ Số Liệu Thực Tế: Hầm B2 Ô tô • Hầm B1 Xe máy • Tổng thu */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('MATRIX');
            setSelectedFloorMap('B2_FIXED');
          }}
          className={`p-4 text-left border transition-colors cursor-pointer space-y-1.5 ${
            effectiveTab === 'MATRIX' && selectedFloorMap !== 'B1_MOTO'
              ? 'bg-[#161E29] border-[#C5A880]'
              : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Ô Tô Cư Dân (Hầm B2)', 'Cars (Basement B2)')}</span>
            <Car className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-mono text-2xl font-bold text-white">
            {registeredCars}{' '}
            <span className="text-xs font-normal text-gray-400">
              / {TOTAL_B2_CAR_SLOTS} {t('ô', 'bays')}
            </span>
          </div>
          <div className="text-[11px] font-mono text-emerald-400">
            {t('Còn trống:', 'Available:')} {Math.max(0, TOTAL_B2_CAR_SLOTS - registeredCars)} {t('chỗ', 'spots')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveMainTab('MATRIX');
            setSelectedFloorMap('B1_MOTO');
          }}
          className={`p-4 text-left border transition-colors cursor-pointer space-y-1.5 ${
            effectiveTab === 'MATRIX' && selectedFloorMap === 'B1_MOTO'
              ? 'bg-[#131E29] border-cyan-400'
              : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Xe Máy Cư Dân (Hầm B1)', 'Motorbikes (Basement B1)')}</span>
            <Bike className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-mono text-2xl font-bold text-white">
            {registeredMotos}{' '}
            <span className="text-xs font-normal text-gray-400">
              / {MAX_MOTO_SLOTS} {t('chỗ', 'spots')}
            </span>
          </div>
          <div className="text-[11px] font-mono text-cyan-300">
            {t('Còn trống:', 'Available:')} {Math.max(0, MAX_MOTO_SLOTS - registeredMotos)} {t('chỗ', 'spots')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('REGISTRY')}
          className={`p-4 text-left border transition-colors cursor-pointer space-y-1.5 ${
            effectiveTab === 'REGISTRY'
              ? 'bg-[#161E29] border-[#C5A880]'
              : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span>{t('Phí Gửi Xe Tháng Này', 'Monthly Parking Fee')}</span>
            <CreditCard className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-mono text-2xl font-bold text-white">
            {totalMonthlyRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')}{' '}
            <span className="text-xs font-normal text-gray-400">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] font-mono text-gray-400">
            {registeredVehicles.length} {t('xe đã cấp thẻ', 'active cards')}
          </div>
        </button>
      </div>

      {/* 3. Tab Cốt Lõi: Danh Sách Phương Tiện • Sơ Đồ Ô Đỗ • Quan Sát Camera */}
      <div className="border-b border-[#222B35] flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveMainTab('REGISTRY')}
          className={`px-4 py-2 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            effectiveTab === 'REGISTRY'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <Car className="w-4 h-4" />
          <span>
            {t('Danh Sách Phương Tiện', 'Vehicle Registry')} ({filteredVehicles.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('MATRIX')}
          className={`px-4 py-2 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            effectiveTab === 'MATRIX'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
          <span>{t('Sơ Đồ Ô Đỗ Hầm B1 & B2', 'B1 & B2 Slot Map')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('CAMERA')}
          className={`px-4 py-2 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            effectiveTab === 'CAMERA'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <Video className="w-4 h-4" />
          <span>{t('Quan Sát Camera (4)', 'Camera Monitor (4)')}</span>
        </button>
      </div>

      {effectiveTab === 'REGISTRY' ? (
        <SmartParkingRegistryTabView ctx={ctx} />
      ) : effectiveTab === 'CAMERA' ? (
        <SmartParkingCameraTabView ctx={ctx} />
      ) : (
        <SmartParkingMatrixTabView ctx={ctx} />
      )}

      {isRegisterModalOpen && <SmartParkingRegisterModal ctx={ctx} />}

      <ConfirmDeleteModal
        isOpen={!!revokeVehicleTarget}
        onClose={() => setRevokeVehicleTarget(null)}
        onConfirm={confirmRevokeVehicle}
        title={t('Thu Hồi Thẻ Xe Cư Dân', 'Revoke Vehicle Pass')}
        message={t(
          `Xác nhận thu hồi thẻ gửi xe của biển số ${revokeVehicleTarget?.plate || ''} (Căn ${revokeVehicleTarget?.aptCode || ''}) và trả trống vị trí đỗ?`,
          `Revoke parking pass for ${revokeVehicleTarget?.plate || ''} (Unit ${revokeVehicleTarget?.aptCode || ''})?`
        )}
        itemCode={revokeVehicleTarget?.plate}
        itemName={revokeVehicleTarget ? `Căn ${revokeVehicleTarget.aptCode}` : ''}
      />
    </div>
  );
}
