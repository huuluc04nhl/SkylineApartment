'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  Receipt,
  Car,
  Flame,
  Radio,
  CheckCircle2,
  Building,
  ShieldCheck,
  Clock,
  Wrench,
  UserCheck,
  QrCode,
  Cpu,
  ArrowRight,
  AlertTriangle,
  MapPin,
  Gauge,
} from 'lucide-react';
import { getApartmentUnits } from '@/lib/apartmentStore';
import type { GeneratedVisitorPass, GateAuditLog } from '@/lib/visitorStore';
import { getBills } from '@/lib/billingStore';
import { useLanguage } from '@/lib/languageContext';

type FloorKey = 'B2' | 'B1' | 'L1' | '20' | '30' | '34';

interface FloorZoneItem {
  id: string;
  nameVi: string;
  nameEn: string;
  areaVi: string;
  areaEn: string;
  metricVi: string;
  metricEn: string;
  status: 'NORMAL' | 'WARNING';
  detailVi: string;
  detailEn: string;
  actionHintVi: string;
  actionHintEn: string;
  relatedModule: string;
}

interface FloorBlueprintData {
  floor: FloorKey;
  shortVi: string;
  shortEn: string;
  titleVi: string;
  titleEn: string;
  activeSensors: number;
  zones: FloorZoneItem[];
}

