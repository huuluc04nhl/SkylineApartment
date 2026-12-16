'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Box,
  Layers,
  RotateCw,
  Zap,
  Wind,
  Lock,
  Sun,
  Grid,
  SplitSquareVertical,
  Info,
  Plus,
  Minus,
  DoorOpen,
  Compass,
  Thermometer,
  Droplets
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { resolveApartmentArchetype, ApartmentLayoutArchetype } from '@/lib/smartHomeStore';

export type ViewMode = '3D_BLOCKS' | '2D_BLUEPRINT' | '3D_EXPLODED';

export interface RoomDetails {
  id: string;
  code: string;
  name: string;
  area: number;
  dimensions: string;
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
  interactive?: boolean;
}

// ============================================================================
// HỆ CHIẾU PHỐI CẢNH KHỐI NỔI 3D THỰC (TRUE OBLIQUE / ISOMETRIC 3D PROJECTION)
// Giữ nguyên 100% khung sườn bố cục phòng hiện tại (x, y, w, h) nhưng dựng
// tường đứng cao z=58px, đồ nội thất có khối đặc 3 mặt (Top / South / West),
// cửa sổ kính đứng, vách TV đứng, lan can kính đứng — khác biệt hoàn toàn sơ đồ 2D!
// ============================================================================

interface Projection3D {
  enabled: boolean;
  ux: number; // độ lệch ngang theo mỗi đơn vị chiều cao z
  uy: number; // độ nâng dọc theo mỗi đơn vị chiều cao z
}

function p3(x: number, y: number, z: number, proj: Projection3D): [number, number] {
  if (!proj.enabled || z === 0) return [x, y];
  return [Number((x + z * proj.ux).toFixed(1)), Number((y + z * proj.uy).toFixed(1))];
}

function pts(coords: [number, number][]): string {
  return coords.map(([px, py]) => `${px},${py}`).join(' ');
}

/**
 * Dựng một khối hộp đặc 3D có độ cao thật (z0 -> z1) từ mặt bằng (x, y, w, h).
 * Tự động vẽ các mặt bên khuất/hiện đúng hướng góc xoay camera (Painter's Order).
 */
function IsoBox3D({
  x,
  y,
  w,
  h,
  z0 = 0,
  z1,
  proj,
  topFill,
  sideSouthFill,
  sideSideFill,
  stroke = '#1E293B',
  strokeWidth = 0.9,
  topOpacity = 1,
  sideOpacity = 1,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  z0?: number;
  z1: number;
  proj: Projection3D;
  topFill: string;
  sideSouthFill?: string;
  sideSideFill?: string;
  stroke?: string;
  strokeWidth?: number;
  topOpacity?: number;
  sideOpacity?: number;
}) {
  if (!proj.enabled || z1 <= z0) {
    return (
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill={topFill}
        fillOpacity={topOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    );
  }

  const bNW = p3(x, y, z0, proj);
  const bNE = p3(x + w, y, z0, proj);
  const bSE = p3(x + w, y + h, z0, proj);
  const bSW = p3(x, y + h, z0, proj);

  const tNW = p3(x, y, z1, proj);
  const tNE = p3(x + w, y, z1, proj);
  const tSE = p3(x + w, y + h, z1, proj);
  const tSW = p3(x, y + h, z1, proj);

  const sFill = sideSouthFill || '#1A2230';
  const eFill = sideSideFill || '#121824';

  // Khi ux > 0 (đỉnh khối nghiêng sang phải & lên trên), mặt nhìn thấy từ phía trước là Mặt Nam (y+h) và Mặt Tây (x).
  // Khi ux < 0 (đỉnh khối nghiêng sang trái & lên trên), mặt nhìn thấy là Mặt Nam (y+h) và Mặt Đông (x+w).
  const showWestFace = proj.ux >= 0;

  return (
    <g>
      {showWestFace ? (
        <polygon
          points={pts([bNW, bSW, tSW, tNW])}
          fill={eFill}
          fillOpacity={sideOpacity}
          stroke={stroke}
          strokeWidth={strokeWidth * 0.85}
          strokeLinejoin="bevel"
        />
      ) : (
        <polygon
          points={pts([bNE, bSE, tSE, tNE])}
          fill={eFill}
          fillOpacity={sideOpacity}
          stroke={stroke}
          strokeWidth={strokeWidth * 0.85}
        />
      )}
      {/* Mặt trước (South Face: y + h) */}
      <polygon
        points={pts([bSW, bSE, tSE, tSW])}
        fill={sFill}
        fillOpacity={sideOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth * 0.85}
      />
      {/* Mặt đỉnh (Top Face: z = z1) */}
      <polygon
        points={pts([tNW, tNE, tSE, tSW])}
        fill={topFill}
        fillOpacity={topOpacity}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    </g>
  );
}

/**
 * Tường đứng 3D bóc mái (3D Cutaway Standing Wall):
 * Tường phía sau (Bắc & Đông/Tây tùy góc nhìn) dựng cao 56px tạo không gian phòng thật sự,
 * tường phía trước hạ thấp dạng gờ cắt 10px để người xem nhìn trọn nội thất bên trong!
 */
function CutawayRoomShell3D({
  x,
  y,
  w,
  h,
  proj,
  floorFill,
  accent,
  selected,
  wallHeight = 56,
  lowRimHeight = 8,
  hasNorthWindow = false,
  windowX1,
  windowX2,
  isBalcony = false,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  proj: Projection3D;
  floorFill: string;
  accent: string;
  selected: boolean;
  wallHeight?: number;
  lowRimHeight?: number;
  hasNorthWindow?: boolean;
  windowX1?: number;
  windowX2?: number;
  isBalcony?: boolean;
}) {
  const wallT = 6;
  const slabDepth = 12;

  if (!proj.enabled) {
    // CHẾ ĐỘ 2D SƠ ĐỒ MẶT BẰNG PHẲNG CHUẨN KỸ THUẬT
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          fill={floorFill}
          stroke={selected ? '#C5A880' : '#64748B'}
          strokeWidth={selected ? 3 : 2}
        />
        {hasNorthWindow && windowX1 != null && windowX2 != null && (
          <g>
            <line x1={windowX1} y1={y} x2={windowX2} y2={y} stroke="#0A0E14" strokeWidth={4} />
            <line x1={windowX1} y1={y - 1.5} x2={windowX2} y2={y - 1.5} stroke="#7DD3FC" strokeWidth={1.5} />
            <line x1={windowX1} y1={y + 1.5} x2={windowX2} y2={y + 1.5} stroke="#7DD3FC" strokeWidth={1.5} />
          </g>
        )}
      </g>
    );
  }

  // CHẾ ĐỘ 3D: ĐẾ SÀN BÊ TÔNG DÀY + TƯỜNG ĐỨNG BÓC MÁI CAO 56PX + CỬA SỔ KÍNH ĐỨNG
  const backWallSideEast = proj.ux >= 0; // Nếu nghiêng sang phải, tường Đông ở phía xa nên dựng cao, tường Tây hạ thấp để không che mắt

  return (
    <g>
      {/* 1. Đế sàn bê tông âm xuống dưới (-slabDepth -> 0) */}
      <IsoBox3D
        x={x}
        y={y}
        w={w}
        h={h}
        z0={-slabDepth}
        z1={0}
        proj={proj}
        topFill={floorFill}
        sideSouthFill={selected ? '#2C241B' : '#121924'}
        sideSideFill={selected ? '#231C15' : '#0C1119'}
        stroke={selected ? '#C5A880' : '#263346'}
        strokeWidth={selected ? 2 : 1.1}
      />

      {/* 2. Tường đứng phía Bắc (Back North Wall - dựng cao thật sự tạo chiều sâu căn phòng) */}
      {!isBalcony && (
        <>
          <IsoBox3D
            x={x}
            y={y}
            w={w}
            h={wallT}
            z0={0}
            z1={wallHeight}
            proj={proj}
            topFill={selected ? '#C5A880' : '#475569'}
            sideSouthFill="#273244"
            sideSideFill="#1B2432"
            stroke={selected ? '#E2C9A5' : '#3B495E'}
            strokeWidth={0.9}
          />
          {/* Phào chân tường gỗ ấm (Baseboard Trim) */}
          <IsoBox3D
            x={x + wallT}
            y={y + wallT}
            w={w - wallT * 2}
            h={2}
            z0={0}
            z1={5}
            proj={proj}
            topFill="#8C7355"
            sideSouthFill="#5C4A36"
            sideSideFill="#4A3B2B"
            stroke="none"
            strokeWidth={0}
          />
          {/* Ô Cửa Sổ Kính Đứng Trên Tường Bắc (3D Vertical Glass Window) */}
          {hasNorthWindow && windowX1 != null && windowX2 != null && (
            <g>
              <polygon
                points={pts([
                  p3(windowX1, y + wallT + 0.5, 14, proj),
                  p3(windowX2, y + wallT + 0.5, 14, proj),
                  p3(windowX2, y + wallT + 0.5, wallHeight - 8, proj),
                  p3(windowX1, y + wallT + 0.5, wallHeight - 8, proj),
                ])}
                fill="url(#windowSky3D)"
                stroke="#7DD3FC"
                strokeWidth={1.3}
              />
              {/* Đố cửa sổ chia ô hiện đại */}
              <line
                x1={p3((windowX1 + windowX2) / 2, y + wallT + 0.5, 14, proj)[0]}
                y1={p3((windowX1 + windowX2) / 2, y + wallT + 0.5, 14, proj)[1]}
                x2={p3((windowX1 + windowX2) / 2, y + wallT + 0.5, wallHeight - 8, proj)[0]}
                y2={p3((windowX1 + windowX2) / 2, y + wallT + 0.5, wallHeight - 8, proj)[1]}
                stroke="#0F172A"
                strokeWidth={1.6}
              />
            </g>
          )}
        </>
      )}

      {/* 3. Tường bên phía xa (dựng cao bằng tường Bắc tạo góc phòng 3D chân thực) */}
      {!isBalcony && backWallSideEast && (
        <IsoBox3D
          x={x + w - wallT}
          y={y + wallT}
          w={wallT}
          h={h - wallT}
          z0={0}
          z1={wallHeight}
          proj={proj}
          topFill={selected ? '#C5A880' : '#475569'}
          sideSouthFill="#1F2938"
          sideSideFill="#2A3649"
          stroke={selected ? '#E2C9A5' : '#3B495E'}
          strokeWidth={0.9}
        />
      )}
      {!isBalcony && !backWallSideEast && (
        <IsoBox3D
          x={x}
          y={y + wallT}
          w={wallT}
          h={h - wallT}
          z0={0}
          z1={wallHeight}
          proj={proj}
          topFill={selected ? '#C5A880' : '#475569'}
          sideSouthFill="#1F2938"
          sideSideFill="#2A3649"
          stroke={selected ? '#E2C9A5' : '#3B495E'}
          strokeWidth={0.9}
        />
      )}

      {/* 4. Gờ tường cắt phía trước (Cutaway Front Wall Rims - cao 8px để không che khuất nội thất) */}
      {!isBalcony && (
        <>
          {backWallSideEast ? (
            <IsoBox3D
              x={x}
              y={y + wallT}
              w={wallT - 1}
              h={h - wallT}
              z0={0}
              z1={lowRimHeight}
              proj={proj}
              topFill={selected ? accent : '#384659'}
              sideSouthFill="#1B2432"
              sideSideFill="#161E2B"
              stroke="#2C3A4E"
              strokeWidth={0.7}
            />
          ) : (
            <IsoBox3D
              x={x + w - wallT + 1}
              y={y + wallT}
              w={wallT - 1}
              h={h - wallT}
              z0={0}
              z1={lowRimHeight}
              proj={proj}
              topFill={selected ? accent : '#384659'}
              sideSouthFill="#1B2432"
              sideSideFill="#161E2B"
              stroke="#2C3A4E"
              strokeWidth={0.7}
            />
          )}
          <IsoBox3D
            x={x}
            y={y + h - wallT + 1}
            w={w}
            h={wallT - 1}
            z0={0}
            z1={lowRimHeight}
            proj={proj}
            topFill={selected ? accent : '#384659'}
            sideSouthFill="#1A2230"
            sideSideFill="#141B26"
            stroke="#2C3A4E"
            strokeWidth={0.7}
          />
        </>
      )}
    </g>
  );
}

