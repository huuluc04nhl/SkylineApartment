'use client';

import React from 'react';
import {
  Car,
  Bike,
  Search,
  Plus,
  Trash2,
  LayoutGrid,
  CreditCard,
  Building,
  UserCheck,
  CheckCircle2,
  X,
  Layers,
  ArrowRight,
  ShieldCheck,
  Hash,
  Clock,
  Warehouse,
  Check,
  Share2,
  Sparkles,
  Zap,
  Info
} from 'lucide-react';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';
import { ResourceSkeleton, ResourceError, ResourceEmpty } from '@/components/ui/ResourceState';
import { useSmartParking, type ParkingWaitlistEntry } from './useSmartParking';
import SmartParkingMatrixTabView from './SmartParkingMatrixTabView';
import SmartParkingRegistryTabView from './SmartParkingRegistryTabView';
import SmartParkingWaitlistTabView from './SmartParkingWaitlistTabView';
import SmartParkingRegisterModal from './SmartParkingRegisterModal';

export type { ParkingWaitlistEntry };

export default function SmartParking() {
  const ctx = useSmartParking();
  const {
    t,
    isEn,
    apartments,
    setApartments,
    parkingSlots,
    setParkingSlots,
    isLoadingParking,
    setIsLoadingParking,
    parkingError,
    setParkingError,
    activeMainTab,
    setActiveMainTab,
    searchPlate,
    setSearchPlate,
    typeFilter,
    setTypeFilter,
    selectedFloorMap,
    setSelectedFloorMap,
    selectedSlotCode,
    setSelectedSlotCode,
    revokeVehicleTarget,
    setRevokeVehicleTarget,
    waitlist,
    setWaitlist,
    isRegisterModalOpen,
    setIsRegisterModalOpen,
    regAptCode,
    setRegAptCode,
    regType,
    setRegType,
    regPlate,
    setRegPlate,
    regBrand,
    setRegBrand,
    regTargetZone,
    setRegTargetZone,
    regCustomSlot,
    setRegCustomSlot,
    regActionType,
    setRegActionType,
    regFormError,
    setRegFormError,
    regSuccessMsg,
    setRegSuccessMsg,
    selectedVehicleIdx,
    setSelectedVehicleIdx,
    parkingResource,
    loadParkingData,
    registeredVehicles,
    B2_FIXED_CAR_SLOTS,
    B2_FLOATING_CAR_SLOTS,
    TOTAL_B2_CAR_SLOTS,
    SOLARI_HUB_CAR_SLOTS,
    TOTAL_EXPANDED_CAR_CAPACITY,
    MAX_MOTO_SLOTS,
    CAR_MONTHLY_FEE,
    MOTO_MONTHLY_FEE,
    registeredCars,
    registeredMotos,
    carOccupancyPct,
    motoOccupancyPct,
    totalMonthlyRevenue,
    b2FixedSlots,
    b2FloatingSlots,
    b1Slots,
    solariHubSlots,
    currentSlotDetail,
    saveWaitlistState,
    activeApartmentUnit,
    hasResident,
    detectedResidentVehicles,
    computeOptimalSlot,
    handleApartmentSelect,
    handleRegisterVehicle,
    handleApproveWaitlistEntry,
    handleRemoveWaitlistEntry,
    handleRevokeVehicle,
    confirmRevokeVehicle,
    filteredVehicles,
  } = ctx;

  return (
    <div className="space-y-6">
      {/* 1. Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-2">
            <Building className="w-3.5 h-3.5 text-[#C5A880]" />
            {isEn ? 'PARKING OPERATIONS • THE TROPICAL (BS-07..BS-10)' : 'QUẢN LÝ HẦM ĐỖ XE B1/B2 & NHÀ XE LIÊN KHU • THE TROPICAL'}
          </div>
          <h2 className="font-serif text-xl sm:text-2xl text-white font-bold mt-1">
            {isEn ? 'Parking Map & Resident Vehicle Cards' : 'Sơ Đồ Bãi Đỗ Xe & Cấp Thẻ Xe Cư Dân'}
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setRegCustomSlot('');
              const defaultUnit = apartments.find(a => a.code === regAptCode) ||
                apartments.find(a => a.status === 'OCCUPIED') ||
                apartments[0];
              if (defaultUnit) {
                handleApartmentSelect(defaultUnit.code);
              }
              setRegActionType('DIRECT_ISSUE');
              setIsRegisterModalOpen(true);
            }}
            className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors rounded-none cursor-pointer shadow"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Issue Vehicle Card' : 'Cấp Thẻ Xe Mới'}
          </button>
        </div>
      </div>

      {/* Loading / Error states for /api/parking */}
      {isLoadingParking && registeredVehicles.length === 0 && (
        <ResourceSkeleton label={isEn ? 'Loading parking slots...' : 'Đang tải sơ đồ bãi đỗ xe...'} />
      )}
      {!isLoadingParking && parkingError && <ResourceError message={parkingError} onRetry={loadParkingData} />}

      {/* 2. Top 4 Clickable Zone KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Hầm B2 Ô Tô Nội Khu */}
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('MATRIX');
            setSelectedFloorMap('B2_FIXED');
          }}
          className={`p-4 text-left bg-[#121820] border transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
            activeMainTab === 'MATRIX' && (selectedFloorMap === 'B2_FIXED' || selectedFloorMap === 'B2_FLOATING')
              ? 'border-[#C5A880] bg-[#151D28]'
              : 'border-[#222B35] hover:border-gray-500'
          }`}
        >
          <div className="flex items-center justify-between text-xs gap-2 w-full">
            <span className="font-semibold flex items-center gap-1.5 text-gray-200">
              <Car className="w-4 h-4 text-[#C5A880] shrink-0" />
              <span>{t('Hầm B2 • Ô Tô Nội Khu', 'Basement B2 • Cars')}</span>
            </span>
            <span className="font-mono text-xs font-bold text-emerald-400 px-1.5 py-0.5 bg-[#161B22] border border-[#2D3748]">
              {carOccupancyPct}%
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 w-full">
            <div className="font-mono text-xl font-bold text-white">
              {registeredCars} <span className="text-xs text-gray-400 font-normal">/ {TOTAL_B2_CAR_SLOTS} {t('ô', 'bays')}</span>
            </div>
            <span className="text-[11px] font-mono text-emerald-400">
              {t('Còn trống:', 'Free:')} <strong>{Math.max(0, TOTAL_B2_CAR_SLOTS - registeredCars)}</strong>
            </span>
          </div>

          <div className="w-full h-1.5 bg-[#0A0E14] border border-[#222B35] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                carOccupancyPct >= 90 ? 'bg-rose-500' : carOccupancyPct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(registeredCars > 0 ? 5 : 0, carOccupancyPct)}%` }}
            />
          </div>

          <div className="text-[10.5px] text-gray-400 font-mono flex justify-between items-center w-full border-t border-[#1C2533] pt-1.5">
            <span>{t('1.200.000 đ/tháng', '1,200,000 VND/mo')}</span>
            <span className="text-[#C5A880]">{t('Xem sơ đồ B2 →', 'View B2 map →')}</span>
          </div>
        </button>

        {/* KPI 2: Hầm B1 Xe Máy */}
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('MATRIX');
            setSelectedFloorMap('B1_MOTO');
          }}
          className={`p-4 text-left bg-[#121820] border transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
            activeMainTab === 'MATRIX' && selectedFloorMap === 'B1_MOTO'
              ? 'border-cyan-400 bg-[#131E29]'
              : 'border-[#222B35] hover:border-gray-500'
          }`}
        >
          <div className="flex items-center justify-between text-xs gap-2 w-full">
            <span className="font-semibold flex items-center gap-1.5 text-gray-200">
              <Bike className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{t('Hầm B1 • Xe Máy Cư Dân', 'Basement B1 • Motorbikes')}</span>
            </span>
            <span className="font-mono text-xs font-bold text-cyan-400 px-1.5 py-0.5 bg-[#161B22] border border-[#2D3748]">
              {motoOccupancyPct}%
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 w-full">
            <div className="font-mono text-xl font-bold text-white">
              {registeredMotos} <span className="text-xs text-gray-400 font-normal">/ {MAX_MOTO_SLOTS} {t('chỗ', 'spots')}</span>
            </div>
            <span className="text-[11px] font-mono text-cyan-300">
              {t('Còn trống:', 'Free:')} <strong>{Math.max(0, MAX_MOTO_SLOTS - registeredMotos)}</strong>
            </span>
          </div>

          <div className="w-full h-1.5 bg-[#0A0E14] border border-[#222B35] overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${motoOccupancyPct >= 90 ? 'bg-rose-500' : 'bg-cyan-500'}`}
              style={{ width: `${Math.max(registeredMotos > 0 ? 4 : 0, motoOccupancyPct)}%` }}
            />
          </div>

          <div className="text-[10.5px] text-gray-400 font-mono flex justify-between items-center w-full border-t border-[#1C2533] pt-1.5">
            <span>{t('120.000 đ/tháng', '120,000 VND/mo')}</span>
            <span className="text-cyan-300">{t('Xem sơ đồ B1 →', 'View B1 map →')}</span>
          </div>
        </button>

        {/* KPI 3: Nhà Xe Cao Tầng Solari Hub */}
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('MATRIX');
            setSelectedFloorMap('SOLARI_HUB');
          }}
          className={`p-4 text-left bg-[#121820] border transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
            activeMainTab === 'MATRIX' && selectedFloorMap === 'SOLARI_HUB'
              ? 'border-amber-400 bg-[#1B1914]'
              : 'border-[#222B35] hover:border-gray-500'
          }`}
        >
          <div className="flex items-center justify-between text-xs gap-2 w-full">
            <span className="font-semibold flex items-center gap-1.5 text-gray-200">
              <Warehouse className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{t('Nhà Xe Liên Khu Solari', 'Solari Multi-Storey Hub')}</span>
            </span>
            <span className="font-mono text-[10px] font-bold text-amber-300 px-1.5 py-0.5 bg-amber-950/40 border border-amber-500/40">
              {t('BÃI MỞ RỘNG', 'OVERFLOW')}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 w-full">
            <div className="font-mono text-xl font-bold text-white">
              {SOLARI_HUB_CAR_SLOTS} <span className="text-xs text-gray-400 font-normal">{t('ô tô dự phòng', 'extra car bays')}</span>
            </div>
          </div>

          <div className="w-full h-1.5 bg-[#0A0E14] border border-[#222B35] overflow-hidden">
            <div className="h-full bg-amber-500" style={{ width: '18%' }} />
          </div>

          <div className="text-[10.5px] text-gray-400 font-mono flex justify-between items-center w-full border-t border-[#1C2533] pt-1.5">
            <span>{t('Dành cho xe thứ 2 trở lên', 'For 2nd+ household cars')}</span>
            <span className="text-amber-300">{t('Xem bãi →', 'Open →')}</span>
          </div>
        </button>

        {/* KPI 4: Danh Sách Xe & Doanh Thu Tháng */}
        <button
          type="button"
          onClick={() => setActiveMainTab(waitlist.length > 0 ? 'WAITLIST' : 'REGISTRY')}
          className={`p-4 text-left bg-[#121820] border transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
            activeMainTab === 'REGISTRY' || activeMainTab === 'WAITLIST'
              ? 'border-[#C5A880] bg-[#151D28]'
              : 'border-[#222B35] hover:border-gray-500'
          }`}
        >
          <div className="flex items-center justify-between text-xs gap-2 w-full">
            <span className="font-semibold flex items-center gap-1.5 text-gray-200">
              <CreditCard className="w-4 h-4 text-[#C5A880] shrink-0" />
              <span>{t('Thu Phí Xe & Hồ Sơ', 'Monthly Parking Revenue')}</span>
            </span>
            <span className="font-mono text-[10px] font-bold text-emerald-400 px-1.5 py-0.5 bg-emerald-950/40 border border-emerald-500/40">
              {registeredVehicles.length} {t('THẺ', 'CARDS')}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 w-full">
            <div className="font-mono text-xl font-bold text-white">
              {totalMonthlyRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')} <span className="text-xs text-gray-400 font-normal">đ/{t('tháng', 'mo')}</span>
            </div>
          </div>

          <div className="w-full h-1.5 bg-[#0A0E14] border border-[#222B35] overflow-hidden">
            <div className="h-full bg-emerald-500" style={{ width: '100%' }} />
          </div>

          <div className="text-[10.5px] text-gray-400 font-mono flex justify-between items-center w-full border-t border-[#1C2533] pt-1.5">
            <span>{waitlist.length} {t('xe đang chờ duyệt', 'in waitlist')}</span>
            <span className="text-[#C5A880]">{t('Tra cứu xe →', 'Vehicle list →')}</span>
          </div>
        </button>
      </div>

      {/* 3. Main Navigation Tabs */}
      <div className="border-b border-[#222B35] flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveMainTab('MATRIX')}
          className={`px-4 py-2.5 text-xs font-bold flex items-center gap-2 border-b-2 transition-all rounded-none whitespace-nowrap cursor-pointer ${
            activeMainTab === 'MATRIX'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-4 h-4 text-[#C5A880]" />
          {t('Sơ Đồ Vị Trí Đỗ Xe (Trực Quan)', 'Visual Parking Bay Map')}
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('REGISTRY')}
          className={`px-4 py-2.5 text-xs font-bold flex items-center gap-2 border-b-2 transition-all rounded-none whitespace-nowrap cursor-pointer ${
            activeMainTab === 'REGISTRY'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <Car className="w-4 h-4 text-[#C5A880]" />
          {t('Danh Sách Thẻ Xe Cư Dân', 'Issued Vehicle Cards')} ({filteredVehicles.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveMainTab('WAITLIST')}
          className={`px-4 py-2.5 text-xs font-bold flex items-center gap-2 border-b-2 transition-all rounded-none whitespace-nowrap cursor-pointer ${
            activeMainTab === 'WAITLIST'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
              : 'border-transparent text-gray-400 hover:text-white'
          }`}
        >
          <Clock className="w-4 h-4 text-amber-400" />
          {t('Danh Sách Chờ Xếp Chỗ', 'Waitlist Queue')} ({waitlist.length})
        </button>
      </div>


      {/* 4. Tab 1: Interactive Spatial Slot Matrix */}
      {activeMainTab === 'MATRIX' && <SmartParkingMatrixTabView ctx={ctx} />}

      {/* 5. Tab 2: Active Vehicle Registry Table */}
      {activeMainTab === 'REGISTRY' && <SmartParkingRegistryTabView ctx={ctx} />}

      {/* 6. Tab 3: Waitlist & Quota Overflow Queue */}
      {activeMainTab === 'WAITLIST' && <SmartParkingWaitlistTabView ctx={ctx} />}

      {/* 7. Modal: Cấp Thẻ & Điều Phối Ô Đỗ Xe */}
      {isRegisterModalOpen && <SmartParkingRegisterModal ctx={ctx} />}

      <ConfirmDeleteModal
        isOpen={!!revokeVehicleTarget}
        onClose={() => setRevokeVehicleTarget(null)}
        onConfirm={confirmRevokeVehicle}
        title={isEn ? 'Revoke Vehicle & Parking Pass' : 'Thu Hồi Thẻ Xe & Slot Đỗ Xe'}
        message={isEn
          ? `Confirm revoking vehicle and parking permit for unit ${revokeVehicleTarget?.aptCode}? Automatic barrier access will be disabled.`
          : `Xác nhận thu hồi và xóa thẻ đỗ xe của căn hộ ${revokeVehicleTarget?.aptCode}? Thẻ RFID và nhận diện biển số tại barie hầm xe sẽ bị hủy ngay lập tức.`
        }
        itemCode={revokeVehicleTarget?.plate}
        itemName={revokeVehicleTarget ? `Căn hộ ${revokeVehicleTarget.aptCode}` : undefined}
      />
    </div>
  );
}

