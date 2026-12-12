'use client';

import React, { useState, useRef, useEffect } from 'react';
import { 
  Box, 
  Layers, 
  Eye, 
  RotateCw, 
  Zap, 
  Cpu, 
  Wind, 
  Droplets, 
  Lock, 
  Sun, 
  ShieldCheck, 
  Grid, 
  SplitSquareVertical,
  CheckCircle2,
  Info,
  Plus,
  Minus,
  Maximize2,
  DoorOpen
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { resolveApartmentArchetype, ApartmentLayoutArchetype } from '@/lib/smartHomeStore';

export type ViewMode = '3D_BLOCKS' | '2D_BLUEPRINT' | '3D_EXPLODED';

export interface RoomDetails {
  id: string;
  code: string;
  name: string;
  area: number; // m2
  dimensions: string; // e.g. "5.8m x 4.6m"
  color: string;
  borderColor: string;
  description: string;
  temperature?: number;
  humidity?: number;
  lightState?: boolean;
}

interface ApartmentModel3DViewerProps {
  apartmentCode?: string;
  apartmentType?: string;
  clearArea?: number;
  layoutArchetype?: ApartmentLayoutArchetype;
  lights?: {
    livingRoom: boolean;
    bedroomMaster: boolean;
    bedroom2?: boolean;
    bedroom3?: boolean;
    studyLounge?: boolean;
    kitchen: boolean;
    balcony: boolean;
  };
  acPower?: boolean;
  acTemp?: number;
  curtainsOpen?: boolean;
  doorLocked?: boolean;
  doorAjar?: boolean;
  waterLeakActive?: boolean;
  onToggleLight?: (room: 'livingRoom' | 'bedroomMaster' | 'bedroom2' | 'bedroom3' | 'studyLounge' | 'kitchen' | 'balcony') => void;
  onToggleDoor?: () => void;
  onToggleDoorAjar?: () => void;
  onToggleCurtains?: () => void;
  onToggleAC?: () => void;
  onChangeTemp?: (delta: number) => void;
  interactive?: boolean; // False on Landing Page & FloorPlanExplorer (view-only)
}

// Thước đo CAD Dài / Rộng hiển thị hiệu ứng chuyển động laser khi cư dân chạm vào từng phòng
function AnimatedDimH({ x1, x2, y, label }: { x1: number; x2: number; y: number; label: string }) {
  const midX = (x1 + x2) / 2;
  return (
    <g className="pointer-events-none select-none">
      {/* 2 vạch chặn đầu mút laser */}
      <line x1={x1} y1={y - 4} x2={x1} y2={y + 4} stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" className="dim-line-anim" />
      <line x1={x2} y1={y - 4} x2={x2} y2={y + 4} stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" className="dim-line-anim" />
      {/* Đường gióng nét đứt laser đo khoảng cách */}
      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#F59E0B" strokeWidth="1.2" className="dim-line-anim" />
      {/* Hộp nhãn chỉ số đo kích thước nảy nhẹ lên */}
      <g className="dim-badge-anim" style={{ transformOrigin: `${midX}px ${y}px` }}>
        <rect x={midX - 25} y={y - 9} width="50" height="18" fill="#0A0E17" stroke="#F59E0B" strokeWidth="1.2" fillOpacity="0.95" />
        <text x={midX} y={y + 3.5} fill="#FDE68A" fontSize="9" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
          {label}
        </text>
      </g>
    </g>
  );
}

function AnimatedDimV({ x, y1, y2, label }: { x: number; y1: number; y2: number; label: string }) {
  const midY = (y1 + y2) / 2;
  return (
    <g className="pointer-events-none select-none">
      {/* 2 vạch chặn đầu mút laser */}
      <line x1={x - 4} y1={y1} x2={x + 4} y2={y1} stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" className="dim-line-anim" />
      <line x1={x - 4} y1={y2} x2={x + 4} y2={y2} stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" className="dim-line-anim" />
      {/* Đường gióng nét đứt laser đo khoảng cách */}
      <line x1={x} y1={y1} x2={x} y2={y2} stroke="#F59E0B" strokeWidth="1.2" className="dim-line-anim" />
      {/* Hộp nhãn chỉ số đo kích thước nảy nhẹ lên */}
      <g className="dim-badge-anim" style={{ transformOrigin: `${x}px ${midY}px` }}>
        <rect x={x - 25} y={midY - 9} width="50" height="18" fill="#0A0E17" stroke="#F59E0B" strokeWidth="1.2" fillOpacity="0.95" />
        <text x={x} y={midY + 3.5} fill="#FDE68A" fontSize="9" fontFamily="monospace" fontWeight="bold" textAnchor="middle">
          {label}
        </text>
      </g>
    </g>
  );
}

export default function ApartmentModel3DViewer({
  apartmentCode,
  apartmentType = '1PN - 1WC',
  clearArea = 42.0,
  layoutArchetype,
  lights = { livingRoom: true, bedroomMaster: true, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: true, balcony: false },
  acPower = true,
  acTemp = 24,
  curtainsOpen = true,
  doorLocked = true,
  doorAjar = false,
  waterLeakActive = true,
  onToggleLight,
  onToggleDoor,
  onToggleDoorAjar,
  onToggleCurtains,
  onToggleAC,
  onChangeTemp,
  interactive = false
}: ApartmentModel3DViewerProps) {
  const { currentUser } = useAuth();
  const { t, isEn } = useLanguage();
  const userRole = currentUser?.role; // 'OWNER' | 'TENANT' | 'ADMIN' | undefined
  const isOwner = userRole === 'OWNER';
  const isTenant = userRole === 'TENANT';

  // Chỉ cho phép điều khiển khi được đặt interactive=true VÀ người dùng đã đăng nhập đúng vai trò quản lý căn hộ
  const canControl = interactive && (isOwner || isTenant);

  const [viewMode, setViewMode] = useState<ViewMode>('3D_BLOCKS');
  const [selectedRoom, setSelectedRoom] = useState<string>('living');
  const [showDimensions, setShowDimensions] = useState(true);

  // Chỉ hiển thị thước đo kích thước Dài x Rộng của phòng khi cư dân click chọn phòng đó ở chế độ Khám Phá Phòng (3D_EXPLODED)
  const isRoomDimVisible = (roomId: string) => viewMode === '3D_EXPLODED' && showDimensions && selectedRoom === roomId;
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(840);

  // Theo dõi bề rộng khung chứa để tự động tính toán hệ số thu phóng vừa vặn trên mọi thiết bị
  useEffect(() => {
    if (!containerRef.current) return;
    const updateSize = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.clientWidth);
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // Tính toán baseScale theo containerWidth:
  const targetCanvasWidth = viewMode === '2D_BLUEPRINT' ? 960 : 860;
  const calculatedBase = (containerWidth - 32) / targetCanvasWidth;
  const baseScale = Math.min(Math.max(calculatedBase, 0.38), 0.92);
  const finalScale = Number((baseScale * zoomLevel).toFixed(2));

  const archetype: ApartmentLayoutArchetype =
    layoutArchetype || resolveApartmentArchetype(apartmentType, clearArea);
  const hasMasterBath = archetype === '2PN' || archetype === '3PN' || archetype === 'DUPLEX_PENTHOUSE';
  const hasSecondaryZone = archetype !== 'STUDIO';
  const areaScale = clearArea / (archetype === 'STUDIO' ? 35 : archetype === '1PN' ? 42 : archetype === '2PN' ? 68 : archetype === '3PN' ? 110 : 215);
  const fmtArea = (base: number) => Number((base * Math.min(Math.max(areaScale, 0.78), 1.35)).toFixed(1));

  const secondaryZoneMeta = (() => {
    switch (archetype) {
      case '1PN':
        return {
          code: isEn ? 'MULTI-SPACE' : 'GÓC ĐA NĂNG',
          shortTitle: isEn ? 'STUDY / +1' : 'GÓC ĐỌC SÁCH +1',
          name: t('Không Gian Đa Năng 1PN+ (Làm Việc & Đọc Sách)', 'Multi-purpose Study & Work Nook'),
          area: fmtArea(5.2),
          dims: '2.4m x 2.2m',
          desc: t('Góc làm việc yên tĩnh tích hợp bàn đọc sách, kệ trang trí và đèn hắt tập trung.', 'Quiet work & reading alcove with built-in desk and task lighting.'),
          lightKey: 'studyLounge' as const,
          lightOn: Boolean(lights.studyLounge),
        };
      case '3PN':
        return {
          code: isEn ? 'BEDROOMS 2 & 3' : 'PN 2 & PN 3',
          shortTitle: isEn ? 'BEDS 2 & 3' : 'CỤM PN 2 & PN 3',
          name: t('Cụm Phòng Ngủ 2 & Phòng Ngủ 3 Gia Đình', 'Secondary Bedrooms 2 & 3 Wing'),
          area: fmtArea(26.4),
          dims: '6.2m x 4.2m',
          desc: t('Hai phòng ngủ phụ tách biệt cho con cái và khách lưu trú, cửa sổ kính lớn đón sáng.', 'Dual secondary bedrooms for children and guests with wide daylight windows.'),
          lightKey: 'bedroom2' as const,
          lightOn: Boolean(lights.bedroom2 || lights.bedroom3),
        };
      case 'DUPLEX_PENTHOUSE':
        return {
          code: isEn ? 'SKY LOUNGE' : 'THÔNG TẦNG & BAR',
          shortTitle: isEn ? 'DUPLEX LOUNGE' : 'SẢNH THÔNG TẦNG',
          name: t('Sảnh Thông Tầng, Cầu Thang Kính & Hầm Rượu', 'Double-Height Sky Lounge & Wine Gallery'),
          area: fmtArea(54.0),
          dims: '7.8m x 6.9m',
          desc: t('Không gian thông tầng 6.8m kết nối cầu thang kính nổi, quầy bar rượu vang và cụm phòng ngủ tầng trên.', '6.8m double-height gallery with floating glass staircase, wine bar, and upper suites.'),
          lightKey: 'studyLounge' as const,
          lightOn: Boolean(lights.studyLounge || lights.bedroom2),
        };
      default:
        return {
          code: isEn ? 'BEDROOM 2' : 'PN 2',
          shortTitle: isEn ? 'BEDROOM 2' : 'PHÒNG NGỦ 2',
          name: t('Phòng Ngủ 2', 'Bedroom 2'),
          area: fmtArea(12.2),
          dims: '3.6m x 3.4m',
          desc: t('Phòng ngủ phụ hoàn thiện sàn gỗ tự nhiên, cửa sổ đón gió và ánh sáng tự nhiên.', 'Secondary bedroom with natural wood flooring, breezy window, and daylight.'),
          lightKey: 'bedroom2' as const,
          lightOn: Boolean(lights.bedroom2),
        };
    }
  })();

  // Danh Mục Khối Không Gian Căn Hộ Chung Cư (Thích ứng động theo từng loại hình căn hộ: Studio, 1PN, 2PN, 3PN, Duplex)
  const rooms: Record<string, RoomDetails> = {
    foyer: {
      id: 'foyer',
      code: isEn ? 'FOYER' : 'SẢNH',
      name: t('Sảnh Đón & Cửa Vào', 'Entry Foyer & Door'),
      area: fmtArea(archetype === 'STUDIO' ? 2.6 : archetype === '1PN' ? 3.0 : archetype === 'DUPLEX_PENTHOUSE' ? 9.5 : 3.8),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '3.4m x 2.8m' : '1.9m x 1.6m',
      color: '#64748B',
      borderColor: '#94A3B8',
      description: t('Khu vực cửa chính, chốt khóa FaceID thông minh và tủ giày âm tường.', 'Main entrance area with smart FaceID door lock and built-in shoe cabinet.'),
      temperature: 26,
      humidity: 55,
      lightState: true
    },
    commonBath: {
      id: 'commonBath',
      code: hasMasterBath ? (isEn ? 'BATH 2' : 'WC CHUNG') : (isEn ? 'BATHROOM' : 'PHÒNG TẮM'),
      name: hasMasterBath ? t('Phòng Tắm & WC Chung', 'Common Bathroom') : t('Phòng Tắm Kính Đứng Hiện Đại', 'Modern Walk-in Glass Bathroom'),
      area: fmtArea(archetype === 'STUDIO' ? 3.6 : archetype === '1PN' ? 4.0 : archetype === 'DUPLEX_PENTHOUSE' ? 8.5 : 4.2),
      dimensions: '2.1m x 1.9m',
      color: '#06B6D4',
      borderColor: '#67E8F9',
      description: t('Phòng vệ sinh hoàn thiện buồng tắm kính đứng, thiết bị Kohler và cảm biến tràn nước sàn.', 'Bathroom with glass walk-in shower, Kohler fixtures, and floor water leak sensor.'),
      temperature: 25,
      humidity: 65,
      lightState: true
    },
    living: {
      id: 'living',
      code: isEn ? 'LIVING' : 'PHÒNG KHÁCH',
      name: archetype === 'STUDIO'
        ? t('Không Gian Mở Phòng Khách & Nghỉ Ngơi Studio', 'Open-Plan Studio Living & Lounge')
        : archetype === 'DUPLEX_PENTHOUSE'
        ? t('Đại Sảnh Phòng Khách Thông Tầng Panorama', 'Double-Height Panoramic Grand Living Room')
        : t('Phòng Khách & Sinh Hoạt Chung', 'Living & Common Room'),
      area: fmtArea(archetype === 'STUDIO' ? 14.5 : archetype === '1PN' ? 14.8 : archetype === '2PN' ? 22.5 : archetype === '3PN' ? 34.0 : 68.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '9.2m x 7.4m' : archetype === '3PN' ? '6.8m x 5.0m' : '4.6m x 3.4m',
      color: '#C5A880',
      borderColor: '#E2D4BF',
      description: t('Không gian sinh hoạt trung tâm kết nối trực tiếp ban công kính, đèn âm trần Dimmable và điều hòa Daikin Inverter.', 'Central living space connected to glass balcony, dimmable lighting, and Daikin Inverter AC.'),
      temperature: acTemp,
      humidity: 56,
      lightState: lights.livingRoom
    },
    diningKitchen: {
      id: 'diningKitchen',
      code: isEn ? 'KITCHEN' : 'BẾP & ĂN',
      name: archetype === 'DUPLEX_PENTHOUSE'
        ? t('Đảo Bếp Đá Marble & Phòng Ăn Tiệc 10 Ghế', 'Marble Island Kitchen & 10-Seat Dining')
        : t('Khu Vực Bếp Mở & Bàn Ăn', 'Open Kitchen & Dining Area'),
      area: fmtArea(archetype === 'STUDIO' ? 5.2 : archetype === '1PN' ? 5.8 : archetype === '2PN' ? 8.5 : archetype === '3PN' ? 14.0 : 28.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '5.8m x 4.8m' : '3.0m x 2.2m',
      color: '#F59E0B',
      borderColor: '#FDE68A',
      description: t('Hệ tủ bếp hoàn thiện đá thạch anh, bếp từ đôi Hafele, máy hút mùi và cảm biến khói/nhiệt PCCC.', 'Quartz countertop kitchen with Hafele induction hob, hood, and fire safety sensors.'),
      temperature: 26,
      humidity: 52,
      lightState: lights.kitchen
    },
    masterBed: {
      id: 'masterBed',
      code: archetype === 'STUDIO' ? (isEn ? 'SLEEP ZONE' : 'KHU NGỦ') : (isEn ? 'MASTER BR' : 'PN MASTER'),
      name: archetype === 'STUDIO'
        ? t('Khu Giường Ngủ Studio Liền Kề Cửa Sổ Lớn', 'Studio Sleeping Alcove by Picture Window')
        : archetype === 'DUPLEX_PENTHOUSE'
        ? t('Phòng Ngủ Master Suite Tầng Thượng & Phòng Thay Đồ', 'Upper-Level Master Suite & Walk-in Closet')
        : t('Phòng Ngủ Master', 'Master Bedroom'),
      area: fmtArea(archetype === 'STUDIO' ? 6.0 : archetype === '1PN' ? 10.4 : archetype === '2PN' ? 15.8 : archetype === '3PN' ? 22.5 : 36.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '6.5m x 5.5m' : '3.8m x 3.0m',
      color: '#818CF8',
      borderColor: '#C7D2FE',
      description: hasMasterBath
        ? t('Phòng ngủ chính khép kín có WC Master riêng, view thoáng rộng và đèn vàng dịu 2700K.', 'En-suite master bedroom with private bath, panoramic view, and warm 2700K lighting.')
        : t('Không gian nghỉ ngơi yên tĩnh lát sàn gỗ xương cá, cửa kính cách âm 2 lớp Low-E.', 'Restful sleeping space with herringbone wood floor and double-glazed Low-E window.'),
      temperature: acTemp - 1,
      humidity: 58,
      lightState: lights.bedroomMaster
    },
    ...(hasMasterBath
      ? {
          masterBath: {
            id: 'masterBath',
            code: isEn ? 'MASTER BATH' : 'WC MASTER',
            name: archetype === 'DUPLEX_PENTHOUSE'
              ? t('Phòng Tắm Master Bồn Tắm Nằm Jacuzzi', 'Master Spa Bath with Jacuzzi Tub')
              : t('Phòng Tắm & WC Master Khép Kín', 'En-suite Master Bathroom'),
            area: fmtArea(archetype === 'DUPLEX_PENTHOUSE' ? 11.0 : 4.5),
            dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '3.6m x 3.0m' : '2.2m x 2.0m',
            color: '#3B82F6',
            borderColor: '#93C5FD',
            description: t('Phòng tắm riêng khép kín của phòng ngủ Master với vách tắm kính và sen cây nhiệt độ.', 'Private bathroom for master bedroom with glass shower cabin and thermostatic rain shower.'),
            temperature: 25,
            humidity: 62,
            lightState: true
          },
        }
      : {}),
    ...(hasSecondaryZone
      ? {
          secondBed: {
            id: 'secondBed',
            code: secondaryZoneMeta.code,
            name: secondaryZoneMeta.name,
            area: secondaryZoneMeta.area,
            dimensions: secondaryZoneMeta.dims,
            color: '#38BDF8',
            borderColor: '#BAE6FD',
            description: secondaryZoneMeta.desc,
            temperature: 25,
            humidity: 60,
            lightState: secondaryZoneMeta.lightOn
          },
        }
      : {}),
    balcony: {
      id: 'balcony',
      code: archetype === 'DUPLEX_PENTHOUSE' ? (isEn ? 'SKY TERRACE' : 'SÂN VƯỜN SKY') : (isEn ? 'BALCONY' : 'BAN CÔNG'),
      name: archetype === 'DUPLEX_PENTHOUSE'
        ? t('Sân Vườn Thượng Uyển & Hồ Jacuzzi Ngoài Trời', 'Private Sky Garden Terrace & Outdoor Jacuzzi')
        : t('Ban Công Kính & Lô Gia Đón Gió', 'Glass Balcony & Breezy Loggia'),
      area: fmtArea(archetype === 'STUDIO' ? 3.1 : archetype === '1PN' ? 3.8 : archetype === '2PN' ? 6.5 : archetype === '3PN' ? 9.3 : 20.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '8.0m x 2.5m' : '3.6m x 1.2m',
      color: '#10B981',
      borderColor: '#A7F3D0',
      description: t('Ban công lan can kính cường lực hướng công viên nội khu The Tropical, tích hợp rèm tự động và đèn cảnh quan.', 'Tempered glass balcony overlooking The Tropical park with smart motorized blinds and ambient lights.'),
      temperature: 28,
      humidity: 66,
      lightState: lights.balcony
    }
  };

  const activeRoom = rooms[selectedRoom] || rooms['living'];

  const getModeLabel = (mode: ViewMode) => {
    switch (mode) {
      case '3D_BLOCKS': return t('Phối Cảnh Không Gian', '3D Spatial Perspective');
      case '2D_BLUEPRINT': return t('Sơ Đồ Mặt Bằng', '2D Floor Blueprint');
      case '3D_EXPLODED': return t('Khám Phá Từng Phòng', 'Exploded Room View');
    }
  };

  return (
    <div className="w-full bg-[#080B10] border border-[#222B35] rounded-none shadow-2xl flex flex-col overflow-hidden select-none">
      {/* ------------------------------------------------------------- */}
      {/* 1. THANH CÔNG CỤ CHẾ ĐỘ HIỂN THỊ (RESPONSIVE TOÀN DIỆN)      */}
      {/* ------------------------------------------------------------- */}
      <div className="p-2 sm:p-3 bg-[#0D1117] border-b border-[#222B35] flex flex-wrap items-center justify-between gap-2 text-xs">
        {/* Bộ Chuyển Đổi Chế Độ Xem Căn Hộ */}
        <div className="flex items-center gap-1 bg-[#121820] p-1 border border-[#222B35] rounded-none">
          <button
            type="button"
            onClick={() => setViewMode('3D_BLOCKS')}
            className={`px-2.5 sm:px-3 py-1.5 font-bold uppercase tracking-wider text-[10px] sm:text-[10.5px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '3D_BLOCKS'
                ? 'bg-[#C5A880] text-[#0D1117] shadow font-extrabold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Phối Cảnh 3D', '3D View')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('2D_BLUEPRINT')}
            className={`px-2.5 sm:px-3 py-1.5 font-bold uppercase tracking-wider text-[10px] sm:text-[10.5px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '2D_BLUEPRINT'
                ? 'bg-[#C5A880] text-[#0D1117] shadow font-extrabold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Mặt Bằng 2D', '2D Blueprint')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('3D_EXPLODED')}
            className={`px-2.5 sm:px-3 py-1.5 font-bold uppercase tracking-wider text-[10px] sm:text-[10.5px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '3D_EXPLODED'
                ? 'bg-amber-400 text-[#0D1117] shadow font-extrabold'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <SplitSquareVertical className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Tách Khối Phòng', 'Room Explorer')}</span>
          </button>
        </div>

        {/* Cụm Tiện Ích: Kích Thước Đo & Nút Zoom Tương Tác */}
        <div className="flex items-center gap-1.5">
          {/* Nút Bật / Tắt Thước Đo - Chỉ hiển thị khi đang ở chế độ Tách Khối Phòng */}
          {viewMode === '3D_EXPLODED' && (
            <button
              type="button"
              onClick={() => setShowDimensions(!showDimensions)}
              className={`px-2 sm:px-2.5 py-1.5 border rounded-none transition-colors text-[10px] sm:text-[10.5px] flex items-center gap-1.5 ${
                showDimensions 
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300' 
                  : 'bg-[#121820] border-gray-700 text-gray-400 hover:text-gray-200'
              }`}
              title={t('Bật / Tắt thước đo kích thước khi chạm vào phòng', 'Toggle laser dimension ruler')}
            >
              <Grid className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline">{showDimensions ? t('Thước Đo: Bật', 'Ruler: On') : t('Thước Đo: Tắt', 'Ruler: Off')}</span>
            </button>
          )}

          {/* Bộ Điều Khiển Zoom Thông Minh Cho Cả Mobile & Desktop */}
          <div className="flex items-center bg-[#121820] border border-[#222B35] rounded-none overflow-hidden">
            <button 
              type="button" 
              onClick={() => setZoomLevel(prev => Math.max(Number((prev - 0.15).toFixed(2)), 0.6))} 
              className="px-2 py-1.5 text-gray-400 hover:text-white hover:bg-[#1C2533] transition-colors"
              title={t('Thu nhỏ mô hình', 'Zoom out')}
            >
              <Minus className="w-3 h-3" />
            </button>
            <button 
              type="button" 
              onClick={() => setZoomLevel(1)} 
              className="px-2 py-1.5 font-mono text-[9.5px] sm:text-[10px] text-[#C5A880] hover:bg-[#1C2533] transition-colors border-x border-[#222B35]"
              title={t('Khôi phục kích thước chuẩn vừa khung (Fit)', 'Fit model to screen')}
            >
              {Math.round(zoomLevel * 100)}%
            </button>
            <button 
              type="button" 
              onClick={() => setZoomLevel(prev => Math.min(Number((prev + 0.15).toFixed(2)), 1.8))} 
              className="px-2 py-1.5 text-gray-400 hover:text-white hover:bg-[#1C2533] transition-colors"
              title={t('Phóng to mô hình', 'Zoom in')}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 2. KHÔNG GIAN BẢN VẼ / MÔ HÌNH CĂN HỘ CHUNG CƯ                 */}
      {/* ------------------------------------------------------------- */}
      <div 
        ref={containerRef}
        className="relative w-full h-[380px] sm:h-[460px] md:h-[500px] bg-[#05070A] overflow-hidden flex items-center justify-center"
      >
        {/* Lưới Nền Kiến Trúc */}
        <div 
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage: viewMode === '2D_BLUEPRINT'
              ? 'linear-gradient(to right, #0284C7 1px, transparent 1px), linear-gradient(to bottom, #0284C7 1px, transparent 1px)'
              : 'linear-gradient(to right, #1E293B 1px, transparent 1px), linear-gradient(to bottom, #1E293B 1px, transparent 1px)',
            backgroundSize: viewMode === '2D_BLUEPRINT' ? '20px 20px' : '28px 28px'
          }}
        />

        {/* Khung Chiếu Phối Cảnh Không Gian (Tự Co Giãn 100% Khung Chứa Mobile & Desktop) */}
        <div 
          className="relative transition-all duration-700 ease-out transform origin-center flex items-center justify-center shrink-0"
          style={{
            transform: viewMode === '2D_BLUEPRINT'
              ? `perspective(0px) rotateX(0deg) rotateZ(0deg) scale(${finalScale})`
              : `perspective(1400px) rotateX(52deg) rotateZ(-34deg) scale(${finalScale})`
          }}
        >
          <svg
            viewBox="0 0 960 640"
            className="w-[960px] h-[640px] max-w-none drop-shadow-[0_35px_70px_rgba(0,0,0,0.95)] cursor-pointer"
          >
            <defs>
              {/* Sàn Gỗ Tự Nhiên */}
              <pattern id="oakFlooring" width="36" height="18" patternUnits="userSpaceOnUse">
                <rect width="36" height="18" fill="#141820" stroke="#1F2633" strokeWidth="0.8" />
                <line x1="0" y1="9" x2="36" y2="9" stroke="#1F2633" strokeWidth="0.6" />
                <line x1="18" y1="0" x2="18" y2="9" stroke="#1F2633" strokeWidth="0.6" />
              </pattern>

              {/* Sàn Đá Marble */}
              <pattern id="marbleTile" width="32" height="32" patternUnits="userSpaceOnUse">
                <rect width="32" height="32" fill="#0F141C" stroke="#1E2533" strokeWidth="0.8" />
                <circle cx="16" cy="16" r="1.5" fill="#2A3649" />
              </pattern>

              {/* Chiếu Sáng Phòng Khách */}
              <radialGradient id="lightWarmGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFE8B0" stopOpacity="0.8" />
                <stop offset="60%" stopColor="#C5A880" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#C5A880" stopOpacity="0" />
              </radialGradient>

              {/* Chiếu Sáng Phòng Ngủ */}
              <radialGradient id="lightCoolGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#C7D2FE" stopOpacity="0.75" />
                <stop offset="60%" stopColor="#818CF8" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
              </radialGradient>

              {/* Animation Laser Đo Kích Thước Tương Tác Cư Dân */}
              <style>{`
                @keyframes dimDashGrow {
                  0% { stroke-dashoffset: 40; opacity: 0.2; }
                  100% { stroke-dashoffset: 0; opacity: 1; }
                }
                @keyframes dimBadgePop {
                  0% { transform: scale(0.65); opacity: 0; }
                  70% { transform: scale(1.08); opacity: 1; }
                  100% { transform: scale(1); opacity: 1; }
                }
                @keyframes laserPulseGlow {
                  0%, 100% { filter: drop-shadow(0 0 1px #F59E0B); }
                  50% { filter: drop-shadow(0 0 5px #FBBF24); }
                }
                .dim-line-anim {
                  stroke-dasharray: 6 3;
                  stroke-dashoffset: 40;
                  animation: dimDashGrow 0.45s ease-out forwards, laserPulseGlow 2.5s ease-in-out infinite;
                }
                .dim-badge-anim {
                  animation: dimBadgePop 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
                }
              `}</style>
            </defs>

            {/* ======================================================= */}
            {/* 1. KHỐI SẢNH ĐÓN (Foyer: x=50, y=260, w=120, h=140)     */}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('foyer')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(-35, 0)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path d="M 50,400 L 50,412 L 170,412 L 170,400 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
              )}
              <rect
                x="50" y="260" width="120" height="140"
                fill="url(#marbleTile)"
                stroke={selectedRoom === 'foyer' ? '#C5A880' : '#334155'}
                strokeWidth={selectedRoom === 'foyer' ? '3' : '1.5'}
                className="transition-all hover:fill-[#161F2C]"
              />
              {/* CÁNH CỬA CHÍNH CĂN HỘ VÀ CUNG XOAY TƯƠNG TÁC */}
              <path 
                d="M 55,330 A 40,40 0 0,1 95,370" 
                fill="none" 
                stroke={doorAjar ? '#F59E0B' : doorLocked ? '#10B981' : '#38BDF8'} 
                strokeWidth="1.5" 
                strokeDasharray={doorLocked && !doorAjar ? '3 3' : 'none'} 
                className="transition-colors duration-300"
              />
              <line 
                x1="55" 
                y1="330" 
                x2={doorAjar ? 72 : doorLocked ? 55 : 91} 
                y2={doorAjar ? 366 : doorLocked ? 370 : 347} 
                stroke={doorAjar ? '#F59E0B' : doorLocked ? '#10B981' : '#38BDF8'} 
                strokeWidth="3.5" 
                strokeLinecap="round" 
                className="transition-all duration-300"
              />
              <circle cx="55" cy="330" r="3" fill="#C5A880" />

              {/* Huy hiệu cảnh báo khi cửa mở hé */}
              {doorAjar && (
                <g transform="translate(100, 316)" className="animate-pulse">
                  <rect x="-26" y="-8" width="52" height="16" fill="#DC2626" stroke="#FEF08A" strokeWidth="1" />
                  <text x="0" y="3.5" fill="#FFFFFF" fontSize="7" fontWeight="bold" textAnchor="middle">{isEn ? '⚠️ AJAR' : '⚠️ HÉ MỞ'}</text>
                </g>
              )}
              <rect x="115" y="280" width="45" height="25" fill="#1E293B" stroke="#475569" strokeWidth="1" />
              
              {/* Thước đo Dài x Rộng hiển thị khi cư dân click chọn phòng */}
              {isRoomDimVisible('foyer') && (
                <g key={`dim-foyer-${selectedRoom}`}>
                  <AnimatedDimH x1={50} x2={170} y={248} label="1.90 m" />
                  <AnimatedDimV x={36} y1={260} y2={400} label="1.80 m" />
                </g>
              )}

              {/* Thẻ Nhãn Phòng 2 Dòng Gọn Gàng, Không Tràn Viền */}
              <g transform="translate(110, 345)">
                <rect x="-44" y="-16" width="88" height="32" fill="#0A0E17" fillOpacity="0.92" stroke="#64748B" strokeWidth="1.2" />
                <text x="0" y="-3" fill="#E2E8F0" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {isEn ? 'FOYER' : 'SẢNH ĐÓN'}
                </text>
                <text x="0" y="10" fill="#94A3B8" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.foyer.area} m²
                </text>
              </g>
            </g>

            {/* ======================================================= */}
            {/* 2. KHỐI WC CHUNG (commonBath: x=50, y=140, w=120, h=110)*/}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('commonBath')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(-35, -25)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path d="M 50,250 L 50,260 L 170,260 L 170,250 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
              )}
              <rect
                x="50" y="140" width="120" height="110"
                fill="url(#marbleTile)"
                stroke={selectedRoom === 'commonBath' ? '#06B6D4' : '#334155'}
                strokeWidth={selectedRoom === 'commonBath' ? '3' : '1.5'}
                className="transition-all hover:fill-[#12242E]"
              />
              <rect x="60" y="150" width="42" height="42" fill="#0E2330" stroke="#06B6D4" strokeWidth="1.2" strokeDasharray="3 2" />
              <circle cx="81" cy="171" r="5" fill="#38BDF8" opacity="0.8" />
              <rect x="115" y="150" width="38" height="22" fill="#1E293B" stroke="#64748B" />
              <circle cx="134" cy="161" r="6" fill="#F8FAFC" />
              <rect x="120" y="200" width="30" height="38" fill="#1E293B" stroke="#64748B" />

              {/* Thước đo Dài x Rộng hiển thị khi cư dân click chọn phòng */}
              {isRoomDimVisible('commonBath') && (
                <g key={`dim-commonBath-${selectedRoom}`}>
                  <AnimatedDimH x1={50} x2={170} y={126} label="2.00 m" />
                  <AnimatedDimV x={36} y1={140} y2={250} label="1.90 m" />
                </g>
              )}

              <g transform="translate(110, 205)">
                <rect x="-44" y="-16" width="88" height="32" fill="#0A0E17" fillOpacity="0.92" stroke="#06B6D4" strokeWidth="1.2" />
                <text x="0" y="-3" fill="#06B6D4" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {hasMasterBath ? (isEn ? 'COMMON BATH' : 'WC CHUNG') : (isEn ? 'BATHROOM' : 'PHÒNG TẮM')}
                </text>
                <text x="0" y="10" fill="#67E8F9" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.commonBath.area} m²
                </text>
              </g>
            </g>

            {/* ======================================================= */}
            {/* 3. KHỐI PHÒNG KHÁCH (Living: x=180, y=90, w=320, h=270) */}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('living')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(0, -30)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path d="M 180,360 L 180,372 L 500,372 L 500,360 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
              )}
              <rect
                x="180" y="90" width="320" height="270"
                fill="url(#oakFlooring)"
                stroke={selectedRoom === 'living' ? '#C5A880' : '#334155'}
                strokeWidth={selectedRoom === 'living' ? '3' : '1.5'}
                className="transition-all hover:fill-[#1B202B]"
              />

              {lights.livingRoom && viewMode !== '2D_BLUEPRINT' && (
                <ellipse cx="340" cy="225" ry="110" fill="url(#lightWarmGlow)" pointerEvents="none" />
              )}

              {/* Nội thất cơ bản phòng khách */}
              <rect x="230" y="195" width="145" height="44" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
              <rect x="230" y="239" width="44" height="52" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
              <rect x="300" y="255" width="68" height="34" fill="#C5A880" stroke="#E2D4BF" strokeWidth="1.5" opacity="0.95" />
              <rect x="470" y="170" width="18" height="115" fill="#0D1117" stroke="#475569" strokeWidth="1.2" />
              <line x1="477" y1="185" x2="477" y2="270" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />

              {/* Bàn Ăn Tiếp Giáp */}
              <rect x="230" y="120" width="90" height="42" fill="#1E293B" stroke="#C5A880" strokeWidth="1.2" />
              <circle cx="245" cy="112" r="5" fill="#475569" />
              <circle cx="275" cy="112" r="5" fill="#475569" />
              <circle cx="305" cy="112" r="5" fill="#475569" />
              <circle cx="245" cy="170" r="5" fill="#475569" />
              <circle cx="275" cy="170" r="5" fill="#475569" />
              <circle cx="305" cy="170" r="5" fill="#475569" />

              {/* Thước đo Dài x Rộng hiển thị khi cư dân click chọn phòng */}
              {isRoomDimVisible('living') && (
                <g key={`dim-living-${selectedRoom}`}>
                  <AnimatedDimH x1={180} x2={500} y={76} label="5.60 m" />
                  <AnimatedDimV x={166} y1={90} y2={360} label="4.40 m" />
                </g>
              )}

              <g transform="translate(340, 310)">
                <rect x="-58" y="-17" width="116" height="34" fill="#0A0E17" fillOpacity="0.92" stroke="#C5A880" strokeWidth="1.5" />
                <text x="0" y="-3" fill="#C5A880" fontSize="9.5" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {archetype === 'STUDIO' ? 'STUDIO LIVING' : archetype === 'DUPLEX_PENTHOUSE' ? (isEn ? 'GRAND LIVING' : 'SẢNH KHÁCH') : (isEn ? 'LIVING ROOM' : 'PHÒNG KHÁCH')}
                </text>
                <text x="0" y="10" fill="#FDE68A" fontSize="9" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.living.area} m²
                </text>
              </g>
            </g>

            {/* ======================================================= */}
            {/* 4. KHỐI BẾP & BÀN ĂN (Kitchen: x=180, y=370, w=320, h=180)*/}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('diningKitchen')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(0, 30)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path d="M 180,550 L 180,562 L 500,562 L 500,550 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
              )}
              <rect
                x="180" y="370" width="320" height="180"
                fill="url(#marbleTile)"
                stroke={selectedRoom === 'diningKitchen' ? '#F59E0B' : '#334155'}
                strokeWidth={selectedRoom === 'diningKitchen' ? '3' : '1.5'}
                className="transition-all hover:fill-[#211E18]"
              />

              {lights.kitchen && viewMode !== '2D_BLUEPRINT' && (
                <ellipse cx="340" cy="450" ry="65" fill="url(#lightWarmGlow)" pointerEvents="none" opacity="0.65" />
              )}

              <rect x="235" y="405" width="135" height="42" fill="#1E293B" stroke="#F59E0B" strokeWidth="1.5" />
              <circle cx="260" cy="465" r="7" fill="#C5A880" />
              <circle cx="300" cy="465" r="7" fill="#C5A880" />
              <circle cx="340" cy="465" r="7" fill="#C5A880" />

              <rect x="440" y="395" width="46" height="95" fill="#0D1117" stroke="#64748B" strokeWidth="1" />
              <circle cx="463" cy="420" r="8" fill="#EF4444" opacity="0.85" />
              <circle cx="463" cy="445" r="6" fill="#EF4444" opacity="0.7" />
              <rect x="450" y="465" width="26" height="18" fill="#334155" />

              {/* Thước đo Dài x Rộng hiển thị khi cư dân click chọn phòng */}
              {isRoomDimVisible('diningKitchen') && (
                <g key={`dim-diningKitchen-${selectedRoom}`}>
                  <AnimatedDimH x1={180} x2={500} y={566} label="3.00 m" />
                  <AnimatedDimV x={166} y1={370} y2={550} label="2.50 m" />
                </g>
              )}

              <g transform="translate(340, 515)">
                <rect x="-54" y="-17" width="108" height="34" fill="#0A0E17" fillOpacity="0.92" stroke="#F59E0B" strokeWidth="1.2" />
                <text x="0" y="-3" fill="#F59E0B" fontSize="9.5" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {isEn ? 'KITCHEN' : 'BẾP & BÀN ĂN'}
                </text>
                <text x="0" y="10" fill="#FDE68A" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.diningKitchen.area} m²
                </text>
              </g>
            </g>

            {/* ======================================================= */}
            {/* 5. KHỐI PHÒNG NGỦ MASTER / SLEEP ZONE                    */}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('masterBed')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(30, -30)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path
                  d={`M 510,${hasSecondaryZone ? 290 : 450} L 510,${hasSecondaryZone ? 302 : 462} L ${hasMasterBath ? 780 : 910},${hasSecondaryZone ? 302 : 462} L ${hasMasterBath ? 780 : 910},${hasSecondaryZone ? 290 : 450} Z`}
                  fill="#0A0E17"
                  stroke="#334155"
                  strokeWidth="1"
                />
              )}
              <rect
                x="510"
                y="90"
                width={hasMasterBath ? '270' : '400'}
                height={hasSecondaryZone ? '200' : '360'}
                fill="url(#oakFlooring)"
                stroke={selectedRoom === 'masterBed' ? '#818CF8' : '#334155'}
                strokeWidth={selectedRoom === 'masterBed' ? '3' : '1.5'}
                className="transition-all hover:fill-[#1D2133]"
              />

              {lights.bedroomMaster && viewMode !== '2D_BLUEPRINT' && (
                <ellipse cx={hasMasterBath ? '645' : '710'} cy={hasSecondaryZone ? '190' : '240'} rx={hasMasterBath ? '100' : '150'} ry={hasSecondaryZone ? '75' : '120'} fill="url(#lightCoolGlow)" pointerEvents="none" />
              )}

              <rect x={hasMasterBath ? '585' : '645'} y="120" width="125" height="108" fill="#1E293B" stroke="#818CF8" strokeWidth="1.5" />
              <rect x={hasMasterBath ? '597' : '658'} y="130" width="40" height="20" fill="#F1F5F9" opacity="0.9" />
              <rect x={hasMasterBath ? '652' : '715'} y="130" width="40" height="20" fill="#F1F5F9" opacity="0.9" />
              <rect x={hasMasterBath ? '555' : '615'} y="135" width="22" height="20" fill="#334155" stroke="#64748B" />
              <rect x={hasMasterBath ? '720' : '780'} y="135" width="22" height="20" fill="#334155" stroke="#64748B" />
              <rect x="525" y={hasSecondaryZone ? '240' : '375'} width={hasMasterBath ? '150' : '220'} height="28" fill="#1E293B" stroke="#64748B" />

              {isRoomDimVisible('masterBed') && (
                <g key={`dim-masterBed-${selectedRoom}`}>
                  <AnimatedDimH x1={510} x2={hasMasterBath ? 780 : 910} y={76} label={archetype === 'DUPLEX_PENTHOUSE' ? '6.50 m' : '3.80 m'} />
                  <AnimatedDimV x={hasMasterBath ? 788 : 922} y1={90} y2={hasSecondaryZone ? 290 : 450} label={archetype === 'DUPLEX_PENTHOUSE' ? '5.50 m' : '3.00 m'} />
                </g>
              )}

              <g transform={`translate(${hasMasterBath ? 645 : 710}, ${hasSecondaryZone ? 260 : 340})`}>
                <rect x="-56" y="-17" width="112" height="34" fill="#0A0E17" fillOpacity="0.92" stroke="#818CF8" strokeWidth="1.2" />
                <text x="0" y="-3" fill="#818CF8" fontSize="9.5" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {archetype === 'STUDIO' ? (isEn ? 'SLEEP ZONE' : 'KHU GIƯỜNG NGỦ') : (isEn ? 'MASTER BED' : 'PN MASTER')}
                </text>
                <text x="0" y="10" fill="#C7D2FE" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.masterBed.area} m²
                </text>
              </g>
            </g>

            {/* ======================================================= */}
            {/* 6. KHỐI WC MASTER (chỉ hiển thị với căn 2PN, 3PN, Duplex)*/}
            {/* ======================================================= */}
            {hasMasterBath && rooms.masterBath && (
              <g 
                onClick={() => setSelectedRoom('masterBath')}
                className="transition-all duration-300 group"
                transform={viewMode === '3D_EXPLODED' ? 'translate(55, -30)' : 'translate(0, 0)'}
              >
                {viewMode === '3D_BLOCKS' && (
                  <path d="M 790,290 L 790,302 L 910,302 L 910,290 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
                )}
                <rect
                  x="790" y="90" width="120" height="200"
                  fill="url(#marbleTile)"
                  stroke={selectedRoom === 'masterBath' ? '#3B82F6' : '#334155'}
                  strokeWidth={selectedRoom === 'masterBath' ? '3' : '1.5'}
                  className="transition-all hover:fill-[#122338]"
                />

                <rect x="805" y="110" width="90" height="42" fill="#0D1117" stroke="#3B82F6" strokeWidth="1.5" />
                <circle cx="825" cy="131" r="4" fill="#60A5FA" />
                <rect x="815" y="170" width="70" height="24" fill="#1E293B" stroke="#64748B" />
                <circle cx="850" cy="182" r="6" fill="#FFFFFF" />
                <rect x="830" y="220" width="40" height="45" fill="#1E293B" stroke="#64748B" />

                {isRoomDimVisible('masterBath') && (
                  <g key={`dim-masterBath-${selectedRoom}`}>
                    <AnimatedDimH x1={790} x2={910} y={76} label="2.20 m" />
                    <AnimatedDimV x={922} y1={90} y2={290} label="2.00 m" />
                  </g>
                )}

                <g transform="translate(850, 260)">
                  <rect x="-44" y="-16" width="88" height="32" fill="#0A0E17" fillOpacity="0.92" stroke="#3B82F6" strokeWidth="1.2" />
                  <text x="0" y="-3" fill="#60A5FA" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                    {isEn ? 'MASTER BATH' : 'WC MASTER'}
                  </text>
                  <text x="0" y="10" fill="#93C5FD" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                    {rooms.masterBath.area} m²
                  </text>
                </g>
              </g>
            )}

            {/* ======================================================= */}
            {/* 7. KHỐI PHỤ ĐA HÌNH (1PN+: Góc đa năng | 2PN: PN 2 | 3PN: PN 2 & 3 | Duplex: Sảnh thông tầng) */}
            {/* ======================================================= */}
            {hasSecondaryZone && rooms.secondBed && (
              <g 
                onClick={() => setSelectedRoom('secondBed')}
                className="transition-all duration-300 group"
                transform={viewMode === '3D_EXPLODED' ? 'translate(30, 5)' : 'translate(0, 0)'}
              >
                {viewMode === '3D_BLOCKS' && (
                  <path
                    d={`M 510,450 L 510,462 L ${hasMasterBath ? 780 : 910},462 L ${hasMasterBath ? 780 : 910},450 Z`}
                    fill="#0A0E17"
                    stroke="#334155"
                    strokeWidth="1"
                  />
                )}
                <rect
                  x="510"
                  y="300"
                  width={hasMasterBath ? '270' : '400'}
                  height="150"
                  fill="url(#oakFlooring)"
                  stroke={selectedRoom === 'secondBed' ? '#38BDF8' : '#334155'}
                  strokeWidth={selectedRoom === 'secondBed' ? '3' : '1.5'}
                  className="transition-all hover:fill-[#1A2533]"
                />

                {secondaryZoneMeta.lightOn && viewMode !== '2D_BLUEPRINT' && (
                  <ellipse cx={hasMasterBath ? '645' : '710'} cy="375" ry="60" fill="url(#lightCoolGlow)" pointerEvents="none" />
                )}

                {archetype === '1PN' ? (
                  <>
                    {/* Bàn làm việc / đọc sách & sofa bed 1PN+ */}
                    <rect x="540" y="320" width="130" height="36" fill="#1E293B" stroke="#C5A880" strokeWidth="1.4" />
                    <rect x="720" y="320" width="150" height="75" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.4" />
                  </>
                ) : archetype === '3PN' ? (
                  <>
                    {/* Vách ngăn đôi PN 2 & PN 3 */}
                    <line x1="645" y1="300" x2="645" y2="450" stroke="#475569" strokeWidth="2" strokeDasharray="4 2" />
                    <rect x="528" y="322" width="95" height="72" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.4" />
                    <rect x="664" y="322" width="95" height="72" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.4" />
                  </>
                ) : archetype === 'DUPLEX_PENTHOUSE' ? (
                  <>
                    {/* Cầu thang kính thông tầng & Quầy rượu vang */}
                    <rect x="530" y="318" width="110" height="32" fill="#1E293B" stroke="#C5A880" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5].map((step) => (
                      <rect key={step} x={665 + step * 16} y="320" width="13" height="90" fill="#1E293B" stroke="#38BDF8" strokeWidth="1" />
                    ))}
                  </>
                ) : (
                  <>
                    <rect x="655" y="325" width="105" height="85" fill="#1E293B" stroke="#38BDF8" strokeWidth="1.5" />
                    <rect x="670" y="333" width="75" height="18" fill="#F1F5F9" opacity="0.9" />
                    <rect x="530" y="325" width="80" height="35" fill="#334155" stroke="#64748B" />
                  </>
                )}

                {isRoomDimVisible('secondBed') && (
                  <g key={`dim-secondBed-${selectedRoom}`}>
                    <AnimatedDimH x1={510} x2={hasMasterBath ? 780 : 910} y={286} label={secondaryZoneMeta.dims.split('x')[0].trim()} />
                    <AnimatedDimV x={hasMasterBath ? 788 : 922} y1={300} y2={450} label={secondaryZoneMeta.dims.split('x')[1]?.trim() || '2.8m'} />
                  </g>
                )}

                <g transform="translate(595, 420)">
                  <rect x="-58" y="-17" width="116" height="34" fill="#0A0E17" fillOpacity="0.92" stroke="#38BDF8" strokeWidth="1.2" />
                  <text x="0" y="-3" fill="#38BDF8" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.04em">
                    {secondaryZoneMeta.shortTitle}
                  </text>
                  <text x="0" y="10" fill="#BAE6FD" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                    {rooms.secondBed.area} m²
                  </text>
                </g>
              </g>
            )}

            {/* ======================================================= */}
            {/* 8. KHỐI BAN CÔNG & LÔ GIA (Balcony: x=510, y=460, w=400, h=90)*/}
            {/* ======================================================= */}
            <g 
              onClick={() => setSelectedRoom('balcony')}
              className="transition-all duration-300 group"
              transform={viewMode === '3D_EXPLODED' ? 'translate(30, 35)' : 'translate(0, 0)'}
            >
              {viewMode === '3D_BLOCKS' && (
                <path d="M 510,550 L 510,562 L 910,562 L 910,550 Z" fill="#0A0E17" stroke="#334155" strokeWidth="1" />
              )}
              <rect
                x="510" y="460" width="400" height="90"
                fill="url(#marbleTile)"
                stroke={selectedRoom === 'balcony' ? '#10B981' : '#334155'}
                strokeWidth={selectedRoom === 'balcony' ? '3' : '1.5'}
                className="transition-all hover:fill-[#142B23]"
              />

              {lights.balcony && viewMode !== '2D_BLUEPRINT' && (
                <ellipse cx="710" cy="505" ry="35" fill="url(#lightWarmGlow)" pointerEvents="none" opacity="0.55" />
              )}

              <line x1="910" y1="460" x2="910" y2="550" stroke="#38BDF8" strokeWidth="3.5" strokeDasharray="6 3" opacity="0.9" />
              <line x1="510" y1="550" x2="910" y2="550" stroke="#38BDF8" strokeWidth="3.5" strokeDasharray="6 3" opacity="0.9" />

              <circle cx="545" cy="505" r="14" fill="#10B981" opacity="0.75" />
              <circle cx="580" cy="505" r="10" fill="#10B981" opacity="0.75" />
              <rect x="670" y="485" width="95" height="38" fill="#1E293B" stroke="#10B981" strokeWidth="1.5" />

              {/* Rèm Ban Công Thông Minh */}
              <line
                x1="510"
                y1="460"
                x2="910"
                y2="460"
                stroke={curtainsOpen ? '#C5A880' : '#475569'}
                strokeWidth={curtainsOpen ? '3' : '6'}
                strokeDasharray={curtainsOpen ? '8 4' : '0'}
              />

              {/* Thước đo Dài x Rộng hiển thị khi cư dân click chọn phòng */}
              {isRoomDimVisible('balcony') && (
                <g key={`dim-balcony-${selectedRoom}`}>
                  <AnimatedDimH x1={510} x2={910} y={566} label="4.50 m" />
                  <AnimatedDimV x={922} y1={460} y2={550} label="1.50 m" />
                </g>
              )}

              <g transform="translate(830, 515)">
                <rect x="-48" y="-16" width="96" height="32" fill="#0A0E17" fillOpacity="0.92" stroke="#10B981" strokeWidth="1.2" />
                <text x="0" y="-3" fill="#10B981" fontSize="9" fontWeight="bold" textAnchor="middle" fontFamily="system-ui, sans-serif" letterSpacing="0.05em">
                  {rooms.balcony.code}
                </text>
                <text x="0" y="10" fill="#A7F3D0" fontSize="8.5" fontWeight="600" textAnchor="middle" fontFamily="system-ui, sans-serif">
                  {rooms.balcony.area} m²
                </text>
              </g>
            </g>

            {/* BIỂU TƯỢNG TƯƠNG TÁC THIẾT BỊ TRỰC TIẾP (CƯ DÂN CLICK THAO TÁC THẬT) */}
            {canControl && (
              <g className="pointer-events-auto">
                {/* 1. Cụm Điều Hòa Trung Tâm Daikin (Phòng Khách) */}
                <g 
                  transform="translate(480, 115)" 
                  className="cursor-pointer group" 
                  onClick={onToggleAC}
                >
                  <circle cx="0" cy="0" r="14" fill={acPower ? '#0284C7' : '#334155'} stroke={acPower ? '#38BDF8' : '#64748B'} strokeWidth="1.8" className="transition-colors" />
                  <text x="0" y="4" fill="#FFFFFF" fontSize="8.5" fontWeight="bold" textAnchor="middle" fontFamily="monospace">AC</text>
                  
                  {/* Nhãn trạng thái nhiệt độ */}
                  <rect x="18" y="-10" width={acPower ? 42 : 32} height="20" fill="#0D1117" fillOpacity="0.9" stroke={acPower ? '#38BDF8' : '#64748B'} strokeWidth="1" />
                  <text x={acPower ? 39 : 34} y="4" fill={acPower ? '#38BDF8' : '#94A3B8'} fontSize="8" fontWeight="bold" textAnchor="middle" fontFamily="monospace">
                    {acPower ? `${acTemp}°C` : 'OFF'}
                  </text>

                  {/* Luồng gió điều hòa Cyan */}
                  {acPower && (
                    <g className="opacity-90">
                      <path d="M -16, -2 C -30, -5 -45, 0 -60, -2" fill="none" stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 3" />
                      <path d="M -16, 5 C -32, 2 -48, 8 -65, 5" fill="none" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" />
                    </g>
                  )}
                </g>

                {/* 2. Chốt Khóa FaceID Cửa Chính (Sảnh Vào) */}
                <g 
                  transform="translate(55, 330)" 
                  className="cursor-pointer group" 
                  onClick={onToggleDoor}
                >
                  <circle 
                    cx="0" 
                    cy="0" 
                    r="14" 
                    fill={doorAjar ? '#D97706' : doorLocked ? '#059669' : '#DC2626'} 
                    stroke="#FFFFFF" 
                    strokeWidth="1.8" 
                    className="transition-colors" 
                  />
                  <text x="0" y="4" fill="#FFFFFF" fontSize="7" fontWeight="bold" textAnchor="middle">
                    {doorAjar ? 'AJAR' : doorLocked ? 'LOCK' : 'OPEN'}
                  </text>
                </g>

                {/* 3. Công Tắc Rèm Cửa Ban Công */}
                <g 
                  transform="translate(715, 460)" 
                  className="cursor-pointer group" 
                  onClick={onToggleCurtains}
                >
                  <circle cx="0" cy="0" r="13" fill={curtainsOpen ? '#D97706' : '#334155'} stroke="#FFFFFF" strokeWidth="1.8" className="transition-colors" />
                  <text x="0" y="4" fill="#FFFFFF" fontSize="7.5" fontWeight="bold" textAnchor="middle">{isEn ? 'CURTAIN' : 'RÈM'}</text>
                </g>

                {/* 4. Bóng Đèn Chiếu Sáng Từng Phòng (Click Bật / Tắt Ngay) */}
                {/* Đèn Phòng Khách */}
                <g 
                  transform="translate(340, 225)" 
                  className="cursor-pointer" 
                  onClick={() => onToggleLight?.('livingRoom')}
                >
                  <circle cx="0" cy="0" r="11" fill={lights.livingRoom ? '#C5A880' : '#1E293B'} stroke={lights.livingRoom ? '#FFE8B0' : '#475569'} strokeWidth="1.5" />
                  <text x="0" y="3.5" fill={lights.livingRoom ? '#0D1117' : '#94A3B8'} fontSize="8" fontWeight="bold" textAnchor="middle">💡</text>
                </g>

                {/* Đèn PN Master */}
                <g 
                  transform={`translate(${hasMasterBath ? 645 : 710}, ${hasSecondaryZone ? 190 : 240})`} 
                  className="cursor-pointer" 
                  onClick={() => onToggleLight?.('bedroomMaster')}
                >
                  <circle cx="0" cy="0" r="11" fill={lights.bedroomMaster ? '#818CF8' : '#1E293B'} stroke={lights.bedroomMaster ? '#C7D2FE' : '#475569'} strokeWidth="1.5" />
                  <text x="0" y="3.5" fill={lights.bedroomMaster ? '#0D1117' : '#94A3B8'} fontSize="8" fontWeight="bold" textAnchor="middle">💡</text>
                </g>

                {/* Đèn Không Gian Phụ (Góc đa năng 1PN+ / PN 2 / PN 2&3 / Sảnh thông tầng) */}
                {hasSecondaryZone && (
                  <g 
                    transform={`translate(${hasMasterBath ? 645 : 710}, 365)`} 
                    className="cursor-pointer" 
                    onClick={() => onToggleLight?.(secondaryZoneMeta.lightKey)}
                  >
                    <circle cx="0" cy="0" r="10" fill={secondaryZoneMeta.lightOn ? '#38BDF8' : '#1E293B'} stroke={secondaryZoneMeta.lightOn ? '#BAE6FD' : '#475569'} strokeWidth="1.5" />
                    <text x="0" y="3.5" fill={secondaryZoneMeta.lightOn ? '#0D1117' : '#94A3B8'} fontSize="7.5" fontWeight="bold" textAnchor="middle">💡</text>
                  </g>
                )}

                {/* Đèn Bếp */}
                <g 
                  transform="translate(300, 420)" 
                  className="cursor-pointer" 
                  onClick={() => onToggleLight?.('kitchen')}
                >
                  <circle cx="0" cy="0" r="10" fill={lights.kitchen ? '#F59E0B' : '#1E293B'} stroke={lights.kitchen ? '#FDE68A' : '#475569'} strokeWidth="1.5" />
                  <text x="0" y="3.5" fill={lights.kitchen ? '#0D1117' : '#94A3B8'} fontSize="7.5" fontWeight="bold" textAnchor="middle">💡</text>
                </g>

                {/* Đèn Ban Công */}
                <g 
                  transform="translate(620, 505)" 
                  className="cursor-pointer" 
                  onClick={() => onToggleLight?.('balcony')}
                >
                  <circle cx="0" cy="0" r="10" fill={lights.balcony ? '#10B981' : '#1E293B'} stroke={lights.balcony ? '#A7F3D0' : '#475569'} strokeWidth="1.5" />
                  <text x="0" y="3.5" fill={lights.balcony ? '#0D1117' : '#94A3B8'} fontSize="7.5" fontWeight="bold" textAnchor="middle">💡</text>
                </g>
              </g>
            )}
          </svg>
        </div>

        {/* HUD Góc Trên Bên Trái (Co giãn linh hoạt, không cản trở thao tác chạm trên mobile) */}
        <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 bg-[#0D1117]/95 border border-[#222B35] px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[9px] sm:text-[10px] space-y-0.5 sm:space-y-1 backdrop-blur-md rounded-none shadow-xl max-w-[calc(100%-6rem)] pointer-events-none">
          <div className="text-white font-bold flex items-center gap-1.5 truncate">
            <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 shrink-0"></span>
            <span className="truncate">{t('Căn Hộ', 'Apartment')} {apartmentCode} ({clearArea} m² • {apartmentType})</span>
          </div>
          <div className="text-gray-300 font-mono truncate">
            {t('Chế độ:', 'Mode:')} <strong className="text-[#C5A880]">{getModeLabel(viewMode)}</strong>
          </div>
        </div>

        {/* Gợi ý tương tác cư dân */}
        <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 bg-[#1C2533]/90 border border-[#C5A880]/60 px-2.5 py-1 text-[9px] sm:text-[10px] text-[#C5A880] font-mono rounded-none backdrop-blur-md pointer-events-none">
          {viewMode === '3D_EXPLODED' 
            ? t('✨ Chạm vào phòng để xem kích thước Dài × Rộng', '✨ Tap a room to view length × width dimensions') 
            : t('💡 Chạm vào phòng hoặc thiết bị (💡 Điều Hòa 🔒) để thao tác', '💡 Tap a room or device (💡 AC 🔒) to interact')}
        </div>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. BẢNG THÔNG TIN PHÒNG & THIẾT BỊ CĂN HỘ                     */}
      {/* ------------------------------------------------------------- */}
      {activeRoom && (
        <div className="p-3 sm:p-4 bg-[#0D1117] border-t border-[#222B35] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          {/* Thông Tin Không Gian Căn Hộ */}
          <div className="space-y-1 min-w-0">
            <div className="text-[10.5px] uppercase tracking-wider text-gray-400 font-mono flex items-center gap-2 flex-wrap">
              <span>{t('Không Gian Đang Chọn:', 'Selected Space:')}</span>
              <span className="text-[#C5A880] font-bold font-mono px-2 py-0.5 bg-[#1C2533] border border-[#2D3748] rounded-none">
                {activeRoom.code}
              </span>
              <span className="text-white font-bold text-sm ml-1 truncate">{activeRoom.name}</span>
            </div>
            <div className="text-xs text-gray-300">
              {t('Diện tích sử dụng:', 'Usable Area:')} <strong className="text-[#C5A880]">{activeRoom.area} m²</strong> • {t('Kích thước thực tế:', 'Dimensions:')} <strong>{activeRoom.dimensions}</strong>
            </div>
            <div className="text-xs text-gray-400 break-words">
              {activeRoom.description}
            </div>
          </div>

          {/* Quyền Thao Tác: CHỈ XUẤT HIỆN KHI ĐĂNG NHẬP VÀO TRANG QUẢN LÝ CĂN HỘ CỦA MÌNH */}
          {canControl ? (
            <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
              {/* 1. Điều khiển Đèn theo từng phòng */}
              {(selectedRoom === 'living' || selectedRoom === 'masterBed' || selectedRoom === 'secondBed' || selectedRoom === 'diningKitchen' || selectedRoom === 'balcony') && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedRoom === 'living') onToggleLight?.('livingRoom');
                    else if (selectedRoom === 'masterBed') onToggleLight?.('bedroomMaster');
                    else if (selectedRoom === 'secondBed') onToggleLight?.(secondaryZoneMeta.lightKey);
                    else if (selectedRoom === 'diningKitchen') onToggleLight?.('kitchen');
                    else if (selectedRoom === 'balcony') onToggleLight?.('balcony');
                  }}
                  className={`h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 shadow-sm ${
                    (selectedRoom === 'living' && lights.livingRoom) ||
                    (selectedRoom === 'masterBed' && lights.bedroomMaster) ||
                    (selectedRoom === 'secondBed' && secondaryZoneMeta.lightOn) ||
                    (selectedRoom === 'diningKitchen' && lights.kitchen) ||
                    (selectedRoom === 'balcony' && lights.balcony)
                      ? 'bg-[#C5A880] text-[#0D1117] hover:bg-[#D6BC96]'
                      : 'bg-[#161B22] text-gray-300 border border-[#2B3544] hover:border-[#C5A880] hover:text-white'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {selectedRoom === 'living'
                      ? (lights.livingRoom ? t('Tắt Đèn Phòng Khách', 'Turn Off Living Light') : t('Bật Đèn Phòng Khách', 'Turn On Living Light'))
                      : selectedRoom === 'masterBed'
                      ? (lights.bedroomMaster ? t('Tắt Đèn Phòng Ngủ', 'Turn Off Bedroom Light') : t('Bật Đèn Phòng Ngủ', 'Turn On Bedroom Light'))
                      : selectedRoom === 'secondBed'
                      ? (secondaryZoneMeta.lightOn ? t(`Tắt Đèn ${secondaryZoneMeta.shortTitle}`, 'Turn Off Zone Light') : t(`Bật Đèn ${secondaryZoneMeta.shortTitle}`, 'Turn On Zone Light'))
                      : selectedRoom === 'diningKitchen'
                      ? (lights.kitchen ? t('Tắt Đèn Bếp Ăn', 'Turn Off Kitchen Light') : t('Bật Đèn Bếp Ăn', 'Turn On Kitchen Light'))
                      : (lights.balcony ? t('Tắt Đèn Ban Công', 'Turn Off Balcony Light') : t('Bật Đèn Ban Công', 'Turn On Balcony Light'))}
                  </span>
                </button>
              )}

              {/* 2. Điều khiển Điều Hòa khi chọn Phòng Khách */}
              {selectedRoom === 'living' && onToggleAC && (
                <div className={`h-9 inline-flex items-stretch rounded-none border transition-all shadow-sm overflow-hidden ${
                  acPower
                    ? 'bg-[#0E1724] border-sky-500/40'
                    : 'bg-[#161B22] border-[#2B3544]'
                }`}>
                  <button
                    type="button"
                    onClick={onToggleAC}
                    className={`h-full px-3 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                      acPower
                        ? 'bg-sky-500 hover:bg-sky-400 text-white'
                        : 'text-gray-300 hover:text-white hover:bg-white/5'
                    }`}
                    title={acPower ? t('Bấm để tắt điều hòa', 'Turn off AC') : t('Bấm để bật điều hòa', 'Turn on AC')}
                  >
                    <Wind className={`w-3.5 h-3.5 ${acPower ? 'animate-pulse' : 'text-gray-400'}`} />
                    <span>{acPower ? t('Điều Hòa: Bật', 'AC: On') : t('Bật Điều Hòa', 'Turn On AC')}</span>
                  </button>

                  {acPower && onChangeTemp && (
                    <div className="h-full flex items-center px-2 gap-1.5 border-l border-sky-500/40 bg-[#0A131F]">
                      <button
                        type="button"
                        onClick={() => onChangeTemp(-1)}
                        className="w-5 h-5 rounded-none bg-[#162334] hover:bg-sky-500 hover:text-white text-sky-300 border border-sky-500/30 flex items-center justify-center text-xs font-bold transition-all active:scale-95"
                        title={t('Giảm 1°C', 'Decrease 1°C')}
                      >
                        -
                      </button>
                      <span className="font-mono text-xs font-extrabold text-sky-400 px-1 min-w-[34px] text-center tracking-tight">
                        {acTemp}°C
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeTemp(1)}
                        className="w-5 h-5 rounded-none bg-[#162334] hover:bg-sky-500 hover:text-white text-sky-300 border border-sky-500/30 flex items-center justify-center text-xs font-bold transition-all active:scale-95"
                        title={t('Tăng 1°C', 'Increase 1°C')}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 3. Điều khiển Rèm khi chọn Ban Công */}
              {selectedRoom === 'balcony' && (
                <button
                  type="button"
                  onClick={onToggleCurtains}
                  className={`h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 shadow-sm ${
                    curtainsOpen
                      ? 'bg-[#C5A880] text-[#0D1117] hover:bg-[#D6BC96]'
                      : 'bg-[#161B22] text-gray-300 border border-[#2B3544] hover:border-[#C5A880] hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{curtainsOpen ? t('Đóng Rèm Ban Công', 'Close Balcony Blinds') : t('Mở Rèm Ban Công', 'Open Balcony Blinds')}</span>
                </button>
              )}

              {/* 4. Điều khiển Khóa & Cảm Biến Cửa khi chọn Sảnh */}
              {selectedRoom === 'foyer' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleDoor}
                    className={`h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 shadow-sm ${
                      doorLocked 
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500 border border-emerald-500/40' 
                        : 'bg-rose-600 text-white hover:bg-rose-500 border border-rose-500/40'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{doorLocked ? t('Đang Khóa Chốt (Bấm Mở)', 'Locked (Click to Unlock)') : t('Đang Mở (Bấm Khóa)', 'Unlocked (Click to Lock)')}</span>
                  </button>

                  {onToggleDoorAjar && (
                    <button
                      type="button"
                      onClick={onToggleDoorAjar}
                      className={`h-9 px-3 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-1.5 border shadow-sm ${
                        doorAjar
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 hover:bg-amber-500/30'
                          : 'bg-[#161B22] text-gray-300 border-[#2B3544] hover:border-gray-500 hover:text-white'
                      }`}
                      title={t('Mô phỏng đóng hoặc hé mở cánh cửa vật lý', 'Simulate opening or closing physical door')}
                    >
                      <DoorOpen className="w-3.5 h-3.5" />
                      <span>{doorAjar ? t('Cánh: Đang Hé Mở', 'Door: Ajar') : t('Cánh: Đóng Khít', 'Door: Closed')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-gray-400 italic bg-[#121820] px-3.5 py-2 border border-[#222B35] rounded-none flex items-center gap-2 flex-shrink-0">
              <Info className="w-3.5 h-3.5 text-[#C5A880]" />
              <span>{t('Chế độ xem sơ đồ. Đăng nhập trang quản lý để điều khiển căn hộ.', 'Blueprint view mode. Log in to resident portal to control devices.')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