function AnimatedDimH({
  x1,
  x2,
  y,
  roomY1,
  roomY2,
  axisText,
  valueText,
}: {
  x1: number;
  x2: number;
  y: number;
  roomY1: number;
  roomY2: number;
  axisText: string;
  valueText: string;
}) {
  const midX = (x1 + x2) / 2;
  const nearY = Math.abs(y - roomY1) < Math.abs(y - roomY2) ? roomY1 : roomY2;
  const badgeW = 94;
  return (
    <g className="pointer-events-none select-none">
      <line x1={x1} y1={nearY} x2={x1} y2={y} stroke="#C5A880" strokeWidth="0.9" strokeOpacity="0.45" strokeDasharray="3 3" />
      <line x1={x2} y1={nearY} x2={x2} y2={y} stroke="#C5A880" strokeWidth="0.9" strokeOpacity="0.45" strokeDasharray="3 3" />
      <line x1={x1} y1={y - 6} x2={x1} y2={y + 6} stroke="#E2C9A5" strokeWidth="1.6" />
      <line x1={x2} y1={y - 6} x2={x2} y2={y + 6} stroke="#E2C9A5" strokeWidth="1.6" />
      <polygon points={`${x1},${y} ${x1 + 6},${y - 3.2} ${x1 + 6},${y + 3.2}`} fill="#E2C9A5" />
      <polygon points={`${x2},${y} ${x2 - 6},${y - 3.2} ${x2 - 6},${y + 3.2}`} fill="#E2C9A5" />
      <line x1={x1 + 5} y1={y} x2={x2 - 5} y2={y} stroke="#C5A880" strokeWidth="1.5" className="dim-line-anim" />
      <g className="dim-badge-anim" style={{ transformOrigin: `${midX}px ${y}px` }}>
        <rect x={midX - badgeW / 2} y={y - 11} width={badgeW} height="22" fill="#0E131B" stroke="#C5A880" strokeWidth="1.3" />
        <text x={midX} y={y + 3.5} fill="#FFFFFF" fontSize="8.8" fontFamily="system-ui, sans-serif" fontWeight="600" textAnchor="middle">
          <tspan fill="#C5A880">{axisText} </tspan>
          <tspan fontFamily="monospace" fontWeight="700" fill="#FEF3C7">{valueText}</tspan>
        </text>
      </g>
    </g>
  );
}

function AnimatedDimV({
  x,
  y1,
  y2,
  roomX1,
  roomX2,
  axisText,
  valueText,
}: {
  x: number;
  y1: number;
  y2: number;
  roomX1: number;
  roomX2: number;
  axisText: string;
  valueText: string;
}) {
  const midY = (y1 + y2) / 2;
  const nearX = Math.abs(x - roomX1) < Math.abs(x - roomX2) ? roomX1 : roomX2;
  const badgeW = 90;
  return (
    <g className="pointer-events-none select-none">
      <line x1={nearX} y1={y1} x2={x} y2={y1} stroke="#C5A880" strokeWidth="0.9" strokeOpacity="0.45" strokeDasharray="3 3" />
      <line x1={nearX} y1={y2} x2={x} y2={y2} stroke="#C5A880" strokeWidth="0.9" strokeOpacity="0.45" strokeDasharray="3 3" />
      <line x1={x - 6} y1={y1} x2={x + 6} y2={y1} stroke="#E2C9A5" strokeWidth="1.6" />
      <line x1={x - 6} y1={y2} x2={x + 6} y2={y2} stroke="#E2C9A5" strokeWidth="1.6" />
      <polygon points={`${x},${y1} ${x - 3.2},${y1 + 6} ${x + 3.2},${y1 + 6}`} fill="#E2C9A5" />
      <polygon points={`${x},${y2} ${x - 3.2},${y2 - 6} ${x + 3.2},${y2 - 6}`} fill="#E2C9A5" />
      <line x1={x} y1={y1 + 5} x2={x} y2={y2 - 5} stroke="#C5A880" strokeWidth="1.5" className="dim-line-anim" />
      <g className="dim-badge-anim" style={{ transformOrigin: `${x}px ${midY}px` }}>
        <rect x={x - badgeW / 2} y={midY - 11} width={badgeW} height="22" fill="#0E131B" stroke="#C5A880" strokeWidth="1.3" />
        <text x={x} y={midY + 3.5} fill="#FFFFFF" fontSize="8.8" fontFamily="system-ui, sans-serif" fontWeight="600" textAnchor="middle">
          <tspan fill="#C5A880">{axisText} </tspan>
          <tspan fontFamily="monospace" fontWeight="700" fill="#FEF3C7">{valueText}</tspan>
        </text>
      </g>
    </g>
  );
}

function RoomLabelTag({
  x,
  y,
  z = 0,
  proj,
  title,
  area,
  showArea = false,
  accent,
  selected,
  lightOn,
}: {
  x: number;
  y: number;
  z?: number;
  proj: Projection3D;
  title: string;
  area: number;
  showArea?: boolean;
  accent: string;
  selected: boolean;
  lightOn?: boolean;
}) {
  const [px, py] = p3(x, y, z, proj);
  const width = Math.max(88, title.length * 6.4 + 24);
  const height = showArea ? 34 : 24;
  return (
    <g transform={`translate(${px}, ${py})`} className="pointer-events-none">
      {/* Chân cọc mảnh nối nhãn lơ lửng xuống mặt sàn trong chế độ 3D */}
      {proj.enabled && z > 0 && (
        <line
          x1={0}
          y1={height / 2}
          x2={-z * proj.ux * 0.45}
          y2={height / 2 - z * proj.uy * 0.45}
          stroke={selected ? '#C5A880' : accent}
          strokeWidth="0.9"
          strokeOpacity="0.55"
        />
      )}
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        fill="#0A0E14"
        fillOpacity={selected ? '0.96' : '0.84'}
        stroke={selected ? '#C5A880' : accent}
        strokeWidth={selected ? '1.7' : '1'}
      />
      {typeof lightOn === 'boolean' && (
        <rect
          x={-width / 2 + 5}
          y={-height / 2 + 5}
          width="4"
          height="4"
          fill={lightOn ? '#10B981' : '#475569'}
        />
      )}
      <text
        x="0"
        y={showArea ? -3 : 3.5}
        fill={selected ? '#FFFFFF' : '#E2E8F0'}
        fontSize="9"
        fontWeight="600"
        textAnchor="middle"
        fontFamily="system-ui, sans-serif"
      >
        {title}
      </text>
      {showArea && (
        <text
          x="0"
          y="10"
          fill={selected ? '#E2C9A5' : '#94A3B8'}
          fontSize="8.5"
          fontWeight="600"
          textAnchor="middle"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {area} m²
        </text>
      )}
    </g>
  );
}

