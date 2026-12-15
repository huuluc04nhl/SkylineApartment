'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import { 
  Activity, 
  Receipt, 
  Car, 
  Flame, 
  Eye, 
  Radio, 
  CheckCircle2, 
  TrendingUp,
  Building,
  ShieldCheck,
  Clock,
  Sliders
} from 'lucide-react';
import { getApartmentUnits } from '@/lib/apartmentStore';
import type { GeneratedVisitorPass, GateAuditLog } from '@/lib/visitorStore';
import { getBills } from '@/lib/billingStore';
import { useLanguage } from '@/lib/languageContext';

// Cấu trúc dữ liệu phân tầng an ninh và cảnh báo BMS
interface FloorThreatData {
  floor: 'B2' | 'B1' | 'L1' | '20' | '30' | '34';
  floorName: string;
  threatLevel: 'NORMAL' | 'WARNING' | 'CRITICAL';
  activeNodes: number;
  threats: {
    id: string;
    type: 'FIRE' | 'WATER' | 'INTRUSION' | 'PARKING';
    title: string;
    location: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    confidence: number;
    snapshot: string;
    time: string;
    coords: { x: number; y: number };
    actionHint: string;
  }[];
}

const FLOOR_THREAT_DATABASE: Record<string, FloorThreatData> = {
  B2: {
    floor: 'B2',
    floorName: 'Hầm B2 • Trạm Bơm & Bể PCCC',
    threatLevel: 'NORMAL',
    activeNodes: 22,
    threats: [
      {
        id: 'T-B2-01',
        type: 'WATER',
        title: 'Áp lực nước PCCC ổn định (6.2 bar)',
        location: 'Trạm bơm Grundfos Hầm B2',
        severity: 'LOW',
        confidence: 0.99,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:55',
        coords: { x: 28, y: 32 },
        actionHint: 'Áp lực 6.2 bar, bể nước đạt 94% dung tích.'
      }
    ]
  },
  B1: {
    floor: 'B1',
    floorName: 'Hầm B1 • Bãi Đỗ Xe & Trạm Biến Áp',
    threatLevel: 'WARNING',
    activeNodes: 32,
    threats: [
      {
        id: 'T-B1-01',
        type: 'FIRE',
        title: 'Nhiệt độ tủ điện trung thế: 42°C',
        location: 'Trạm biến áp Hầm B1',
        severity: 'MEDIUM',
        confidence: 0.94,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:52',
        coords: { x: 26, y: 72 },
        actionHint: 'Tự động kích hoạt quạt tản nhiệt.'
      },
      {
        id: 'T-B1-02',
        type: 'PARKING',
        title: 'Xe đỗ chắn họng nước cứu hỏa',
        location: 'Hành lang lối thoát hiểm (Cột B1-08)',
        severity: 'MEDIUM',
        confidence: 0.91,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:45',
        coords: { x: 74, y: 30 },
        actionHint: 'Bảo vệ ca trực đã tiếp cận xử lý.'
      }
    ]
  },
  L1: {
    floor: 'L1',
    floorName: 'Tầng 1 • Sảnh Grand Lobby & Lễ Tân',
    threatLevel: 'NORMAL',
    activeNodes: 26,
    threats: [
      {
        id: 'T-L1-01',
        type: 'INTRUSION',
        title: 'Cổng FaceID lễ tân vận hành tốt',
        location: 'Sảnh chính Tầng 1',
        severity: 'LOW',
        confidence: 0.98,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:58',
        coords: { x: 74, y: 72 },
        actionHint: 'Nhận diện mở cửa tức thì < 0.2s.'
      }
    ]
  },
  '20': {
    floor: '20',
    floorName: 'Tầng 20 • Gian Lánh Nạn PCCC',
    threatLevel: 'NORMAL',
    activeNodes: 18,
    threats: [
      {
        id: 'T-20-01',
        type: 'FIRE',
        title: 'Áp suất dương buồng đệm an toàn',
        location: 'Gian lánh nạn Tầng 20',
        severity: 'LOW',
        confidence: 0.97,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:42',
        coords: { x: 50, y: 50 },
        actionHint: 'Hệ thống liên lạc khẩn cấp sẵn sàng 100%.'
      }
    ]
  },
  '30': {
    floor: '30',
    floorName: 'Tầng 30 • Hành Lang Căn Hộ',
    threatLevel: 'NORMAL',
    activeNodes: 20,
    threats: [
      {
        id: 'T-30-01',
        type: 'WATER',
        title: 'Cảm biến rò rỉ nước bình thường',
        location: 'Hộp kỹ thuật tầng 30 (Khu căn CH-06)',
        severity: 'LOW',
        confidence: 0.96,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:50',
        coords: { x: 74, y: 30 },
        actionHint: 'Áp lực 2.8 bar, không ghi nhận rò rỉ.'
      }
    ]
  },
  '34': {
    floor: '34',
    floorName: 'Tầng 34 • Phòng Máy Kéo & Mái',
    threatLevel: 'NORMAL',
    activeNodes: 16,
    threats: [
      {
        id: 'T-34-01',
        type: 'FIRE',
        title: 'Quạt tăng áp hút khói sẵn sàng',
        location: 'Trục kỹ thuật tầng mái BS-07',
        severity: 'LOW',
        confidence: 0.99,
        snapshot: '/masterplan/the-tropical-masterplan.png',
        time: '00:40',
        coords: { x: 28, y: 32 },
        actionHint: 'Áp suất 50 Pa, van chặn lửa mở sẵn sàng.'
      }
    ]
  }
};

