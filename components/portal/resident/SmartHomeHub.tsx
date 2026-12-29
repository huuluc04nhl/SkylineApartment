'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useResidentApartment, inferTowerFromAptCode } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  Cpu, 
  Zap, 
  Droplets, 
  Lock, 
  LockKeyhole, 
  ShieldCheck, 
  Flame, 
  Power, 
  Sun, 
  Moon, 
  Tv, 
  Sparkles, 
  Thermometer, 
  Wind, 
  CheckCircle2, 
  AlertTriangle,
  Clock, 
  Video, 
  Mic, 
  MicOff, 
  Bell, 
  DoorClosed, 
  DoorOpen, 
  Copy, 
  Trash2, 
  ShieldAlert, 
  Camera, 
  BatteryCharging, 
  History, 
  KeyRound, 
  Plus, 
  CreditCard,
  Layers,
  ChevronRight,
  Maximize2,
  Sliders,
  Check,
  Building
} from 'lucide-react';
import { User } from '@/lib/dataStore';
import { getApartmentByCode } from '@/lib/apartmentStore';
import { 
  getSmartHomeState, 
  syncSmartHomeFromDb,
  saveSmartHomeState, 
  applyScene, 
  getAutomationRules, 
  toggleAutomationRule, 
  createGuestPin,
  revokeGuestPin,
  verifyAndUseGuestPin,
  addDoorAccessLog,
  resolveApartmentArchetype,
  ApartmentLayoutArchetype,
  SmartHomeState, 
  AutomationRule, 
  SceneType,
  GuestPin,
  SmartDoorAccessLog
} from '@/lib/smartHomeStore';
import ApartmentModel3DViewer from '@/components/portal/shared/ApartmentModel3DViewer';
import { getEnrolledFaceProfile, EnrolledFaceProfile } from '@/lib/faceEnrollStore';
import { skylineGetFamilyMembers } from '@/lib/skylineApiClient';
import { 
  getResidentCards, 
  toggleCardStatus, 
  markCardUsed, 
  CardState 
} from '@/lib/facilityStore';
import { useLanguage } from '@/lib/languageContext';

interface SmartHomeHubProps {
  currentUser: User;
}

type AppTab = 'DEVICES' | 'DOOR_ACCESS' | 'AUTOMATION';
type LightKey = keyof SmartHomeState['lights'];
type ZoneItem = { kind: 'light'; key: LightKey; label: string; sub: string } | { kind: 'ac' | 'bedAc' | 'curtain' };
interface LiveApt { tower_code?: string; floor_number?: number; apt_type?: string; type_label?: string; clear_area?: number; bedrooms?: number }

const LIGHT_NAMES: Record<LightKey, string> = {
  livingRoom: 'Phòng Khách', bedroomMaster: 'Phòng Ngủ Master', bedroom2: 'Phòng Ngủ 2', bedroom3: 'Phòng Ngủ 3',
  studyLounge: 'Góc Làm Việc', kitchen: 'Gian Bếp', balcony: 'Ban Công'
};

const L = (key: LightKey, label: string, sub: string): ZoneItem => ({ kind: 'light', key, label, sub });
const AC: ZoneItem = { kind: 'ac' };
const BED_AC: ZoneItem = { kind: 'bedAc' };
const CURTAIN: ZoneItem = { kind: 'curtain' };

// Phân vùng phòng theo từng loại căn hộ thực tế của chung cư
const ROOM_ZONES: Record<ApartmentLayoutArchetype, { title: string; items: ZoneItem[] }[]> = {
  STUDIO: [
    { title: 'Không Gian Mở Studio & Bếp Bar', items: [L('livingRoom', 'Đèn Studio Tổng', 'Dimmable 0 - 100%'), AC, L('kitchen', 'Đèn Bếp Bar', 'Bếp từ Hafele'), CURTAIN] },
    { title: 'Khu Giường Ngủ & Lô Gia', items: [L('bedroomMaster', 'Đèn Ngủ Đọc Sách', 'Ánh sáng 2700K'), L('balcony', 'Đèn Lô Gia', 'View công viên The Tropical')] }
  ],
  '1PN': [
    { title: 'Phòng Khách, Bếp Mở & Ban Công', items: [L('livingRoom', 'Đèn Phòng Khách', 'Dimmable 0 - 100%'), AC, L('kitchen', 'Đèn Bếp & Bàn Ăn', 'Bếp từ Hafele'), CURTAIN, L('balcony', 'Đèn Ban Công', 'View công viên The Tropical')] },
    { title: 'Phòng Ngủ Master & Góc Đa Năng 1PN+', items: [L('bedroomMaster', 'Đèn Ngủ Master', 'Ánh sáng 2700K'), BED_AC, L('studyLounge', 'Đèn Góc Làm Việc', 'Ánh sáng 4000K chống chói')] }
  ],
  '2PN': [
    { title: 'Phòng Khách & Ban Công', items: [L('livingRoom', 'Đèn Phòng Khách', 'Dimmable 0 - 100%'), AC, CURTAIN, L('balcony', 'Đèn Ban Công', 'View công viên The Tropical')] },
    { title: 'Gian Bếp & Phòng Ăn', items: [L('kitchen', 'Đèn Bếp & Bàn Ăn', 'Bếp từ Hafele')] },
    { title: 'Phòng Ngủ Master (En-suite)', items: [L('bedroomMaster', 'Đèn Ngủ Master', 'Ánh sáng 2700K'), BED_AC] },
    { title: 'Phòng Ngủ 2 (Trẻ Em / Gia Đình)', items: [L('bedroom2', 'Đèn Phòng Ngủ 2', 'Ánh sáng 3000K')] }
  ],
  '3PN': [
    { title: 'Đại Phòng Khách & Ban Công Góc', items: [L('livingRoom', 'Đèn Phòng Khách', 'Dimmable 0 - 100%'), AC, CURTAIN, L('balcony', 'Đèn Ban Công Góc', 'View 2 mặt thoáng')] },
    { title: 'Bếp Đảo & Bàn Ăn Gia Đình', items: [L('kitchen', 'Đèn Bếp Đảo', 'Bàn ăn 6 chỗ')] },
    { title: 'Phòng Ngủ Master Suite', items: [L('bedroomMaster', 'Đèn Ngủ Master', 'Ánh sáng 2700K'), BED_AC] },
    { title: 'Phòng Ngủ 2, Phòng Ngủ 3 & Phòng Làm Việc', items: [L('bedroom2', 'Đèn Phòng Ngủ 2', 'Ánh sáng 3000K'), L('bedroom3', 'Đèn Phòng Ngủ 3', 'Ánh sáng 3000K'), L('studyLounge', 'Đèn Phòng Làm Việc', 'Ánh sáng 4000K')] }
  ],
  DUPLEX_PENTHOUSE: [
    { title: 'Đại Sảnh Thông Tầng 6.8m', items: [L('livingRoom', 'Đèn Chùm Thông Tầng', 'Dimmable 0 - 100%'), AC, CURTAIN] },
    { title: 'Đảo Bếp Marble & Quầy Bar', items: [L('kitchen', 'Đèn Đảo Bếp & Quầy Bar', 'Bếp từ Hafele')] },
    { title: 'Master Suite Tầng Thượng', items: [L('bedroomMaster', 'Đèn Master Suite', 'Ánh sáng 2700K'), BED_AC] },
    { title: 'Phòng Ngủ Gia Đình & Sky Terrace', items: [L('bedroom2', 'Đèn Phòng Ngủ 2', 'Ánh sáng 3000K'), L('bedroom3', 'Đèn Phòng Ngủ 3', 'Ánh sáng 3000K'), L('studyLounge', 'Đèn Thư Viện', 'Ánh sáng 4000K'), L('balcony', 'Đèn Sân Vườn Sky Terrace', 'Ánh sáng cảnh quan')] }
  ]
};