function ArchitecturalDevicePin({
  x,
  y,
  z = 0,
  proj,
  active,
  label,
  activeColor = '#C5A880',
  onClick,
  kind = 'LIGHT',
}: {
  x: number;
  y: number;
  z?: number;
  proj: Projection3D;
  active: boolean;
  label?: string;
  activeColor?: string;
  onClick?: (e: React.MouseEvent) => void;
  kind?: 'LIGHT' | 'AC' | 'LOCK' | 'CURTAIN';
}) {
  const [px, py] = p3(x, y, z, proj);
  return (
    <g
      transform={`translate(${px}, ${py})`}
      className="cursor-pointer"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
    >
      {active && <rect x="-15" y="-15" width="30" height="30" fill={activeColor} opacity="0.20" />}
      <rect
        x="-11"
        y="-11"
        width="22"
        height="22"
        fill={active ? activeColor : '#0E131B'}
        stroke={active ? '#FFFFFF' : '#475569'}
        strokeWidth="1.4"
      />
      {kind === 'LIGHT' && (
        <g stroke={active ? '#0A0E14' : '#94A3B8'} strokeWidth="1.5" fill="none">
          <circle cx="0" cy="-1" r="4" fill={active ? '#0A0E14' : 'none'} />
          <line x1="-2.5" y1="5" x2="2.5" y2="5" />
          <line x1="0" y1="-8" x2="0" y2="-6.5" />
          <line x1="6.5" y1="-1" x2="5" y2="-1" />
          <line x1="-6.5" y1="-1" x2="-5" y2="-1" />
        </g>
      )}
      {kind === 'AC' && (
        <g stroke={active ? '#FFFFFF' : '#94A3B8'} strokeWidth="1.4" fill="none">
          <path d="M -6,-3 Q -2,-6 2,-3 T 6,-3" />
          <path d="M -6,1 Q -2,-2 2,1 T 6,1" />
          <path d="M -5,5 Q -1,2 3,5" />
        </g>
      )}
      {kind === 'LOCK' && (
        <g stroke="#FFFFFF" strokeWidth="1.4" fill="none">
          <rect x="-4.5" y="-1" width="9" height="7" fill={active ? '#0A0E14' : 'none'} />
          <path d={active ? 'M -2.5,-1 V -3.5 A 2.5,2.5 0 0,1 2.5,-3.5 V -1' : 'M -2.5,-1 V -4 A 2.5,2.5 0 0,1 2.5,-4'} />
        </g>
      )}
      {kind === 'CURTAIN' && (
        <g stroke={active ? '#0A0E14' : '#94A3B8'} strokeWidth="1.4" fill="none">
          <line x1="-6" y1="-5" x2="6" y2="-5" />
          <path d="M -5,-5 V 5 M -2,-5 V 4 M 2,-5 V 4 M 5,-5 V 5" />
        </g>
      )}
      {label && (
        <g transform="translate(15, 0)">
          <rect x="0" y="-9" width={label.length * 6 + 10} height="18" fill="#0A0E14" fillOpacity="0.95" stroke={active ? activeColor : '#334155'} strokeWidth="1" />
          <text
            x={(label.length * 6 + 10) / 2}
            y="3.5"
            fill={active ? '#FFFFFF' : '#94A3B8'}
            fontSize="8"
            fontFamily="monospace"
            fontWeight="bold"
            textAnchor="middle"
          >
            {label}
          </text>
        </g>
      )}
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
  const userRole = currentUser?.role;
  const isOwner = userRole === 'OWNER';
  const isTenant = userRole === 'TENANT';

  const canControl = interactive && (isOwner || isTenant);

  const [viewMode, setViewMode] = useState<ViewMode>('3D_BLOCKS');
  const [selectedRoom, setSelectedRoom] = useState<string>('living');
  const [showDimensions, setShowDimensions] = useState(true);
  // Góc nhìn 3D: yaw điều khiển cả hướng đổ khối tường đứng 3D thực tế!
  const [yawAngle, setYawAngle] = useState<number>(-26);
  const [pitchAngle, setPitchAngle] = useState<number>(42);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const isExplodedMode = viewMode === '3D_EXPLODED';
  const is3DView = viewMode !== '2D_BLUEPRINT';
  const isRoomDimVisible = (roomId: string) =>
    isExplodedMode && showDimensions && selectedRoom === roomId;

  // Vector đùn chiều cao z thực sự trong không gian SVG (tạo tường đứng & đồ nội thất khối hộp nổi 3D rõ rệt)
  const proj: Projection3D = {
    enabled: is3DView,
    ux: is3DView ? Number((Math.sin((-yawAngle * Math.PI) / 180) * 0.78).toFixed(3)) : 0,
    uy: is3DView ? Number((-Math.cos((pitchAngle * Math.PI) / 180) * 1.15).toFixed(3)) : 0,
  };

  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(840);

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

  const targetCanvasWidth = viewMode === '2D_BLUEPRINT' ? 980 : 940;
  const calculatedBase = (containerWidth - 28) / targetCanvasWidth;
  const baseScale = Math.min(Math.max(calculatedBase, 0.38), 0.94);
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
          code: isEn ? 'Study Nook' : 'Góc làm việc',
          shortTitle: isEn ? 'Study Nook' : 'Góc làm việc',
          name: t('Góc làm việc & đọc sách yên tĩnh', 'Quiet Study & Reading Nook'),
          area: fmtArea(5.2),
          dims: '2.40m x 2.20m',
          desc: t('Góc nhỏ riêng tư với bàn làm việc, kệ sách và sofa êm ái để đọc sách hoặc nghỉ trưa.', 'Cozy nook with built-in desk, bookshelves, and a comfy daybed for reading or resting.'),
          lightKey: 'studyLounge' as const,
          lightOn: Boolean(lights.studyLounge),
        };
      case '3PN':
        return {
          code: isEn ? 'Bedrooms 2 & 3' : 'Phòng ngủ 2 & 3',
          shortTitle: isEn ? 'Bedrooms 2 & 3' : 'Phòng ngủ 2 & 3',
          name: t('Hai phòng ngủ nhỏ cho gia đình', 'Family Bedrooms 2 & 3'),
          area: fmtArea(26.4),
          dims: '6.20m x 4.25m',
          desc: t('Hai phòng ngủ ấm áp cho các thành viên hoặc khách ghé chơi, sàn gỗ ấm chân và cửa sổ thoáng sáng.', 'Two bright, cozy bedrooms for family members or guests, with warm wood floors and wide windows.'),
          lightKey: 'bedroom2' as const,
          lightOn: Boolean(lights.bedroom2 || lights.bedroom3),
        };
      case 'DUPLEX_PENTHOUSE':
        return {
          code: isEn ? 'Upper Lounge' : 'Sảnh thông tầng',
          shortTitle: isEn ? 'Sky Lounge' : 'Sảnh thông tầng',
          name: t('Không gian thông tầng & quầy thư giãn', 'Double-Height Lounge & Bar'),
          area: fmtArea(54.0),
          dims: '7.80m x 6.90m',
          desc: t('Khoảng thông tầng thoáng rộng kết nối cầu thang kính, quầy bar nhỏ và lối dẫn lên tầng trên.', 'Airy double-height lounge connecting the glass staircase, home bar, and upper-floor suites.'),
          lightKey: 'studyLounge' as const,
          lightOn: Boolean(lights.studyLounge || lights.bedroom2),
        };
      default:
        return {
          code: isEn ? 'Bedroom 2' : 'Phòng ngủ 2',
          shortTitle: isEn ? 'Bedroom 2' : 'Phòng ngủ 2',
          name: t('Phòng ngủ nhỏ ấm cúng', 'Cozy Second Bedroom'),
          area: fmtArea(12.2),
          dims: '3.60m x 3.40m',
          desc: t('Phòng ngủ phụ gọn gàng với sàn gỗ ấm, bàn học ngay cạnh cửa sổ đón nắng sớm và tủ đồ âm tường.', 'Comfortable second bedroom with warm oak flooring, sunny window desk, and built-in wardrobe.'),
          lightKey: 'bedroom2' as const,
          lightOn: Boolean(lights.bedroom2),
        };
    }
  })();

  const rooms: Record<string, RoomDetails> = {
    foyer: {
      id: 'foyer',
      code: isEn ? 'Entrance' : 'Cửa vào',
      name: t('Lối vào nhà & tủ giày', 'Home Entrance & Shoe Bench'),
      area: fmtArea(archetype === 'STUDIO' ? 2.6 : archetype === '1PN' ? 3.0 : archetype === 'DUPLEX_PENTHOUSE' ? 9.5 : 3.8),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '3.40m x 2.80m' : '1.90m x 1.60m',
      color: '#94A3B8',
      borderColor: '#CBD5E1',
      description: t('Khoảng đón chân gọn gàng ngay cửa chính, có khóa khuôn mặt thông minh, tủ cất giày dép và ghế ngồi mang giày.', 'Welcoming entryway with smart FaceID lock, full-height shoe cabinet, and a comfortable seating bench.'),
      temperature: 26,
      humidity: 55,
      lightState: true
    },
    commonBath: {
      id: 'commonBath',
      code: hasMasterBath ? (isEn ? 'Shared Bath' : 'Phòng tắm chung') : (isEn ? 'Bathroom' : 'Phòng tắm'),
      name: hasMasterBath ? t('Phòng tắm chung gia đình', 'Shared Family Bathroom') : t('Phòng tắm sạch thoáng', 'Modern Walk-in Bathroom'),
      area: fmtArea(archetype === 'STUDIO' ? 3.6 : archetype === '1PN' ? 4.0 : archetype === 'DUPLEX_PENTHOUSE' ? 8.5 : 4.2),
      dimensions: '2.10m x 1.90m',
      color: '#38BDF8',
      borderColor: '#7DD3FC',
      description: t('Sàn gạch chống trơn an toàn, khu tắm đứng vách kính khô ráo và bồn rửa mặt đá sạch sẽ.', 'Safe slip-resistant floor tiles, dry glass-enclosed walk-in shower, and clean stone vanity.'),
      temperature: 25,
      humidity: 64,
      lightState: true
    },
    living: {
      id: 'living',
      code: isEn ? 'Living Room' : 'Phòng khách',
      name: archetype === 'STUDIO'
        ? t('Không gian tiếp khách & thư giãn mở', 'Open Living & Relaxing Space')
        : archetype === 'DUPLEX_PENTHOUSE'
        ? t('Phòng khách lớn thông tầng thoáng đãng', 'Spacious Double-Height Living Room')
        : t('Phòng khách & không gian sum họp', 'Living Room & Family Gathering Space'),
      area: fmtArea(archetype === 'STUDIO' ? 14.5 : archetype === '1PN' ? 14.8 : archetype === '2PN' ? 22.5 : archetype === '3PN' ? 34.0 : 68.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '9.20m x 7.40m' : archetype === '3PN' ? '6.80m x 5.00m' : '4.60m x 3.40m',
      color: '#C5A880',
      borderColor: '#E2C9A5',
      description: t('Nơi cả nhà quây quần trò chuyện trên sofa êm, xem TV và mở cửa kính đón gió mát trực tiếp từ ban công.', 'Heart of the home with a plush L-sofa, media wall, and wide sliding glass doors opening onto the breezy balcony.'),
      temperature: acTemp,
      humidity: 54,
      lightState: lights.livingRoom
    },
    diningKitchen: {
      id: 'diningKitchen',
      code: isEn ? 'Kitchen' : 'Gian bếp',
      name: archetype === 'DUPLEX_PENTHOUSE'
        ? t('Gian bếp đảo & bàn ăn lớn', 'Island Kitchen & Family Dining')
        : t('Gian bếp mở & bàn ăn ấm cúng', 'Open Kitchen & Cozy Dining'),
      area: fmtArea(archetype === 'STUDIO' ? 5.2 : archetype === '1PN' ? 5.8 : archetype === '2PN' ? 8.5 : archetype === '3PN' ? 14.0 : 28.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '5.80m x 4.80m' : '3.20m x 2.40m',
      color: '#F59E0B',
      borderColor: '#FDE68A',
      description: t('Bếp chữ L rộng rãi dễ nấu nướng, có sẵn bếp từ an toàn, bồn rửa đôi, tủ lạnh lớn và bàn ăn cho cả gia đình.', 'Practical L-shaped counter with safe induction stove, dual sink, large fridge, and a warm family dining table.'),
      temperature: 25,
      humidity: 52,
      lightState: lights.kitchen
    },
    masterBed: {
      id: 'masterBed',
      code: archetype === 'STUDIO' ? (isEn ? 'Bed Area' : 'Giường ngủ') : (isEn ? 'Main Bedroom' : 'Phòng ngủ chính'),
      name: archetype === 'STUDIO'
        ? t('Góc giường ngủ êm ái cạnh cửa sổ', 'Cozy Bedside by the Window')
        : archetype === 'DUPLEX_PENTHOUSE'
        ? t('Phòng ngủ lớn & khu thay đồ riêng', 'Main Suite & Walk-in Wardrobe')
        : t('Phòng ngủ chính yên tĩnh', 'Peaceful Main Bedroom'),
      area: fmtArea(archetype === 'STUDIO' ? 6.0 : archetype === '1PN' ? 10.4 : archetype === '2PN' ? 15.8 : archetype === '3PN' ? 22.5 : 36.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '6.50m x 5.50m' : '3.80m x 3.10m',
      color: '#A78BFA',
      borderColor: '#DDD6FE',
      description: hasMasterBath
        ? t('Không gian nghỉ ngơi riêng tư với giường đôi rộng, tủ quần áo cánh kính và phòng tắm ngay bên trong.', 'Restful private bedroom with a spacious bed, glass-front wardrobe, and its own en-suite bathroom.')
        : t('Phòng ngủ yên tĩnh với sàn gỗ ấm, tủ áo cao sát trần và cửa kính cách âm giúp ngủ ngon giấc.', 'Quiet sleeping space with warm wood floors, full-height wardrobe, and soundproof windows for deep sleep.'),
      temperature: acTemp - 1,
      humidity: 56,
      lightState: lights.bedroomMaster
    },
    ...(hasMasterBath
      ? {
          masterBath: {
            id: 'masterBath',
            code: isEn ? 'En-suite Bath' : 'Phòng tắm riêng',
            name: archetype === 'DUPLEX_PENTHOUSE'
              ? t('Phòng tắm thư giãn có bồn ngâm', 'Private Spa Bath with Soaking Tub')
              : t('Phòng tắm riêng trong phòng ngủ chính', 'Private Bathroom in Main Bedroom'),
            area: fmtArea(archetype === 'DUPLEX_PENTHOUSE' ? 11.0 : 4.5),
            dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '3.60m x 3.00m' : '2.20m x 2.05m',
            color: '#60A5FA',
            borderColor: '#BFDBFE',
            description: t('Phòng tắm khép kín tiện lợi với bồn tắm nằm thư giãn, bồn rửa đôi và vòi sen nước ấm.', 'Convenient private bathroom featuring a relaxing soaking tub, double vanity, and warm rain shower.'),
            temperature: 25,
            humidity: 60,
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
            humidity: 58,
            lightState: secondaryZoneMeta.lightOn
          },
        }
      : {}),
    balcony: {
      id: 'balcony',
      code: archetype === 'DUPLEX_PENTHOUSE' ? (isEn ? 'Sky Garden' : 'Sân vườn') : (isEn ? 'Balcony' : 'Ban công'),
      name: archetype === 'DUPLEX_PENTHOUSE'
        ? t('Sân vườn thoáng mát & bàn trà ngoài trời', 'Breezy Sky Garden & Tea Corner')
        : t('Ban công đón gió & góc cây xanh', 'Breezy Balcony & Green Corner'),
      area: fmtArea(archetype === 'STUDIO' ? 3.1 : archetype === '1PN' ? 3.8 : archetype === '2PN' ? 6.5 : archetype === '3PN' ? 9.3 : 20.0),
      dimensions: archetype === 'DUPLEX_PENTHOUSE' ? '8.00m x 2.50m' : '3.80m x 1.25m',
      color: '#10B981',
      borderColor: '#A7F3D0',
      description: t('Góc hóng gió thư giãn lát gỗ ngoài trời, có bàn trà nhỏ ngắm công viên nội khu xanh mát.', 'Relaxing outdoor wood-decked corner with a tea table overlooking the lush internal park.'),
      temperature: 28,
      humidity: 65,
      lightState: lights.balcony
    }
  };

  const activeRoom = rooms[selectedRoom] || rooms['living'];

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode === '2D_BLUEPRINT') return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, yaw: yawAngle, pitch: pitchAngle };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || viewMode === '2D_BLUEPRINT') return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const nextYaw = Math.max(-44, Math.min(34, dragStartRef.current.yaw + dx * 0.22));
    const nextPitch = Math.max(28, Math.min(54, dragStartRef.current.pitch - dy * 0.16));
    setYawAngle(Math.round(nextYaw));
    setPitchAngle(Math.round(nextPitch));
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const resetCamera = () => {
    setYawAngle(-26);
    setPitchAngle(42);
    setZoomLevel(1);
  };

  const masterWidth = hasMasterBath ? 270 : 400;
  const masterHeight = hasSecondaryZone ? 200 : 360;

  return (
    <div className="w-full bg-[#0A0E14] border border-[#C5A880]/35 rounded-none shadow-2xl flex flex-col overflow-hidden select-none">
      {/* ============================================================= */}
      {/* 1. THANH CÔNG CỤ CHẾ ĐỘ XEM                                    */}
      {/* ============================================================= */}
      <div className="p-2.5 sm:p-3 bg-[#0E131B] border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1 bg-[#141B24] p-1 border border-[#222D3D] rounded-none">
          <button
            type="button"
            onClick={() => setViewMode('3D_BLOCKS')}
            className={`px-2.5 sm:px-3 py-1.5 font-semibold text-[11px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '3D_BLOCKS'
                ? 'bg-[#C5A880] text-[#0A0E14] shadow font-bold'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            <Box className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Không gian 3D', '3D Home View')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('2D_BLUEPRINT')}
            className={`px-2.5 sm:px-3 py-1.5 font-semibold text-[11px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '2D_BLUEPRINT'
                ? 'bg-[#C5A880] text-[#0A0E14] shadow font-bold'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Sơ đồ mặt bằng', 'Floor Plan')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('3D_EXPLODED')}
            className={`px-2.5 sm:px-3 py-1.5 font-semibold text-[11px] rounded-none flex items-center gap-1.5 transition-all ${
              viewMode === '3D_EXPLODED'
                ? 'bg-[#C5A880] text-[#0A0E14] shadow font-bold'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            <SplitSquareVertical className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Tách phòng & Đo đạc', 'Room Sizes')}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isExplodedMode && (
            <button
              type="button"
              onClick={() => setShowDimensions(!showDimensions)}
              className={`px-2.5 py-1.5 border rounded-none transition-colors text-[11px] flex items-center gap-1.5 ${
                showDimensions
                  ? 'bg-[#C5A880]/15 border-[#C5A880] text-[#E2C9A5] font-medium'
                  : 'bg-[#141B24] border-[#263244] text-gray-400 hover:text-white'
              }`}
              title={t('Ẩn hoặc hiện thước đo chiều rộng, chiều sâu của phòng', 'Show or hide room ruler')}
            >
              <Grid className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{showDimensions ? t('Thước đo: Đang bật', 'Ruler: On') : t('Thước đo: Đang ẩn', 'Ruler: Hidden')}</span>
            </button>
          )}

          {is3DView && (
            <button
              type="button"
              onClick={() => setYawAngle((prev) => (prev >= 18 ? -36 : prev + 18))}
              className="px-2.5 py-1.5 bg-[#141B24] hover:bg-[#1C2533] border border-[#263244] hover:border-[#C5A880]/60 text-gray-300 hover:text-white text-[11px] rounded-none flex items-center gap-1.5 transition-colors"
              title={t('Đổi góc nhìn 3D (hoặc kéo trực tiếp trên mô hình)', 'Switch 3D angle (or drag on model)')}
            >
              <RotateCw className="w-3.5 h-3.5 text-[#C5A880]" />
              <span className="hidden md:inline">{t('Đổi góc nhìn', 'Angle')}</span>
            </button>
          )}

          <div className="flex items-center bg-[#141B24] border border-[#263244] rounded-none overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Math.max(Number((prev - 0.15).toFixed(2)), 0.65))}
              className="px-2 py-1.5 text-gray-400 hover:text-white hover:bg-[#1C2533] transition-colors"
              title={t('Thu nhỏ', 'Zoom out')}
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={resetCamera}
              className="px-2.5 py-1.5 font-mono text-[10px] text-[#C5A880] hover:bg-[#1C2533] transition-colors border-x border-[#263244]"
              title={t('Đặt lại góc nhìn chuẩn', 'Reset view')}
            >
              {Math.round(zoomLevel * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Math.min(Number((prev + 0.15).toFixed(2)), 1.75))}
              className="px-2 py-1.5 text-gray-400 hover:text-white hover:bg-[#1C2533] transition-colors"
              title={t('Phóng to', 'Zoom in')}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================= */}
      {/* 2. THANH CHỌN PHÒNG NHANH                                      */}
      {/* ============================================================= */}
      <div className="px-2.5 py-1.5 bg-[#0A0E14] border-b border-[#1A2332] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {Object.values(rooms).map((rm) => {
          const isAct = selectedRoom === rm.id;
          return (
            <button
              key={rm.id}
              type="button"
              onClick={() => setSelectedRoom(rm.id)}
              className={`px-2.5 py-1 text-[11px] shrink-0 border rounded-none transition-all flex items-center gap-1.5 ${
                isAct
                  ? 'bg-[#C5A880]/20 border-[#C5A880] text-[#E2C9A5] font-semibold'
                  : 'bg-[#0E131B] border-[#1E293B] text-gray-300 hover:text-white hover:border-[#334155]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-none" style={{ backgroundColor: rm.color }} />
              <span>{rm.code}</span>
              {isExplodedMode && <span className="text-[10px] font-mono text-[#C5A880]">{rm.area}m²</span>}
            </button>
          );
        })}
      </div>

      {/* ============================================================= */}
      {/* 3. KHUNG MÔ HÌNH 3D KHỐI NỔI (DOLLHOUSE 3D) vs SƠ ĐỒ 2D PHẲNG */}
      {/* ============================================================= */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`relative w-full h-[400px] sm:h-[480px] md:h-[530px] bg-[#0A0E14] overflow-hidden flex items-center justify-center ${
          is3DView ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
        }`}
      >
        {/* Nền chiều sâu không gian: 3D dùng ánh sáng studio ấm áp, 2D dùng nền bản vẽ mặt bằng phẳng rõ nét */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              viewMode === '2D_BLUEPRINT'
                ? '#0B121E'
                : 'radial-gradient(ellipse at 52% 40%, #1C2636 0%, #0E141E 55%, #0A0E14 90%)',
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: viewMode === '2D_BLUEPRINT' ? 0.25 : 0.14,
            backgroundImage:
              viewMode === '2D_BLUEPRINT'
                ? 'linear-gradient(to right, #1E3A5F 1px, transparent 1px), linear-gradient(to bottom, #1E3A5F 1px, transparent 1px)'
                : 'linear-gradient(to right, #C5A880 0.6px, transparent 0.6px), linear-gradient(to bottom, #C5A880 0.6px, transparent 0.6px)',
            backgroundSize: viewMode === '2D_BLUEPRINT' ? '22px 22px' : '44px 44px',
          }}
        />

        <div
          className={`relative flex items-center justify-center shrink-0 origin-center ${
            isDragging ? '' : 'transition-transform duration-500 ease-out'
          }`}
          style={{
            transform:
              viewMode === '2D_BLUEPRINT'
                ? `scale(${finalScale})`
                : `perspective(1700px) rotateX(${Math.round(pitchAngle * 0.48)}deg) rotateZ(${Math.round(yawAngle * 0.55)}deg) translateY(16px) scale(${finalScale})`,
          }}
        >
          <svg
            viewBox="-20 -10 1010 660"
            className="w-[1000px] h-[650px] max-w-none"
          >
            <defs>
              {/* Sàn gỗ sồi xương cá ấm áp */}
              <pattern id="herringboneOak" width="40" height="20" patternUnits="userSpaceOnUse">
                <rect width="40" height="20" fill="#31261E" />
                <rect x="0" y="0" width="20" height="10" fill="#3B2E24" stroke="#221A14" strokeWidth="0.7" />
                <rect x="20" y="10" width="20" height="10" fill="#372B22" stroke="#221A14" strokeWidth="0.7" />
                <rect x="20" y="0" width="20" height="10" fill="#2D221B" stroke="#221A14" strokeWidth="0.7" />
                <rect x="0" y="10" width="20" height="10" fill="#33271F" stroke="#221A14" strokeWidth="0.7" />
              </pattern>

              {/* Đá cẩm thạch khu bếp & lối vào */}
              <pattern id="luxuryMarble" width="48" height="48" patternUnits="userSpaceOnUse">
                <rect width="48" height="48" fill="#1C2431" stroke="#2A3648" strokeWidth="0.9" />
                <path d="M 0,14 Q 16,10 28,22 T 48,26" fill="none" stroke="#334155" strokeWidth="0.8" opacity="0.75" />
                <path d="M 10,48 Q 22,34 38,38" fill="none" stroke="#C5A880" strokeWidth="0.5" opacity="0.32" />
              </pattern>

              {/* Gạch đá phòng tắm */}
              <pattern id="bathPorcelain" width="24" height="24" patternUnits="userSpaceOnUse">
                <rect width="24" height="24" fill="#162536" stroke="#243B53" strokeWidth="0.8" />
              </pattern>

              {/* Sàn gỗ ngoài trời ban công */}
              <pattern id="teakDecking" width="48" height="12" patternUnits="userSpaceOnUse">
                <rect width="48" height="12" fill="#35281E" />
                <line x1="0" y1="6" x2="48" y2="6" stroke="#1E1610" strokeWidth="1.2" />
                <line x1="0" y1="12" x2="48" y2="12" stroke="#1E1610" strokeWidth="1.2" />
              </pattern>

              {/* Kính cửa sổ đứng phản chiếu bầu trời */}
              <linearGradient id="windowSky3D" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.65" />
                <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.30" />
                <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.45" />
              </linearGradient>

              {/* Lan can kính cường lực đứng ở ban công */}
              <linearGradient id="balconyGlass3D" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.42" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0.18" />
              </linearGradient>

              {/* Thảm dệt phòng khách */}
              <linearGradient id="rugTexture" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#4A3E33" />
                <stop offset="100%" stopColor="#332A22" />
              </linearGradient>

              {/* Quầng sáng đèn ấm 3D */}
              <radialGradient id="warmAmbientLight" cx="50%" cy="50%" r="52%">
                <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.48" />
                <stop offset="50%" stopColor="#C5A880" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#C5A880" stopOpacity="0" />
              </radialGradient>

              <radialGradient id="suiteSoftLight" cx="50%" cy="50%" r="52%">
                <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.36" />
                <stop offset="55%" stopColor="#A78BFA" stopOpacity="0.15" />
                <stop offset="100%" stopColor="#A78BFA" stopOpacity="0" />
              </radialGradient>

              <style>{`
                @keyframes dimDashGrow {
                  0% { stroke-dashoffset: 40; opacity: 0.2; }
                  100% { stroke-dashoffset: 0; opacity: 1; }
                }
                @keyframes dimBadgePop {
                  0% { transform: scale(0.75); opacity: 0; }
                  100% { transform: scale(1); opacity: 1; }
                }
                .dim-line-anim {
                  stroke-dasharray: 5 3;
                  stroke-dashoffset: 40;
                  animation: dimDashGrow 0.35s ease-out forwards;
                }
                .dim-badge-anim {
                  animation: dimBadgePop 0.3s ease-out forwards;
                }
              `}</style>
            </defs>

            {/* Bóng đổ tổng thể của khối căn hộ 3D xuống mặt nền (chỉ hiện ở chế độ Không gian 3D) */}
            {viewMode === '3D_BLOCKS' && (
              <g className="pointer-events-none">
                <polygon
                  points="36,108 914,108 914,578 166,578 166,424 36,424"
                  fill="#05070B"
                  opacity="0.82"
                />
              </g>
            )}

            {/* ===================================================================== */}
            {/* THỨ TỰ VẼ PAINTER'S ORDER (TỪ HÀNG BẮC -> HÀNG GIỮA -> HÀNG NAM)     */}
            {/* Đảm bảo các khối tường đứng 3D phía trước đè chuẩn lên tường phía sau */}
            {/* ===================================================================== */}

            {/* ------------------------------------------------------- */}
            {/* [HÀNG BẮC - 1] PHÒNG TẮM CHUNG (x=50, y=135, w=120, h=118) */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('commonBath')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(-36, -24)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={50}
                y={135}
                w={120}
                h={118}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#0D1B2E' : 'url(#bathPorcelain)'}
                accent="#38BDF8"
                selected={selectedRoom === 'commonBath'}
                wallHeight={52}
              />

              {/* Vách tắm kính đứng 3D trong suốt cao 44px */}
              <IsoBox3D
                x={58}
                y={143}
                w={46}
                h={48}
                z0={0}
                z1={42}
                proj={proj}
                topFill="#38BDF8"
                sideSouthFill="#38BDF8"
                sideSideFill="#0284C7"
                topOpacity={0.14}
                sideOpacity={0.22}
                stroke="#7DD3FC"
                strokeWidth={1.1}
              />
              {/* Tủ Lavabo mặt đá có chiều cao 20px + chậu rửa nổi */}
              <IsoBox3D
                x={114}
                y={143}
                w={46}
                h={22}
                z0={0}
                z1={20}
                proj={proj}
                topFill="#E2E8F0"
                sideSouthFill="#334155"
                sideSideFill="#1E293B"
                stroke="#94A3B8"
              />
              <IsoBox3D
                x={125}
                y={147}
                w={24}
                h={14}
                z0={20}
                z1={24}
                proj={proj}
                topFill="#FFFFFF"
                sideSouthFill="#CBD5E1"
                sideSideFill="#94A3B8"
                stroke="#64748B"
              />
              {/* Bồn cầu 3D (két nước cao 24px + bệ ngồi cao 12px) */}
              <IsoBox3D
                x={136}
                y={176}
                w={22}
                h={8}
                z0={0}
                z1={24}
                proj={proj}
                topFill="#F8FAFC"
                sideSouthFill="#CBD5E1"
                sideSideFill="#94A3B8"
                stroke="#64748B"
              />
              <IsoBox3D
                x={136}
                y={184}
                w={22}
                h={16}
                z0={0}
                z1={12}
                proj={proj}
                topFill="#FFFFFF"
                sideSouthFill="#E2E8F0"
                sideSideFill="#CBD5E1"
                stroke="#64748B"
              />

              {isRoomDimVisible('commonBath') && (
                <g>
                  <AnimatedDimH x1={50} x2={170} y={96} roomY1={135} roomY2={253} axisText={isEn ? 'Wide' : 'Rộng'} valueText="2.10m" />
                  <AnimatedDimV x={18} y1={135} y2={253} roomX1={50} roomX2={170} axisText={isEn ? 'Deep' : 'Sâu'} valueText="1.90m" />
                </g>
              )}

              <RoomLabelTag
                x={110}
                y={226}
                z={26}
                proj={proj}
                title={rooms.commonBath.code}
                area={rooms.commonBath.area}
                showArea={isExplodedMode}
                accent="#38BDF8"
                selected={selectedRoom === 'commonBath'}
              />
            </g>

            {/* ------------------------------------------------------- */}
            {/* [HÀNG BẮC - 2] PHÒNG KHÁCH (x=176, y=90, w=324, h=272)   */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('living')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(-4, -28)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={176}
                y={90}
                w={324}
                h={272}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#0F1C30' : 'url(#herringboneOak)'}
                accent="#C5A880"
                selected={selectedRoom === 'living'}
                wallHeight={58}
                hasNorthWindow={true}
                windowX1={225}
                windowX2={445}
              />

              {/* Thảm trải sàn phòng khách */}
              <IsoBox3D
                x={216}
                y={148}
                w={222}
                h={152}
                z0={0}
                z1={2}
                proj={proj}
                topFill={viewMode === '2D_BLUEPRINT' ? '#13233B' : 'url(#rugTexture)'}
                sideSouthFill="#2C231C"
                sideSideFill="#241C17"
                stroke="#8C7355"
                strokeWidth={1}
              />

              {/* Sofa chữ L 3D có khối thật: Đệm ngồi cao 14px + Lưng tựa & tay vịn cao 26px + Gối tựa */}
              <IsoBox3D
                x={230}
                y={162}
                w={150}
                h={14}
                z0={0}
                z1={26}
                proj={proj}
                topFill="#57493F"
                sideSouthFill="#3E342D"
                sideSideFill="#302823"
                stroke="#8C7355"
              />
              <IsoBox3D
                x={230}
                y={176}
                w={14}
                h={92}
                z0={0}
                z1={25}
                proj={proj}
                topFill="#57493F"
                sideSouthFill="#3E342D"
                sideSideFill="#302823"
                stroke="#8C7355"
              />
              {/* Đệm ngồi chính & ghế dài chữ L */}
              <IsoBox3D
                x={244}
                y={176}
                w={136}
                h={36}
                z0={0}
                z1={14}
                proj={proj}
                topFill="#6B5B4E"
                sideSouthFill="#4A3E35"
                sideSideFill="#3D332C"
                stroke="#2A221D"
              />
              <IsoBox3D
                x={244}
                y={212}
                w={46}
                h={56}
                z0={0}
                z1={14}
                proj={proj}
                topFill="#6B5B4E"
                sideSouthFill="#4A3E35"
                sideSideFill="#3D332C"
                stroke="#2A221D"
              />
              {/* Gối tựa lưng màu vàng cát ấm */}
              <IsoBox3D x={248} y={178} w={20} h={10} z0={14} z1={23} proj={proj} topFill="#D8BE98" sideSouthFill="#B6986E" sideSideFill="#9C8059" stroke="#8C7355" />
              <IsoBox3D x={354} y={178} w={20} h={10} z0={14} z1={23} proj={proj} topFill="#D8BE98" sideSouthFill="#B6986E" sideSideFill="#9C8059" stroke="#8C7355" />

              {/* Bàn trà mặt đá nổi 3D (cao 11px) */}
              <IsoBox3D
                x={308}
                y={228}
                w={66}
                h={36}
                z0={0}
                z1={11}
                proj={proj}
                topFill="#222C3A"
                sideSouthFill="#141B24"
                sideSideFill="#0F141C"
                stroke="#C5A880"
                strokeWidth={1.2}
              />

              {/* Ghế Armchair đơn 3D */}
              <IsoBox3D
                x={394}
                y={216}
                w={32}
                h={34}
                z0={0}
                z1={18}
                proj={proj}
                topFill="#5E4F44"
                sideSouthFill="#433830"
                sideSideFill="#362C26"
                stroke="#8C7355"
              />

              {/* Kệ tủ TV gỗ óc chó (cao 14px) + Màn hình TV OLED 75" dựng đứng thẳng lên tường (z: 18 -> 48) */}
              <IsoBox3D
                x={466}
                y={154}
                w={22}
                h={128}
                z0={0}
                z1={14}
                proj={proj}
                topFill="#3A2D24"
                sideSouthFill="#261D17"
                sideSideFill="#1E1712"
                stroke="#8C7355"
              />
              <IsoBox3D
                x={480}
                y={170}
                w={4}
                h={96}
                z0={17}
                z1={48}
                proj={proj}
                topFill="#38BDF8"
                sideSouthFill="#0F172A"
                sideSideFill="#0B1324"
                stroke="#38BDF8"
                strokeWidth={1.1}
              />

              {/* Chậu cây xanh 3D góc phòng (Chậu sứ cao 14px + Tán lá cao 34px) */}
              <IsoBox3D x={466} y={114} w={18} h={18} z0={0} z1={14} proj={proj} topFill="#CBD5E1" sideSouthFill="#94A3B8" sideSideFill="#64748B" stroke="#475569" />
              <IsoBox3D x={463} y={111} w={24} h={24} z0={14} z1={34} proj={proj} topFill="#22C55E" sideSouthFill="#15803D" sideSideFill="#166534" stroke="#4ADE80" topOpacity={0.9} />

              {lights.livingRoom && is3DView && (
                <ellipse cx="338" cy="215" rx="145" ry="115" fill="url(#warmAmbientLight)" pointerEvents="none" />
              )}

              {isRoomDimVisible('living') && (
                <g>
                  <AnimatedDimH
                    x1={176}
                    x2={500}
                    y={48}
                    roomY1={90}
                    roomY2={362}
                    axisText={isEn ? 'Wide' : 'Rộng'}
                    valueText={rooms.living.dimensions.split('x')[0].trim()}
                  />
                  <AnimatedDimV
                    x={142}
                    y1={90}
                    y2={362}
                    roomX1={176}
                    roomX2={500}
                    axisText={isEn ? 'Deep' : 'Sâu'}
                    valueText={rooms.living.dimensions.split('x')[1]?.trim() || '3.40m'}
                  />
                </g>
              )}

              <RoomLabelTag
                x={338}
                y={330}
                z={24}
                proj={proj}
                title={
                  archetype === 'STUDIO'
                    ? (isEn ? 'Studio Lounge' : 'Không gian chung')
                    : archetype === 'DUPLEX_PENTHOUSE'
                    ? (isEn ? 'Grand Living' : 'Phòng khách lớn')
                    : rooms.living.code
                }
                area={rooms.living.area}
                showArea={isExplodedMode}
                accent="#C5A880"
                selected={selectedRoom === 'living'}
                lightOn={lights.livingRoom}
              />
            </g>

            {/* ------------------------------------------------------- */}
            {/* [HÀNG BẮC - 3] PHÒNG NGỦ CHÍNH (x=508, y=90)             */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('masterBed')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(28, -28)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={508}
                y={90}
                w={masterWidth}
                h={masterHeight}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#101C30' : 'url(#herringboneOak)'}
                accent="#A78BFA"
                selected={selectedRoom === 'masterBed'}
                wallHeight={58}
                hasNorthWindow={true}
                windowX1={555}
                windowX2={hasMasterBath ? 735 : 855}
              />

              {/* Hệ tủ quần áo cao sát trần (z: 0 -> 48px) nhìn thấy rõ khối tủ đứng 3D */}
              <IsoBox3D
                x={516}
                y={124}
                w={24}
                h={hasSecondaryZone ? 130 : 215}
                z0={0}
                z1={48}
                proj={proj}
                topFill="#46382E"
                sideSouthFill="#2E241D"
                sideSideFill="#231B16"
                stroke="#8C7355"
                strokeWidth={1.1}
              />

              {/* Giường đôi 3D: Thành đầu giường cao 32px + Khung đệm cao 15px + Gối nổi cao 20px + Chăn + 2 Tủ đầu giường */}
              {(() => {
                const bx = hasMasterBath ? 574 : 632;
                return (
                  <g>
                    {/* 2 Tab đầu giường (cao 14px) */}
                    <IsoBox3D x={bx - 26} y={106} w={22} h={22} z0={0} z1={14} proj={proj} topFill="#3D3028" sideSouthFill="#2A211B" sideSideFill="#201914" stroke="#8C7355" />
                    <IsoBox3D x={bx + 134} y={106} w={22} h={22} z0={0} z1={14} proj={proj} topFill="#3D3028" sideSouthFill="#2A211B" sideSideFill="#201914" stroke="#8C7355" />
                    {/* Vách đầu giường bọc nệm cao 32px */}
                    <IsoBox3D x={bx} y={102} w={130} h={11} z0={0} z1={32} proj={proj} topFill="#524338" sideSouthFill="#3D3028" sideSideFill="#2D231D" stroke="#C5A880" />
                    {/* Thân giường & Đệm ngủ dày (cao 15px) */}
                    <IsoBox3D x={bx + 2} y={113} w={126} h={108} z0={0} z1={15} proj={proj} topFill="#F1F5F9" sideSouthFill="#CBD5E1" sideSideFill="#94A3B8" stroke="#94A3B8" />
                    {/* 2 Gối nằm phồng trên mặt đệm (z: 15 -> 20) */}
                    <IsoBox3D x={bx + 12} y={118} w={46} h={20} z0={15} z1={20} proj={proj} topFill="#FFFFFF" sideSouthFill="#E2E8F0" sideSideFill="#CBD5E1" stroke="#CBD5E1" />
                    <IsoBox3D x={bx + 72} y={118} w={46} h={20} z0={15} z1={20} proj={proj} topFill="#FFFFFF" sideSouthFill="#E2E8F0" sideSideFill="#CBD5E1" stroke="#CBD5E1" />
                    {/* Chăn phủ ấm áp nửa dưới giường (z: 15 -> 17.5) */}
                    <IsoBox3D x={bx + 2} y={150} w={126} h={71} z0={15} z1={18} proj={proj} topFill="#483F60" sideSouthFill="#352E47" sideSideFill="#2A2438" stroke="#A78BFA" />
                    {/* Ghế đôn dài cuối giường */}
                    <IsoBox3D x={bx + 18} y={226} w={94} h={16} z0={0} z1={11} proj={proj} topFill="#4A3C32" sideSouthFill="#332922" sideSideFill="#261E19" stroke="#8C7355" />
                  </g>
                );
              })()}

              {lights.bedroomMaster && is3DView && (
                <ellipse
                  cx={hasMasterBath ? 642 : 708}
                  cy={hasSecondaryZone ? 185 : 235}
                  rx={hasMasterBath ? 115 : 165}
                  ry={hasSecondaryZone ? 85 : 135}
                  fill="url(#suiteSoftLight)"
                  pointerEvents="none"
                />
              )}

              {isRoomDimVisible('masterBed') && (
                <g>
                  <AnimatedDimH
                    x1={508}
                    x2={508 + masterWidth}
                    y={48}
                    roomY1={90}
                    roomY2={90 + masterHeight}
                    axisText={isEn ? 'Wide' : 'Rộng'}
                    valueText={rooms.masterBed.dimensions.split('x')[0].trim()}
                  />
                  <AnimatedDimV
                    x={508 + masterWidth + 28}
                    y1={90}
                    y2={90 + masterHeight}
                    roomX1={508}
                    roomX2={508 + masterWidth}
                    axisText={isEn ? 'Deep' : 'Sâu'}
                    valueText={rooms.masterBed.dimensions.split('x')[1]?.trim() || '3.10m'}
                  />
                </g>
              )}

              <RoomLabelTag
                x={hasMasterBath ? 642 : 715}
                y={hasSecondaryZone ? 268 : 395}
                z={24}
                proj={proj}
                title={rooms.masterBed.code}
                area={rooms.masterBed.area}
                showArea={isExplodedMode}
                accent="#A78BFA"
                selected={selectedRoom === 'masterBed'}
                lightOn={lights.bedroomMaster}
              />
            </g>

            {/* ------------------------------------------------------- */}
            {/* [HÀNG BẮC - 4] PHÒNG TẮM RIÊNG (2PN / 3PN / Duplex)      */}
            {/* ------------------------------------------------------- */}
            {hasMasterBath && rooms.masterBath && (
              <g
                onClick={() => setSelectedRoom('masterBath')}
                className="cursor-pointer transition-transform duration-300"
                transform={isExplodedMode ? 'translate(58, -28)' : 'translate(0, 0)'}
              >
                <CutawayRoomShell3D
                  x={786}
                  y={90}
                  w={124}
                  h={200}
                  proj={proj}
                  floorFill={viewMode === '2D_BLUEPRINT' ? '#0D1B2E' : 'url(#bathPorcelain)'}
                  accent="#60A5FA"
                  selected={selectedRoom === 'masterBath'}
                  wallHeight={58}
                />

                {/* Bồn tắm nằm 3D thành cao 18px + mặt nước xanh trong */}
                <IsoBox3D
                  x={798}
                  y={104}
                  w={96}
                  h={40}
                  z0={0}
                  z1={18}
                  proj={proj}
                  topFill="#F8FAFC"
                  sideSouthFill="#CBD5E1"
                  sideSideFill="#94A3B8"
                  stroke="#94A3B8"
                />
                <IsoBox3D
                  x={805}
                  y={110}
                  w={82}
                  h={28}
                  z0={18}
                  z1={19}
                  proj={proj}
                  topFill="#7DD3FC"
                  topOpacity={0.55}
                  stroke="#38BDF8"
                />

                {/* Bàn đá Lavabo đôi cao 20px */}
                <IsoBox3D
                  x={858}
                  y={160}
                  w={42}
                  h={58}
                  z0={0}
                  z1={20}
                  proj={proj}
                  topFill="#E2E8F0"
                  sideSouthFill="#334155"
                  sideSideFill="#1E293B"
                  stroke="#94A3B8"
                />

                {/* Bồn cầu thông minh 3D */}
                <IsoBox3D x={796} y={176} w={9} h={24} z0={0} z1={24} proj={proj} topFill="#F8FAFC" sideSouthFill="#CBD5E1" sideSideFill="#94A3B8" stroke="#64748B" />
                <IsoBox3D x={805} y={177} w={16} h={22} z0={0} z1={12} proj={proj} topFill="#FFFFFF" sideSouthFill="#E2E8F0" sideSideFill="#CBD5E1" stroke="#64748B" />

                {isRoomDimVisible('masterBath') && (
                  <g>
                    <AnimatedDimH x1={786} x2={910} y={48} roomY1={90} roomY2={290} axisText={isEn ? 'Wide' : 'Rộng'} valueText="2.20m" />
                    <AnimatedDimV x={938} y1={90} y2={290} roomX1={786} roomX2={910} axisText={isEn ? 'Deep' : 'Sâu'} valueText="2.05m" />
                  </g>
                )}

                <RoomLabelTag
                  x={848}
                  y={264}
                  z={24}
                  proj={proj}
                  title={rooms.masterBath.code}
                  area={rooms.masterBath.area}
                  showArea={isExplodedMode}
                  accent="#60A5FA"
                  selected={selectedRoom === 'masterBath'}
                />
              </g>
            )}

            {/* ------------------------------------------------------- */}
            {/* [HÀNG GIỮA - 5] LỐI CỬA VÀO & TỦ GIÀY (x=50, y=260)       */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('foyer')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(-36, 8)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={50}
                y={260}
                w={120}
                h={140}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#0C1626' : 'url(#luxuryMarble)'}
                accent="#C5A880"
                selected={selectedRoom === 'foyer'}
                wallHeight={50}
              />

              {/* Tủ giày cao sát trần 3D (cao 46px) + Ghế ngồi mang giày (cao 12px) */}
              <IsoBox3D
                x={114}
                y={268}
                w={48}
                h={22}
                z0={0}
                z1={46}
                proj={proj}
                topFill="#46382E"
                sideSouthFill="#2C231C"
                sideSideFill="#211A15"
                stroke="#8C7355"
              />
              <IsoBox3D
                x={120}
                y={294}
                w={36}
                h={16}
                z0={0}
                z1={12}
                proj={proj}
                topFill="#6B5B4E"
                sideSouthFill="#4A3E35"
                sideSideFill="#3A3029"
                stroke="#C5A880"
              />

              {/* Cánh cửa chính 3D dựng đứng thật sự (cao 44px) xoay theo trạng thái Đóng / Mở / Khép hờ */}
              {(() => {
                const endX = doorAjar ? 76 : doorLocked ? 56 : 94;
                const endY = doorAjar ? 364 : doorLocked ? 370 : 344;
                if (!proj.enabled) {
                  return (
                    <g>
                      <path
                        d="M 55,326 A 44,44 0 0,1 99,370"
                        fill={doorAjar ? 'rgba(245,158,11,0.12)' : 'none'}
                        stroke={doorAjar ? '#F59E0B' : doorLocked ? '#10B981' : '#38BDF8'}
                        strokeWidth="1.3"
                        strokeDasharray="4 3"
                      />
                      <line
                        x1="55"
                        y1="326"
                        x2={endX}
                        y2={endY}
                        stroke={doorAjar ? '#F59E0B' : doorLocked ? '#10B981' : '#38BDF8'}
                        strokeWidth="4.2"
                      />
                    </g>
                  );
                }
                const dB1 = p3(55, 326, 0, proj);
                const dB2 = p3(endX, endY, 0, proj);
                const dT2 = p3(endX, endY, 44, proj);
                const dT1 = p3(55, 326, 44, proj);
                const doorAccent = doorAjar ? '#F59E0B' : doorLocked ? '#10B981' : '#38BDF8';
                return (
                  <g>
                    <path
                      d="M 55,326 A 44,44 0 0,1 99,370"
                      fill="none"
                      stroke={doorAccent}
                      strokeWidth="1.2"
                      strokeDasharray="4 3"
                    />
                    <polygon
                      points={pts([dB1, dB2, dT2, dT1])}
                      fill="#3B2D23"
                      stroke={doorAccent}
                      strokeWidth="1.6"
                    />
                  </g>
                );
              })()}

              {doorAjar && (
                <g transform={`translate(${p3(110, 322, 34, proj)[0]}, ${p3(110, 322, 34, proj)[1]})`}>
                  <rect x="-32" y="-9" width="64" height="18" fill="#991B1B" stroke="#F59E0B" strokeWidth="1" />
                  <text x="0" y="3.5" fill="#FEF08A" fontSize="8" fontWeight="bold" textAnchor="middle">
                    {isEn ? 'Door ajar' : 'Khép hờ'}
                  </text>
                </g>
              )}

              {isRoomDimVisible('foyer') && (
                <g>
                  <AnimatedDimH
                    x1={50}
                    x2={170}
                    y={240}
                    roomY1={260}
                    roomY2={400}
                    axisText={isEn ? 'Wide' : 'Rộng'}
                    valueText={rooms.foyer.dimensions.split('x')[0].trim()}
                  />
                  <AnimatedDimV
                    x={18}
                    y1={260}
                    y2={400}
                    roomX1={50}
                    roomX2={170}
                    axisText={isEn ? 'Deep' : 'Sâu'}
                    valueText={rooms.foyer.dimensions.split('x')[1]?.trim() || '1.60m'}
                  />
                </g>
              )}

              <RoomLabelTag
                x={112}
                y={372}
                z={22}
                proj={proj}
                title={rooms.foyer.code}
                area={rooms.foyer.area}
                showArea={isExplodedMode}
                accent="#64748B"
                selected={selectedRoom === 'foyer'}
              />
            </g>

            {/* ------------------------------------------------------- */}
            {/* [HÀNG GIỮA - 6] PHÒNG PHỤ / GÓC LÀM VIỆC (x=508, y=296)  */}
            {/* ------------------------------------------------------- */}
            {hasSecondaryZone && rooms.secondBed && (
              <g
                onClick={() => setSelectedRoom('secondBed')}
                className="cursor-pointer transition-transform duration-300"
                transform={isExplodedMode ? 'translate(28, 6)' : 'translate(0, 0)'}
              >
                <CutawayRoomShell3D
                  x={508}
                  y={296}
                  w={402}
                  h={154}
                  proj={proj}
                  floorFill={viewMode === '2D_BLUEPRINT' ? '#0F1C30' : 'url(#herringboneOak)'}
                  accent="#38BDF8"
                  selected={selectedRoom === 'secondBed'}
                  wallHeight={48}
                />

                {archetype === '1PN' ? (
                  <>
                    {/* Bàn làm việc cao 18px + Màn hình đứng + Sofa đọc sách 3D */}
                    <IsoBox3D x={526} y={310} w={140} h={30} z0={0} z1={18} proj={proj} topFill="#4A3B31" sideSouthFill="#332820" sideSideFill="#261E18" stroke="#C5A880" />
                    <IsoBox3D x={580} y={316} w={34} h={5} z0={18} z1={34} proj={proj} topFill="#38BDF8" sideSouthFill="#0F172A" sideSideFill="#1E293B" stroke="#38BDF8" />
                    <IsoBox3D x={724} y={312} w={164} h={66} z0={0} z1={15} proj={proj} topFill="#354B63" sideSouthFill="#243547" sideSideFill="#1B2836" stroke="#38BDF8" />
                    <IsoBox3D x={724} y={312} w={164} h={12} z0={15} z1={26} proj={proj} topFill="#463B34" sideSouthFill="#332A24" sideSideFill="#26201B" stroke="#8C7355" />
                  </>
                ) : archetype === '3PN' ? (
                  <>
                    {/* Vách tường đứng ngăn đôi Phòng Ngủ 2 & Phòng Ngủ 3 (cao 44px) */}
                    <IsoBox3D x={706} y={302} w={6} h={144} z0={0} z1={44} proj={proj} topFill="#475569" sideSouthFill="#273244" sideSideFill="#1E293B" stroke="#64748B" />
                    {/* Giường 3D PN 2 + Tủ đứng */}
                    <IsoBox3D x={528} y={308} w={96} h={10} z0={0} z1={28} proj={proj} topFill="#4A3C32" sideSouthFill="#332922" sideSideFill="#261E19" stroke="#8C7355" />
                    <IsoBox3D x={528} y={318} w={96} h={78} z0={0} z1={14} proj={proj} topFill="#2B4563" sideSouthFill="#1E3247" sideSideFill="#162536" stroke="#38BDF8" />
                    <IsoBox3D x={640} y={308} w={54} h={22} z0={0} z1={44} proj={proj} topFill="#46382E" sideSouthFill="#2E241D" sideSideFill="#221A15" stroke="#8C7355" />
                    {/* Giường 3D PN 3 + Tủ đứng */}
                    <IsoBox3D x={728} y={308} w={96} h={10} z0={0} z1={28} proj={proj} topFill="#4A3C32" sideSouthFill="#332922" sideSideFill="#261E19" stroke="#8C7355" />
                    <IsoBox3D x={728} y={318} w={96} h={78} z0={0} z1={14} proj={proj} topFill="#2B4563" sideSouthFill="#1E3247" sideSideFill="#162536" stroke="#38BDF8" />
                    <IsoBox3D x={840} y={308} w={54} h={22} z0={0} z1={44} proj={proj} topFill="#46382E" sideSouthFill="#2E241D" sideSideFill="#221A15" stroke="#8C7355" />
                  </>
                ) : archetype === 'DUPLEX_PENTHOUSE' ? (
                  <>
                    {/* Quầy bar cao 26px + Cầu thang bậc leo cao dần thật sự trong không gian 3D! */}
                    <IsoBox3D x={528} y={316} w={136} h={32} z0={0} z1={26} proj={proj} topFill="#222C3A" sideSouthFill="#161E29" sideSideFill="#10161F" stroke="#C5A880" strokeWidth={1.2} />
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((step) => (
                      <IsoBox3D
                        key={step}
                        x={712 + step * 22}
                        y={314}
                        w={19}
                        h={78}
                        z0={step * 5}
                        z1={(step + 1) * 6}
                        proj={proj}
                        topFill="#3B2E24"
                        sideSouthFill="#241C16"
                        sideSideFill="#1A1410"
                        stroke="#C5A880"
                      />
                    ))}
                  </>
                ) : (
                  <>
                    {/* Căn 2PN: Tủ áo đứng cao 44px + Giường ngủ 3D + Bàn học */}
                    <IsoBox3D x={520} y={306} w={106} h={22} z0={0} z1={44} proj={proj} topFill="#46382E" sideSouthFill="#2E241D" sideSideFill="#221A15" stroke="#8C7355" />
                    <IsoBox3D x={658} y={306} w={114} h={10} z0={0} z1={28} proj={proj} topFill="#4A3C32" sideSouthFill="#332922" sideSideFill="#261E19" stroke="#8C7355" />
                    <IsoBox3D x={658} y={316} w={114} h={84} z0={0} z1={14} proj={proj} topFill="#2B4563" sideSouthFill="#1E3247" sideSideFill="#162536" stroke="#38BDF8" />
                    <IsoBox3D x={668} y={320} w={42} h={16} z0={14} z1={19} proj={proj} topFill="#FFFFFF" sideSouthFill="#CBD5E1" sideSideFill="#94A3B8" stroke="#CBD5E1" />
                    <IsoBox3D x={720} y={320} w={42} h={16} z0={14} z1={19} proj={proj} topFill="#FFFFFF" sideSouthFill="#CBD5E1" sideSideFill="#94A3B8" stroke="#CBD5E1" />
                    <IsoBox3D x={802} y={312} w={92} h={28} z0={0} z1={18} proj={proj} topFill="#4A3B31" sideSouthFill="#332820" sideSideFill="#261E18" stroke="#C5A880" />
                  </>
                )}

                {secondaryZoneMeta.lightOn && is3DView && (
                  <ellipse cx="708" cy="372" rx="165" ry="65" fill="url(#suiteSoftLight)" pointerEvents="none" />
                )}

                {isRoomDimVisible('secondBed') && (
                  <g>
                    <AnimatedDimH
                      x1={508}
                      x2={910}
                      y={272}
                      roomY1={296}
                      roomY2={450}
                      axisText={isEn ? 'Wide' : 'Rộng'}
                      valueText={secondaryZoneMeta.dims.split('x')[0].trim()}
                    />
                    <AnimatedDimV
                      x={938}
                      y1={296}
                      y2={450}
                      roomX1={508}
                      roomX2={910}
                      axisText={isEn ? 'Deep' : 'Sâu'}
                      valueText={secondaryZoneMeta.dims.split('x')[1]?.trim() || '3.40m'}
                    />
                  </g>
                )}

                <RoomLabelTag
                  x={605}
                  y={426}
                  z={22}
                  proj={proj}
                  title={secondaryZoneMeta.shortTitle}
                  area={rooms.secondBed.area}
                  showArea={isExplodedMode}
                  accent="#38BDF8"
                  selected={selectedRoom === 'secondBed'}
                  lightOn={secondaryZoneMeta.lightOn}
                />
              </g>
            )}

            {/* ------------------------------------------------------- */}
            {/* [HÀNG NAM - 7] GIAN BẾP & BÀN ĂN (x=176, y=368, w=324, h=182) */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('diningKitchen')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(-4, 30)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={176}
                y={368}
                w={324}
                h={182}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#0C1626' : 'url(#luxuryMarble)'}
                accent="#F59E0B"
                selected={selectedRoom === 'diningKitchen'}
                wallHeight={46}
              />

              {/* Bàn ăn 3D cao 18px + 6 ghế ăn xung quanh cao 12px */}
              <g>
                <IsoBox3D x={268} y={382} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
                <IsoBox3D x={312} y={382} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
                <IsoBox3D x={356} y={382} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />

                <IsoBox3D
                  x={254}
                  y={395}
                  w={140}
                  h={48}
                  z0={0}
                  z1={18}
                  proj={proj}
                  topFill="#242E3D"
                  sideSouthFill="#151C26"
                  sideSideFill="#10151D"
                  stroke="#C5A880"
                  strokeWidth={1.3}
                />

                <IsoBox3D x={268} y={445} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
                <IsoBox3D x={312} y={445} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
                <IsoBox3D x={356} y={445} w={24} h={12} z0={0} z1={12} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
              </g>

              {/* Hệ tủ bếp chữ L 3D mặt đá sáng cao 22px */}
              <IsoBox3D
                x={184}
                y={420}
                w={38}
                h={86}
                z0={0}
                z1={22}
                proj={proj}
                topFill="#E2E8F0"
                sideSouthFill="#334155"
                sideSideFill="#1E293B"
                stroke="#94A3B8"
              />
              <IsoBox3D
                x={184}
                y={506}
                w={258}
                h={36}
                z0={0}
                z1={22}
                proj={proj}
                topFill="#E2E8F0"
                sideSouthFill="#334155"
                sideSideFill="#1E293B"
                stroke="#94A3B8"
              />
              {/* Chậu rửa đôi âm mặt đá (z=22) */}
              <IsoBox3D x={190} y={440} w={24} h={44} z0={22} z1={23} proj={proj} topFill="#1E293B" stroke="#64748B" />
              {/* Mặt bếp từ đen bóng trên mặt đá (z=22 -> 23) */}
              <IsoBox3D x={304} y={512} w={64} h={24} z0={22} z1={23.5} proj={proj} topFill="#0A0E14" stroke="#EF4444" strokeWidth={0.9} />

              {/* Tủ lạnh lớn 2 cánh cao 48px nổi bật góc bếp */}
              <IsoBox3D
                x={446}
                y={494}
                w={44}
                h={48}
                z0={0}
                z1={48}
                proj={proj}
                topFill="#475569"
                sideSouthFill="#293548"
                sideSideFill="#1E293B"
                stroke="#94A3B8"
                strokeWidth={1.2}
              />

              {lights.kitchen && is3DView && (
                <ellipse cx="330" cy="450" rx="135" ry="78" fill="url(#warmAmbientLight)" pointerEvents="none" />
              )}

              {isRoomDimVisible('diningKitchen') && (
                <g>
                  <AnimatedDimH
                    x1={176}
                    x2={500}
                    y={580}
                    roomY1={368}
                    roomY2={550}
                    axisText={isEn ? 'Wide' : 'Rộng'}
                    valueText={rooms.diningKitchen.dimensions.split('x')[0].trim()}
                  />
                  <AnimatedDimV
                    x={142}
                    y1={368}
                    y2={550}
                    roomX1={176}
                    roomX2={500}
                    axisText={isEn ? 'Deep' : 'Sâu'}
                    valueText={rooms.diningKitchen.dimensions.split('x')[1]?.trim() || '2.40m'}
                  />
                </g>
              )}

              <RoomLabelTag
                x={432}
                y={416}
                z={22}
                proj={proj}
                title={isEn ? 'Kitchen & Dining' : 'Bếp & Bàn ăn'}
                area={rooms.diningKitchen.area}
                showArea={isExplodedMode}
                accent="#F59E0B"
                selected={selectedRoom === 'diningKitchen'}
                lightOn={lights.kitchen}
              />
            </g>

            {/* ------------------------------------------------------- */}
            {/* [HÀNG NAM - 8] BAN CÔNG ĐÓN GIÓ (x=508, y=456, w=402, h=94) */}
            {/* ------------------------------------------------------- */}
            <g
              onClick={() => setSelectedRoom('balcony')}
              className="cursor-pointer transition-transform duration-300"
              transform={isExplodedMode ? 'translate(28, 36)' : 'translate(0, 0)'}
            >
              <CutawayRoomShell3D
                x={508}
                y={456}
                w={402}
                h={94}
                proj={proj}
                floorFill={viewMode === '2D_BLUEPRINT' ? '#0B1F1D' : 'url(#teakDecking)'}
                accent="#10B981"
                selected={selectedRoom === 'balcony'}
                isBalcony={true}
              />

              {/* Rèm cửa & Hệ cửa kính trượt ngăn phòng với ban công (dựng cao 42px trong 3D!) */}
              {proj.enabled ? (
                <polygon
                  points={pts([
                    p3(512, 457, 0, proj),
                    p3(906, 457, 0, proj),
                    p3(906, 457, 42, proj),
                    p3(512, 457, 42, proj),
                  ])}
                  fill={curtainsOpen ? '#7DD3FC' : '#C5A880'}
                  fillOpacity={curtainsOpen ? 0.16 : 0.42}
                  stroke={curtainsOpen ? '#7DD3FC' : '#E2C9A5'}
                  strokeWidth={1.3}
                />
              ) : (
                <line
                  x1="512"
                  y1="457"
                  x2="906"
                  y2="457"
                  stroke={curtainsOpen ? '#C5A880' : '#64748B'}
                  strokeWidth={curtainsOpen ? '3' : '6'}
                  strokeDasharray={curtainsOpen ? '12 8' : 'none'}
                />
              )}

              {/* Bồn cây xanh 3D & Bàn trà ngoài trời 3D */}
              <IsoBox3D x={520} y={474} w={68} h={56} z0={0} z1={14} proj={proj} topFill="#1E3528" sideSouthFill="#14241B" sideSideFill="#0F1C15" stroke="#10B981" />
              <IsoBox3D x={526} y={480} w={56} h={44} z0={14} z1={30} proj={proj} topFill="#22C55E" sideSouthFill="#15803D" sideSideFill="#166534" stroke="#4ADE80" topOpacity={0.92} />

              <IsoBox3D x={652} y={488} w={24} h={26} z0={0} z1={13} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />
              <IsoBox3D x={686} y={486} w={32} h={30} z0={0} z1={16} proj={proj} topFill="#222C3A" sideSouthFill="#141B24" sideSideFill="#0F141C" stroke="#C5A880" />
              <IsoBox3D x={728} y={488} w={24} h={26} z0={0} z1={13} proj={proj} topFill="#57493F" sideSouthFill="#3E342D" sideSideFill="#2E2621" stroke="#8C7355" />

              {/* Lan can kính cường lực 3D đứng dọc mép ngoài ban công (cao 28px trong suốt) */}
              {proj.enabled ? (
                <g>
                  {/* Tấm kính mặt Nam */}
                  <polygon
                    points={pts([
                      p3(508, 550, 0, proj),
                      p3(910, 550, 0, proj),
                      p3(910, 550, 28, proj),
                      p3(508, 550, 28, proj),
                    ])}
                    fill="url(#balconyGlass3D)"
                    stroke="#7DD3FC"
                    strokeWidth={1.4}
                  />
                  {/* Tấm kính mặt Đông */}
                  <polygon
                    points={pts([
                      p3(910, 456, 0, proj),
                      p3(910, 550, 0, proj),
                      p3(910, 550, 28, proj),
                      p3(910, 456, 28, proj),
                    ])}
                    fill="url(#balconyGlass3D)"
                    stroke="#7DD3FC"
                    strokeWidth={1.4}
                  />
                  {/* Tay vịn kim loại màu vàng champagne trên đỉnh kính */}
                  <polyline
                    points={pts([
                      p3(508, 550, 28, proj),
                      p3(910, 550, 28, proj),
                      p3(910, 456, 28, proj),
                    ])}
                    fill="none"
                    stroke="#E2C9A5"
                    strokeWidth={2.2}
                  />
                </g>
              ) : (
                <g>
                  <line x1="508" y1="549" x2="910" y2="549" stroke="#38BDF8" strokeWidth="4" />
                  <line x1="909" y1="456" x2="909" y2="550" stroke="#38BDF8" strokeWidth="4" />
                </g>
              )}

              {lights.balcony && is3DView && (
                <ellipse cx="702" cy="502" rx="125" ry="40" fill="url(#warmAmbientLight)" pointerEvents="none" />
              )}

              {isRoomDimVisible('balcony') && (
                <g>
                  <AnimatedDimH
                    x1={508}
                    x2={910}
                    y={580}
                    roomY1={456}
                    roomY2={550}
                    axisText={isEn ? 'Long' : 'Dài'}
                    valueText={rooms.balcony.dimensions.split('x')[0].trim()}
                  />
                  <AnimatedDimV
                    x={938}
                    y1={456}
                    y2={550}
                    roomX1={508}
                    roomX2={910}
                    axisText={isEn ? 'Wide' : 'Rộng'}
                    valueText={rooms.balcony.dimensions.split('x')[1]?.trim() || '1.25m'}
                  />
                </g>
              )}

              <RoomLabelTag
                x={832}
                y={506}
                z={24}
                proj={proj}
                title={rooms.balcony.code}
                area={rooms.balcony.area}
                showArea={isExplodedMode}
                accent="#10B981"
                selected={selectedRoom === 'balcony'}
                lightOn={lights.balcony}
              />
            </g>

            {/* ======================================================= */}
            {/* 9. NÚT BẬT/TẮT THIẾT BỊ NỔI TRONG KHÔNG GIAN 3D         */}
            {/* ======================================================= */}
            {canControl && (
              <g>
                <ArchitecturalDevicePin
                  x={430}
                  y={104}
                  z={44}
                  proj={proj}
                  kind="AC"
                  active={acPower}
                  activeColor="#0284C7"
                  label={acPower ? `${acTemp}°C` : 'OFF'}
                  onClick={onToggleAC}
                />
                <ArchitecturalDevicePin
                  x={55}
                  y={326}
                  z={32}
                  proj={proj}
                  kind="LOCK"
                  active={doorLocked && !doorAjar}
                  activeColor={doorAjar ? '#D97706' : doorLocked ? '#10B981' : '#F43F5E'}
                  onClick={onToggleDoor}
                />
                <ArchitecturalDevicePin
                  x={702}
                  y={457}
                  z={38}
                  proj={proj}
                  kind="CURTAIN"
                  active={curtainsOpen}
                  activeColor="#C5A880"
                  onClick={onToggleCurtains}
                />
                <ArchitecturalDevicePin
                  x={338}
                  y={202}
                  z={30}
                  proj={proj}
                  kind="LIGHT"
                  active={lights.livingRoom}
                  activeColor="#C5A880"
                  onClick={() => onToggleLight?.('livingRoom')}
                />
                <ArchitecturalDevicePin
                  x={hasMasterBath ? 637 : 693}
                  y={172}
                  z={30}
                  proj={proj}
                  kind="LIGHT"
                  active={lights.bedroomMaster}
                  activeColor="#A78BFA"
                  onClick={() => onToggleLight?.('bedroomMaster')}
                />
                {hasSecondaryZone && (
                  <ArchitecturalDevicePin
                    x={702}
                    y={360}
                    z={28}
                    proj={proj}
                    kind="LIGHT"
                    active={secondaryZoneMeta.lightOn}
                    activeColor="#38BDF8"
                    onClick={() => onToggleLight?.(secondaryZoneMeta.lightKey)}
                  />
                )}
                <ArchitecturalDevicePin
                  x={324}
                  y={420}
                  z={28}
                  proj={proj}
                  kind="LIGHT"
                  active={lights.kitchen}
                  activeColor="#F59E0B"
                  onClick={() => onToggleLight?.('kitchen')}
                />
                <ArchitecturalDevicePin
                  x={612}
                  y={502}
                  z={26}
                  proj={proj}
                  kind="LIGHT"
                  active={lights.balcony}
                  activeColor="#10B981"
                  onClick={() => onToggleLight?.('balcony')}
                />
              </g>
            )}
          </svg>
        </div>

        {/* HUD Góc Trên Bên Trái */}
        <div className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 bg-[#0E131B]/88 border border-[#C5A880]/35 px-3 py-2 text-[10.5px] space-y-0.5 backdrop-blur-xl rounded-none shadow-xl max-w-[calc(100%-7rem)] pointer-events-none">
          <div className="text-white font-bold flex items-center gap-1.5 truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate font-serif tracking-wide">
              {t('Căn hộ', 'Home')} {apartmentCode}
            </span>
            {isExplodedMode && <span className="text-[#C5A880] font-mono">• {clearArea} m²</span>}
          </div>
          <div className="text-gray-300 text-[10px] truncate">
            {t(apartmentType)} •{' '}
            <span className="text-[#E2C9A5]">
              {viewMode === '3D_BLOCKS'
                ? t('Góc nhìn tổ ấm 3D', '3D Home View')
                : viewMode === '2D_BLUEPRINT'
                ? t('Sơ đồ các phòng', 'Room Layout')
                : t('Đo kích thước từng phòng', 'Room Measurements')}
            </span>
          </div>
        </div>

        {/* Hướng gió ban công góc trên phải */}
        <div className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 bg-[#0E131B]/85 border border-[#263244] px-2.5 py-1.5 text-[10px] text-gray-300 backdrop-blur-xl rounded-none flex items-center gap-1.5 pointer-events-none">
          <Compass className="w-3.5 h-3.5 text-[#C5A880]" />
          <span>{isEn ? 'Southeast breeze' : 'Gió Đông Nam'}</span>
        </div>

        {/* Gợi ý thao tác góc dưới */}
        <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 bg-[#0E131B]/85 border border-[#C5A880]/35 px-2.5 py-1 text-[10px] text-[#E2C9A5] rounded-none backdrop-blur-xl pointer-events-none">
          {isExplodedMode
            ? t('Chạm vào phòng bất kỳ để xem số đo chiều rộng & chiều sâu', 'Tap any room to see its width & depth')
            : viewMode === '2D_BLUEPRINT'
            ? t('Chạm vào từng phòng để xem tiện nghi hoặc bật tắt thiết bị', 'Tap a room to view features or toggle devices')
            : t('Kéo nhẹ để xoay khối nhà 3D • Chạm vào phòng để bật đèn, mở rèm', 'Drag gently to orbit 3D rooms • Tap to control lights & blinds')}
        </div>
      </div>

      {/* ============================================================= */}
      {/* 4. THÔNG TIN PHÒNG & ĐIỀU KHIỂN TRỰC TIẾP                      */}
      {/* ============================================================= */}
      {activeRoom && (
        <div className="p-3.5 sm:p-4 bg-[#0E131B] border-t border-[#1E293B] flex flex-col gap-3.5">
          {/* Bảng thông số đo đạc — CHỈ HIỆN KHI Ở CHẾ ĐỘ TÁCH PHÒNG & ĐO ĐẠC */}
          {isExplodedMode && (() => {
            const parts = activeRoom.dimensions.split('x').map((s) => s.trim());
            const widthStr = parts[0] || '—';
            const depthStr = parts[1] || '—';
            const ratioPct = Math.min(100, Math.round((activeRoom.area / Math.max(clearArea, 1)) * 100));
            return (
              <div className="p-3 bg-[#141B24] border border-[#C5A880]/40 rounded-none grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="px-2.5 py-1.5 bg-[#0A0E14] border border-[#1E293B]">
                  <div className="text-[10px] text-gray-400">{selectedRoom === 'balcony' ? t('Chiều dài ban công', 'Balcony length') : t('Chiều ngang phòng', 'Room width')}</div>
                  <div className="text-sm font-bold text-[#E2C9A5] font-mono mt-0.5">{widthStr}</div>
                </div>
                <div className="px-2.5 py-1.5 bg-[#0A0E14] border border-[#1E293B]">
                  <div className="text-[10px] text-gray-400">{selectedRoom === 'balcony' ? t('Độ rộng lối đứng', 'Balcony depth') : t('Chiều sâu phòng', 'Room depth')}</div>
                  <div className="text-sm font-bold text-[#E2C9A5] font-mono mt-0.5">{depthStr}</div>
                </div>
                <div className="px-2.5 py-1.5 bg-[#0A0E14] border border-[#1E293B]">
                  <div className="text-[10px] text-gray-400">{t('Diện tích sử dụng', 'Usable floor space')}</div>
                  <div className="text-sm font-bold text-white font-mono mt-0.5">{activeRoom.area} m²</div>
                </div>
                <div className="px-2.5 py-1.5 bg-[#0A0E14] border border-[#1E293B]">
                  <div className="text-[10px] text-gray-400">{t('Tỉ lệ trong căn hộ', 'Share of home')}</div>
                  <div className="text-sm font-bold text-emerald-400 font-mono mt-0.5">~{ratioPct}% ({clearArea} m²)</div>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10.5px] font-semibold px-2 py-0.5 bg-[#141B24] border border-[#C5A880]/50 text-[#E2C9A5] rounded-none inline-flex items-center whitespace-nowrap">
                  {activeRoom.code}
                </span>
                <h4 className="text-white font-serif font-bold text-sm sm:text-base truncate">
                  {activeRoom.name}
                </h4>
                {activeRoom.temperature != null && (
                  <span className="inline-flex items-center gap-1 text-xs text-sky-300 bg-[#141B24] px-2 py-0.5 border border-[#1E293B] whitespace-nowrap">
                    <Thermometer className="w-3.5 h-3.5" /> {activeRoom.temperature}°C
                  </span>
                )}
                {activeRoom.humidity != null && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-300 bg-[#141B24] px-2 py-0.5 border border-[#1E293B] whitespace-nowrap">
                    <Droplets className="w-3.5 h-3.5" /> {t('Độ ẩm', 'Humidity')} {activeRoom.humidity}%
                  </span>
                )}
              </div>

              <p className="text-xs text-gray-300 leading-relaxed">
                {activeRoom.description}
              </p>
            </div>

            {canControl ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                    className={`h-10 sm:h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 ${
                      (selectedRoom === 'living' && lights.livingRoom) ||
                      (selectedRoom === 'masterBed' && lights.bedroomMaster) ||
                      (selectedRoom === 'secondBed' && secondaryZoneMeta.lightOn) ||
                      (selectedRoom === 'diningKitchen' && lights.kitchen) ||
                      (selectedRoom === 'balcony' && lights.balcony)
                        ? 'bg-[#C5A880] text-[#0A0E14] hover:bg-[#E2C9A5]'
                        : 'bg-[#141B24] text-gray-300 border border-[#2B3544] hover:border-[#C5A880] hover:text-white'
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
                        ? (lights.kitchen ? t('Tắt Đèn Bếp & Ăn', 'Turn Off Kitchen Light') : t('Bật Đèn Bếp & Ăn', 'Turn On Kitchen Light'))
                        : (lights.balcony ? t('Tắt Đèn Ban Công', 'Turn Off Balcony Light') : t('Bật Đèn Ban Công', 'Turn On Balcony Light'))}
                    </span>
                  </button>
                )}

                {selectedRoom === 'living' && onToggleAC && (
                  <div
                    className={`h-10 sm:h-9 inline-flex items-stretch rounded-none border transition-all overflow-hidden ${
                      acPower ? 'bg-[#0E1724] border-sky-500/50' : 'bg-[#141B24] border-[#2B3544]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={onToggleAC}
                      className={`h-full px-3 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                        acPower ? 'bg-sky-600 hover:bg-sky-500 text-white' : 'text-gray-300 hover:text-white'
                      }`}
                    >
                      <Wind className="w-3.5 h-3.5" />
                      <span>{acPower ? t('Điều Hòa: Bật', 'AC: On') : t('Bật Điều Hòa', 'Turn On AC')}</span>
                    </button>

                    {acPower && onChangeTemp && (
                      <div className="h-full flex items-center px-2 gap-1.5 border-l border-sky-500/40 bg-[#0A0E14]">
                        <button
                          type="button"
                          onClick={() => onChangeTemp(-1)}
                          className="w-6 h-6 rounded-none bg-[#141B24] hover:bg-sky-600 hover:text-white text-sky-300 border border-sky-500/30 flex items-center justify-center text-xs font-bold"
                        >
                          -
                        </button>
                        <span className="font-mono text-xs font-bold text-sky-400 px-1 min-w-[36px] text-center">
                          {acTemp}°C
                        </span>
                        <button
                          type="button"
                          onClick={() => onChangeTemp(1)}
                          className="w-6 h-6 rounded-none bg-[#141B24] hover:bg-sky-600 hover:text-white text-sky-300 border border-sky-500/30 flex items-center justify-center text-xs font-bold"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedRoom === 'balcony' && (
                  <button
                    type="button"
                    onClick={onToggleCurtains}
                    className={`h-10 sm:h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 ${
                      curtainsOpen
                        ? 'bg-[#C5A880] text-[#0A0E14] hover:bg-[#E2C9A5]'
                        : 'bg-[#141B24] text-gray-300 border border-[#2B3544] hover:border-[#C5A880] hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>{curtainsOpen ? t('Đóng Rèm Ban Công', 'Close Balcony Blinds') : t('Mở Rèm Ban Công', 'Open Balcony Blinds')}</span>
                  </button>
                )}

                {selectedRoom === 'foyer' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleDoor}
                      className={`h-10 sm:h-9 px-3.5 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-2 ${
                        doorLocked
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500 border border-emerald-500/40'
                          : 'bg-rose-600 text-white hover:bg-rose-500 border border-rose-500/40'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{doorLocked ? t('Đang Khóa (Mở)', 'Locked (Unlock)') : t('Đang Mở (Khóa)', 'Unlocked (Lock)')}</span>
                    </button>

                    {onToggleDoorAjar && (
                      <button
                        type="button"
                        onClick={onToggleDoorAjar}
                        className={`h-10 sm:h-9 px-3 text-xs font-bold uppercase tracking-wider transition-all rounded-none flex items-center gap-1.5 border ${
                          doorAjar
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                            : 'bg-[#141B24] text-gray-300 border-[#2B3544] hover:text-white'
                        }`}
                      >
                        <DoorOpen className="w-3.5 h-3.5" />
                        <span>{doorAjar ? t('Cửa đang khép hờ', 'Door is ajar') : t('Cửa đã đóng kín', 'Door closed tight')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-gray-300 bg-[#141B24] px-3.5 py-2 border border-[#222D3D] rounded-none flex items-center gap-2 shrink-0">
                <Info className="w-3.5 h-3.5 text-[#C5A880]" />
                <span>{t('Bạn đang xem mô hình không gian căn hộ.', 'Viewing home space layout.')}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