export default function AdminDashboard() {
  const { t, isEn } = useLanguage();
  const [selectedFloor, setSelectedFloor] = useState<'B2' | 'B1' | 'L1' | '20' | '30' | '34'>('B1');
  const [selectedThreatId, setSelectedThreatId] = useState<string>('T-B1-01');
  const [isEmergencyActive, setIsEmergencyActive] = useState(false);
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null);
  
  // Realtime clock display
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTimeStr(now.toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour12: false }) + ' • ' + now.toLocaleDateString(isEn ? 'en-US' : 'vi-VN'));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isEn]);

  // Lấy dữ liệu thật từ /api/apartments, /api/billing & /api/visitor (có fallback từ store)
  const [apartments, setApartments] = useState<any[]>(() => {
    try {
      return getApartmentUnits();
    } catch {
      return [];
    }
  });
  const [bills, setBills] = useState<any[]>(() => {
    try {
      return getBills();
    } catch {
      return [];
    }
  });
  const [visitorPasses, setVisitorPasses] = useState<GeneratedVisitorPass[]>([]);
  const [auditLogs, setAuditLogs] = useState<GateAuditLog[]>([]);
  const [parkingSlots, setParkingSlots] = useState<any[]>([]);
  const [ticketsList, setTicketsList] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/apartments', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.apartments) || json.apartments.length === 0) return;
        setApartments(json.apartments);
      })
      .catch(() => {});

    fetch('/api/billing', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.bills)) return;
        setBills(json.bills);
      })
      .catch(() => {});

    fetch('/api/visitor', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        if (Array.isArray(json.passes)) setVisitorPasses(json.passes);
        if (Array.isArray(json.gateLogs)) setAuditLogs(json.gateLogs);
      })
      .catch((err) => {
        console.warn('Lỗi tải dữ liệu khách thăm cho Dashboard:', err);
      });

    fetch('/api/parking', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.slots)) return;
        setParkingSlots(json.slots);
      })
      .catch(() => {});

    fetch('/api/tickets', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !Array.isArray(json?.tickets)) return;
        setTicketsList(json.tickets);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const occupiedUnits = useMemo(() => {
    return apartments.filter(u => u.status === 'OCCUPIED').length;
  }, [apartments]);

  const maintenanceUnits = useMemo(() => {
    return apartments.filter(u => u.status === 'MAINTENANCE' || u.status === 'HANDOVER_PENDING').length;
  }, [apartments]);

  const vacantUnits = useMemo(() => {
    return apartments.filter(u => u.status === 'VACANT').length;
  }, [apartments]);

  const totalUnits = apartments.length;
  const occupiedPct = totalUnits > 0 ? ((occupiedUnits / totalUnits) * 100).toFixed(1) : '0';
  const maintPct = totalUnits > 0 ? ((maintenanceUnits / totalUnits) * 100).toFixed(1) : '0';
  const vacantPct = totalUnits > 0 ? ((vacantUnits / totalUnits) * 100).toFixed(1) : '0';

  const activeBills = useMemo(() => bills.filter((b) => b.status !== 'Draft'), [bills]);

  const totalPaidRevenue = useMemo(() => {
    return activeBills.filter(b => b.status === 'Paid').reduce((sum, b) => sum + (b.total_amount || 0), 0);
  }, [activeBills]);

  const totalExpectedRevenue = useMemo(() => {
    return activeBills.reduce((sum, b) => sum + (b.total_amount || 0), 0);
  }, [activeBills]);

  const collectionRate = useMemo(() => {
    return totalExpectedRevenue > 0 ? ((totalPaidRevenue / totalExpectedRevenue) * 100).toFixed(1) : '100';
  }, [totalPaidRevenue, totalExpectedRevenue]);

  // Lấy dữ liệu phương tiện xe thực tế đồng bộ 100% với SmartParking (/api/parking + apartments.vehicles)
  const { registeredCars, registeredMotos } = useMemo(() => {
    const carPlates = new Set<string>();
    const motoPlates = new Set<string>();

    parkingSlots.forEach((slot: any) => {
      const plate = String(slot.assigned_license_plate || slot.licensePlate || '').trim().toUpperCase().replace(/[-.\s]/g, '');
      const apt = slot.apartment_code || slot.apartmentCode;
      if (!apt || !plate) return;
      const vType = String(slot.vehicle_type || slot.vehicleType || 'CAR').toUpperCase();
      if (vType === 'CAR') carPlates.add(plate);
      else motoPlates.add(plate);
    });

    apartments.forEach((apt: any) => {
      if (Array.isArray(apt.vehicles)) {
        apt.vehicles.forEach((v: any) => {
          const plate = String(v.plate || '').trim().toUpperCase().replace(/[-.\s]/g, '');
          if (!plate) return;
          if (String(v.type).toUpperCase() === 'CAR') carPlates.add(plate);
          else motoPlates.add(plate);
        });
      }
    });

    return {
      registeredCars: carPlates.size,
      registeredMotos: motoPlates.size,
    };
  }, [parkingSlots, apartments]);

  const activeVisitorCount = useMemo(() => {
    return visitorPasses.filter((p) => p.status === 'ACTIVE' || p.status === 'CHECKED_IN').length;
  }, [visitorPasses]);

  const paidActiveCount = useMemo(() => activeBills.filter((b) => b.status === 'Paid').length, [activeBills]);

  const liveEventLogs = useMemo(() => {
    const events: Array<{ time: string; type: string; text: string; badge: string; badgeColor: string; ts: number }> = [];

    auditLogs.slice(0, 3).forEach((log: any) => {
      const d = log.scannedAt ? new Date(log.scannedAt) : new Date();
      events.push({
        ts: d.getTime() || 0,
        time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        type: isEn ? 'Lobby Gate' : 'Cổng Sảnh',
        text: `${log.visitorName || 'Khách'} • ${isEn ? 'Unit' : 'Căn'} ${log.apartmentCode || ''} (${log.checkpoint || 'L1'})`,
        badge: log.result === 'VALID' ? (isEn ? 'VALID' : 'HỢP LỆ') : (isEn ? 'ALERT' : 'CẢNH BÁO'),
        badgeColor:
          log.result === 'VALID'
            ? 'text-cyan-400 border-cyan-800/80 bg-cyan-950/40'
            : 'text-amber-400 border-amber-800/80 bg-amber-950/40',
      });
    });

    ticketsList.slice(0, 3).forEach((tk: any) => {
      const d = tk.updated_at || tk.created_at ? new Date(tk.updated_at || tk.created_at) : new Date();
      const apt = tk.apt_code || tk.apartment_code || '';
      events.push({
        ts: d.getTime() || 0,
        time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        type: tk.ai_category || 'Kỹ Thuật',
        text: `${apt ? `${isEn ? 'Unit' : 'Căn'} ${apt}: ` : ''}${tk.content || ''}`,
        badge:
          tk.status === 'Resolved'
            ? isEn ? 'RESOLVED' : 'HOÀN TẤT'
            : tk.status === 'Open'
            ? isEn ? 'NEW' : 'MỚI'
            : isEn ? 'ACTIVE' : 'ĐANG XỬ LÝ',
        badgeColor:
          tk.status === 'Resolved'
            ? 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40'
            : 'text-amber-400 border-amber-800/80 bg-amber-950/40',
      });
    });

    activeBills
      .filter((b: any) => b.status === 'Paid' && b.paid_at)
      .slice(0, 2)
      .forEach((b: any) => {
        const d = new Date(b.paid_at);
        const apt = b.apt_code || b.apartment_code || '';
        events.push({
          ts: d.getTime() || 0,
          time: d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          type: b.payment_method || 'Billing',
          text: `${isEn ? 'Settled invoice Unit' : 'Đã thu phí dịch vụ Căn'} ${apt} (${Number(b.total_amount || 0).toLocaleString('vi-VN')} đ)`,
          badge: isEn ? 'SETTLED' : 'ĐÃ THU',
          badgeColor: 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40',
        });
      });

    events.sort((a, b) => b.ts - a.ts);
    if (events.length >= 3) return events.slice(0, 3);

    const fallbacks = [
      {
        ts: 0,
        time: '--:--',
        type: 'BMS Core',
        text: t('Hệ thống điện, trạm bơm áp lực và thang máy 4 tòa BS-07..BS-10 vận hành ổn định', 'Power, water pumps and elevators across BS-07..BS-10 operating normally'),
        badge: t('ỔN ĐỊNH', 'OPTIMAL'),
        badgeColor: 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40',
      },
      {
        ts: 0,
        time: '--:--',
        type: 'PCCC IoT',
        text: t('Cảm biến khói & đầu phun Sprinkler hầm B1/B2 trực tuyến 100%', 'Smoke & sprinkler sensors in B1/B2 online 100%'),
        badge: t('AN TOÀN', 'SAFE'),
        badgeColor: 'text-cyan-400 border-cyan-800/80 bg-cyan-950/40',
      },
      {
        ts: 0,
        time: '--:--',
        type: 'Access L1',
        text: t('Cổng kiểm soát FaceID & QR sảnh đón cư dân sẵn sàng', 'Lobby FaceID & QR access gates active'),
        badge: t('TRỰC TUYẾN', 'ONLINE'),
        badgeColor: 'text-blue-400 border-blue-800/80 bg-blue-950/40',
      },
    ];
    return [...events, ...fallbacks].slice(0, 3);
  }, [auditLogs, ticketsList, activeBills, isEn, t]);

  const currentFloorData = FLOOR_THREAT_DATABASE[selectedFloor] || FLOOR_THREAT_DATABASE['B1'];
  const activeThreat = currentFloorData.threats.find(t => t.id === selectedThreatId) || currentFloorData.threats[0];

  const handleDispatchSecurity = () => {
    setDispatchStatus(isEn ? `Security team dispatched to ${currentFloorData.floorName}.` : `Đã điều động bảo vệ tới ${currentFloorData.floorName}.`);
    setTimeout(() => setDispatchStatus(null), 3500);
  };

  return (
    <div className="space-y-5 animate-fadeIn select-none text-white">
      
      {/* 1. HEADER CHỈ HUY TRUNG TÂM VẬN HÀNH */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-gradient-to-r from-[#0C121B] via-[#121A26] to-[#0C121B] border border-[#222B35] shadow-lg">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono font-bold">
            <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />
            <span>{t('TRUNG TÂM VẬN HÀNH BMS', 'BMS OPERATIONS COMMAND')}</span>
          </div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-white mt-0.5 tracking-wide flex items-center gap-2.5">
            <span>{t('Giám Sát Vận Hành', 'Operations Monitoring')}</span>
            <span className="text-[10px] px-2 py-0.5 bg-emerald-950/80 text-emerald-300 border border-emerald-500/80 font-mono font-normal">
              {t('TRỰC TUYẾN', 'ONLINE')}
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <div className="px-3 py-1.5 bg-[#16202D] border border-[#2B394E] text-gray-300 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>{currentTimeStr || t('Đang cập nhật...', 'Updating...')}</span>
          </div>
          <button 
            type="button"
            onClick={() => setIsEmergencyActive(!isEmergencyActive)}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 border transition-all ${
              isEmergencyActive 
                ? 'bg-red-600 text-white border-red-400 animate-pulse shadow-[0_0_12px_rgba(239,68,68,0.5)]' 
                : 'bg-[#1C161D] text-red-400 border-red-900/60 hover:border-red-600'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{isEmergencyActive ? t('BÁO ĐỘNG BẬT', 'ALARM ACTIVE') : t('DIỄN TẬP PCCC', 'FIRE DRILL')}</span>
          </button>
        </div>
      </div>

      {/* 2. 4 THẺ KPI CHỈ SỐ CỐT LÕI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Doanh thu thực thu */}
        <div className="p-3.5 bg-[#121820] border border-[#222B35] space-y-1.5 hover:border-[#C5A880]/60 transition-all shadow">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Doanh Thu Đã Thu', 'Collected Revenue')}</span>
            <Receipt className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl text-white font-bold tracking-wide">
            {totalPaidRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')} <span className="text-xs font-sans text-gray-400 font-normal">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] text-emerald-400 flex items-center justify-between font-mono pt-1 border-t border-[#1C2533]">
            <span>{t('Đã thu', 'Collected')} {paidActiveCount}/{activeBills.length} {t('hóa đơn', 'bills')}</span>
            <span className="text-gray-400">{t('Đạt', 'Rate')} {collectionRate}%</span>
          </div>
        </div>

        {/* KPI 2: Tỷ lệ lấp đầy */}
        <div className="p-3.5 bg-[#121820] border border-[#222B35] space-y-1.5 hover:border-[#C5A880]/60 transition-all shadow">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Tỷ Lệ Lấp Đầy', 'Occupancy Rate')}</span>
            <Building className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold tracking-wide flex items-baseline gap-2">
            <span>{occupiedPct}%</span>
            <span className="text-xs font-sans text-gray-400 font-normal">/ {totalUnits} {t('Căn', 'Units')}</span>
          </div>
          <div className="w-full bg-[#1C2533] h-1.5 flex overflow-hidden">
            <div className="bg-emerald-500 h-full transition-all duration-500" style={{ width: `${occupiedPct}%` }} title={`${t('Đã ở', 'Occupied')}: ${occupiedUnits}`} />
            <div className="bg-amber-400 h-full transition-all duration-500" style={{ width: `${maintPct}%` }} title={`${t('Nghiệm thu', 'Handover')}: ${maintenanceUnits}`} />
            <div className="bg-gray-600 h-full transition-all duration-500" style={{ width: `${vacantPct}%` }} title={`${t('Trống', 'Vacant')}: ${vacantUnits}`} />
          </div>
          <div className="text-[10.5px] text-gray-400 flex items-center justify-between font-mono pt-0.5 border-t border-[#1C2533]">
            <span className="text-emerald-400">● {occupiedUnits} {t('Ở', 'Occ')}</span>
            <span className="text-amber-400">● {maintenanceUnits} {t('Bàn Giao', 'Handover')}</span>
            <span className="text-gray-400">● {vacantUnits} {t('Trống', 'Vacant')}</span>
          </div>
        </div>

        {/* KPI 3: Khách thăm */}
        <div className="p-3.5 bg-[#121820] border border-[#222B35] space-y-1.5 hover:border-[#C5A880]/60 transition-all shadow">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Khách Thăm Chung Cư', 'Building Visitors')}</span>
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold tracking-wide flex items-baseline gap-2">
            <span>{activeVisitorCount} {t('Đang hiệu lực', 'Active')}</span>
            <span className="text-xs font-sans text-gray-400 font-normal">• {auditLogs.length} {t('Lượt Quét', 'Scans')}</span>
          </div>
          <div className="text-[11px] text-cyan-400 flex items-center justify-between font-mono pt-1 border-t border-[#1C2533]">
            <span>{t('Tổng cấp:', 'Total issued:')} {visitorPasses.length}</span>
            <span className="text-gray-400">{t('Cổng L1 & B1', 'Gate L1 & B1')}</span>
          </div>
        </div>

        {/* KPI 4: Phương tiện */}
        <div className="p-3.5 bg-[#121820] border border-[#222B35] space-y-1.5 hover:border-[#C5A880]/60 transition-all shadow">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Phương Tiện Cư Dân', 'Resident Vehicles')}</span>
            <Car className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl text-white font-bold tracking-wide">
            {registeredCars + registeredMotos} <span className="text-xs font-sans text-gray-400 font-normal">{t('Xe Đăng Ký', 'Vehicles')}</span>
          </div>
          <div className="text-[11px] text-emerald-400 flex items-center justify-between font-mono pt-1 border-t border-[#1C2533]">
            <span>● {registeredCars} {t('Ô tô', 'Cars')}</span>
            <span>● {registeredMotos} {t('Xe máy', 'Bikes')}</span>
          </div>
        </div>
      </div>

      {/* 3. KHU VỰC CHÍNH: BẢN ĐỒ & CAMERA AI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* CỘT TRÁI (7 COLS): SƠ ĐỒ MẶT BẰNG TẦNG */}
        <div className="lg:col-span-7 bg-[#0E141E] border border-[#222B35] p-4 space-y-3 shadow-xl">
          
          {/* Thanh chuyển tầng nhanh */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#222B35] pb-2.5">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-white">
              <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />
              <span>{t('SƠ ĐỒ PHÂN TẦNG BMS', 'BMS FLOOR MAP')}</span>
            </div>

            {/* Switch tầng: B2, B1, L1, 20, 30, 34 */}
            <div className="flex items-center gap-1 bg-[#16202D] border border-[#2B394E] p-1 text-xs font-mono overflow-x-auto no-scrollbar whitespace-nowrap">
              {(['B2', 'B1', 'L1', '20', '30', '34'] as const).map((fl) => {
                const fData = FLOOR_THREAT_DATABASE[fl];
                const isCrit = fData.threatLevel === 'CRITICAL';
                const isWarn = fData.threatLevel === 'WARNING';
                const isSel = selectedFloor === fl;

                return (
                  <button
                    key={fl}
                    type="button"
                    onClick={() => {
                      setSelectedFloor(fl);
                      if (fData.threats.length > 0) {
                        setSelectedThreatId(fData.threats[0].id);
                      }
                    }}
                    className={`px-2 py-0.5 transition-all border relative ${
                      isSel
                        ? 'bg-[#C5A880] text-[#0D1117] font-bold border-[#C5A880] shadow'
                        : 'bg-transparent text-gray-300 border-transparent hover:bg-[#1E2C3D] hover:text-white'
                    }`}
                  >
                    <span>{fl === 'L1' ? t('Tầng 1', 'Floor 1') : fl === 'B1' ? t('Hầm B1', 'Basement B1') : fl === 'B2' ? t('Hầm B2', 'Basement B2') : fl === '34' ? t('Tầng 34', 'Floor 34') : `${t('Tầng', 'Floor')} ${fl}`}</span>
                    {isCrit && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
                    )}
                    {isWarn && !isCrit && (
                      <span className="absolute -top-1 -right-1 w-1.5 h-1.5 bg-amber-400 rounded-full"></span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Banner tầng đang chọn */}
          <div className="flex items-center justify-between px-3 py-1.5 bg-[#141C28] border border-[#243244] text-xs font-mono">
            <div className="flex items-center gap-2 truncate">
              <Building className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
              <span className="text-white font-bold truncate">
                {selectedFloor === 'B2' ? (isEn ? 'Basement B2 • Pump Station & Fire Tank' : currentFloorData.floorName)
                  : selectedFloor === 'B1' ? (isEn ? 'Basement B1 • Parking & Transformer' : currentFloorData.floorName)
                  : selectedFloor === 'L1' ? (isEn ? 'Floor 1 • Grand Lobby & Reception' : currentFloorData.floorName)
                  : selectedFloor === '20' ? (isEn ? 'Floor 20 • Fire Refuge Area' : currentFloorData.floorName)
                  : selectedFloor === '30' ? (isEn ? 'Floor 30 • Residential Corridor' : currentFloorData.floorName)
                  : (isEn ? 'Floor 34 • Elevator Motor & Rooftop' : currentFloorData.floorName)}
              </span>
            </div>
            <span className={`px-2 py-0.5 text-[9px] font-bold shrink-0 border ${
              currentFloorData.threatLevel === 'CRITICAL'
                ? 'bg-red-950 text-red-300 border-red-500'
                : currentFloorData.threatLevel === 'WARNING'
                ? 'bg-amber-950 text-amber-300 border-amber-500'
                : 'bg-emerald-950 text-emerald-300 border-emerald-500'
            }`}>
              {currentFloorData.threatLevel === 'CRITICAL' ? t('NGUY HIỂM', 'CRITICAL') : currentFloorData.threatLevel === 'WARNING' ? t('CẢNH BÁO', 'WARNING') : t('BÌNH THƯỜNG', 'NORMAL')}
            </span>
          </div>

          {/* SƠ ĐỒ BẢN ĐỒ MẶT BẰNG */}
          <div className="relative h-[250px] bg-[#070A0F] border border-[#222B35] flex items-center justify-center overflow-hidden">
            <div 
              className="absolute inset-0 opacity-15 pointer-events-none"
              style={{
                backgroundImage: 'linear-gradient(to right, #1E293B 1px, transparent 1px), linear-gradient(to bottom, #1E293B 1px, transparent 1px)',
                backgroundSize: '24px 24px'
              }}
            />

            <div className="relative z-10 w-[96%] h-[92%] border border-gray-800/80 bg-[#0A0F17]/95 p-2 flex flex-col justify-between shadow-xl">
              {/* Header sơ đồ sàn */}
              <div className="flex justify-between items-center text-[9px] font-mono text-gray-400 border-b border-gray-800/60 pb-1">
                <span className="text-[#C5A880] font-bold">{t('MẶT BẰNG SÀN', 'FLOOR BLUEPRINT')} • {selectedFloor}</span>
                <span className="text-gray-400">{currentFloorData.activeNodes} {t('Cảm Biến Hoạt Động', 'Active Sensors')}</span>
              </div>

              {/* Các phân khu kiến trúc */}
              <div className="relative flex-1 my-1">
                <div className="absolute top-1 left-2 px-1.5 py-0.5 border border-dashed border-emerald-700/50 bg-[#0E1722]/40 text-[8px] font-mono text-emerald-400/80 pointer-events-none">
                  {t('THANG BỘ 01', 'STAIRWELL 01')}
                </div>

                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-32 py-1.5 border border-[#2B3B4F] bg-[#111924]/80 text-center shadow pointer-events-none">
                  <div className="font-bold text-gray-200 text-[8.5px] tracking-wide flex items-center justify-center gap-1">
                    <Sliders className="w-2.5 h-2.5 text-[#C5A880]" /> {t('LÕI THANG MÁY', 'ELEVATOR CORE')}
                  </div>
                </div>

                <div className="absolute bottom-1 right-2 px-1.5 py-0.5 border border-dashed border-emerald-700/50 bg-[#0E1722]/40 text-[8px] font-mono text-emerald-400/80 pointer-events-none">
                  {t('THANG BỘ 02', 'STAIRWELL 02')}
                </div>

                <div className="absolute top-1 right-2 px-1.5 py-0.5 border border-dashed border-gray-700/50 bg-[#0E1722]/40 text-[8px] font-mono text-gray-400/80 pointer-events-none">
                  {t('HỌNG PCCC', 'FIRE HYDRANT')}
                </div>

                <div className="absolute bottom-1 left-2 px-1.5 py-0.5 border border-dashed border-gray-700/50 bg-[#0E1722]/40 text-[8px] font-mono text-gray-400/80 pointer-events-none">
                  {t('TRỤC M&E', 'MEP SHAFT')}
                </div>

                {/* Các điểm radar cảnh báo */}
                {currentFloorData.threats.map((threat, idx) => {
                  const isSelected = activeThreat?.id === threat.id;
                  const isHigh = threat.severity === 'HIGH';
                  const isMed = threat.severity === 'MEDIUM';

                  return (
                    <button
                      key={threat.id}
                      type="button"
                      onClick={() => setSelectedThreatId(threat.id)}
                      style={{ left: `${threat.coords.x}%`, top: `${threat.coords.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer z-20 group focus:outline-none flex items-center gap-1"
                    >
                      <span className="relative flex items-center justify-center">
                        <span className={`w-3.5 h-3.5 rounded-full absolute ${
                          isHigh 
                            ? 'bg-red-500/25 animate-ping' 
                            : isMed 
                            ? 'bg-amber-500/25 animate-pulse' 
                            : 'bg-emerald-500/20'
                        }`} />
                        <span className={`w-3 h-3 rounded-full flex items-center justify-center text-[7px] font-mono font-bold transition-all border ${
                          isHigh 
                            ? 'bg-red-600/60 border-red-400 text-white' 
                            : isMed 
                            ? 'bg-amber-600/60 border-amber-400 text-white' 
                            : 'bg-emerald-600/60 border-emerald-400 text-white'
                        } ${isSelected ? 'scale-125 ring-2 ring-[#C5A880] ring-offset-1 ring-offset-[#0A0E14] !bg-opacity-100' : 'opacity-80 group-hover:opacity-100'}`}>
                          !
                        </span>
                      </span>

                      <span className={`text-[8px] font-mono px-1 py-0.2 border transition-all ${
                        isSelected 
                          ? 'bg-[#0E1520] border-[#C5A880] text-[#C5A880] font-bold' 
                          : 'bg-[#0A0F17]/80 border-gray-800 text-gray-400 group-hover:text-white'
                      }`}>
                        T{idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Status Footer Legend Bar */}
              <div className="flex justify-between items-center text-[8px] text-gray-400 font-mono pt-1 border-t border-gray-800/60">
                <span className="text-emerald-400">● {t('Hệ thống an toàn', 'Safe System')}</span>
                <span className="text-amber-400">● {t('Điểm cảnh báo T1/T2', 'Warning Point T1/T2')}</span>
                <span className="text-cyan-400">● {t('BMS kết nối trực tiếp', 'Direct BMS connection')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* CỘT PHẢI (5 COLS): CAMERA & THÔNG BÁO XỬ LÝ */}
        <div className="lg:col-span-5 bg-[#0E141E] border border-[#222B35] p-4 space-y-3 flex flex-col justify-between shadow-xl">
          <div className="space-y-2.5">
            {/* Header Camera */}
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
              <span className="text-xs uppercase tracking-wider text-[#C5A880] font-mono font-bold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> {t('CAMERA AN NINH LIVE', 'LIVE SECURITY CAM')}
              </span>
              <span className="px-1.5 py-0.5 bg-red-950/80 border border-red-500 text-red-300 text-[9px] font-mono font-bold">
                AI: {(activeThreat.confidence * 100).toFixed(0)}%
              </span>
            </div>

            {/* Live Camera Frame */}
            <div className="relative border border-red-500/40 h-36 overflow-hidden shadow-lg bg-[#0A0E14]">
              <Image
                src={activeThreat.snapshot}
                alt={activeThreat.title}
                width={400}
                height={240}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-1.5 left-1.5 bg-[#0A0E14]/80 px-1.5 py-0.5 text-[8.5px] font-mono text-red-400 border border-red-800">
                CAM-{selectedFloor} • {activeThreat.id}
              </div>
              <div className="absolute bottom-1.5 right-1.5 bg-[#0A0E14]/80 px-1.5 py-0.5 text-[8.5px] font-mono text-gray-300">
                {activeThreat.time}
              </div>
            </div>

            {/* Thông số chi tiết cảnh báo - Tinh gọn, rõ ràng */}
            <div className="space-y-1.5 text-xs text-gray-300 bg-[#131A26] p-2.5 border border-[#222B35] font-mono">
              <div className="flex justify-between items-start gap-2">
                <span className="text-gray-400 shrink-0">{t('Sự việc:', 'Event:')}</span>
                <strong className="text-red-400 font-semibold text-right truncate">{t(activeThreat.title)}</strong>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-gray-400 shrink-0">{t('Vị trí:', 'Location:')}</span>
                <span className="text-white text-right truncate">{t(activeThreat.location)}</span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-gray-400 shrink-0">{t('Xử lý:', 'Response:')}</span>
                <span className="text-emerald-300 text-right truncate">{t(activeThreat.actionHint)}</span>
              </div>
            </div>

            {/* Feedback Dispatch Toast */}
            {dispatchStatus && (
              <div className="p-2 bg-blue-950/90 border border-blue-500 text-blue-300 text-xs font-mono animate-fadeIn shadow">
                {dispatchStatus}
              </div>
            )}
          </div>

          {/* Action Control Buttons */}
          <div className="pt-2 border-t border-[#222B35] space-y-1.5 font-mono">
            <button
              type="button"
              onClick={() => setIsEmergencyActive(!isEmergencyActive)}
              className={`w-full py-2 text-xs uppercase tracking-wider font-bold transition-all flex items-center justify-center gap-2 shadow ${
                isEmergencyActive
                  ? 'bg-red-600 text-white animate-pulse shadow-red-500/50'
                  : 'bg-red-950/80 border border-red-500/80 text-red-300 hover:bg-red-900'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{isEmergencyActive ? t('Tắt Báo Động', 'Dismiss Alarm') : t('Báo Động Khẩn Cấp', 'Emergency Alarm')}</span>
            </button>

            <button 
              type="button"
              onClick={handleDispatchSecurity}
              className="w-full py-2 bg-[#1C2533] hover:bg-[#C5A880] text-gray-200 hover:text-[#0D1117] border border-gray-700 hover:border-[#C5A880] text-xs uppercase tracking-wider font-bold transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t('Điều Động Bảo Vệ', 'Dispatch Security')}</span>
            </button>
          </div>
        </div>

      </div>

      {/* 4. NHẬT KÝ SỰ KIỆN VẬN HÀNH THỜI GIAN THỰC */}
      <div className="p-3 bg-[#0E141E] border border-[#222B35] space-y-2 shadow font-mono">
        <div className="flex items-center justify-between text-xs text-gray-400 border-b border-[#1E293B] pb-1.5">
          <div className="flex items-center gap-2 font-bold text-white text-xs">
            <Activity className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>{t('NHẬT KÝ SỰ KIỆN VẬN HÀNH', 'OPERATIONS EVENT LOG')}</span>
          </div>
          <span className="text-[10px] text-emerald-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {t('Trực tiếp', 'Live')}
          </span>
        </div>

        <div className="space-y-1">
          {liveEventLogs.map((item, idx) => (
            <div 
              key={idx}
              className="px-2.5 py-1.5 bg-[#121822] border border-[#1A2536] flex items-center justify-between gap-2.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-gray-500 text-[10px] shrink-0">{item.time}</span>
                <span className="text-[#C5A880] shrink-0 font-semibold text-[11px]">[{item.type}]</span>
                <span className="text-gray-300 truncate text-[11px]">{item.text}</span>
              </div>
              <span className={`px-1.5 py-0.2 text-[8.5px] border shrink-0 font-bold ${item.badgeColor}`}>
                {item.badge}
              </span>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