const SCENES: { id: SceneType; label: string; desc: string; Icon: typeof Sun; color: string }[] = [
  { id: 'WELCOME', label: 'Về Nhà', desc: 'Đèn bật, AC 24°C, mở rèm', Icon: Sun, color: 'text-amber-400' },
  { id: 'WORK_FOCUS', label: 'Làm Việc', desc: 'Sáng góc làm việc, AC 24°C', Icon: Cpu, color: 'text-sky-400' },
  { id: 'DINING', label: 'Ăn Tối', desc: 'Đèn bếp ấm, AC 23°C', Icon: Flame, color: 'text-orange-400' },
  { id: 'CINEMA', label: 'Xem Phim', desc: 'Tắt đèn chính, rèm kín', Icon: Tv, color: 'text-[#C5A880]' },
  { id: 'FAMILY_PARTY', label: 'Tiệc Sum Họp', desc: 'Sáng toàn bộ, AC 22°C', Icon: Sparkles, color: 'text-rose-400' },
  { id: 'ECO_SAVING', label: 'Tiết Kiệm', desc: 'Giữ đèn PK, AC 27°C', Icon: Zap, color: 'text-emerald-400' },
  { id: 'SLEEP', label: 'Đi Ngủ', desc: 'AC phòng ngủ 26°C, khóa', Icon: Moon, color: 'text-indigo-400' },
  { id: 'AWAY', label: 'Đi Vắng', desc: 'Ngắt điện, khóa 2 lớp', Icon: Power, color: 'text-red-400' }
];

const formatPinExpiry = (value: string) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value || '—';
  return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false });
};

/**
 * 🎛️ Reusable Luxury Toggle Switch Component: Thống nhất 100% kích thước & hiệu ứng
 */
