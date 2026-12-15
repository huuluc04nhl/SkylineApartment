'use client';

import React, { useState, useMemo } from 'react';
import {
  Car,
  Bike,
  Search,
  Plus,
  Trash2,
  LayoutGrid,
  Layers,
  Hash,
  Warehouse,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import type { SmartParkingContext } from './useSmartParking';

export default function SmartParkingMatrixTabView({ ctx }: { ctx: SmartParkingContext }) {
  const {
    t,
    isEn,
    selectedFloorMap,
    setSelectedFloorMap,
    selectedSlotCode,
    setSelectedSlotCode,
    setIsRegisterModalOpen,
    setRegType,
    setRegTargetZone,
    setRegCustomSlot,
    setRegActionType,
    b2FixedSlots,
    b2FloatingSlots,
    b1Slots,
    solariHubSlots,
    currentSlotDetail,
    handleRevokeVehicle,
  } = ctx;

  const [slotStatusFilter, setSlotStatusFilter] = useState<'ALL' | 'VACANT' | 'OCCUPIED'>('ALL');
  const [mapQuery, setMapQuery] = useState('');

  const activeSlots = useMemo(() => {
    if (selectedFloorMap === 'B2_FIXED') return b2FixedSlots;
    if (selectedFloorMap === 'B2_FLOATING') return b2FloatingSlots;
    if (selectedFloorMap === 'SOLARI_HUB') return solariHubSlots;
    return b1Slots;
  }, [selectedFloorMap, b2FixedSlots, b2FloatingSlots, solariHubSlots, b1Slots]);

  const occupiedInZone = useMemo(() => activeSlots.filter((s) => Boolean(s.assigned)).length, [activeSlots]);
  const vacantInZone = activeSlots.length - occupiedInZone;

  const visibleSlots = useMemo(() => {
    return activeSlots.filter((s) => {
      if (slotStatusFilter === 'VACANT' && s.assigned) return false;
      if (slotStatusFilter === 'OCCUPIED' && !s.assigned) return false;
      return true;
    });
  }, [activeSlots, slotStatusFilter]);

  const midpoint = Math.ceil(visibleSlots.length / 2);
  const topRowSlots = visibleSlots.slice(0, midpoint);
  const bottomRowSlots = visibleSlots.slice(midpoint);

  const isMotoZone = selectedFloorMap === 'B1_MOTO';

  const matchesSearch = (slot: (typeof activeSlots)[number]) => {
    const q = mapQuery.trim().toLowerCase();
    if (!q) return false;
    return (
      slot.code.toLowerCase().includes(q) ||
      (slot.assigned?.plate || '').toLowerCase().includes(q) ||
      (slot.assigned?.aptCode || '').toLowerCase().includes(q) ||
      (slot.assigned?.ownerName || '').toLowerCase().includes(q)
    );
  };

  const renderSlotBay = (slot: (typeof activeSlots)[number]) => {
    const isSelected = selectedSlotCode === slot.code;
    const isOccupied = Boolean(slot.assigned);
    const isHighlighted = matchesSearch(slot);

    return (
      <button
        key={slot.code}
        type="button"
        onClick={() => setSelectedSlotCode(slot.code)}
        className={`p-2 border text-left transition-all flex flex-col justify-between h-[88px] rounded-none relative cursor-pointer group ${
          isSelected
            ? 'bg-[#C5A880]/20 border-[#C5A880] shadow-[0_0_14px_rgba(197,168,128,0.28)]'
            : isHighlighted
            ? 'bg-amber-950/50 border-amber-400 ring-1 ring-amber-400'
            : isOccupied
            ? 'bg-[#16202E] border-emerald-500/50 hover:border-[#C5A880]'
            : 'bg-[#0F151E] border-[#263244] hover:border-[#C5A880]/70'
        }`}
      >
        {/* Top bay status line */}
        <div
          className={`absolute top-0 inset-x-0 h-1 ${
            isSelected
              ? 'bg-[#C5A880]'
              : isOccupied
              ? 'bg-emerald-500'
              : 'bg-gray-700 group-hover:bg-[#C5A880]/60'
          }`}
        />

        <div className="flex items-center justify-between w-full pt-0.5">
          <span
            className={`text-[10.5px] font-mono font-bold ${
              isSelected ? 'text-[#C5A880]' : isOccupied ? 'text-white' : 'text-gray-400'
            }`}
          >
            {slot.code}
          </span>
          {isOccupied ? (
            isMotoZone ? (
              <Bike className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            ) : (
              <Car className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )
          ) : (
            <span className="text-[9px] font-mono text-emerald-400/80 px-1 bg-emerald-950/40 border border-emerald-800/50">
              {t('Trống', 'Free')}
            </span>
          )}
        </div>

        {isOccupied ? (
          <div className="space-y-0.5 w-full">
            <div className="text-[10.5px] font-mono font-bold text-[#C5A880] truncate">
              {slot.assigned?.plate}
            </div>
            <div className="text-[9.5px] text-gray-300 font-mono truncate">
              {t('Căn', 'Unit')} {slot.assigned?.aptCode}
            </div>
          </div>
        ) : (
          <div className="w-full text-center py-1">
            <span className="text-[10px] text-gray-500 group-hover:text-[#C5A880] transition-colors">
              + {t('Bấm cấp xe', 'Click to assign')}
            </span>
          </div>
        )}
      </button>
    );
  };

  return (
    <div className="bg-[#121820] border border-[#222B35] p-4 sm:p-5 space-y-4">
      {/* Zone Switcher Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#222B35] pb-3.5">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#C5A880] font-semibold flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            {t('SƠ ĐỒ MẶT BẰNG Ô ĐỖ THỰC TẾ', 'INTERACTIVE PARKING FLOOR LAYOUT')}
          </div>
          <h3 className="font-serif text-base sm:text-lg font-bold text-white mt-0.5">
            {t('Chọn Khu Vực Bãi Xe & Nhấp Vào Ô Để Cấp Hoặc Tra Cứu', 'Select Zone & Click Any Bay to Assign or Inspect')}
          </h3>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'B2_FIXED' as const, label: t('Hầm B2 • Khu A (Ô Tô Cố Định)', 'B2 Zone A (Fixed Cars)'), icon: Car },
            { id: 'B2_FLOATING' as const, label: t('Hầm B2 • Khu B (Ô Tô Tự Do)', 'B2 Zone B (Shared Cars)'), icon: Car },
            { id: 'B1_MOTO' as const, label: t('Hầm B1 • Khu Xe Máy', 'Basement B1 (Motorbikes)'), icon: Bike },
            { id: 'SOLARI_HUB' as const, label: t('Nhà Xe Liên Khu Solari', 'Solari Overflow Hub'), icon: Warehouse },
          ].map((z) => {
            const Icon = z.icon;
            const active = selectedFloorMap === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setSelectedFloorMap(z.id);
                  setSelectedSlotCode(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors rounded-none flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-[#C5A880] text-[#0A0E14] font-bold shadow'
                    : 'bg-[#161B22] text-gray-300 hover:text-white border border-[#2D3748]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{z.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter, Legend & Find-on-Map Toolbar */}
      <div className="p-3 bg-[#0E131B] border border-[#222B35] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Status filter pills */}
          <div className="flex items-center bg-[#141B24] border border-[#253142] p-0.5 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setSlotStatusFilter('ALL')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'ALL' ? 'bg-[#C5A880] text-[#0A0E14] font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Tất cả', 'All')} ({activeSlots.length})
            </button>
            <button
              type="button"
              onClick={() => setSlotStatusFilter('VACANT')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'VACANT' ? 'bg-emerald-500 text-[#0A0E14] font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Còn trống', 'Vacant')} ({vacantInZone})
            </button>
            <button
              type="button"
              onClick={() => setSlotStatusFilter('OCCUPIED')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'OCCUPIED' ? 'bg-[#C5A880] text-[#0A0E14] font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Đã có xe', 'Occupied')} ({occupiedInZone})
            </button>
          </div>

          {/* Visual Color Legend */}
          <div className="hidden xl:flex items-center gap-3 text-[11px] text-gray-400">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-2 bg-emerald-500 inline-block" />
              {t('Đã cấp xe', 'Occupied')}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-2 bg-gray-600 inline-block" />
              {t('Ô còn trống', 'Vacant')}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-2 bg-[#C5A880] inline-block" />
              {t('Đang chọn', 'Selected')}
            </span>
          </div>
        </div>

        {/* Quick Find Vehicle / Slot on Map */}
        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-[#C5A880] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={mapQuery}
            onChange={(e) => setMapQuery(e.target.value)}
            placeholder={t('Tìm vị trí xe (VD: CH-06, 51K, B2-A03)...', 'Locate plate, unit CH-06, slot...')}
            className="w-full bg-[#141B24] border border-[#2D3748] focus:border-[#C5A880] pl-8 pr-7 py-1.5 text-xs text-white placeholder-gray-500 outline-none font-mono"
          />
          {mapQuery && (
            <button
              type="button"
              onClick={() => setMapQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Floor Blueprint + Right Action Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left (8/12): Realistic Two-Row Parking Layout with Central Driveway Lane */}
        <div className="lg:col-span-8 bg-[#0A0E14] border border-[#222B35] p-4 space-y-3">
          <div className="flex items-center justify-between text-[11px] font-mono text-gray-400 border-b border-[#1E2734] pb-2">
            <span className="text-white font-bold">
              {selectedFloorMap === 'B2_FIXED'
                ? t('MẶT BẰNG HẦM B2 — DÃY A (Ô ĐỖ Ô TÔ CỐ ĐỊNH)', 'BASEMENT B2 — ROW A (DEDICATED CAR BAYS)')
                : selectedFloorMap === 'B2_FLOATING'
                ? t('MẶT BẰNG HẦM B2 — DÃY B (Ô ĐỖ Ô TÔ LUÂN PHIÊN)', 'BASEMENT B2 — ROW B (SHARED CAR BAYS)')
                : selectedFloorMap === 'SOLARI_HUB'
                ? t('NHÀ XE CAO TẦNG BEVERLY SOLARI — TẦNG ĐIỀU PHỐI', 'SOLARI MULTI-STOREY GARAGE — OVERFLOW DECK')
                : t('MẶT BẰNG HẦM B1 — KHU ĐỖ XE MÁY CƯ DÂN', 'BASEMENT B1 — RESIDENT MOTORBIKE BAYS')}
            </span>
            <span className="text-emerald-400">
              {vacantInZone} {t('ô trống sẵn sàng cấp', 'vacant bays ready')}
            </span>
          </div>

          {visibleSlots.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-400">
              {t('Không có ô đỗ nào khớp với bộ lọc hiện tại.', 'No parking bays match the selected filter.')}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Upper Parking Row */}
              <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-6 xl:grid-cols-6 gap-2">
                {topRowSlots.map(renderSlotBay)}
              </div>

              {/* Architectural Driveway Lane */}
              <div className="py-2 px-3 bg-[#111722] border-y border-dashed border-[#C5A880]/40 flex items-center justify-between text-[10px] font-mono text-gray-400">
                <span className="text-emerald-400">← {t('RAM DỐC LÊN CỔNG BARRIER', 'RAMP TO BARRIER GATE')}</span>
                <span className="text-[#C5A880] font-bold flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  {t('LÀN XE LƯU THÔNG HAI CHIỀU', 'TWO-WAY DRIVEWAY LANE')}
                </span>
                <span className="text-cyan-300">{t('SẢNH THANG MÁY BS-07..10', 'ELEVATOR LOBBY')} →</span>
              </div>

              {/* Lower Parking Row */}
              {bottomRowSlots.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-6 xl:grid-cols-6 gap-2">
                  {bottomRowSlots.map(renderSlotBay)}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right (4/12): Selected Bay Inspector & 1-Click Issue / Revoke */}
        <div className="lg:col-span-4 bg-[#0E131B] border border-[#222B35] p-4 flex flex-col justify-between">
          {currentSlotDetail ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
                <div className="text-xs uppercase tracking-wider font-bold text-[#C5A880] flex items-center gap-1.5">
                  <Hash className="w-4 h-4" />
                  {t('Thông Tin Vị Trí Đỗ', 'Parking Bay Info')}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSlotCode(null)}
                  className="text-gray-400 hover:text-white text-xs p-1 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-3 bg-[#141B24] border border-[#222B35] space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-gray-400">{t('Mã ô đỗ:', 'Bay Code:')}</span>
                  <span className="font-mono font-bold text-white text-sm bg-[#0A0E14] px-2.5 py-0.5 border border-[#C5A880]/60">
                    {currentSlotDetail.code}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-400">{t('Khu vực:', 'Zone:')}</span>
                  <span className="text-gray-200 font-medium">{currentSlotDetail.zone}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-400">{t('Phí định mức:', 'Monthly Rate:')}</span>
                  <span className="font-mono text-[#C5A880] font-semibold">
                    {currentSlotDetail.type === 'CAR' ? '1.200.000 đ/tháng' : '120.000 đ/tháng'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-400">{t('Tình trạng:', 'Status:')}</span>
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 border ${
                      currentSlotDetail.assigned
                        ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/60'
                        : 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                    }`}
                  >
                    {currentSlotDetail.assigned ? t('ĐANG CÓ XE ĐỖ', 'OCCUPIED') : t('CÒN TRỐNG', 'AVAILABLE')}
                  </span>
                </div>
              </div>

              {currentSlotDetail.assigned ? (
                <div className="p-3.5 bg-[#141B24] border border-[#222B35] space-y-2.5 text-xs">
                  <div className="text-[11px] font-bold text-white uppercase tracking-wider border-b border-[#222B35] pb-1.5">
                    {t('Hồ Sơ Xe & Chủ Căn Hộ', 'Registered Vehicle & Owner')}
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">{t('Biển kiểm soát:', 'License Plate:')}</span>
                    <span className="font-mono font-bold text-[#C5A880] text-sm px-2 py-0.5 bg-[#0A0E14] border border-[#2D3748]">
                      {currentSlotDetail.assigned.plate}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">{t('Căn hộ:', 'Apartment:')}</span>
                    <span className="text-white font-mono font-bold">
                      {t('Căn', 'Unit')} {currentSlotDetail.assigned.aptCode} ({t('Tầng', 'Fl')} {currentSlotDetail.assigned.floor})
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">{t('Chủ xe:', 'Resident:')}</span>
                    <span className="text-gray-200 font-medium">{currentSlotDetail.assigned.ownerName}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">{t('Mã thẻ từ RFID:', 'RFID Card:')}</span>
                    <span className="text-gray-300 font-mono text-[11px]">{currentSlotDetail.assigned.cardNo}</span>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleRevokeVehicle(
                          currentSlotDetail.assigned!.aptCode,
                          currentSlotDetail.assigned!.id,
                          currentSlotDetail.assigned!.plate
                        )
                      }
                      className="w-full py-2 px-3 bg-rose-950/60 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-xs font-bold transition-colors rounded-none flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('Thu Hồi Thẻ & Trả Trống Ô Này', 'Revoke Card & Release Bay')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-[#141B24] border border-[#C5A880]/40 space-y-3">
                  <p className="text-xs text-gray-300 leading-relaxed">
                    {t(
                      `Vị trí ${currentSlotDetail.code} đang trống. Nhấn nút bên dưới để gán trực tiếp ô đỗ này và cấp thẻ từ RFID cho xe cư dân.`,
                      `Bay ${currentSlotDetail.code} is vacant. Click below to assign this exact bay and issue an RFID pass to a resident.`
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRegType(currentSlotDetail.type);
                      if (currentSlotDetail.code.startsWith('B2-A')) setRegTargetZone('FIXED_B2');
                      else if (currentSlotDetail.code.startsWith('B2-B')) setRegTargetZone('FLOATING_B2');
                      else if (currentSlotDetail.code.startsWith('HUB-')) setRegTargetZone('SOLARI_HUB');
                      setRegCustomSlot(currentSlotDetail.code);
                      setRegActionType('DIRECT_ISSUE');
                      setIsRegisterModalOpen(true);
                    }}
                    className="w-full py-2.5 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold uppercase tracking-wider transition-colors rounded-none flex items-center justify-center gap-1.5 cursor-pointer shadow"
                  >
                    <Plus className="w-4 h-4" />
                    {t('Cấp Xe Cư Dân Vào Ô', 'Assign Vehicle to Bay')} {currentSlotDetail.code}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2.5 text-gray-400 min-h-[240px]">
              <LayoutGrid className="w-9 h-9 text-[#C5A880]/60" />
              <div className="font-semibold text-white text-xs">
                {t('Chọn Một Ô Trên Sơ Đồ Bên Trái', 'Select Any Bay on the Map')}
              </div>
              <p className="text-[11px] text-gray-400 leading-relaxed">
                {t(
                  'Nhấp vào ô màu xanh để xem biển số & chủ căn hộ, hoặc nhấp vào ô trống để cấp thẻ xe mới vào đúng vị trí đó.',
                  'Click an occupied green bay to view owner & plate details, or click any vacant bay to issue a new pass directly into that spot.'
                )}
              </p>
            </div>
          )}

          <div className="text-[10px] text-gray-500 font-mono text-center pt-3 border-t border-[#222B35] mt-4">
            {t('Đồng bộ trực tiếp với sổ cái phí gửi xe căn hộ', 'Synced live with apartment monthly parking billing')}
          </div>
        </div>
      </div>
    </div>
  );
}
