'use client';

import React, { useState, useMemo } from 'react';
import {
  Car,
  Bike,
  Search,
  Plus,
  Trash2,
  LayoutGrid,
  X,
} from 'lucide-react';
import type { SmartParkingContext } from './useSmartParking';

export default function SmartParkingMatrixTabView({ ctx }: { ctx: SmartParkingContext }) {
  const {
    t,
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
    handleRevokeVehicle,
  } = ctx;

  const [slotStatusFilter, setSlotStatusFilter] = useState<'ALL' | 'VACANT' | 'OCCUPIED'>('ALL');
  const [mapQuery, setMapQuery] = useState('');

  const isMotoZone = selectedFloorMap === 'B1_MOTO';

  // Gộp gọn Hầm B2 (Ô tô) và Hầm B1 (Xe máy), bỏ phân mảnh Solari Hub ảo
  const activeSlots = useMemo(() => {
    if (isMotoZone) return b1Slots;
    return [...b2FixedSlots, ...b2FloatingSlots.slice(0, 12)];
  }, [isMotoZone, b1Slots, b2FixedSlots, b2FloatingSlots]);

  const selectedDetail = useMemo(() => {
    if (!selectedSlotCode) return null;
    return [...b2FixedSlots, ...b2FloatingSlots, ...b1Slots].find((s) => s.code === selectedSlotCode) || null;
  }, [selectedSlotCode, b2FixedSlots, b2FloatingSlots, b1Slots]);

  const occupiedCount = useMemo(() => activeSlots.filter((s) => Boolean(s.assigned)).length, [activeSlots]);
  const vacantCount = activeSlots.length - occupiedCount;

  const visibleSlots = useMemo(() => {
    return activeSlots.filter((s) => {
      if (slotStatusFilter === 'VACANT' && s.assigned) return false;
      if (slotStatusFilter === 'OCCUPIED' && !s.assigned) return false;
      if (mapQuery.trim()) {
        const q = mapQuery.trim().toLowerCase();
        const match =
          s.code.toLowerCase().includes(q) ||
          (s.assigned?.plate || '').toLowerCase().includes(q) ||
          (s.assigned?.aptCode || '').toLowerCase().includes(q) ||
          (s.assigned?.ownerName || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [activeSlots, slotStatusFilter, mapQuery]);

  return (
    <div className="bg-[#121820] border border-[#222B35] p-4 space-y-4">
      {/* Thanh chuyển Hầm B2 (Ô tô) / Hầm B1 (Xe máy) + Bộ lọc gọn */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#222B35] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedFloorMap('B2_FIXED');
              setSelectedSlotCode(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              !isMotoZone
                ? 'bg-[#C5A880] text-[#0A0E14]'
                : 'bg-[#161B22] text-gray-300 hover:text-white border border-[#2D3748]'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            <span>{t('Hầm B2 — Ô Tô', 'Basement B2 — Cars')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedFloorMap('B1_MOTO');
              setSelectedSlotCode(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              isMotoZone
                ? 'bg-[#C5A880] text-[#0A0E14]'
                : 'bg-[#161B22] text-gray-300 hover:text-white border border-[#2D3748]'
            }`}
          >
            <Bike className="w-3.5 h-3.5" />
            <span>{t('Hầm B1 — Xe Máy', 'Basement B1 — Motorbikes')}</span>
          </button>

          <div className="flex items-center bg-[#0E131B] border border-[#222B35] p-0.5 text-[11px] ml-0 sm:ml-2">
            <button
              type="button"
              onClick={() => setSlotStatusFilter('ALL')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'ALL' ? 'bg-[#1C2533] text-white font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Tất cả', 'All')} ({activeSlots.length})
            </button>
            <button
              type="button"
              onClick={() => setSlotStatusFilter('VACANT')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'VACANT' ? 'bg-emerald-950 text-emerald-300 font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Ô trống', 'Vacant')} ({vacantCount})
            </button>
            <button
              type="button"
              onClick={() => setSlotStatusFilter('OCCUPIED')}
              className={`px-2.5 py-1 cursor-pointer ${
                slotStatusFilter === 'OCCUPIED' ? 'bg-amber-950 text-amber-300 font-bold' : 'text-gray-400 hover:text-white'
              }`}
            >
              {t('Đã có xe', 'Occupied')} ({occupiedCount})
            </button>
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={mapQuery}
            onChange={(e) => setMapQuery(e.target.value)}
            placeholder={t('Tìm mã ô, biển số, căn hộ...', 'Find slot, plate, unit...')}
            className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] pl-8 pr-7 py-1.5 text-xs text-white placeholder-gray-500 outline-none"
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

      {/* Lưới Ô Đỗ + Bảng Chi Tiết */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[#0E131B] border border-[#222B35] p-3.5">
          {visibleSlots.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-500">
              {t('Không có vị trí đỗ nào phù hợp.', 'No matching slots found.')}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {visibleSlots.map((slot) => {
                const isSelected = selectedSlotCode === slot.code;
                const isOccupied = Boolean(slot.assigned);
                return (
                  <button
                    key={slot.code}
                    type="button"
                    onClick={() => setSelectedSlotCode(slot.code)}
                    className={`p-2 border text-left flex flex-col justify-between h-20 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#C5A880]/20 border-[#C5A880]'
                        : isOccupied
                        ? 'bg-[#16202E] border-emerald-500/50 hover:border-[#C5A880]'
                        : 'bg-[#121820] border-[#243040] hover:border-gray-500'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full text-[10.5px] font-mono">
                      <span className={isSelected ? 'text-[#C5A880] font-bold' : isOccupied ? 'text-white font-bold' : 'text-gray-400'}>
                        {slot.code}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isOccupied ? 'bg-emerald-400' : 'bg-gray-600'
                        }`}
                      />
                    </div>

                    {isOccupied ? (
                      <div>
                        <div className="text-[10.5px] font-mono font-bold text-[#C5A880] truncate">
                          {slot.assigned?.plate}
                        </div>
                        <div className="text-[9.5px] text-gray-300 font-mono truncate">
                          {t('Căn', 'Unit')} {slot.assigned?.aptCode}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-gray-500">{t('Trống', 'Vacant')}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Cột phải: Thông tin ô đang chọn */}
        <div className="lg:col-span-4 bg-[#0E131B] border border-[#222B35] p-4 flex flex-col justify-between">
          {selectedDetail ? (
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
                <span className="font-bold text-white">
                  {t('Vị Trí Đỗ:', 'Parking Bay:')} <strong className="text-[#C5A880] font-mono">{selectedDetail.code}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSlotCode(null)}
                  className="text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedDetail.assigned ? (
                <div className="space-y-2.5 bg-[#141B24] border border-[#222B35] p-3">
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Biển số:', 'Plate:')}</span>
                    <strong className="text-[#C5A880] font-mono">{selectedDetail.assigned.plate}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Căn hộ:', 'Apartment:')}</span>
                    <strong className="text-white font-mono">
                      {t('Căn', 'Unit')} {selectedDetail.assigned.aptCode}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Chủ xe:', 'Owner:')}</span>
                    <span className="text-gray-200">{selectedDetail.assigned.ownerName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">{t('Mã thẻ:', 'Card:')}</span>
                    <span className="text-gray-300 font-mono text-[11px]">{selectedDetail.assigned.cardNo}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleRevokeVehicle(
                        selectedDetail.assigned!.aptCode,
                        selectedDetail.assigned!.id,
                        selectedDetail.assigned!.plate
                      )
                    }
                    className="w-full mt-2 py-2 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/60 text-rose-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('Thu Hồi Vị Trí Này', 'Release Slot')}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 bg-[#141B24] border border-[#222B35] p-3.5">
                  <div className="text-gray-300">
                    {t(
                      `Ô ${selectedDetail.code} hiện còn trống (${selectedDetail.type === 'CAR' ? '1.200.000 đ/tháng' : '120.000 đ/tháng'}).`,
                      `Slot ${selectedDetail.code} is vacant (${selectedDetail.type === 'CAR' ? '1,200,000 VND/mo' : '120,000 VND/mo'}).`
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRegType(selectedDetail.type);
                      setRegTargetZone(selectedDetail.code.startsWith('B2-B') ? 'FLOATING_B2' : 'FIXED_B2');
                      setRegCustomSlot(selectedDetail.code);
                      setRegActionType('DIRECT_ISSUE');
                      setIsRegisterModalOpen(true);
                    }}
                    className="w-full py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {t('Đăng Ký Xe Vào Ô', 'Assign Vehicle to')} {selectedDetail.code}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center p-4 text-gray-500 space-y-2">
              <LayoutGrid className="w-7 h-7 text-gray-600" />
              <div className="text-xs">
                {t(
                  'Chọn một ô bên trái để xem xe đang đỗ hoặc đăng ký xe mới vào ô trống.',
                  'Click any slot on the left to view vehicle info or assign a vacant slot.'
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