const FLOOR_BLUEPRINTS: Record<FloorKey, FloorBlueprintData> = {
  B2: {
    floor: 'B2',
    shortVi: 'Hầm B2',
    shortEn: 'B2',
    titleVi: 'Hầm B2 • Bãi Đỗ Ô Tô & Trạm Bơm Nước / PCCC',
    titleEn: 'Basement B2 • Car Parking & Water / Fire Pump Station',
    activeSensors: 24,
    zones: [
      {
        id: 'B2-Z1',
        nameVi: 'Khu Đỗ Ô Tô Nội Khu (Zone A & B)',
        nameEn: 'Internal Car Parking (Zone A & B)',
        areaVi: '150 vị trí đỗ ô tô • Quạt hút CO tự động',
        areaEn: '150 car bays • Auto CO exhaust fans',
        metricVi: 'Nồng độ CO: 12 ppm (An toàn)',
        metricEn: 'CO Level: 12 ppm (Safe)',
        status: 'NORMAL',
        detailVi: 'Hệ thống thông gió tầng hầm và đèn dẫn hướng vị trí trống hoạt động bình thường.',
        detailEn: 'Basement ventilation and bay guidance indicators operating normally.',
        actionHintVi: 'Duy trì chế độ thông gió tự động theo cảm biến CO.',
        actionHintEn: 'Maintain auto ventilation mode via CO sensors.',
        relatedModule: 'admin-parking',
      },
      {
        id: 'B2-Z2',
        nameVi: 'Trạm Bơm Cấp Nước & Bể Ngầm PCCC',
        nameEn: 'Water Supply Pumps & Fire Reserve Tank',
        areaVi: 'Cụm bơm Grundfos • Bể chứa 1.200 m³',
        areaEn: 'Grundfos pump cluster • 1,200 m³ tank',
        metricVi: 'Áp lực: 6.2 bar • Bể đầy 94%',
        metricEn: 'Pressure: 6.2 bar • Tank 94%',
        status: 'NORMAL',
        detailVi: 'Áp lực đường ống trục đứng ổn định cho cả 4 tòa BS-07 đến BS-10.',
        detailEn: 'Vertical riser pressure stable across all 4 towers BS-07 to BS-10.',
        actionHintVi: 'Không có cảnh báo. Lịch kiểm tra định kỳ cuối tuần.',
        actionHintEn: 'No alerts. Routine inspection scheduled this weekend.',
        relatedModule: 'admin-devices',
      },
    ],
  },
  B1: {
    floor: 'B1',
    shortVi: 'Hầm B1',
    shortEn: 'B1',
    titleVi: 'Hầm B1 • Bãi Xe Máy, Ram Dốc & Trạm Biến Áp',
    titleEn: 'Basement B1 • Motorbike Parking, Ramp & Transformer',
    activeSensors: 32,
    zones: [
      {
        id: 'B1-Z1',
        nameVi: 'Phòng Trạm Biến Áp Trung Thế 22kV',
        nameEn: '22kV Medium-Voltage Transformer Room',
        areaVi: 'Tủ điện tổng Schneider & Máy phát dự phòng',
        areaEn: 'Main Schneider switchgear & Backup generator',
        metricVi: 'Nhiệt độ phòng máy: 42°C (Tải 68%)',
        metricEn: 'Room temp: 42°C (Load 68%)',
        status: 'WARNING',
        detailVi: 'Nhiệt độ tủ biến áp tăng nhẹ vào khung giờ cao điểm buổi tối, quạt làm mát phụ đã bật.',
        detailEn: 'Transformer cabinet temperature slightly elevated during peak hours; auxiliary cooling active.',
        actionHintVi: 'Kỹ thuật viên ca trực kiểm tra khe tản nhiệt & nhật ký dòng tải.',
        actionHintEn: 'On-duty technician to verify cooling vents and load logs.',
        relatedModule: 'admin-devices',
      },
      {
        id: 'B1-Z2',
        nameVi: 'Cổng Barrier & Làn Kiểm Soát Biển Số',
        nameEn: 'Barrier Gates & ANPR License Lanes',
        areaVi: '4 làn ra vào • Đầu đọc thẻ RFID & Camera AI',
        areaEn: '4 entry/exit lanes • RFID & ANPR cameras',
        metricVi: 'Tốc độ mở cổng: 0.6 giây/lượt',
        metricEn: 'Gate response: 0.6s / vehicle',
        status: 'NORMAL',
        detailVi: 'Luồng xe cư dân lưu thông thông thoáng, không ùn ứ tại ram dốc B1.',
        detailEn: 'Resident traffic flowing smoothly with zero ramp congestion.',
        actionHintVi: 'Giám sát bình thường qua chốt bảo vệ hầm B1.',
        actionHintEn: 'Standard monitoring via B1 security booth.',
        relatedModule: 'admin-parking',
      },
    ],
  },
  L1: {
    floor: 'L1',
    shortVi: 'Sảnh T1',
    shortEn: 'Lobby L1',
    titleVi: 'Tầng 1 • Sảnh Đón Cư Dân, Quầy Lễ Tân & Tiện Ích Nội Khu',
    titleEn: 'Floor 1 • Grand Lobby, Reception Desk & Amenities',
    activeSensors: 26,
    zones: [
      {
        id: 'L1-Z1',
        nameVi: 'Sảnh Lễ Tân & Cửa Kiểm Soát FaceID / QR',
        nameEn: 'Reception Desk & FaceID / QR Turnstiles',
        areaVi: 'Sảnh chính BS-07..BS-10 • Quầy đón khách',
        areaEn: 'Main lobby BS-07..BS-10 • Visitor desk',
        metricVi: 'Nhận diện khuôn mặt < 0.3s • Online 100%',
        metricEn: 'Face match < 0.3s • 100% Online',
        status: 'NORMAL',
        detailVi: 'Cổng kiểm soát cư dân và máy quét mã QR khách thăm tại quầy lễ tân hoạt động ổn định.',
        detailEn: 'Resident turnstiles and visitor QR scanners operating smoothly.',
        actionHintVi: 'Hỗ trợ cấp thẻ nhanh tại quầy cho khách vãng lai đã được chủ hộ xác nhận.',
        actionHintEn: 'Issue quick passes at desk for host-confirmed walk-in guests.',
        relatedModule: 'admin-visitors',
      },
      {
        id: 'L1-Z2',
        nameVi: 'Hồ Bơi Nội Khu, Phòng Gym & Khu BBQ',
        nameEn: 'Swimming Pool, Gym & BBQ Garden',
        areaVi: 'Cụm tiện ích tầng trệt The Tropical',
        areaEn: 'Ground-level Tropical amenity deck',
        metricVi: 'Chất lượng nước pH 7.4 • Nhiệt độ 28°C',
        metricEn: 'Water pH 7.4 • Temp 28°C',
        status: 'NORMAL',
        detailVi: 'Hệ thống lọc tuần hoàn hồ bơi và kiểm soát vé đặt tiện ích cư dân vận hành bình thường.',
        detailEn: 'Pool filtration and resident booking access running normally.',
        actionHintVi: 'Duy trì trực cứu hộ tại khu vực hồ bơi từ 06:00 - 22:00.',
        actionHintEn: 'Lifeguard on duty at pool deck 06:00 - 22:00.',
        relatedModule: 'admin-apartments',
      },
    ],
  },
  '20': {
    floor: '20',
    shortVi: 'Tầng 20',
    shortEn: 'Fl 20',
    titleVi: 'Tầng 20 • Gian Lánh Nạn PCCC & Trạm Kỹ Thuật Giữa Tòa',
    titleEn: 'Floor 20 • Fire Refuge Floor & Mid-Tower MEP',
    activeSensors: 18,
    zones: [
      {
        id: 'F20-Z1',
        nameVi: 'Gian Lánh Nạn & Buồng Thang Tăng Áp',
        nameEn: 'Fire Refuge Area & Pressurized Stairwell',
        areaVi: 'Sức chứa 250 người • Cửa chống cháy EI90',
        areaEn: 'Capacity 250 people • EI90 fire doors',
        metricVi: 'Áp suất dương: 50 Pa • Không vật cản',
        metricEn: 'Positive pressure: 50 Pa • Clear',
        status: 'NORMAL',
        detailVi: 'Lối thoát hiểm thông thoáng, đèn chiếu sáng sự cố và bộ đàm khẩn cấp đầy pin 100%.',
        detailEn: 'Escape routes clear; emergency lighting and intercoms at 100% battery.',
        actionHintVi: 'Đảm bảo cửa thoát hiểm luôn đóng tự động đúng quy chuẩn PCCC.',
        actionHintEn: 'Ensure fire doors remain self-closing per fire safety code.',
        relatedModule: 'admin-devices',
      },
    ],
  },
  '30': {
    floor: '30',
    shortVi: 'Tầng 30',
    shortEn: 'Fl 30',
    titleVi: 'Tầng 30 • Hành Lang Căn Hộ Cư Dân & Trục Cấp Điện Nước',
    titleEn: 'Floor 30 • Residential Corridor & Utility Risers',
    activeSensors: 20,
    zones: [
      {
        id: 'F30-Z1',
        nameVi: 'Hành Lang Căn Hộ & Hộp Kỹ Thuật Đồng Hồ',
        nameEn: 'Apartment Corridor & Utility Meter Shaft',
        areaVi: '21 căn hộ/tầng • Công tơ điện/nước thông minh',
        areaEn: '21 units/floor • Smart electric/water meters',
        metricVi: 'Áp lực nước: 2.8 bar • Không rò rỉ',
        metricEn: 'Water pressure: 2.8 bar • Zero leaks',
        status: 'NORMAL',
        detailVi: 'Điều hòa cấp khí tươi hành lang và hệ thống thu thập chỉ số điện nước hoạt động tốt.',
        detailEn: 'Corridor fresh-air supply and smart meter telemetry operating normally.',
        actionHintVi: 'Tra cứu sơ đồ căn hộ để xem chi tiết từng chủ hộ trên tầng.',
        actionHintEn: 'Open floor plans to inspect individual apartment records.',
        relatedModule: 'admin-apartments',
      },
    ],
  },
  '34': {
    floor: '34',
    shortVi: 'Tầng 34',
    shortEn: 'Roof 34',
    titleVi: 'Tầng 34 / Tầng Mái • Phòng Máy Thang Máy & Quạt Hút Khói',
    titleEn: 'Floor 34 / Rooftop • Elevator Machine Room & Smoke Exhaust',
    activeSensors: 16,
    zones: [
      {
        id: 'F34-Z1',
        nameVi: 'Phòng Máy Thang Máy Tốc Độ Cao Otis',
        nameEn: 'Otis High-Speed Elevator Machine Room',
        areaVi: 'Cụm 6 thang khách + 1 thang hàng mỗi tòa',
        areaEn: '6 passenger lifts + 1 freight lift per tower',
        metricVi: 'Độ rung cáp: 1.1 mm/s • Nhiệt độ 31°C',
        metricEn: 'Vibration: 1.1 mm/s • Temp 31°C',
        status: 'NORMAL',
        detailVi: 'Toàn bộ thang máy vận hành êm, hệ thống cứu hộ tự động ARD khi mất điện đạt 100%.',
        detailEn: 'All elevators running smoothly; ARD backup rescue battery at 100%.',
        actionHintVi: 'Theo dõi lịch bảo dưỡng định kỳ hàng quý trong mục Thiết Bị.',
        actionHintEn: 'Track quarterly preventive maintenance in Equipment Management.',
        relatedModule: 'admin-devices',
      },
    ],
  },
};

