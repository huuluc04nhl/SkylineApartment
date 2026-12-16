'use client';

import React, { useState } from 'react';
import { 
  Compass, Maximize2, Sparkles, ChevronRight,
  Building2, Layers, MapPin, ZoomIn, ZoomOut, RotateCcw,
  Eye, Info, Check, Navigation, SlidersHorizontal
} from 'lucide-react';
import { TropicalAmenity } from '../AdminBuildingApartmentManager';
import { useLanguage } from '@/lib/languageContext';

interface TropicalCampusSvgModelProps {
  amenities: TropicalAmenity[];
  selectedBlock: string;
  onSelectBlock: (blockCode: any) => void;
  onSelectBlockAndShowFloors?: (blockCode: any) => void;
  selectedAmenityId?: string | null;
  onSelectAmenity?: (id: string | null) => void;
  hoveredAmenityId: string | null;
  onHoverAmenity: (id: string | null) => void;
  onOpenZoomModal?: () => void;
  hideHeader?: boolean;
  hideFooter?: boolean;
  showHotspotsOverride?: boolean;
}

export default function TropicalCampusSvgModel({
  amenities,
  selectedBlock,
  onSelectBlock,
  onSelectBlockAndShowFloors,
  selectedAmenityId,
  onSelectAmenity,
  hoveredAmenityId,
  onHoverAmenity,
  onOpenZoomModal,
  hideHeader = false,
  hideFooter = false,
  showHotspotsOverride
}: TropicalCampusSvgModelProps) {
  const { t, isEn } = useLanguage();
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [activeAmenityCategory, setActiveAmenityCategory] = useState<'ALL' | 'POOL' | 'PARK' | 'SPORT' | 'ACCESS'>('ALL');

  const isHotspotsVisible = showHotspotsOverride !== undefined ? showHotspotsOverride : showHotspots;

  // 4 Khối Chung Cư chuẩn quy hoạch The Tropical trên bản đồ kiến trúc gốc (kích thước gốc 453 x 677)
  const buildings = [
    {
      code: 'BS-07',
      shortCode: 'BS-7',
      name: 'Chung Cư BS-7',
      floors: 34,
      units: 714,
      loc: 'Mặt tiền Phố Cọ Rodeo & Vành Đai',
      badge: 'Chung Cư BS-7 (34 Tầng)',
      svgX: 68,
      svgY: 180,
      svgW: 122,
      svgH: 105,
      pillX: 94,
      pillY: 298,
      isCurrent: selectedBlock === 'BS-07' || selectedBlock === 'BS-7',
    },
    {
      code: 'BS-08',
      shortCode: 'BS-8',
      name: 'Chung Cư BS-8',
      floors: 39,
      units: 819,
      loc: 'Hướng Vườn Cọ & Sân Thiền',
      badge: 'Chung Cư BS-8 (39 Tầng)',
      svgX: 68,
      svgY: 55,
      svgW: 190,
      svgH: 60,
      pillX: 95,
      pillY: 48,
      isCurrent: selectedBlock === 'BS-08' || selectedBlock === 'BS-8',
    },
    {
      code: 'BS-09',
      shortCode: 'BS-9',
      name: 'Chung Cư BS-9',
      floors: 34,
      units: 714,
      loc: 'View Trực Diện Hồ Bơi Resort',
      badge: 'Chung Cư BS-9 (34 Tầng)',
      svgX: 295,
      svgY: 55,
      svgW: 100,
      svgH: 98,
      pillX: 399,
      pillY: 112,
      isCurrent: selectedBlock === 'BS-09' || selectedBlock === 'BS-9',
    },
    {
      code: 'BS-10',
      shortCode: 'BS-10',
      name: 'Chung Cư BS-10',
      floors: 34,
      units: 714,
      loc: 'Cụm Thể Thao Malibu & Bãi Đỗ Xe',
      badge: 'Chung Cư BS-10 (34 Tầng)',
      svgX: 236,
      svgY: 172,
      svgW: 192,
      svgH: 88,
      pillX: 398,
      pillY: 250,
      isCurrent: selectedBlock === 'BS-10' || selectedBlock === 'BS-10',
    }
  ];

  // Tọa độ các ghim tiện ích chuẩn khớp 100% từng pixel trên ảnh quy hoạch thực tế
  const AMENITY_POSITIONS_453x677: Record<string, { x: number; y: number }> = {
    '01': { x: 172, y: 286 }, // Phố cọ Rodeo (sảnh BS-7)
    '02': { x: 194, y: 158 }, // Bể bơi nhiệt đới
    '03': { x: 200, y: 172 }, // Bể bơi ốc đảo
    '04': { x: 42, y: 160 },  // Bể bơi Malibu
    '05': { x: 201, y: 186 }, // Nhà phụ trợ bể bơi
    '06': { x: 302, y: 164 }, // Sân chơi trẻ em
    '07': { x: 268, y: 140 }, // Sân Gym ngoài trời
    '08': { x: 114, y: 157 }, // Sân yoga
    '09': { x: 214, y: 144 }, // Suối bậc cảnh quan
    '10': { x: 230, y: 216 }, // Vườn cọ nhiệt đới Honolulu
    '11': { x: 149, y: 188 }, // Vườn California
    '12': { x: 317, y: 180 }, // Vườn San Mario
    '13': { x: 440, y: 245 }, // Biển tên The Tropical
    '14': { x: 244, y: 142 }, // Chòi nghỉ
    '15': { x: 272, y: 181 }, // Giàn cảnh quan
    '16': { x: 179, y: 166 }, // Ghế nghỉ Sunken
    'Y-01': { x: 40, y: 252 }, // Sân cỏ đa năng
    'Y-02': { x: 40, y: 275 }, // Thác nước điểm nhấn
    'Y-03': { x: 41, y: 230 }, // Artwork điểm nhấn
    'Y-04': { x: 43, y: 101 }, // Sân thể thao
    'P': { x: 378, y: 269 },   // Bãi đỗ xe
    'D': { x: 129, y: 284 },   // Lối vào sảnh Drop-off
    'H': { x: 222, y: 262 },   // Lối xuống hầm
  };

  const filteredAmenities = amenities.filter(item => {
    if (activeAmenityCategory === 'ALL') return true;
    return item.category === activeAmenityCategory;
  });

  const midIdx = Math.ceil(filteredAmenities.length / 2);
  const colLeftAmenities = filteredAmenities.slice(0, midIdx);
  const colRightAmenities = filteredAmenities.slice(midIdx);

  return (
    <div className="relative w-full h-full flex-1 flex flex-col bg-[#070B12] overflow-hidden select-none">
      
      {/* THANH ĐIỀU HÀNH THU PHÓNG & LỚP PHỦ TINH GỌN (ẨN KHI Ở TRONG MODAL PHÓNG TO) */}
      {!hideHeader && (
        <div className="px-3 py-1.5 bg-[#0A0F17] border-b border-[#1E293B] flex items-center justify-between gap-2 text-xs font-mono shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-gray-400 text-[11px]">{t('Khối đang chọn:', 'Selected block:')}</span>
            <span className="px-2 py-0.5 bg-[#141E2D] border border-[#23354C] text-[#C5A880] font-bold text-[11px] inline-flex items-center whitespace-nowrap">
              {t('Chung Cư', 'Block')} {selectedBlock}
            </span>
          </div>

          {/* Nút bật tắt lớp phủ & Thu phóng */}
          <div className="flex items-center gap-1.5">
            {/* Bật/Tắt Lớp phủ tương tác */}
            <button
              type="button"
              onClick={() => setShowHotspots(!showHotspots)}
              className={`px-2 py-0.5 border text-[10.5px] transition-all flex items-center gap-1 ${
                showHotspots
                  ? 'bg-[#182638] border-[#3B82F6] text-cyan-300'
                  : 'bg-[#0E1520] border-[#222E3E] text-gray-400 hover:text-white'
              }`}
              title={t('Bật/tắt ghim định vị & viền tòa tháp', 'Toggle pins & tower outlines')}
            >
              <Eye className="w-3 h-3" />
              <span className="hidden sm:inline">{t('Lớp Phủ', 'Overlay')}</span>
            </button>

            {/* Cụm nút thu phóng */}
            <div className="flex items-center gap-0.5 bg-[#101723] border border-[#1E2B3C] p-0.5">
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.max(0.75, Number((prev - 0.15).toFixed(2))))}
                className="p-1 hover:bg-[#1A2637] text-gray-300 hover:text-white"
                title={t('Thu nhỏ', 'Zoom out')}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                className="px-1.5 py-0.5 text-[#C5A880] text-[10.5px] min-w-[38px] text-center hover:bg-[#1A2637]"
                title="100%"
              >
                {Math.round(zoomLevel * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.min(2.2, Number((prev + 0.15).toFixed(2))))}
                className="p-1 hover:bg-[#1A2637] text-gray-300 hover:text-white"
                title={t('Phóng to', 'Zoom in')}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {onOpenZoomModal && (
              <button aria-label="Phóng to"
                type="button"
                onClick={onOpenZoomModal}
                className="p-1 bg-[#121A26] hover:bg-[#C5A880] hover:text-[#0A0E14] border border-[#223247] text-gray-300 transition-all ml-0.5"
                title={t('Phóng to toàn màn hình', 'Fullscreen view')}
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* KHUNG HIỂN THỊ ẢNH MẶT BẰNG CHIẾM TRỌN KHÔNG GIAN                          */}
      {/* ========================================================================= */}
      <div className="relative w-full flex-1 min-h-[380px] sm:min-h-[460px] bg-[#070A0F] overflow-hidden flex items-center justify-center p-1 sm:p-2">
        
        {/* Container thu phóng & di chuyển mượt mà */}
        <div 
          className="relative w-full h-full flex items-center justify-center transition-transform duration-200"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          <svg
            viewBox="0 0 453 330"
            className="w-full h-full max-h-full object-contain filter drop-shadow-2xl"
          >
            <defs>
              <filter id="goldBlockGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#F59E0B" floodOpacity="0.55" />
              </filter>
            </defs>
            {/* 1. ẢNH GỐC BẢN VẼ MẶT BẰNG THE TROPICAL CHUẨN THIẾT KẾ CĐT */}
            <image
              href="/masterplan/the-tropical-masterplan.png"
              x="0"
              y="0"
              width="453"
              height="677"
              preserveAspectRatio="xMidYMid meet"
            />

            {/* 2. LỚP PHỦ TƯƠNG TÁC 4 KHỐI CHUNG CƯ (BS-7, BS-8, BS-9, BS-10) */}
            {isHotspotsVisible && buildings.map((b) => {
              const isSelected = b.isCurrent;

              return (
                <g key={`building-block-${b.code}`} className="group cursor-pointer">
                  {/* Viền định vị tòa nhà - thanh mảnh, sang trọng, giữ nguyên vẹn hình vẽ kiến trúc bên dưới */}
                  <rect
                    x={b.svgX}
                    y={b.svgY}
                    width={b.svgW}
                    height={b.svgH}
                    rx="4"
                    fill="transparent"
                    stroke={isSelected ? '#F59E0B' : 'transparent'}
                    strokeWidth={isSelected ? 1.5 : 1}
                    className="transition-all duration-200 group-hover:stroke-amber-400 group-hover:stroke-1"
                    onClick={() => onSelectBlock(b.code)}
                  />

                  {/* Thẻ ghim tên Chung Cư đính kèm - nhỏ gọn, tinh tế */}
                  <g 
                    transform={`translate(${b.pillX}, ${b.pillY})`}
                    onClick={() => onSelectBlock(b.code)}
                    className="cursor-pointer"
                  >
                    <rect
                      x="-20"
                      y="-8"
                      width="40"
                      height="16"
                      rx="3"
                      fill={isSelected ? '#F59E0B' : 'rgba(10, 15, 23, 0.88)'}
                      stroke={isSelected ? '#FFFFFF' : 'rgba(197, 168, 128, 0.45)'}
                      strokeWidth={isSelected ? 1.2 : 0.8}
                    />
                    <text
                      y="3"
                      fill={isSelected ? '#0A0E14' : '#E2E8F0'}
                      fontSize="7.5"
                      fontWeight="bold"
                      fontFamily="monospace"
                      textAnchor="middle"
                    >
                      {b.shortCode}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* 3. LỚP GHIM ĐỊNH VỊ 23 TIỆN ÍCH TRÊN MẶT BẰNG THỰC TẾ */}
            {isHotspotsVisible && amenities.map(item => {
              const pos = AMENITY_POSITIONS_453x677[item.id];
              if (!pos) return null;

              const isSelected = selectedAmenityId === item.id;
              const isHovered = hoveredAmenityId === item.id;
              const isHighlighted = isSelected || isHovered;
              const isGold = item.isGoldBadge;
              const isSpecialCode = item.id === 'P' || item.id === 'D' || item.id === 'H';

              return (
                <g
                  key={`amenity-pin-${item.id}`}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className="cursor-pointer group"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAmenity?.(isSelected ? null : item.id);
                  }}
                  onMouseEnter={() => onHoverAmenity(item.id)}
                  onMouseLeave={() => onHoverAmenity(null)}
                >
                  <title>{item.name} (#{item.displayNumber || item.id}) - {item.distance}</title>
                  {/* Hiệu ứng ghim tiện ích: khi hover/select phát sáng rực rỡ, mặc định trong suốt giữ nguyên nét vẽ gốc */}
                  {isHighlighted ? (
                    <>
                      {/* Radar pulse khi chọn hoặc hover */}
                      <circle
                        r={isSelected ? 18 : 14}
                        fill={isSelected ? '#F59E0B' : '#38BDF8'}
                        opacity={isSelected ? 0.6 : 0.4}
                        className="animate-ping"
                      />

                      {/* Vòng hào quang định vị */}
                      <circle
                        r="11"
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                        strokeDasharray="2 2"
                      />

                      {/* Nút ghim phát sáng nổi bật */}
                      <circle
                        r={9}
                        fill={
                          isSelected
                            ? '#F59E0B'
                            : isHovered
                            ? '#C5A880'
                            : isGold
                            ? '#EAB308'
                            : isSpecialCode
                            ? '#1E293B'
                            : '#0B111A'
                        }
                        stroke="#FFFFFF"
                        strokeWidth={1.8}
                        filter="url(#goldBlockGlow)"
                      />

                      {/* Ký hiệu / Số trên ghim */}
                      <text
                        y="2.8"
                        fill={isSelected || isGold ? '#0A0E14' : '#FFFFFF'}
                        fontSize="7.5"
                        fontWeight="bold"
                        fontFamily="monospace"
                        textAnchor="middle"
                      >
                        {item.displayNumber || item.id}
                      </text>
                    </>
                  ) : (
                    /* Trạng thái mặc định: vòng định vị trong suốt tinh tế khớp 100% hình gốc */
                    <circle
                      r="8"
                      fill="transparent"
                      stroke="rgba(245, 158, 11, 0.35)"
                      strokeWidth="1"
                      className="transition-all duration-150 hover:stroke-amber-400 hover:stroke-2"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* BẢNG 23 TIỆN ÍCH THE TROPICAL (ẨN KHI Ở TRONG MODAL PHÓNG TO)              */}
      {/* ========================================================================= */}
      {!hideFooter && (
        <div className="p-2.5 sm:p-3 bg-[#0A0E17] border-t border-[#1E293B] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="text-xs font-mono font-bold text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
            <span>{t('23 TIỆN ÍCH NỘI KHU THE TROPICAL', '23 THE TROPICAL AMENITIES')}</span>
          </div>
          <span className="text-[10px] text-gray-400 font-mono">
            {t('Hiển thị:', 'Display:')} <strong className="text-[#C5A880]">{filteredAmenities.length}</strong>/{amenities.length} {t('mục', 'items')}
          </span>
        </div>

        {/* BỘ LỌC DANH MỤC TIỆN ÍCH NHANH */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          {[
            { id: 'ALL', label: t('Tất Cả', 'All'), count: amenities.length },
            { id: 'POOL', label: t('Bể Bơi & Chòi', 'Pools & Cabanas'), count: amenities.filter(a => a.category === 'POOL').length },
            { id: 'PARK', label: t('Cảnh Quan & Vườn', 'Gardens & Landscape'), count: amenities.filter(a => a.category === 'PARK').length },
            { id: 'SPORT', label: t('Sân Thể Thao', 'Sports Arenas'), count: amenities.filter(a => a.category === 'SPORT').length },
            { id: 'ACCESS', label: t('Hạ Tầng & Sảnh', 'Infrastructure & Lobbies'), count: amenities.filter(a => a.category === 'ACCESS').length },
          ].map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveAmenityCategory(cat.id as any)}
              className={`px-2 py-0.5 text-[10.5px] sm:text-[11px] font-mono whitespace-nowrap transition-all flex items-center gap-1 shrink-0 ${
                activeAmenityCategory === cat.id
                  ? 'bg-[#C5A880] text-[#0A0E14] font-bold shadow'
                  : 'bg-[#0E1522] border border-[#23354C] text-gray-400 hover:text-white hover:border-gray-500'
              }`}
            >
              <span>{cat.label}</span>
              <span className={`text-[9.5px] px-1 py-0.1 font-bold ${
                activeAmenityCategory === cat.id ? 'bg-[#0A0E14]/20 text-[#0A0E14]' : 'text-gray-500'
              }`}>
                {cat.count}
              </span>
            </button>
          ))}
        </div>

        {/* 2 CỘT DANH MỤC TIỆN ÍCH ĐỒNG BỘ HOVER & CLICK VỚI BẢN ĐỒ TRÊN */}
        <div className="max-h-[175px] sm:max-h-[210px] overflow-y-auto no-scrollbar pr-0.5 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 font-sans text-xs">
          
          {/* CỘT TRÁI */}
          <div className="space-y-1">
            {colLeftAmenities.map(item => {
              const isSelected = selectedAmenityId === item.id;
              const isHovered = hoveredAmenityId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectAmenity?.(isSelected ? null : item.id)}
                  onMouseEnter={() => onHoverAmenity(item.id)}
                  onMouseLeave={() => onHoverAmenity(null)}
                  className={`p-1.5 px-2 rounded-none flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] ${
                    isSelected
                      ? 'bg-[#223348] border border-[#F59E0B] text-white shadow-md ring-1 ring-[#F59E0B]/50'
                      : isHovered
                      ? 'bg-[#1C2838] border border-[#C5A880] text-white shadow'
                      : 'bg-[#0E1522] border border-transparent hover:border-gray-600 text-gray-300'
                  }`}
                  title={`${item.name} - ${t('Bấm để xem vị trí trên bản đồ', 'Click to view location on map')}`}
                >
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className={`w-5 h-5 rounded-full font-mono text-[9px] font-bold flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-[#F59E0B] text-[#0A0E14] ring-1 ring-white'
                        : isHovered
                        ? 'bg-[#C5A880] text-[#0A0E14]'
                        : item.isGoldBadge
                        ? 'bg-[#F59E0B] text-[#0A0E14] font-bold'
                        : 'bg-[#0A0E14] text-white border border-gray-600'
                    }`}>
                      {item.displayNumber || item.id}
                    </span>
                    <span className="font-medium text-[11px] sm:text-[11.5px] truncate">
                      {item.name}
                    </span>
                  </div>
                  <span className="text-[9.5px] sm:text-[10px] font-mono text-cyan-300/80 shrink-0 ml-1">
                    {item.distance.replace(/Cách BS-0?7:\s*/, '').replace(/Liền kề BS-0?7\s*/, 'Liền kề ')}
                  </span>
                </div>
              );
            })}
          </div>

          {/* CỘT PHẢI */}
          <div className="space-y-1">
            {colRightAmenities.map(item => {
              const isSelected = selectedAmenityId === item.id;
              const isHovered = hoveredAmenityId === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectAmenity?.(isSelected ? null : item.id)}
                  onMouseEnter={() => onHoverAmenity(item.id)}
                  onMouseLeave={() => onHoverAmenity(null)}
                  className={`p-1.5 px-2 rounded-none flex items-center justify-between cursor-pointer transition-all active:scale-[0.99] ${
                    isSelected
                      ? 'bg-[#223348] border border-[#F59E0B] text-white shadow-md ring-1 ring-[#F59E0B]/50'
                      : isHovered
                      ? 'bg-[#1C2838] border border-[#C5A880] text-white shadow'
                      : 'bg-[#0E1522] border border-transparent hover:border-gray-600 text-gray-300'
                  }`}
                  title={`${item.name} - ${t('Bấm để xem vị trí trên bản đồ', 'Click to view location on map')}`}
                >
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className={`w-5 h-5 rounded-full font-mono text-[9px] font-bold flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-[#F59E0B] text-[#0A0E14] ring-1 ring-white'
                        : isHovered
                        ? 'bg-[#C5A880] text-[#0A0E14]'
                        : item.isGoldBadge
                        ? 'bg-[#F59E0B] text-[#0A0E14] font-bold'
                        : 'bg-[#0A0E14] text-white border border-gray-600'
                    }`}>
                      {item.displayNumber || item.id}
                    </span>
                    <span className="font-medium text-[11px] sm:text-[11.5px] truncate">
                      {item.name}
                    </span>
                  </div>
                  <span className="text-[9.5px] sm:text-[10px] font-mono text-cyan-300/80 shrink-0 ml-1">
                    {item.distance.replace(/Cách BS-0?7:\s*/, '')}
                  </span>
                </div>
              );
            })}
          </div>

        </div>
        </div>
      )}
    </div>
  );
}