function LuxurySwitch({
  checked,
  onChange,
  activeColor = 'bg-[#C5A880]',
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: () => void;
  activeColor?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex items-center h-[26px] w-[46px] border select-none transition-colors duration-200 rounded-none shrink-0 p-[1px] leading-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked ? `${activeColor} border-[#C5A880]` : 'bg-[#161D26] border-[#2D3748]'
      }`}
    >
      <span
        className={`pointer-events-none block w-[22px] h-[22px] transition-transform duration-200 ease-in-out rounded-none shadow-sm ${
          checked
            ? 'translate-x-[20px] bg-white'
            : 'translate-x-0 bg-gray-300'
        }`}
      />
    </button>
  );
}

export default function SmartHomeHub({ currentUser }: SmartHomeHubProps) {
  const { t, isEn } = useLanguage();
  const isOwner = currentUser.role === 'OWNER';
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const aptUnit = getApartmentByCode(aptCode);
  const [liveApt, setLiveApt] = useState<LiveApt | null>(null);
  const aptArea = Number(liveApt?.clear_area ?? aptUnit?.area ?? 42);
  const aptType = liveApt?.type_label || aptUnit?.typeLabel || '1PN - 1WC';
  const towerCode = liveApt?.tower_code || aptUnit?.tower || inferTowerFromAptCode(aptCode);
  const floorNumber = liveApt?.floor_number ?? aptUnit?.floor;
  const archetype = resolveApartmentArchetype(liveApt?.apt_type || aptType, aptArea, liveApt?.bedrooms ?? aptUnit?.bedrooms);
  const residentName = currentUser.full_name || 'Cư Dân';
  const [testPin, setTestPin] = useState('');

  useEffect(() => {
    if (!aptCode) return;
    let alive = true;
    const normalizedCode = aptCode.trim().toUpperCase();
    fetch('/api/apartments', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list: LiveApt[] & { apt_code?: string }[] = Array.isArray(data) ? data : data?.apartments || data?.data || [];
        const found = (list as (LiveApt & { apt_code?: string; code?: string })[]).find(
          (a) => String(a.apt_code || a.code || '').trim().toUpperCase() === normalizedCode
        );
        if (alive && found) setLiveApt(found);
      })
      .catch(() => {});
    const onUpdate = () => setSmartState(getSmartHomeState(aptCode));
    const onRules = () => setAutomationRules(getAutomationRules(aptCode));
    window.addEventListener('skyline_smarthome_update', onUpdate);
    window.addEventListener('skyline_automation_rules_update', onRules);
    return () => {
      alive = false;
      window.removeEventListener('skyline_smarthome_update', onUpdate);
      window.removeEventListener('skyline_automation_rules_update', onRules);
    };
  }, [aptCode]);

  // State chính từ SmartHomeStore
  const [smartState, setSmartState] = useState<SmartHomeState>(() => getSmartHomeState(aptCode));
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>(() => getAutomationRules(aptCode));
  const [toastState, setToastState] = useState<{ msg: string; type: 'info' | 'warning' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const switchCooldownRef = useRef<Record<string, number>>({});
  const [coolingControl, setCoolingControl] = useState<string | null>(null);

  // App Navigation Segment Tab
  const [activeTab, setActiveTab] = useState<AppTab>('DEVICES');
  const [is3dMode, setIs3dMode] = useState<boolean>(true);

  // Dữ liệu Thẻ & FaceID
  const [faceProfile, setFaceProfile] = useState<EnrolledFaceProfile | null>(null);
  const [familyMembers, setFamilyMembers] = useState<any[]>([]);
  const [residentCards, setResidentCards] = useState<CardState[]>([]);
  const [tappingCardUid, setTappingCardUid] = useState<string | null>(null);

  // Chuông hình & Khóa cửa tương tác
  const [isIntercomActive, setIsIntercomActive] = useState(false);
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [isMotionAlertActive, setIsMotionAlertActive] = useState(false);
  const [cameraTime, setCameraTime] = useState('');
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);
  const [activeLogFilter, setActiveLogFilter] = useState<'ALL' | 'REMOTE_APP' | 'FACE_ID' | 'PIN_OTP' | 'NFC_CARD'>('ALL');

  // Lắng nghe dữ liệu
  useEffect(() => {
    if (aptCode) {
      syncSmartHomeFromDb(aptCode)
        .then((next) => setSmartState(next))
        .catch(() => {});
    }
    const loadRealData = () => {
      const profile = getEnrolledFaceProfile(currentUser.id) || 
                      getEnrolledFaceProfile(currentUser.username) || 
                      (currentUser.phone ? getEnrolledFaceProfile(currentUser.phone) : null);
      setFaceProfile(profile);
    };
    loadRealData();

    skylineGetFamilyMembers().then(res => {
      if (res.success && res.members) {
        setFamilyMembers(res.members);
      }
    }).catch(() => {});

    const defaultCards: CardState[] = [
      {
        cardUid: `NFC-SKY-${aptCode}-01`,
        holderName: currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân',
        role: isOwner ? 'Chủ Hộ (Master)' : 'Người Nhà',
        isOwner: true,
        status: 'ACTIVE'
      }
    ];
    setResidentCards(getResidentCards(aptCode, defaultCards));

    const onCardsUpdated = (e: any) => {
      if (e.detail) setResidentCards(e.detail);
    };
    window.addEventListener('skyline_cards_updated', onCardsUpdated);

    // Đồng hồ camera
    const timer = setInterval(() => {
      const now = new Date();
      setCameraTime(now.toLocaleTimeString('vi-VN', { hour12: false }) + ' • 1080p HD');
    }, 1000);

    return () => {
      window.removeEventListener('skyline_cards_updated', onCardsUpdated);
      clearInterval(timer);
    };
  }, [currentUser, aptCode, isOwner]);

  const showToast = (msg: string, type: 'info' | 'warning' | 'error' = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastState({ msg, type });
    toastTimerRef.current = setTimeout(() => setToastState(null), 3800);
  };

  // Bẫy chống bấm spam công tắc liên tục (< 400ms) gây xung đột relay IoT
  const guardSwitchCooldown = (controlKey: string): boolean => {
    const now = Date.now();
    const last = switchCooldownRef.current[controlKey] || 0;
    if (now - last < 400) {
      showToast(
        isEn
          ? 'Please wait a moment before toggling this switch again.'
          : 'Thao tác quá nhanh — vui lòng đợi thiết bị phản hồi ổn định trước khi bấm tiếp.',
        'warning'
      );
      return false;
    }
    switchCooldownRef.current[controlKey] = now;
    setCoolingControl(controlKey);
    setTimeout(() => {
      setCoolingControl((cur) => (cur === controlKey ? null : cur));
    }, 400);
    return true;
  };

  const handleSyncRevert = (reverted: SmartHomeState, errorMsg: string) => {
    setSmartState(reverted);
    showToast(t(errorMsg), 'error');
  };

  const {
    lights,
    acPower,
    acTemp,
    bedroomAcPower = false,
    bedroomAcTemp = 26,
    curtainsOpen,
    doorLocked: masterDoorLocked,
    doorAjar,
    doorNightLatch,
    waterLeakSensorActive,
    activeScene,
    doorBatteryLevel = 96,
    guestPins: allGuestPins = [],
    doorAccessLogs = []
  } = smartState;
  const guestPins = allGuestPins.filter((p) => p.status === 'ACTIVE' && !(new Date(p.expiresAt).getTime() < Date.now()));

  // Kích hoạt Ngữ Cảnh Nhanh (bẫy cửa đang mở hé khi chọn Đi Ngủ / Đi Vắng)
  const handleTriggerScene = (scene: SceneType) => {
    if (!guardSwitchCooldown(`scene:${scene}`)) return;
    if ((scene === 'AWAY' || scene === 'SLEEP') && doorAjar) {
      showToast(
        isEn
          ? 'Cannot activate secure lock scene while the main door is ajar. Please close the door first.'
          : 'Không thể kích hoạt kịch bản khóa an ninh vì cửa chính đang mở hé! Vui lòng đóng kín cửa trước.',
        'error'
      );
      return;
    }
    const { state: nextState, message } = applyScene(aptCode, scene);
    setSmartState(nextState);
    showToast(t(message));
  };

  // Toggle Đèn phòng
  const handleToggleLight = (roomKey: keyof typeof smartState.lights) => {
    if (!guardSwitchCooldown(`light:${roomKey}`)) return;
    const nextVal = !lights[roomKey];
    const nextLights = { ...lights, [roomKey]: nextVal };
    const updated = saveSmartHomeState(aptCode, { lights: nextLights }, true, handleSyncRevert);
    setSmartState(updated);
    showToast(isEn
      ? `💡 ${t(LIGHT_NAMES[roomKey])}: ${nextVal ? 'ON' : 'OFF'}`
      : `💡 Đèn ${LIGHT_NAMES[roomKey]}: ${nextVal ? 'ĐÃ BẬT' : 'ĐÃ TẮT'}`);
  };

  const handleToggleBedroomAC = () => {
    if (!guardSwitchCooldown('ac:bedroom')) return;
    const next = !bedroomAcPower;
    setSmartState(saveSmartHomeState(aptCode, { bedroomAcPower: next }, true, handleSyncRevert));
    showToast(
      isEn
        ? `❄️ Bedroom AC: ${next ? `ON (${bedroomAcTemp}°C)` : 'OFF'}`
        : `❄️ Điều hòa phòng ngủ: ${next ? `BẬT (${bedroomAcTemp}°C)` : 'TẮT'}`
    );
  };

  const handleChangeBedroomTemp = (delta: number) => {
    if (delta < 0 && bedroomAcTemp <= 18) {
      showToast(isEn ? 'Bedroom AC is already at minimum safe temperature (18°C).' : 'Điều hòa phòng ngủ đã ở mức tối thiểu an toàn 18°C.', 'warning');
      return;
    }
    if (delta > 0 && bedroomAcTemp >= 30) {
      showToast(isEn ? 'Bedroom AC is already at maximum temperature (30°C).' : 'Điều hòa phòng ngủ đã ở mức tối đa 30°C.', 'warning');
      return;
    }
    const nextTemp = Math.min(Math.max(bedroomAcTemp + delta, 18), 30);
    setSmartState(saveSmartHomeState(aptCode, { bedroomAcTemp: nextTemp, bedroomAcPower: true }, true, handleSyncRevert));
    showToast(isEn ? `🌡️ Bedroom AC: ${nextTemp}°C` : `🌡️ Điều hòa phòng ngủ: ${nextTemp}°C`);
  };

  const handleTestPin = () => {
    const clean = testPin.replace(/\D/g, '');
    if (clean.length !== 6) {
      showToast(
        isEn ? 'Please enter a valid 6-digit guest PIN to test.' : 'Vui lòng nhập đủ 6 chữ số mã PIN cửa trước khi kiểm tra.',
        'warning'
      );
      return;
    }
    const res = verifyAndUseGuestPin(aptCode, clean);
    if (res.state) setSmartState(res.state);
    else setSmartState(getSmartHomeState(aptCode));
    showToast(t(res.message), res.success ? 'info' : 'error');
    if (res.success) setTestPin('');
  };

  const activeLightsCount = Object.values(lights).filter(Boolean).length;
  const instantKw = 0.08 + (acPower ? 0.92 + Math.max(0, 26 - acTemp) * 0.06 : 0) + (bedroomAcPower ? 0.65 : 0) + activeLightsCount * 0.06;
  const indoorTemp = acPower ? `${acTemp}.0 °C` : bedroomAcPower ? `${bedroomAcTemp}.0 °C (PN)` : '28.5 °C';

  // Toggle Điều Hòa
  const handleToggleAC = () => {
    if (!guardSwitchCooldown('ac:main')) return;
    const nextAC = !acPower;
    const updated = saveSmartHomeState(aptCode, { acPower: nextAC }, true, handleSyncRevert);
    setSmartState(updated);
    showToast(
      isEn
        ? `❄️ Daikin VRV AC: ${nextAC ? `ON (${acTemp}°C)` : 'OFF'}`
        : `❄️ Điều hòa Daikin VRV: ${nextAC ? `BẬT (${acTemp}°C)` : 'TẮT'}`
    );
  };

  // Tăng giảm nhiệt độ AC (bẫy ngưỡng Min/Max 18°C - 30°C)
  const handleChangeTemp = (delta: number) => {
    if (delta < 0 && acTemp <= 18) {
      showToast(isEn ? 'AC is already at minimum safe temperature (18°C).' : 'Điều hòa đã đạt ngưỡng tối thiểu an toàn 18°C.', 'warning');
      return;
    }
    if (delta > 0 && acTemp >= 30) {
      showToast(isEn ? 'AC is already at maximum temperature (30°C).' : 'Điều hòa đã đạt ngưỡng tối đa 30°C.', 'warning');
      return;
    }
    const nextTemp = Math.min(Math.max(acTemp + delta, 18), 30);
    const updated = saveSmartHomeState(aptCode, { acTemp: nextTemp, acPower: true }, true, handleSyncRevert);
    setSmartState(updated);
    showToast(isEn ? `🌡️ AC temperature: ${nextTemp}°C` : `🌡️ Nhiệt độ điều hòa: ${nextTemp}°C`);
  };

  // Toggle Rèm
  const handleToggleCurtains = () => {
    if (!guardSwitchCooldown('curtain')) return;
    const nextCurtains = !curtainsOpen;
    const updated = saveSmartHomeState(aptCode, { curtainsOpen: nextCurtains }, true, handleSyncRevert);
    setSmartState(updated);
    showToast(
      isEn
        ? `🪟 Motorized Curtains: ${nextCurtains ? 'OPENING' : 'CLOSING'}`
        : `🪟 Rèm cửa tự động: ${nextCurtains ? 'ĐANG MỞ ĐÓN SÁNG' : 'ĐANG ĐÓNG KÍN'}`
    );
  };

  // Toggle Khóa Cửa (bẫy cửa đang mở hé, chốt đêm & chống spam relay khóa)
  const handleToggleDoor = () => {
    if (!guardSwitchCooldown('door')) return;
    const nextLocked = !masterDoorLocked;
    if (nextLocked && doorAjar) {
      showToast(
        isEn
          ? 'Cannot lock main door while it is ajar! Please close the door completely first.'
          : 'Không thể khóa chốt vì cửa chính đang mở hé! Vui lòng khép kín cửa trước khi khóa.',
        'error'
      );
      return;
    }
    if (!nextLocked && doorNightLatch) {
      showToast(
        isEn
          ? 'Night privacy latch is engaged from inside — remote unlock is blocked for safety.'
          : 'Chốt riêng tư ban đêm đang gài từ bên trong — không thể mở khóa cửa từ xa!',
        'error'
      );
      return;
    }
    const updated = saveSmartHomeState(aptCode, { doorLocked: nextLocked }, true, handleSyncRevert);
    setSmartState(updated);

    addDoorAccessLog(aptCode, {
      userName: residentName,
      role: isOwner ? 'Chủ Hộ (Master)' : 'Người Nhà',
      method: 'REMOTE_APP',
      status: 'SUCCESS',
      detail: nextLocked 
        ? 'Chủ hộ bấm khóa chốt an toàn qua App Cư Dân' 
        : 'Chủ hộ bấm mở chốt từ xa qua App Cư Dân'
    });

    showToast(
      nextLocked
        ? (isEn ? '🔒 Main Door: SECURELY LOCKED' : '🔒 Cửa chính: ĐÃ KHÓA CHỐT AN TOÀN')
        : (isEn ? '🔓 Main Door: UNLOCKED REMOTELY' : '🔓 Cửa chính: ĐÃ MỞ CHỐT TỪ XA')
    );
  };

  // Tạo mã PIN khách 1-chạm (OTP) — giới hạn tối đa 5 mã PIN đang hoạt động
  const handleQuickCreatePin = (durationMinutes: number, label: string) => {
    if (guestPins.length >= 5) {
      showToast(
        isEn
          ? 'Maximum 5 active door PINs reached. Please revoke an unused PIN first.'
          : 'Đã đạt giới hạn tối đa 5 mã PIN cửa đang hoạt động. Vui lòng thu hồi bớt mã cũ trước khi tạo mới.',
        'warning'
      );
      return;
    }
    const { state: updated, newPin } = createGuestPin(
      aptCode, 
      label, 
      durationMinutes,
      currentUser.full_name || (isOwner ? 'Chủ Hộ' : 'Cư Dân'),
      isOwner ? 'Chủ Hộ (Master)' : 'Người Nhà'
    );
    setSmartState(updated);
    showToast(
      isEn
        ? `🔢 Generated OTP PIN: [${newPin.pin}] (Valid ${durationMinutes} min for ${t(label)})`
        : `🔢 Đã tạo mã OTP: [${newPin.pin}] (Hạn dùng ${durationMinutes} phút cho ${label})`
    );
  };

  // Sao chép mã PIN
  const handleCopyPin = (pin: string, id: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(pin.replace(/\s+/g, ''));
    }
    setCopiedPinId(id);
    showToast(
      isEn
        ? `📋 Copied PIN [${pin}] to clipboard.`
        : `📋 Đã sao chép mã PIN [${pin}] vào bộ nhớ tạm.`
    );
    setTimeout(() => setCopiedPinId(null), 2500);
  };

  // Thu hồi mã PIN
  const handleRevokePin = (pinId: string) => {
    const updated = revokeGuestPin(
      aptCode, 
      pinId,
      currentUser.full_name || (isOwner ? 'Chủ Hộ' : 'Cư Dân'),
      isOwner ? 'Chủ Hộ (Master)' : 'Người Nhà'
    );
    setSmartState(updated);
    showToast(isEn ? '🗑️ Guest door PIN revoked successfully.' : '🗑️ Đã hủy mã PIN khách thành công.');
  };

  // Quẹt thẻ NFC vật lý
  const handleSimulateTapCard = (card: CardState) => {
    if (tappingCardUid) return;
    setTappingCardUid(card.cardUid);

    setTimeout(() => {
      setTappingCardUid(null);
      if (card.status === 'LOCKED') {
        addDoorAccessLog(aptCode, {
          userName: card.holderName,
          role: card.role,
          method: 'NFC_CARD',
          status: 'DENIED',
          detail: `Từ chối mở cửa: Thẻ NFC (${card.cardUid}) đang bị TẠM KHÓA an toàn`
        });
        showToast(
          isEn
            ? `❌ DENIED: NFC Card (${card.cardUid}) is TEMPORARILY LOCKED!`
            : `❌ TỪ CHỐI: Thẻ NFC (${card.cardUid}) đang bị TẠM KHÓA!`
        );
        return;
      }

      const updated = saveSmartHomeState(aptCode, { doorLocked: false });
      setSmartState(updated);
      setResidentCards(markCardUsed(aptCode, card.cardUid));

      addDoorAccessLog(aptCode, {
        userName: card.holderName,
        role: card.role,
        method: 'NFC_CARD',
        status: 'SUCCESS',
        detail: `Quẹt thẻ NFC Mifare EV3 (${card.cardUid}) tại đầu đọc khóa • Đã mở chốt`
      });

      showToast(
        isEn
          ? `💳 [BEEP] Valid NFC Card: ${card.holderName} (${card.cardUid})! Door unlocked.`
          : `💳 [BÍP] Thẻ NFC hợp lệ: ${card.holderName} (${card.cardUid})! Đã mở cửa.`
      );
    }, 550);
  };

  // Toggle Khóa / Mở thẻ NFC
  const handleToggleCardLock = (cardUid: string, holderName: string) => {
    const updated = toggleCardStatus(aptCode, cardUid);
    setResidentCards(updated);
    const target = updated.find(c => c.cardUid === cardUid);
    showToast(target?.status === 'LOCKED' 
      ? (isEn ? `🔒 Temporarily LOCKED NFC card (${holderName})!` : `🔒 Đã TẠM KHÓA thẻ NFC (${holderName})!`)
      : (isEn ? `🔓 RE-ACTIVATED NFC card (${holderName}).` : `🔓 Đã KÍCH HOẠT lại thẻ NFC (${holderName}).`));
  };

  // Bật/tắt Intercom đàm thoại
  const handleToggleIntercom = () => {
    setIsIntercomActive(prev => {
      const next = !prev;
      showToast(next
        ? (isEn ? '🎙️ 2-way door intercom activated.' : '🎙️ Đã bật đàm thoại 2 chiều với chuông cửa.')
        : (isEn ? '🔇 Door intercom muted.' : '🔇 Đã ngắt đàm thoại intercom.'));
      return next;
    });
  };

  // Chụp ảnh snapshot
  const handleSnapshot = () => {
    setSnapshotCount(prev => prev + 1);
    showToast(isEn
      ? `📸 Saved visitor snapshot #${snapshotCount + 1} securely.`
      : `📸 Đã lưu ảnh khách viếng thăm #${snapshotCount + 1} vào bộ nhớ an toàn.`);
  };

  // Dịch kịch bản tự động hóa sang tiếng Anh khi isEn = true
  const localizeRule = (rule: AutomationRule): AutomationRule => {
    if (!isEn) return rule;
    switch (rule.id) {
      case 'rule_morning':
        return {
          ...rule,
          title: 'Sunrise & Morning Sunshine',
          triggerLabel: 'Timer: 06:30 AM',
          description: 'Automatically opens balcony curtains for natural light, turns off AC and bedroom lights.',
          actionSummary: 'Curtains 100% • Bed Light OFF • AC OFF',
          repeatDays: 'Daily'
        };
      case 'rule_sunset':
        return {
          ...rule,
          title: 'Sunset & Welcome Lighting',
          triggerLabel: 'Timer: 06:30 PM',
          description: 'Automatically turns on living room and kitchen lights to welcome family members home.',
          actionSummary: 'Living Light 100% • Kitchen ON • AC 24°C',
          repeatDays: 'Daily'
        };
      case 'rule_night_secure':
        return {
          ...rule,
          title: 'Night Lock Security & Sleep Mode',
          triggerLabel: 'Timer: 11:00 PM',
          description: 'Automatically checks main door FaceID deadbolt, closes curtains and switches AC to 26°C.',
          actionSummary: 'FaceID Deadbolt Locked • Curtains Closed • AC 26°C (Sleep) • Living Light OFF',
          repeatDays: 'Daily'
        };
      case 'rule_water_guard':
        return {
          ...rule,
          title: 'AI Nighttime Water Leak Detection',
          triggerLabel: 'AI Nighttime Flow Sensor',
          description: 'Automatically monitors water supply valve flow. Emergency alert if faucet or pipe leak is detected.',
          actionSummary: 'Scan 0.00 L/h • Hub & App Speaker Alert',
          repeatDays: 'Deep Sleep Window (02:00 - 04:00)'
        };
      case 'rule_air_clean':
        return {
          ...rule,
          title: 'Auto Daikin Air Purification on High PM2.5',
          triggerLabel: 'AQI Air Quality Sensor',
          description: 'When indoor fine dust exceeds AQI 50, automatically activate Daikin Streamer ion purification.',
          actionSummary: 'Boost Fan Speed • Daikin Streamer Ion ON',
          repeatDays: 'Auto 24/7'
        };
      default:
        return rule;
    }
  };

  // Toggle Quy tắc tự động hóa
  const handleToggleRule = (ruleId: string) => {
    const nextRules = toggleAutomationRule(aptCode, ruleId);
    setAutomationRules(nextRules);
    const target = nextRules.find(r => r.id === ruleId);
    if (target) {
      const locTarget = localizeRule(target);
      showToast(target.enabled 
        ? (isEn ? `✓ Activated: "${locTarget.title}"` : `✓ Đã kích hoạt: "${target.title}"`)
        : (isEn ? `⏸️ Paused: "${locTarget.title}"` : `⏸️ Đã tạm dừng: "${target.title}"`));
    }
  };

  // Lọc log ra vào
  const filteredLogs = doorAccessLogs.filter(log => {
    if (activeLogFilter === 'ALL') return true;
    return log.method === activeLogFilter;
  });

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className="space-y-5 w-full animate-fadeIn select-none">
      {/* 1. APP HEADER: Thanh trạng thái căn hộ thông minh */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-[#161F2C] via-[#121820] to-[#0D1117] border border-[#C5A880]/70 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-bold flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#C5A880]" /> {t('Nhà Thông Minh • App Cư Dân')}
          </div>
          <h2 className="font-serif text-xl sm:text-2xl text-white font-bold mt-1 tracking-wide">
            {t('Căn Hộ')} {aptCode} • {t('Chung Cư')} {towerCode}
          </h2>
          <p className="text-xs text-gray-300 mt-1 flex flex-wrap items-center gap-2 font-mono">
            {floorNumber != null && <span>{t('Tầng')} {floorNumber}</span>}
            <span className="text-gray-500">•</span>
            <span>{aptArea} m² ({t(aptType)})</span>
            <span className="text-gray-500">•</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {t('Trực Tuyến 24/7')}
            </span>
          </p>
        </div>

        {/* 4 Chỉ số nhanh (App Status Chips) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="px-3 py-2 bg-[#0D1117] border border-[#222B35] flex items-center gap-2">
            <Thermometer className="w-4 h-4 text-[#C5A880] shrink-0" />
            <div>
              <div className="text-[9px] uppercase text-gray-400">{t('Nhiệt Độ')}</div>
              <div className="text-xs font-mono font-bold text-white">{indoorTemp}</div>
            </div>
          </div>

          <div className="px-3 py-2 bg-[#0D1117] border border-[#222B35] flex items-center gap-2">
            <Wind className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="text-[9px] uppercase text-gray-400">{t('Chất Lượng AQI')}</div>
              <div className="text-xs font-mono font-bold text-emerald-400">{t('18 (Tốt)')}</div>
            </div>
          </div>

          <div className="px-3 py-2 bg-[#0D1117] border border-[#222B35] flex items-center gap-2">
            <Lock className={`w-4 h-4 shrink-0 ${masterDoorLocked ? 'text-emerald-400' : 'text-amber-400 animate-pulse'}`} />
            <div>
              <div className="text-[9px] uppercase text-gray-400">{t('Khóa Cửa')}</div>
              <div className={`text-xs font-mono font-bold ${masterDoorLocked ? 'text-emerald-400' : 'text-amber-400'}`}>
                {masterDoorLocked ? t('An Toàn') : t('Đang Mở')}
              </div>
            </div>
          </div>

          <div className="px-3 py-2 bg-[#0D1117] border border-[#222B35] flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#C5A880] shrink-0" />
            <div>
              <div className="text-[9px] uppercase text-gray-400">{t('Điện Năng')}</div>
              <div className="text-xs font-mono font-bold text-[#C5A880]">{instantKw.toFixed(2)} kW</div>
            </div>
          </div>
        </div>
      </div>

      {/* Toast Notification (phân biệt rõ lỗi / cảnh báo / thành công) */}
      {toastState && (
        <div
          role="status"
          className={`p-3 border text-xs font-medium flex items-center gap-2 animate-fadeIn shadow-lg rounded-none ${
            toastState.type === 'error'
              ? 'bg-rose-950/60 border-rose-500 text-rose-200'
              : toastState.type === 'warning'
              ? 'bg-amber-950/60 border-amber-500 text-amber-200'
              : 'bg-[#121E2A] border-[#C5A880] text-[#C5A880]'
          }`}
        >
          {toastState.type === 'error' || toastState.type === 'warning' ? (
            <AlertTriangle className={`w-4 h-4 flex-shrink-0 ${toastState.type === 'error' ? 'text-rose-400' : 'text-amber-400'}`} />
          ) : (
            <Sparkles className="w-4 h-4 text-[#C5A880] flex-shrink-0" />
          )}
          <span>{toastState.msg}</span>
        </div>
      )}

      {/* 2. QUICK SCENES BAR: 4 Ngữ Cảnh 1-Chạm Chuẩn App (Thống nhất Button Style) */}
      <div className="p-3.5 bg-[#121820] border border-[#222B35] shadow-lg">
        <div className="text-[10px] uppercase tracking-wider text-gray-400 font-mono mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[#C5A880] font-bold">
            <Sparkles className="w-3.5 h-3.5" /> {t('Ngữ Cảnh 1-Chạm')}
          </span>
          <span>{t('Chạm để kích hoạt tức thì')}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {SCENES.map(({ id, label, desc, Icon, color }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleTriggerScene(id)}
              aria-pressed={activeScene === id}
              className={`p-3 min-h-[44px] border text-left transition-all flex items-center gap-2.5 active:scale-[0.98] rounded-none ${
                activeScene === id
                  ? 'bg-[#1C2533] border-[#C5A880] text-white ring-1 ring-[#C5A880] shadow-md'
                  : 'bg-[#0D1117] hover:bg-[#161D26] border-[#222B35] hover:border-[#C5A880]/50 text-gray-300'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${color}`} />
              <div className="truncate">
                <div className="text-xs font-bold text-white">{t(label)}</div>
                <div className="text-[10px] text-gray-400 truncate hidden sm:block">{t(desc)}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3. APP SEGMENTED TABS: 3 Luồng Điều Khiển Rõ Ràng (Thống nhất Button Style) */}
      <div className="flex items-center gap-1.5 border-b border-[#2A374A] pb-1 overflow-x-auto no-scrollbar whitespace-nowrap">
        <button
          type="button"
          onClick={() => setActiveTab('DEVICES')}
          className={`h-10 px-3 sm:px-4 text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 sm:gap-2 border-b-2 shrink-0 active:scale-95 ${
            activeTab === 'DEVICES'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#161D26]'
              : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121820]'
          }`}
        >
          <Cpu className="w-4 h-4 text-[#C5A880] shrink-0" />
          <span className="hidden sm:inline">{isEn ? 'Devices & Rooms' : 'Thiết Bị & Phòng'}</span>
          <span className="sm:hidden">{isEn ? 'Devices' : 'Thiết Bị'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DOOR_ACCESS')}
          className={`h-10 px-3 sm:px-4 text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 sm:gap-2 border-b-2 shrink-0 active:scale-95 ${
            activeTab === 'DOOR_ACCESS'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#161D26]'
              : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121820]'
          }`}
        >
          <DoorClosed className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="hidden sm:inline">{isEn ? 'Doors & Intercom' : 'Cửa & Chuông Hình'}</span>
          <span className="sm:hidden">{isEn ? 'Locks' : 'Khóa Cửa'}</span>
          {!masterDoorLocked && <span className="w-2 h-2 rounded-none bg-amber-400 animate-ping ml-1" />}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('AUTOMATION')}
          className={`h-10 px-3 sm:px-4 text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 sm:gap-2 border-b-2 shrink-0 active:scale-95 ${
            activeTab === 'AUTOMATION'
              ? 'border-[#C5A880] text-[#C5A880] bg-[#161D26]'
              : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121820]'
          }`}
        >
          <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="hidden sm:inline">{isEn ? 'Automations & Safety' : 'Tự Động Hóa & An Toàn'}</span>
          <span className="sm:hidden">{isEn ? 'Automations' : 'Tự Động'}</span>
          <span className="text-[10px] font-mono px-1.5 py-0.2 bg-emerald-950 text-emerald-300">
            {automationRules.filter(r => r.enabled).length}/{automationRules.length}
          </span>
        </button>
      </div>

      {/* ============================================================= */}
      {/* TAB 1: THIẾT BỊ THEO PHÒNG (DEVICES & ROOMS)                 */}
      {/* ============================================================= */}
      {activeTab === 'DEVICES' && (
        <div className="space-y-4">
          {/* Nút Toggle Bật/Tắt Mô Hình Không Gian Căn Hộ */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-[#121820] border border-[#222B35]">
            <div className="text-xs text-gray-300 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#C5A880] shrink-0" />
              <span>{isEn ? 'How you view your home:' : 'Cách xem căn hộ:'}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setIs3dMode(false)}
                className={`h-9 sm:h-8 px-3 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 active:scale-95 truncate ${
                  !is3dMode 
                    ? 'bg-[#C5A880] text-[#0D1117] shadow-sm font-bold' 
                    : 'bg-[#161D26] hover:bg-[#1C2533] border border-[#2D3A4B] text-gray-300 hover:text-white'
                }`}
              >
                <span>{isEn ? 'Room Switches' : 'Công tắc theo phòng'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIs3dMode(true)}
                className={`h-9 sm:h-8 px-3 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 active:scale-95 truncate ${
                  is3dMode 
                    ? 'bg-[#C5A880] text-[#0D1117] shadow-sm font-bold' 
                    : 'bg-[#161D26] hover:bg-[#1C2533] border border-[#2D3A4B] text-gray-300 hover:text-white'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" /> 
                <span className="truncate">{isEn ? '3D Home Model' : 'Mô hình căn hộ 3D'}</span>
              </button>
            </div>
          </div>

          {/* Khi Bật Chế Độ 3D */}
          {is3dMode && (
            <div className="animate-fadeIn space-y-2">
              <ApartmentModel3DViewer
                apartmentCode={aptCode}
                apartmentType={aptType}
                clearArea={aptArea}
                layoutArchetype={archetype}
                lights={lights}
                acPower={acPower}
                acTemp={acTemp}
                curtainsOpen={curtainsOpen}
                doorLocked={masterDoorLocked}
                doorAjar={doorAjar}
                waterLeakActive={waterLeakSensorActive}
                onToggleLight={handleToggleLight}
                onToggleDoor={handleToggleDoor}
                onToggleDoorAjar={() => setSmartState(saveSmartHomeState(aptCode, { doorAjar: !doorAjar }))}
                onToggleCurtains={handleToggleCurtains}
                onToggleAC={handleToggleAC}
                onChangeTemp={handleChangeTemp}
                interactive={true}
              />
            </div>
          )}

          {/* Bảng điều khiển theo phòng, tương ứng đúng căn hộ cư dân đứng tên */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ROOM_ZONES[archetype].map((zone, zi) => (
              <div key={zone.title} className="p-4 bg-[#121820] border border-[#222B35] space-y-3.5">
                <div className="flex items-center justify-between border-b border-[#1C2533] pb-2">
                  <h3 className="font-bold text-sm text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#C5A880]" /> {zi + 1}. {t(zone.title)}
                  </h3>
                </div>
                {zone.items.map((item) => {
                  if (item.kind === 'light') {
                    return (
                      <div key={item.key} className="flex items-center justify-between p-3 bg-[#0D1117] border border-[#1C2533]">
                        <div>
                          <div className="text-xs font-bold text-white">{t(item.label)}</div>
                          <div className="text-[10px] text-gray-400 font-mono">{t(item.sub)}</div>
                        </div>
                        <LuxurySwitch
                          checked={!!lights[item.key]}
                          disabled={coolingControl === `light:${item.key}`}
                          onChange={() => handleToggleLight(item.key)}
                          ariaLabel={`Bật tắt ${item.label}`}
                        />
                      </div>
                    );
                  }
                  if (item.kind === 'curtain') {
                    return (
                      <div key="curtain" className="flex items-center justify-between p-3 bg-[#0D1117] border border-[#1C2533]">
                        <div>
                          <div className="text-xs font-bold text-white">{isEn ? 'Panorama Glass Curtains' : 'Rèm Cửa Kính Panorama'}</div>
                          <div className="text-[10px] text-gray-400 font-mono">{curtainsOpen ? t('Đang Mở 100%') : t('Đang Đóng Kín')}</div>
                        </div>
                        <LuxurySwitch
                          checked={curtainsOpen}
                          disabled={coolingControl === 'curtain'}
                          onChange={handleToggleCurtains}
                          activeColor="bg-amber-500"
                          ariaLabel="Đóng mở rèm cửa"
                        />
                      </div>
                    );
                  }
                  const isBed = item.kind === 'bedAc';
                  const on = isBed ? bedroomAcPower : acPower;
                  return (
                    <div key={item.kind} className="p-3 bg-[#0D1117] border border-[#1C2533] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold text-white">{isBed ? t('Điều Hòa Phòng Ngủ Độc Lập') : t('Điều Hòa Daikin VRV-S Multi')}</div>
                          <div className="text-[10px] text-sky-400 font-mono">{t('Công nghệ lọc Ion Streamer 99%')}</div>
                        </div>
                        <LuxurySwitch checked={on} onChange={isBed ? handleToggleBedroomAC : handleToggleAC} activeColor="bg-sky-500" ariaLabel={isBed ? 'Bật tắt điều hòa phòng ngủ' : 'Bật tắt điều hòa phòng khách'} />
                      </div>
                      {on && (isBed ? (
                        <div className="pt-2 flex items-center justify-between border-t border-[#1C2533]">
                          <span className="text-xs text-gray-400">{isEn ? 'Set temperature:' : 'Nhiệt độ cài đặt:'}</span>
                          <div className="flex items-center gap-2.5">
                            <button type="button" onClick={() => handleChangeBedroomTemp(-1)} aria-label={isEn ? 'Decrease temperature' : 'Giảm nhiệt độ'} className="w-10 h-10 rounded-none bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200 font-bold text-sm transition-all flex items-center justify-center active:scale-95">-</button>
                            <span className="font-mono text-base font-bold text-sky-400 min-w-[50px] text-center">{bedroomAcTemp}°C</span>
                            <button type="button" onClick={() => handleChangeBedroomTemp(1)} aria-label={isEn ? 'Increase temperature' : 'Tăng nhiệt độ'} className="w-10 h-10 rounded-none bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200 font-bold text-sm transition-all flex items-center justify-center active:scale-95">+</button>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-2 flex items-center justify-between border-t border-[#1C2533]">
                          <span className="text-xs text-gray-400">{isEn ? 'Set temperature:' : 'Nhiệt độ cài đặt:'}</span>
                          <div className="flex items-center gap-2.5">
                            <button type="button" onClick={() => handleChangeTemp(-1)} aria-label={isEn ? 'Decrease temperature' : 'Giảm nhiệt độ'} className="w-10 h-10 rounded-none bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200 font-bold text-sm transition-all flex items-center justify-center active:scale-95">-</button>
                            <span className="font-mono text-base font-bold text-sky-400 min-w-[50px] text-center">{acTemp}°C</span>
                            <button type="button" onClick={() => handleChangeTemp(1)} aria-label={isEn ? 'Increase temperature' : 'Tăng nhiệt độ'} className="w-10 h-10 rounded-none bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200 font-bold text-sm transition-all flex items-center justify-center active:scale-95">+</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* TAB 2: CỬA & CHUÔNG HÌNH THÔNG MINH (DOOR & ACCESS)           */}
      {/* ============================================================= */}
      {activeTab === 'DOOR_ACCESS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Cột Trái (7 Cột): Chuông Hình Live & Nút Mở Khóa */}
            <div className="lg:col-span-7 space-y-4">
              {/* Màn hình Chuông Hình Video AI */}
              <div className="bg-[#0D1117] border border-[#222B35] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Video className="w-4 h-4 text-[#C5A880]" />
                    <span>{isEn ? 'Outdoor Video Intercom Camera' : 'Chuông Hình Camera Ngoài Cửa'}</span>
                    <span className="w-2 h-2 rounded-none bg-red-500 animate-ping" />
                  </div>
                  <span className="text-[10px] font-mono text-gray-400">{cameraTime}</span>
                </div>

                {/* Viewport Camera Góc Rộng Giả Lập */}
                <div className="relative aspect-video bg-gradient-to-br from-[#121A24] via-[#0E151E] to-[#0A0E14] border border-[#2A374A] flex flex-col items-center justify-center overflow-hidden">
                  <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-[#0A0E14]/70 text-[9px] font-mono text-emerald-400 border border-emerald-500/40">
                    {isEn ? `LIVE • FLOOR ${floorNumber ?? ''} TOWER ${towerCode}` : `LIVE • SẢNH TẦNG ${floorNumber ?? ''} CHUNG CƯ ${towerCode}`}
                  </div>

                  {isMotionAlertActive && (
                    <div className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-red-950/80 text-[9px] font-mono text-red-300 border border-red-500 animate-pulse">
                      {isEn ? 'MOTION DETECTED' : 'PHÁT HIỆN CHUYỂN ĐỘNG'}
                    </div>
                  )}

                  {/* Minh họa người ngoài cửa */}
                  <div className="flex flex-col items-center gap-1.5 opacity-80">
                    <div className="w-16 h-16 rounded-none border-2 border-[#C5A880]/60 flex items-center justify-center bg-[#16202C]">
                      <Video className="w-7 h-7 text-[#C5A880]" />
                    </div>
                    <span className="text-[11px] font-mono text-gray-300">
                      {isIntercomActive ? t('🎙️ Đang đàm thoại 2 chiều...', '🎙️ 2-way intercom active...') : t('Khu vực cửa chính an toàn', 'Main door area secure')}
                    </span>
                  </div>

                  {/* Nút Thao Tác Chuông Hình (Thống nhất Button Style) */}
                  <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleIntercom}
                      className={`flex-1 sm:flex-initial h-9 sm:h-8 px-3.5 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 truncate ${
                        isIntercomActive 
                          ? 'bg-red-600 hover:bg-red-700 text-white animate-pulse' 
                          : 'bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200'
                      }`}
                    >
                      {isIntercomActive ? <MicOff className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">{isIntercomActive ? (isEn ? 'Mute Mic' : 'Ngắt Mic') : (isEn ? 'Talk' : 'Đàm Thoại')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSnapshot}
                      className="flex-1 sm:flex-initial h-9 sm:h-8 px-3.5 bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-200 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-95 truncate"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                      <span className="truncate">{isEn ? 'Snapshot' : 'Chụp Ảnh'} ({snapshotCount})</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Nút Lớn Điều Khiển Chốt Khóa 1-Chạm (Thống nhất CTA Button Style) */}
              <div className="p-4 bg-[#121820] border border-[#222B35] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <DoorClosed className="w-4 h-4 text-[#C5A880]" />
                    <span>{isEn ? 'Skyline Smart FaceID Lock v4.2' : 'Khóa Thông Minh Skyline FaceID v4.2'}</span>
                  </div>
                  <div className="text-[11px] text-gray-400 font-mono">
                    {isEn ? 'Battery:' : 'Pin khóa:'} <span className="text-emerald-400 font-bold">{doorBatteryLevel}%</span> • {isEn ? 'Signal: Strong' : 'Tín hiệu: Sóng mạnh'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleDoor}
                  className={`h-10 px-4 sm:px-5 text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-md active:scale-95 border shrink-0 w-full sm:w-auto ${
                    masterDoorLocked
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400/40'
                      : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400/40 animate-pulse'
                  }`}
                >
                  {masterDoorLocked ? <Lock className="w-4 h-4" /> : <DoorOpen className="w-4 h-4" />}
                  <span>{masterDoorLocked ? (isEn ? 'Locked • Tap to Unlock' : 'Đang Khóa • Chạm Để Mở') : (isEn ? 'Unlocked • Tap to Lock' : 'Đang Mở • Chạm Để Khóa')}</span>
                </button>
              </div>
            </div>

            {/* Cột Phải (5 Cột): Mã PIN Khách Tức Thì (OTP) & Thẻ NFC */}
            <div className="lg:col-span-5 space-y-4">
              {/* Cấp mã PIN Khách 1-Chạm */}
              <div className="p-4 bg-[#121820] border border-[#222B35] space-y-3">
                <div className="flex items-center justify-between border-b border-[#1C2533] pb-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-white flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-400" /> {t('Cấp Mã Khách / Shipper (OTP)', 'Issue Guest / Delivery PIN (OTP)')}
                  </h3>
                  <span className="text-[9px] font-mono text-emerald-400">{isEn ? '1-Tap Self-Destruct' : '1-Chạm Tự Hủy'}</span>
                </div>

                {/* 3 Nút Chọn Nhanh Thời Lượng (Thống nhất Button Style) */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickCreatePin(15, isEn ? 'Courier Delivery' : 'Giao Hàng Shipper')}
                    className="p-2 sm:p-2.5 bg-[#0D1117] hover:bg-[#161D26] hover:border-[#C5A880] border border-[#222B35] text-left transition-all active:scale-[0.98]"
                  >
                    <div className="text-[11px] sm:text-xs font-bold text-white">{isEn ? '15 Mins' : '15 Phút'}</div>
                    <div className="text-[8.5px] sm:text-[9px] text-[#C5A880] truncate">Shipper</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickCreatePin(60, isEn ? 'Visiting Friends' : 'Bạn Bè Viếng Thăm')}
                    className="p-2 sm:p-2.5 bg-[#0D1117] hover:bg-[#161D26] hover:border-[#C5A880] border border-[#222B35] text-left transition-all active:scale-[0.98]"
                  >
                    <div className="text-[11px] sm:text-xs font-bold text-white">{isEn ? '1 Hour' : '1 Giờ'}</div>
                    <div className="text-[8.5px] sm:text-[9px] text-cyan-400 truncate">{isEn ? 'Friends' : 'Bạn bè'}</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickCreatePin(1440, isEn ? 'Overnight Guest' : 'Khách Ở Lại Qua Đêm')}
                    className="p-2 sm:p-2.5 bg-[#0D1117] hover:bg-[#161D26] hover:border-[#C5A880] border border-[#222B35] text-left transition-all active:scale-[0.98]"
                  >
                    <div className="text-[11px] sm:text-xs font-bold text-white">{isEn ? '24 Hours' : '24 Giờ'}</div>
                    <div className="text-[8.5px] sm:text-[9px] text-indigo-400 truncate">{isEn ? 'Overnight' : 'Qua đêm'}</div>
                  </button>
                </div>

                {/* Danh sách mã PIN đang có hiệu lực */}
                <div className="space-y-2 pt-1">
                  <div className="text-[10px] text-gray-400 font-mono">{isEn ? `Active Guest PINs (${guestPins.length}):` : `Mã PIN đang hoạt động (${guestPins.length}):`}</div>
                  {guestPins.length === 0 ? (
                    <div className="p-3 text-center bg-[#0D1117] text-[11px] text-gray-500 font-mono border border-[#1C2533]">
                      {t('Chưa có mã PIN tạm thời nào. Bấm nút trên để tạo nhanh.', 'No active temporary PINs. Tap above to create one.')}
                    </div>
                  ) : (
                    guestPins.map(pin => (
                      <div key={pin.id} className="p-2.5 bg-[#0D1117] border border-[#2A374A] flex items-center justify-between">
                        <div>
                          <div className="text-xs font-mono font-bold text-white flex items-center gap-2">
                            <span className="text-amber-300 tracking-widest">{pin.pin}</span>
                            <span className="text-[10px] font-sans text-gray-400">({pin.label})</span>
                          </div>
                          <div className="text-[9px] text-emerald-400 font-mono">
                            {isEn ? 'Expires:' : 'Hết hạn:'} {formatPinExpiry(pin.expiresAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyPin(pin.pin, pin.id)}
                            className="w-7 h-7 bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-gray-300 transition-all flex items-center justify-center active:scale-95 shadow-sm"
                            title={isEn ? 'Copy PIN to send guest' : 'Sao chép mã gửi khách'}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokePin(pin.id)}
                            className="w-7 h-7 bg-[#161D26] hover:bg-red-950 hover:border-red-500 hover:text-red-300 border border-[#2D3A4B] text-gray-400 transition-all flex items-center justify-center active:scale-95 shadow-sm"
                            title={isEn ? 'Revoke PIN immediately' : 'Hủy mã ngay'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Bàn phím khóa cửa: nhập thử mã PIN OTP của khách */}
                <form
                  className="flex items-center gap-2 pt-2 border-t border-[#1C2533]"
                  onSubmit={(e) => { e.preventDefault(); handleTestPin(); }}
                >
                  <KeyRound className="w-4 h-4 text-[#C5A880] shrink-0" />
                  <input
                    value={testPin}
                    onChange={(e) => setTestPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={isEn ? 'Enter guest PIN on door keypad' : 'Nhập mã PIN trên bàn phím khóa cửa'}
                    placeholder={isEn ? 'Door keypad: 6-digit PIN' : 'Bàn phím khóa: nhập 6 số'}
                    className="flex-1 min-w-0 h-10 px-3 rounded-none bg-[#0D1117] border border-[#2D3A4B] text-white font-mono text-sm tracking-[0.3em] focus:border-[#C5A880] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={testPin.length !== 6}
                    className="h-10 px-3 rounded-none bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0D1117] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isEn ? 'Unlock' : 'Mở khóa'}
                  </button>
                </form>
              </div>

              {/* Thẻ Cư Dân NFC Gia Đình (Thống nhất Button Style) */}
              <div className="p-4 bg-[#121820] border border-[#222B35] space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#1C2533] pb-2">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-white flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-400" /> Thẻ Cư Dân NFC Mifare EV3
                  </h3>
                  <span className="text-[10px] font-mono text-gray-400">{residentCards.length} {isEn ? 'Cards' : 'Thẻ'}</span>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {residentCards.map(card => (
                    <div key={card.cardUid} className="p-2 bg-[#0D1117] border border-[#1C2533] flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <span>{card.holderName}</span>
                          <span className="text-[9px] font-mono text-gray-400">({card.role})</span>
                        </div>
                        <div className="text-[10px] text-gray-500 font-mono">{card.cardUid}</div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {process.env.NEXT_PUBLIC_DEMO_MODE === 'true' && (
                          <button
                            type="button"
                            onClick={() => handleSimulateTapCard(card)}
                            className="h-7 px-2.5 bg-[#161D26] hover:bg-[#C5A880] hover:text-[#0D1117] border border-[#2D3A4B] text-[#C5A880] font-mono text-[11px] font-semibold transition-all flex items-center justify-center active:scale-95"
                          >
                            Quẹt Thử
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleCardLock(card.cardUid, card.holderName)}
                          className={`h-7 px-2.5 font-mono text-[11px] transition-all flex items-center justify-center active:scale-95 border ${
                            card.status === 'LOCKED' 
                              ? 'bg-red-950/80 border-red-500 text-red-200' 
                              : 'bg-[#161D26] hover:bg-red-950 hover:border-red-500 hover:text-red-300 border-[#2D3A4B] text-gray-300'
                          }`}
                        >
                          {card.status === 'LOCKED' ? 'Bị Khóa' : 'Tạm Khóa'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Lịch Sử Ra Vào (Door Access Log Feed) */}
          <div className="p-4 bg-[#121820] border border-[#222B35] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#1C2533] pb-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#C5A880] shrink-0" />
                <h3 className="font-bold text-xs uppercase tracking-wider text-white">
                  Nhật Ký Mở Cửa Căn Hộ
                </h3>
              </div>

              {/* Lọc phương thức (Thống nhất Segmented Pill Style) */}
              <div className="grid grid-cols-5 sm:flex items-center gap-1 w-full sm:w-auto">
                {(['ALL', 'REMOTE_APP', 'FACE_ID', 'NFC_CARD', 'PIN_OTP'] as const).map(flt => (
                  <button
                    key={flt}
                    type="button"
                    onClick={() => setActiveLogFilter(flt)}
                    className={`h-7 sm:h-6 px-1.5 sm:px-2.5 text-[10px] font-mono transition-all flex items-center justify-center truncate ${
                      activeLogFilter === flt 
                        ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow-sm' 
                        : 'bg-[#0D1117] hover:bg-[#1C2533] border border-[#222B35] text-gray-400 hover:text-white'
                    }`}
                  >
                    {({ ALL: isEn ? 'All' : 'Tất cả', REMOTE_APP: isEn ? 'App' : 'App Từ Xa', FACE_ID: 'FaceID', NFC_CARD: isEn ? 'NFC' : 'Thẻ NFC', PIN_OTP: isEn ? 'PIN' : 'Mã PIN' })[flt]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {filteredLogs.slice(0, 8).map(log => (
                <div key={log.id} className="p-2 bg-[#0D1117] border border-[#1C2533] flex items-center justify-between text-xs">
                  <div className="space-y-0.5 truncate pr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white truncate">{log.userName}</span>
                      <span className="text-[9px] font-mono px-1.5 py-0.2 bg-[#1C2533] text-gray-300">
                        {log.method}
                      </span>
                    </div>
                    <div className="text-[10px] text-gray-400 truncate">{log.detail}</div>
                  </div>
                  <span className="text-[10px] text-gray-500 font-mono whitespace-nowrap">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================= */}
      {/* TAB 3: TỰ ĐỘNG HÓA & AN TOÀN (AUTOMATIONS & SAFETY)          */}
      {/* ============================================================= */}
      {activeTab === 'AUTOMATION' && (
        <div className="space-y-4">
          {/* Danh Sách Kịch Bản Tự Động Hóa 24/7 (Sử dụng LuxurySwitch thống nhất) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {automationRules.map(rawRule => {
              const rule = localizeRule(rawRule);
              return (
                <div 
                  key={rule.id}
                  className={`p-3.5 border transition-all flex flex-col justify-between gap-2.5 ${
                    rule.enabled ? 'bg-[#121820] border-[#2A374A]' : 'bg-[#0E131A] border-[#1C2533] opacity-60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{rule.title}</span>
                      <LuxurySwitch
                        checked={rule.enabled}
                        onChange={() => handleToggleRule(rule.id)}
                        activeColor="bg-emerald-600"
                        ariaLabel={isEn ? `Toggle automation rule ${rule.title}` : `Bật tắt kịch bản ${rule.title}`}
                      />
                    </div>
                    <div className="text-[10px] text-[#C5A880] font-mono">{rule.triggerLabel}</div>
                    <p className="text-[11px] text-gray-400 line-clamp-2">{rule.description}</p>
                  </div>

                  <div className="pt-2 border-t border-[#1C2533] flex items-center justify-between text-[10px] font-mono text-gray-400">
                    <span className="truncate max-w-[170px]">{rule.actionSummary}</span>
                    <span className={rule.enabled ? 'text-emerald-400 font-bold' : 'text-gray-500'}>
                      {rule.enabled ? (isEn ? 'ON' : 'BẬT') : (isEn ? 'OFF' : 'TẮT')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Cảm Biến An Toàn & Ngắt Van Nước Tự Động */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-[#121820] border border-[#222B35] space-y-2">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2 text-sky-400">
                <Droplets className="w-4 h-4 text-sky-400" />
                {isEn ? 'Water Overflow Sensor & Solenoid Valve' : 'Cảm Biến Tràn Nước & Van Điện Từ'}
              </h4>
              <p className="text-xs text-gray-300 font-light leading-relaxed">
                {isEn
                  ? `Installed on kitchen and bathroom floors in unit ${aptCode}. Upon detecting water leakage, the system sounds an alarm and automatically shuts off the hallway main water supply valve within 3 seconds.`
                  : `Được lắp đặt tại sàn bếp và phòng tắm căn hộ ${aptCode}. Khi phát hiện rò rỉ nước, hệ thống tự động phát còi báo và đóng van cấp nước tổng hành lang trong 3 giây.`}
              </p>
              <div className="pt-2 flex items-center justify-between text-xs font-mono">
                <span className="text-emerald-400 font-bold">
                  {isEn ? '✓ Water Valve: Normal / Open' : '✓ Van Nước: Đang Mở Bình Thường'}
                </span>
                <span className="text-gray-500">{isEn ? '24/7 AI Sensor' : 'Cảm biến AI 24/7'}</span>
              </div>
            </div>

            <div className="p-4 bg-[#121820] border border-[#222B35] space-y-2">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2 text-amber-400">
                <Flame className="w-4 h-4 text-amber-400" />
                {isEn ? 'Smoke Detector & Fire Safety System' : 'Đầu Báo Khói & Báo Cháy PCCC'}
              </h4>
              <p className="text-xs text-gray-300 font-light leading-relaxed">
                {isEn
                  ? `Directly connected to The Tropical Fire Safety Command Center. In case of alarm, the floor ${floorNumber ?? ''} siren triggers and guides residents to emergency stairs.`
                  : `Kết nối trực tiếp với Trung tâm Điều hành An Ninh PCCC chung cư The Tropical. Khi có báo động, còi báo tầng ${floorNumber ?? ''} sẽ kích hoạt và chỉ dẫn cư dân ra thang bộ thoát hiểm.`}
              </p>
              <div className="pt-2 flex items-center justify-between text-xs font-mono">
                <span className="text-emerald-400 font-bold">
                  {isEn ? '✓ Fire Safety: 100% Management Connected' : '✓ PCCC: Kết Nối BQL Chuẩn 100%'}
                </span>
                <span className="text-gray-500">{isEn ? `Floor ${floorNumber ?? ''} Staircase` : `Thang bộ tầng ${floorNumber ?? ''}`}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