interface AdminDashboardProps {
  onNavigate?: (moduleId: string) => void;
}

export default function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const { t, isEn } = useLanguage();
  const [selectedFloor, setSelectedFloor] = useState<FloorKey>('B1');
  const [selectedZoneId, setSelectedZoneId] = useState<string>('B1-Z1');
  const [isEmergencyActive, setIsEmergencyActive] = useState(false);
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null);
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentTimeStr(
        now.toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour12: false }) +
          ' • ' +
          now.toLocaleDateString(isEn ? 'en-US' : 'vi-VN')
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [isEn]);

  const [apartments, setApartments] = useState<any[]>(() => {
    try {
      return getApartmentUnits('');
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
  const [ekycList, setEkycList] = useState<any[]>([]);
  const [devicesList, setDevicesList] = useState<any[]>([]);

  useEffect(() => {
    let active = true;

    fetch('/api/apartments', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.apartments) && json.apartments.length > 0) {
          setApartments(json.apartments);
        }
      })
      .catch(() => {});

    fetch('/api/billing', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.bills)) setBills(json.bills);
      })
      .catch(() => {});

    fetch('/api/visitor', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return;
        if (Array.isArray(json.passes)) setVisitorPasses(json.passes);
        if (Array.isArray(json.gateLogs)) setAuditLogs(json.gateLogs);
      })
      .catch(() => {});

    fetch('/api/parking', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.slots)) setParkingSlots(json.slots);
      })
      .catch(() => {});

    fetch('/api/tickets', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.tickets)) setTicketsList(json.tickets);
      })
      .catch(() => {});

    fetch('/api/ekyc', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.requests)) setEkycList(json.requests);
      })
      .catch(() => {});

    fetch('/api/devices', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && Array.isArray(json?.devices)) setDevicesList(json.devices);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  // Apartment metrics
  const occupiedUnits = useMemo(() => apartments.filter((u) => u.status === 'OCCUPIED').length, [apartments]);
  const maintenanceUnits = useMemo(
    () => apartments.filter((u) => u.status === 'MAINTENANCE' || u.status === 'HANDOVER_PENDING').length,
    [apartments]
  );
  const vacantUnits = useMemo(() => apartments.filter((u) => u.status === 'VACANT').length, [apartments]);
  const totalUnits = apartments.length;
  const occupiedPct = totalUnits > 0 ? ((occupiedUnits / totalUnits) * 100).toFixed(1) : '0';
  const maintPct = totalUnits > 0 ? ((maintenanceUnits / totalUnits) * 100).toFixed(1) : '0';
  const vacantPct = totalUnits > 0 ? ((vacantUnits / totalUnits) * 100).toFixed(1) : '0';

  // Billing metrics
  const activeBills = useMemo(() => bills.filter((b) => b.status !== 'Draft'), [bills]);
  const paidActiveCount = useMemo(() => activeBills.filter((b) => b.status === 'Paid').length, [activeBills]);
  const unpaidActiveCount = useMemo(
    () => activeBills.filter((b) => b.status === 'Unpaid' || b.status === 'Overdue' || b.status === 'Partial').length,
    [activeBills]
  );
  const pendingVerifyBillsCount = useMemo(
    () => activeBills.filter((b) => b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid').length,
    [activeBills]
  );
  const totalPaidRevenue = useMemo(
    () => activeBills.filter((b) => b.status === 'Paid').reduce((sum, b) => sum + (b.total_amount || 0), 0),
    [activeBills]
  );
  const totalExpectedRevenue = useMemo(
    () => activeBills.reduce((sum, b) => sum + (b.total_amount || 0), 0),
    [activeBills]
  );
  const collectionRate = useMemo(
    () => (totalExpectedRevenue > 0 ? ((totalPaidRevenue / totalExpectedRevenue) * 100).toFixed(1) : '100'),
    [totalPaidRevenue, totalExpectedRevenue]
  );

  // Pending Operational Tasks
  const pendingEkycCount = useMemo(
    () => ekycList.filter((r) => r.status === 'PENDING' || r.status === 'PENDING_OWNER').length,
    [ekycList]
  );
  const openTicketsCount = useMemo(() => ticketsList.filter((tk) => tk.status === 'Open').length, [ticketsList]);
  const inProgressTicketsCount = useMemo(
    () => ticketsList.filter((tk) => tk.status === 'Assigned' || tk.status === 'In_Progress').length,
    [ticketsList]
  );
  const warningDevicesCount = useMemo(
    () => devicesList.filter((d) => Number(d.health_score ?? 100) < 80).length,
    [devicesList]
  );

  // Visitor & Parking metrics
  const inBuildingVisitors = useMemo(
    () => visitorPasses.filter((p) => p.status === 'CHECKED_IN').length,
    [visitorPasses]
  );
  const expectedVisitors = useMemo(
    () => visitorPasses.filter((p) => p.status === 'ACTIVE').length,
    [visitorPasses]
  );

  const { registeredCars, registeredMotos } = useMemo(() => {
    const carPlates = new Set<string>();
    const motoPlates = new Set<string>();

    parkingSlots.forEach((slot: any) => {
      const plate = String(slot.assigned_license_plate || slot.licensePlate || '')
        .trim()
        .toUpperCase()
        .replace(/[-.\s]/g, '');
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

    return { registeredCars: carPlates.size, registeredMotos: motoPlates.size };
  }, [parkingSlots, apartments]);

  // Live Operational Event Feed
  const liveEventLogs = useMemo(() => {
    const events: Array<{
      time: string;
      type: string;
      text: string;
      badge: string;
      badgeColor: string;
      ts: number;
      targetModule?: string;
    }> = [];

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
        targetModule: 'admin-visitors',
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
            ? isEn
              ? 'RESOLVED'
              : 'HOÀN TẤT'
            : tk.status === 'Open'
            ? isEn
              ? 'WAITING'
              : 'CHỜ XỬ LÝ'
            : isEn
            ? 'IN PROGRESS'
            : 'ĐANG XỬ LÝ',
        badgeColor:
          tk.status === 'Resolved'
            ? 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40'
            : 'text-amber-400 border-amber-800/80 bg-amber-950/40',
        targetModule: 'admin-kanban',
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
          type: b.payment_method || 'Thu Phí',
          text: `${isEn ? 'Settled invoice Unit' : 'Đã thu phí dịch vụ Căn'} ${apt} (${Number(b.total_amount || 0).toLocaleString('vi-VN')} đ)`,
          badge: isEn ? 'PAID' : 'ĐÃ THU',
          badgeColor: 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40',
          targetModule: 'admin-billing',
        });
      });

    events.sort((a, b) => b.ts - a.ts);
    if (events.length >= 4) return events.slice(0, 4);

    const fallbacks = [
      {
        ts: 0,
        time: '--:--',
        type: 'Hạ Tầng BMS',
        text: t(
          'Hệ thống điện, trạm bơm áp lực và thang máy 4 tòa BS-07..BS-10 vận hành ổn định',
          'Power, water pumps and elevators across BS-07..BS-10 operating normally'
        ),
        badge: t('ỔN ĐỊNH', 'NORMAL'),
        badgeColor: 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40',
        targetModule: 'admin-devices',
      },
      {
        ts: 0,
        time: '--:--',
        type: 'An Toàn PCCC',
        text: t(
          'Cảm biến khói & đầu phun chữa cháy hầm B1/B2 trực tuyến 100%',
          'Smoke & sprinkler sensors in B1/B2 online 100%'
        ),
        badge: t('AN TOÀN', 'SAFE'),
        badgeColor: 'text-cyan-400 border-cyan-800/80 bg-cyan-950/40',
        targetModule: 'admin-devices',
      },
      {
        ts: 0,
        time: '--:--',
        type: 'Sảnh Lễ Tân',
        text: t(
          'Cổng kiểm soát FaceID & quét QR khách thăm tại sảnh Tầng 1 sẵn sàng',
          'Lobby FaceID & visitor QR gates active at Floor 1'
        ),
        badge: t('TRỰC TUYẾN', 'ONLINE'),
        badgeColor: 'text-emerald-400 border-emerald-800/80 bg-emerald-950/40',
        targetModule: 'admin-visitors',
      },
    ];
    return [...events, ...fallbacks].slice(0, 4);
  }, [auditLogs, ticketsList, activeBills, isEn, t]);

  const currentFloor = FLOOR_BLUEPRINTS[selectedFloor] || FLOOR_BLUEPRINTS.B1;
  const activeZone = currentFloor.zones.find((z) => z.id === selectedZoneId) || currentFloor.zones[0];

  const goTo = (moduleId: string) => {
    if (onNavigate) {
      onNavigate(moduleId);
      return;
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', moduleId);
      window.location.href = url.pathname + url.search;
    }
  };

  const handleDispatchStaff = () => {
    setDispatchStatus(
      isEn
        ? `Sent inspection request to on-duty team at: ${activeZone.nameEn}`
        : `Đã gửi lệnh kiểm tra hiện trường tới tổ trực tại: ${activeZone.nameVi}`
    );
    setTimeout(() => setDispatchStatus(null), 4000);
  };

  return (
    <div className="space-y-5 animate-fadeIn select-none text-white">
      {/* 1. HEADER TỔNG QUAN BAN QUẢN LÝ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-[#0E131B] border border-[#222B35] shadow-lg">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-mono font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{t('BAN QUẢN LÝ CHUNG CƯ THE TROPICAL • BS-07..BS-10', 'THE TROPICAL MANAGEMENT • BS-07..BS-10')}</span>
          </div>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-white mt-0.5">
            {t('Tổng Quan Vận Hành & Công Việc Trong Ngày', 'Daily Operations & Management Overview')}
          </h1>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs flex-wrap">
          <div className="px-3 py-2 bg-[#141B24] border border-[#222B35] text-gray-300 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>{currentTimeStr || '--:--:--'}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsEmergencyActive(!isEmergencyActive)}
            className={`px-3 py-2 font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              isEmergencyActive
                ? 'bg-rose-600 text-white border-rose-400 animate-pulse'
                : 'bg-[#141B24] text-rose-300 border-rose-900/70 hover:border-rose-500'
            }`}
            title={t('Bật/tắt chế độ kiểm tra còi báo cháy diễn tập nội bộ', 'Toggle internal fire drill alarm check')}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{isEmergencyActive ? t('ĐANG BẬT DIỄN TẬP PCCC', 'DRILL ACTIVE') : t('Diễn Tập PCCC', 'Fire Drill')}</span>
          </button>
        </div>
      </div>

      {isEmergencyActive && (
        <div className="p-3.5 bg-rose-950/80 border border-rose-500 text-rose-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>{t('Chế độ diễn tập PCCC đang bật:', 'Fire Drill Mode Active:')}</strong>{' '}
              {t(
                'Thang máy mô phỏng hạ về Tầng 1, quạt tăng áp buồng thang kích hoạt. Nhấn tắt sau khi hoàn tất kiểm tra.',
                'Elevators set to Floor 1 recall simulation, stairwell pressurization active. Dismiss when check completes.'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsEmergencyActive(false)}
            className="px-3 py-1 bg-rose-700 hover:bg-rose-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
          >
            {t('Kết Thúc Diễn Tập', 'End Drill')}
          </button>
        </div>
      )}

      {/* 2. VIỆC CẦN XỬ LÝ NGAY (1-CLICK ACTION QUEUE CHO BQL) */}
      <div className="bg-[#0E131B] border border-[#222B35] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold uppercase tracking-wider text-[#C5A880] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#C5A880]" />
            <span>{t('Công Việc Cần Ban Quản Lý Xử Lý', 'Pending Management Actions')}</span>
          </div>
          <span className="text-[11px] text-gray-400">
            {t('Bấm vào từng mục để mở thẳng màn hình nghiệp vụ', 'Click any item to jump directly to its workspace')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Task 1: e-KYC & FaceID */}
          <button
            type="button"
            onClick={() => goTo('admin-ekyc')}
            className={`p-3.5 text-left border transition-all flex flex-col justify-between gap-2 cursor-pointer group ${
              pendingEkycCount > 0
                ? 'bg-[#141B24] border-amber-500/60 hover:border-amber-400'
                : 'bg-[#121820] border-[#222B35] hover:border-[#C5A880]/60'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-[#C5A880]" />
                {t('Duyệt Hồ Sơ FaceID', 'FaceID & e-KYC')}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono font-bold border ${
                  pendingEkycCount > 0
                    ? 'bg-amber-950 text-amber-300 border-amber-500/60'
                    : 'bg-emerald-950/60 text-emerald-400 border-emerald-700/50'
                }`}
              >
                {pendingEkycCount > 0 ? `${pendingEkycCount} ${t('chờ duyệt', 'pending')}` : t('Đã xử lý hết', 'All clear')}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1 border-t border-[#1E2633]">
              <span>{t('Đối chiếu CCCD & cấp quyền cửa', 'Verify ID & elevator access')}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C5A880] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </div>
          </button>

          {/* Task 2: Yêu cầu sửa chữa & phản ánh */}
          <button
            type="button"
            onClick={() => goTo('admin-kanban')}
            className={`p-3.5 text-left border transition-all flex flex-col justify-between gap-2 cursor-pointer group ${
              openTicketsCount > 0
                ? 'bg-[#141B24] border-rose-500/60 hover:border-rose-400'
                : 'bg-[#121820] border-[#222B35] hover:border-[#C5A880]/60'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-[#C5A880]" />
                {t('Yêu Cầu Cư Dân', 'Service Tickets')}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono font-bold border ${
                  openTicketsCount > 0
                    ? 'bg-rose-950 text-rose-300 border-rose-500/60'
                    : 'bg-emerald-950/60 text-emerald-400 border-emerald-700/50'
                }`}
              >
                {openTicketsCount > 0 ? `${openTicketsCount} ${t('phiếu mới', 'open')}` : `${inProgressTicketsCount} ${t('đang sửa', 'active')}`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1 border-t border-[#1E2633]">
              <span>
                {inProgressTicketsCount > 0
                  ? `${inProgressTicketsCount} ${t('ca đang xử lý hiện trường', 'on-site jobs active')}`
                  : t('Phân công thợ & phản hồi cư dân', 'Assign technicians & reply')}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C5A880] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </div>
          </button>

          {/* Task 3: Đối soát thu phí */}
          <button
            type="button"
            onClick={() => goTo('admin-billing')}
            className={`p-3.5 text-left border transition-all flex flex-col justify-between gap-2 cursor-pointer group ${
              pendingVerifyBillsCount > 0
                ? 'bg-[#141B24] border-[#C5A880] hover:border-white'
                : 'bg-[#121820] border-[#222B35] hover:border-[#C5A880]/60'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-[#C5A880]" />
                {t('Gạch Nợ Hóa Đơn', 'Billing Review')}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono font-bold border ${
                  pendingVerifyBillsCount > 0
                    ? 'bg-[#C5A880]/20 text-[#C5A880] border-[#C5A880]'
                    : 'bg-[#161D27] text-gray-300 border-[#2A3544]'
                }`}
              >
                {pendingVerifyBillsCount > 0
                  ? `${pendingVerifyBillsCount} ${t('chờ duyệt CK', 'to verify')}`
                  : `${unpaidActiveCount} ${t('chưa thu', 'unpaid')}`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1 border-t border-[#1E2633]">
              <span>{t('Sổ cái thu phí, VNPAY & nhắc nợ', 'Fee ledger, VNPAY & reminders')}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C5A880] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </div>
          </button>

          {/* Task 4: Bảo trì thiết bị tòa nhà */}
          <button
            type="button"
            onClick={() => goTo('admin-devices')}
            className={`p-3.5 text-left border transition-all flex flex-col justify-between gap-2 cursor-pointer group ${
              warningDevicesCount > 0
                ? 'bg-[#141B24] border-amber-500/60 hover:border-amber-400'
                : 'bg-[#121820] border-[#222B35] hover:border-[#C5A880]/60'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-gray-200 flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-[#C5A880]" />
                {t('Thiết Bị Tòa Nhà', 'Building Equipment')}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-mono font-bold border ${
                  warningDevicesCount > 0
                    ? 'bg-amber-950 text-amber-300 border-amber-500/60'
                    : 'bg-emerald-950/60 text-emerald-400 border-emerald-700/50'
                }`}
              >
                {warningDevicesCount > 0
                  ? `${warningDevicesCount} ${t('cần bảo trì', 'attention')}`
                  : t('Ổn định 100%', 'All healthy')}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1 border-t border-[#1E2633]">
              <span>{t('Thang máy, máy bơm, điện & PCCC', 'Lifts, pumps, power & fire')}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C5A880] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </div>
          </button>
        </div>
      </div>

      {/* 3. 4 THẺ SỐ LIỆU VẬN HÀNH CHÍNH (CLICK ĐỂ MỞ CHI TIẾT) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* KPI 1: Doanh thu đã thu */}
        <button
          type="button"
          onClick={() => goTo('admin-billing')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/70 transition-all text-left space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Phí Dịch Vụ Đã Thu', 'Collected Service Fees')}</span>
            <Receipt className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl text-white font-bold">
            {totalPaidRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')}{' '}
            <span className="text-xs font-sans text-gray-400 font-normal">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] text-emerald-400 flex items-center justify-between font-mono pt-1.5 border-t border-[#1C2533]">
            <span>
              {paidActiveCount}/{activeBills.length} {t('hóa đơn đã đóng', 'bills paid')}
            </span>
            <span className="text-gray-300">{collectionRate}%</span>
          </div>
        </button>

        {/* KPI 2: Căn hộ & Cư dân */}
        <button
          type="button"
          onClick={() => goTo('admin-apartments')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/70 transition-all text-left space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Hiện Trạng Căn Hộ', 'Apartment Occupancy')}</span>
            <Building className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold flex items-baseline gap-2">
            <span>{occupiedPct}%</span>
            <span className="text-xs font-sans text-gray-400 font-normal">
              ({occupiedUnits}/{totalUnits} {t('căn có cư dân', 'occupied')})
            </span>
          </div>
          <div className="w-full bg-[#1C2533] h-1.5 flex overflow-hidden">
            <div className="bg-emerald-500 h-full" style={{ width: `${occupiedPct}%` }} />
            <div className="bg-amber-400 h-full" style={{ width: `${maintPct}%` }} />
            <div className="bg-gray-600 h-full" style={{ width: `${vacantPct}%` }} />
          </div>
          <div className="text-[10.5px] text-gray-400 flex items-center justify-between font-mono pt-0.5">
            <span className="text-emerald-400">● {occupiedUnits} {t('Đang ở', 'Occupied')}</span>
            <span className="text-amber-400">● {maintenanceUnits} {t('Bàn giao', 'Handover')}</span>
            <span>● {vacantUnits} {t('Trống', 'Vacant')}</span>
          </div>
        </button>

        {/* KPI 3: Khách mời tại sảnh */}
        <button
          type="button"
          onClick={() => goTo('admin-visitors')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/70 transition-all text-left space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Khách Mời Ra Vào', 'Lobby Visitor Control')}</span>
            <QrCode className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="font-serif text-2xl text-white font-bold flex items-baseline gap-2">
            <span>
              {inBuildingVisitors} {t('đang ở trong', 'inside')}
            </span>
            <span className="text-xs font-sans text-amber-300 font-normal">
              • {expectedVisitors} {t('chờ đến', 'expected')}
            </span>
          </div>
          <div className="text-[11px] text-cyan-400 flex items-center justify-between font-mono pt-1.5 border-t border-[#1C2533]">
            <span>
              {t('Tổng thẻ đã cấp:', 'Total passes:')} {visitorPasses.length}
            </span>
            <span className="text-gray-400">
              {auditLogs.length} {t('lượt quét', 'scans')}
            </span>
          </div>
        </button>

        {/* KPI 4: Bãi đỗ xe */}
        <button
          type="button"
          onClick={() => goTo('admin-parking')}
          className="p-4 bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/70 transition-all text-left space-y-2 cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="font-semibold">{t('Bãi Đỗ Xe Hầm B1 & B2', 'Basement B1 & B2 Parking')}</span>
            <Car className="w-4 h-4 text-[#C5A880]" />
          </div>
          <div className="font-serif text-2xl text-white font-bold">
            {registeredCars + registeredMotos}{' '}
            <span className="text-xs font-sans text-gray-400 font-normal">{t('xe đã cấp thẻ', 'registered vehicles')}</span>
          </div>
          <div className="text-[11px] text-emerald-400 flex items-center justify-between font-mono pt-1.5 border-t border-[#1C2533]">
            <span>
              ● {registeredCars}/150 {t('Ô tô (B2)', 'Cars (B2)')}
            </span>
            <span className="text-cyan-300">
              ● {registeredMotos}/850 {t('Xe máy (B1)', 'Bikes (B1)')}
            </span>
          </div>
        </button>
      </div>

      {/* 4. GIÁM SÁT KHU VỰC TÒA NHÀ TRỰC QUAN THEO TẦNG */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Cột Trái (7/12): Chọn tầng & Bản đồ phân khu trực quan */}
        <div className="lg:col-span-7 bg-[#0E131B] border border-[#222B35] p-4 space-y-3.5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#222B35] pb-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>{t('Kiểm Tra Nhanh Từng Tầng & Khu Kỹ Thuật', 'Floor-by-Floor Zone Inspection')}</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-0.5">
                {t('Chọn tầng bên phải để xem tình trạng thực tế từng khu vực vận hành', 'Select a floor tab to view live status of each building zone')}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-[#141B24] border border-[#253142] p-1 text-xs font-mono overflow-x-auto">
              {(['B2', 'B1', 'L1', '20', '30', '34'] as FloorKey[]).map((fl) => {
                const bp = FLOOR_BLUEPRINTS[fl];
                const hasWarn = bp.zones.some((z) => z.status === 'WARNING');
                const isSel = selectedFloor === fl;
                return (
                  <button
                    key={fl}
                    type="button"
                    onClick={() => {
                      setSelectedFloor(fl);
                      setSelectedZoneId(bp.zones[0].id);
                    }}
                    className={`px-2.5 py-1 transition-all relative whitespace-nowrap cursor-pointer ${
                      isSel
                        ? 'bg-[#C5A880] text-[#0A0E14] font-bold'
                        : 'text-gray-300 hover:text-white hover:bg-[#1C2533]'
                    }`}
                  >
                    <span>{isEn ? bp.shortEn : bp.shortVi}</span>
                    {hasWarn && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tên tầng đang xem */}
          <div className="flex items-center justify-between px-3 py-2 bg-[#141B24] border border-[#222B35] text-xs">
            <div className="flex items-center gap-2 font-semibold text-white truncate">
              <MapPin className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
              <span className="truncate">{isEn ? currentFloor.titleEn : currentFloor.titleVi}</span>
            </div>
            <span className="text-[11px] font-mono text-gray-400 shrink-0">
              {currentFloor.activeSensors} {t('điểm đo online', 'sensors online')}
            </span>
          </div>

          {/* Sơ đồ khối phân khu thực tế của tầng */}
          <div className="p-3.5 bg-[#0A0E14] border border-[#222B35] space-y-3">
            {/* Thanh trục lõi tòa nhà (Thang máy & Thoát hiểm) */}
            <div className="grid grid-cols-3 gap-2 text-[10px] font-mono text-center">
              <div className="py-1.5 px-2 bg-[#121820] border border-dashed border-emerald-700/50 text-emerald-400">
                {t('THANG THOÁT HIỂM A (AN TOÀN)', 'EXIT STAIR A (CLEAR)')}
              </div>
              <div className="py-1.5 px-2 bg-[#141B24] border border-[#2A3748] text-[#C5A880] font-bold">
                {t('LÕI THANG MÁY TRUNG TÂM', 'CENTRAL ELEVATOR CORE')}
              </div>
              <div className="py-1.5 px-2 bg-[#121820] border border-dashed border-emerald-700/50 text-emerald-400">
                {t('THANG THOÁT HIỂM B (AN TOÀN)', 'EXIT STAIR B (CLEAR)')}
              </div>
            </div>

            {/* Danh sách các khu vực trọng điểm trên tầng (Click để xem chi tiết bên phải) */}
            <div className={`grid grid-cols-1 ${currentFloor.zones.length > 1 ? 'sm:grid-cols-2' : ''} gap-3`}>
              {currentFloor.zones.map((zone) => {
                const isSelected = activeZone.id === zone.id;
                const isWarn = zone.status === 'WARNING';
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => setSelectedZoneId(zone.id)}
                    className={`p-3.5 text-left border transition-all space-y-2 cursor-pointer ${
                      isSelected
                        ? 'bg-[#141B24] border-[#C5A880] shadow-[0_0_15px_rgba(197,168,128,0.15)]'
                        : 'bg-[#121820] border-[#222B35] hover:border-gray-500'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-xs text-white leading-snug">
                        {isEn ? zone.nameEn : zone.nameVi}
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] font-mono font-bold shrink-0 border ${
                          isWarn
                            ? 'bg-amber-950 text-amber-300 border-amber-500/70'
                            : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/60'
                        }`}
                      >
                        {isWarn ? t('CẦN CHÚ Ý', 'CHECK') : t('ỔN ĐỊNH', 'NORMAL')}
                      </span>
                    </div>

                    <div className="text-[11px] text-gray-400">{isEn ? zone.areaEn : zone.areaVi}</div>

                    <div className="pt-1.5 border-t border-[#1E2734] flex items-center justify-between text-[11px] font-mono">
                      <span className={isWarn ? 'text-amber-300 font-semibold' : 'text-[#C5A880]'}>
                        <Gauge className="w-3 h-3 inline mr-1" />
                        {isEn ? zone.metricEn : zone.metricVi}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] text-white underline">{t('Đang xem', 'Selected')}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cột Phải (5/12): Chi tiết khu vực đang chọn & Nút điều phối thực tế */}
        <div className="lg:col-span-5 bg-[#0E131B] border border-[#222B35] p-4 flex flex-col justify-between space-y-4 shadow-xl">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <span className="text-xs uppercase tracking-wider text-[#C5A880] font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#C5A880]" />
                {t('Chi Tiết Khu Vực Đang Kiểm Tra', 'Selected Zone Details')}
              </span>
              <span
                className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                  activeZone.status === 'WARNING'
                    ? 'bg-amber-950 text-amber-300 border-amber-500'
                    : 'bg-emerald-950 text-emerald-300 border-emerald-500'
                }`}
              >
                {activeZone.id}
              </span>
            </div>

            <div className="p-3.5 bg-[#141B24] border border-[#222B35] space-y-2.5 text-xs">
              <div>
                <div className="text-[11px] text-gray-400">{t('Khu vực:', 'Zone:')}</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {isEn ? activeZone.nameEn : activeZone.nameVi}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#222B35]">
                <div>
                  <span className="text-gray-400 block text-[11px]">{t('Thông số đo hiện tại:', 'Current Reading:')}</span>
                  <strong className={activeZone.status === 'WARNING' ? 'text-amber-300 font-mono' : 'text-emerald-300 font-mono'}>
                    {isEn ? activeZone.metricEn : activeZone.metricVi}
                  </strong>
                </div>

                <div>
                  <span className="text-gray-400 block text-[11px]">{t('Ghi nhận vận hành:', 'Operational Status:')}</span>
                  <p className="text-gray-200 leading-relaxed mt-0.5">
                    {isEn ? activeZone.detailEn : activeZone.detailVi}
                  </p>
                </div>

                <div className="p-2.5 bg-[#0E131B] border border-[#222B35]">
                  <span className="text-[#C5A880] font-semibold block text-[11px]">
                    {t('Hướng dẫn ca trực:', 'Shift Guideline:')}
                  </span>
                  <span className="text-gray-300 text-[11px]">
                    {isEn ? activeZone.actionHintEn : activeZone.actionHintVi}
                  </span>
                </div>
              </div>
            </div>

            {dispatchStatus && (
              <div className="p-2.5 bg-emerald-950/90 border border-emerald-500 text-emerald-200 text-xs flex items-center gap-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{dispatchStatus}</span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#222B35] grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDispatchStaff}
              className="py-2.5 px-3 bg-[#141B24] hover:bg-[#1C2533] text-gray-200 hover:text-white border border-[#2D3748] hover:border-[#C5A880] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{t('Cử Ca Trực Kiểm Tra', 'Send Shift Team')}</span>
            </button>

            <button
              type="button"
              onClick={() => goTo(activeZone.relatedModule)}
              className="py-2.5 px-3 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>{t('Mở Phân Hệ Quản Lý', 'Open Module')}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* 5. NHẬT KÝ HOẠT ĐỘNG THỰC TẾ GẦN NHẤT */}
      <div className="p-4 bg-[#0E131B] border border-[#222B35] space-y-2.5 shadow">
        <div className="flex items-center justify-between text-xs border-b border-[#1E293B] pb-2">
          <div className="flex items-center gap-2 font-bold text-white">
            <Activity className="w-4 h-4 text-[#C5A880]" />
            <span>{t('Hoạt Động Gần Nhất Toàn Tòa Nhà', 'Recent Building Activity Feed')}</span>
          </div>
          <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {t('Cập nhật tự động', 'Live synced')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {liveEventLogs.map((item, idx) => (
            <div
              key={idx}
              onClick={() => item.targetModule && goTo(item.targetModule)}
              className={`px-3 py-2 bg-[#141B24] border border-[#222B35] flex items-center justify-between gap-2.5 text-xs ${
                item.targetModule ? 'cursor-pointer hover:border-[#C5A880]/60 transition-colors' : ''
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-gray-400 font-mono text-[11px] shrink-0">{item.time}</span>
                <span className="text-[#C5A880] shrink-0 font-semibold text-[11px]">[{item.type}]</span>
                <span className="text-gray-200 truncate">{item.text}</span>
              </div>
              <span className={`px-2 py-0.5 text-[9.5px] font-mono border shrink-0 font-bold ${item.badgeColor}`}>
                {item.badge}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
