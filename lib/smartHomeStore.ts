// ============================================================================
// SMART HOME STORE & SCENE AUTOMATION - SKYLINE RESIDENCE (SRS COMPLIANT)
// Quản lý trạng thái thiết bị thực tế, Ngữ cảnh 1-chạm & Kịch bản tự động hóa
// ============================================================================

export type SceneType =
  | 'WELCOME'
  | 'AWAY'
  | 'SLEEP'
  | 'CINEMA'
  | 'DINING'
  | 'WORK_FOCUS'
  | 'FAMILY_PARTY'
  | 'ECO_SAVING'
  | 'NONE';

export type ApartmentLayoutArchetype = 'STUDIO' | '1PN' | '2PN' | '3PN' | 'DUPLEX_PENTHOUSE';

export function resolveApartmentArchetype(
  aptTypeOrLabel?: string | null,
  area?: number,
  bedrooms?: number
): ApartmentLayoutArchetype {
  const raw = String(aptTypeOrLabel || '').toUpperCase();
  if (raw.includes('DUPLEX') || raw.includes('PENTHOUSE') || (area && area >= 150) || (bedrooms && bedrooms >= 4)) {
    return 'DUPLEX_PENTHOUSE';
  }
  if (raw.includes('3PN') || raw.includes('3 PHÒNG') || (bedrooms && bedrooms === 3) || (area && area >= 95)) {
    return '3PN';
  }
  if (raw.includes('2PN') || raw.includes('2 PHÒNG') || (bedrooms && bedrooms === 2) || (area && area >= 54)) {
    return '2PN';
  }
  if (raw.includes('STUDIO') || (area && area > 0 && area <= 36.5)) {
    return 'STUDIO';
  }
  return '1PN';
}

export interface SmartDoorAccessLog {
  id: string;
  timestamp: string;
  userName: string;
  role: string;
  method: 'FACE_ID' | 'PIN_OTP' | 'NFC_CARD' | 'REMOTE_APP' | 'PHYSICAL_KEY' | 'AUTO_LOCK';
  status: 'SUCCESS' | 'DENIED';
  detail: string;
}

export interface GuestPin {
  id: string;
  pin: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  maxUses: number;
  usedCount: number;
}

export interface SmartHomeState {
  apartmentCode: string;
  lights: {
    livingRoom: boolean;
    bedroomMaster: boolean;
    bedroom2?: boolean;
    bedroom3?: boolean;
    studyLounge?: boolean;
    kitchen: boolean;
    balcony: boolean;
  };
  acPower: boolean;
  acTemp: number;
  bedroomAcPower?: boolean;
  bedroomAcTemp?: number;
  curtainsOpen: boolean;
  doorLocked: boolean;
  // Hệ thống Cửa Thông Minh (Smart Door)
  doorAjar: boolean; // Cửa vật lý khép kín (false) hay đang mở hé (true)
  doorAutoLock: boolean; // Tự động khóa chốt sau 5s
  doorBatteryLevel: number; // Mức pin khóa (94%)
  doorNightLatch: boolean; // Chốt riêng tư cưỡng bức ban đêm
  doorAntiTamper: boolean; // Cảnh báo chống cạy phá 24/7
  guestPins: GuestPin[];
  doorAccessLogs: SmartDoorAccessLog[];
  // An ninh & Kỹ thuật
  mainPowerActive: boolean;
  waterLeakSensorActive: boolean;
  fireSensorActive: boolean;
  activeScene: SceneType;
  lastUpdated: string;
}

export interface AutomationRule {
  id: string;
  title: string;
  triggerTime: string; // e.g. "06:30"
  triggerType: 'TIME' | 'SENSOR' | 'CLIMATE';
  triggerLabel: string;
  description: string;
  actionSummary: string;
  enabled: boolean;
  repeatDays: string; // e.g. "Hàng ngày", "T2 - T6"
  icon: 'sun' | 'moon' | 'shield' | 'droplet' | 'wind';
}

const DEFAULT_STATE: SmartHomeState = {
  apartmentCode: '',
  lights: {
    livingRoom: true,
    bedroomMaster: true,
    bedroom2: false,
    bedroom3: false,
    studyLounge: false,
    kitchen: true,
    balcony: false
  },
  acPower: true,
  acTemp: 24,
  bedroomAcPower: false,
  bedroomAcTemp: 26,
  curtainsOpen: true,
  doorLocked: true,
  doorAjar: false,
  doorAutoLock: true,
  doorBatteryLevel: 94,
  doorNightLatch: false,
  doorAntiTamper: true,
  guestPins: [],
  doorAccessLogs: [],
  mainPowerActive: true,
  waterLeakSensorActive: true,
  fireSensorActive: true,
  activeScene: 'WELCOME',
  lastUpdated: new Date().toISOString()
};

const DEFAULT_RULES: AutomationRule[] = [
  {
    id: 'rule_morning',
    title: 'Bình Minh Thức Giấc & Nắng Sớm',
    triggerTime: '06:30',
    triggerType: 'TIME',
    triggerLabel: 'Hẹn giờ 06:30 sáng',
    description: 'Tự động mở rèm ban công đón ánh sáng tự nhiên, tắt điều hòa và tắt đèn phòng ngủ.',
    actionSummary: 'Mở rèm 100% • Tắt Đèn PN Master • Tắt AC',
    enabled: true,
    repeatDays: 'Hàng ngày',
    icon: 'sun'
  },
  {
    id: 'rule_sunset',
    title: 'Hoàng Hôn & Chiếu Sáng Chào Đón',
    triggerTime: '18:30',
    triggerType: 'TIME',
    triggerLabel: 'Hẹn giờ 18:30 chiều',
    description: 'Tự động bật hệ thống đèn phòng khách và đèn bếp đón các thành viên trở về nhà.',
    actionSummary: 'Bật Đèn PK 100% • Bật Đèn Bếp • Bật AC 24°C',
    enabled: true,
    repeatDays: 'Hàng ngày',
    icon: 'moon'
  },
  {
    id: 'rule_night_secure',
    title: 'An Ninh Chốt Khóa Đêm & Chế Độ Ngủ',
    triggerTime: '23:00',
    triggerType: 'TIME',
    triggerLabel: 'Hẹn giờ 23:00 đêm',
    description: 'Tự động kiểm tra chốt an toàn FaceID cửa chính, đóng kín rèm và chuyển điều hòa sang 26°C.',
    actionSummary: 'Khóa Chốt FaceID • Đóng Rèm • AC 26°C (Sleep) • Tắt Đèn PK',
    enabled: true,
    repeatDays: 'Hàng ngày',
    icon: 'shield'
  },
  {
    id: 'rule_water_guard',
    title: 'AI Canh Gác Rò Rỉ Nước Ban Đêm',
    triggerTime: '02:00 - 04:00',
    triggerType: 'SENSOR',
    triggerLabel: 'Cảm biến lưu lượng AI đêm',
    description: 'Tự động giám sát lưu lượng dòng chảy van cấp nước. Cảnh báo khẩn nếu có thất thoát vòi rửa.',
    actionSummary: 'Quét lưu lượng 0.00 L/h • Cảnh báo loa Hub & App',
    enabled: true,
    repeatDays: 'Khung giờ ngủ sâu (02:00 - 04:00)',
    icon: 'droplet'
  },
  {
    id: 'rule_air_clean',
    title: 'Tự Động Lọc Không Khí Daikin Khi Bụi Mịn Tăng',
    triggerTime: 'AQI > 50',
    triggerType: 'CLIMATE',
    triggerLabel: 'Cảm biến chất lượng không khí AQI',
    description: 'Khi phát hiện mật độ bụi mịn trong nhà vượt mức 50, tự động kích hoạt chế độ lọc ion Streamer.',
    actionSummary: 'Tăng tốc độ quạt gió • Bật phát ion Streamer Daikin',
    enabled: true,
    repeatDays: 'Tự động kích hoạt 24/7',
    icon: 'wind'
  }
];


const inMemorySmartHomeMap = new Map<string, SmartHomeState>();
const inMemoryRulesMap = new Map<string, AutomationRule[]>();

export function getSmartHomeState(aptCode: string = ''): SmartHomeState {
  if (!inMemorySmartHomeMap.has(aptCode)) {
    inMemorySmartHomeMap.set(aptCode, { ...DEFAULT_STATE, apartmentCode: aptCode });
  }
  return inMemorySmartHomeMap.get(aptCode)!;
}

export async function syncSmartHomeFromDb(aptCode: string = ''): Promise<SmartHomeState> {
  if (typeof window === 'undefined' || !aptCode) return getSmartHomeState(aptCode);
  const res = await fetch(`/api/smarthome?aptCode=${encodeURIComponent(aptCode)}`, { credentials: 'include' });
  if (!res.ok) {
    throw new Error(`Không thể tải trạng thái SmartHome (${res.status})`);
  }
  const data = await res.json();
  const devices: any[] = Array.isArray(data?.devices) ? data.devices : [];
  const rulesRows: any[] = Array.isArray(data?.rules) ? data.rules : [];
  const pins: any[] = Array.isArray(data?.guestPins) ? data.guestPins : [];
  const logs: any[] = Array.isArray(data?.doorAccessLogs) ? data.doorAccessLogs : [];
  const current = getSmartHomeState(aptCode);
  const next: SmartHomeState = {
    ...current,
    lights: { ...current.lights },
  };

  for (const d of devices) {
    const id = String(d.id || '').toLowerCase();
    const name = String(d.name || '').toLowerCase();
    const isOn = d.status === 'on' || d.status === 'true' || d.status === '1';

    if (id.startsWith('dev-scene-')) {
      if (d.status) next.activeScene = d.status as SceneType;
    } else if (d.device_type === 'door') {
      next.doorLocked = d.status === 'locked';
    } else if (d.device_type === 'ac') {
      if (id.includes('bed-ac') || name.includes('phòng ngủ')) {
        next.bedroomAcPower = isOn;
        if (typeof d.set_value === 'number' && d.set_value > 0) next.bedroomAcTemp = d.set_value;
      } else {
        next.acPower = isOn;
        if (typeof d.set_value === 'number' && d.set_value > 0) next.acTemp = d.set_value;
      }
    } else if (d.device_type === 'curtain') {
      next.curtainsOpen = d.status === 'open';
    } else if (d.device_type === 'light') {
      if (id.includes('living') || id.endsWith('light-01') || name.includes('phòng khách')) {
        next.lights.livingRoom = isOn;
      } else if (id.includes('bed2') || name.includes('phòng ngủ 2')) {
        next.lights.bedroom2 = isOn;
      } else if (id.includes('bed3') || name.includes('phòng ngủ 3')) {
        next.lights.bedroom3 = isOn;
      } else if (id.includes('study') || id.includes('lounge')) {
        next.lights.studyLounge = isOn;
      } else if (id.includes('bed') || id.endsWith('light-02') || name.includes('master')) {
        next.lights.bedroomMaster = isOn;
      } else if (id.includes('kitchen') || id.endsWith('light-03') || name.includes('bếp')) {
        next.lights.kitchen = isOn;
      } else if (id.includes('balcony') || name.includes('ban công')) {
        next.lights.balcony = isOn;
      }
    }
  }

  if (rulesRows.length > 0) {
    const baseRules = getAutomationRules(aptCode);
    const byId = new Map<string, any>(rulesRows.map((r: any) => [String(r.id), r]));
    const mergedRules = baseRules.map((base) => {
      const dbRule = byId.get(base.id) || byId.get(`${base.id}_${aptCode.toLowerCase()}`);
      if (!dbRule) return base;
      return {
        ...base,
        enabled: Boolean(dbRule.enabled ?? base.enabled),
      };
    });
    inMemoryRulesMap.set(aptCode, mergedRules);
    window.dispatchEvent(new CustomEvent('skyline_automation_rules_update', { detail: mergedRules }));
  }

  const nowMs = Date.now();
  next.guestPins = pins
    .map((p: any) => {
      const expIso = p.expires_at ? new Date(p.expires_at).toISOString() : new Date(nowMs + 3600_000).toISOString();
      const isTimeExpired = Date.parse(expIso) <= nowMs;
      const rawStatus = String(p.status || 'ACTIVE') as GuestPin['status'];
      const rawDigits = String(p.pin_code || p.pin || '').replace(/\s+/g, '');
      const formattedPin = rawDigits.length === 6 ? `${rawDigits.slice(0, 3)} ${rawDigits.slice(3)}` : rawDigits;
      return {
        id: p.id,
        pin: formattedPin,
        label: p.label || 'Mã khách',
        createdAt: p.created_at ? new Date(p.created_at).toISOString() : new Date().toISOString(),
        expiresAt: expIso,
        status: isTimeExpired && rawStatus === 'ACTIVE' ? 'EXPIRED' : rawStatus,
        maxUses: p.max_uses ?? 1,
        usedCount: p.used_count ?? 0,
      };
    })
    .filter((p) => p.status === 'ACTIVE');

  if (logs.length > 0) {
    next.doorAccessLogs = logs.map((l: any) => ({
      id: l.id,
      timestamp: l.timestamp ? new Date(l.timestamp).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '',
      userName: l.user_name || 'Cư dân',
      role: l.role || 'Cư dân',
      method: (l.method || 'REMOTE_APP') as SmartDoorAccessLog['method'],
      status: (l.status === 'DENIED' ? 'DENIED' : 'SUCCESS') as 'SUCCESS' | 'DENIED',
      detail: l.detail || '',
    }));
  }
  inMemorySmartHomeMap.set(aptCode, next);
  window.dispatchEvent(new CustomEvent('skyline_smarthome_update', { detail: next }));
  return next;
}

export function saveSmartHomeState(
  aptCode: string,
  patch: Partial<SmartHomeState>,
  persistDevices = true,
  onSyncError?: (revertedState: SmartHomeState, errorMessage: string) => void
): SmartHomeState {
  const current = getSmartHomeState(aptCode);
  const previousSnapshot: SmartHomeState = {
    ...current,
    lights: { ...current.lights },
  };
  const clampedAcTemp = patch.acTemp !== undefined
    ? Math.min(30, Math.max(16, Math.round(patch.acTemp)))
    : current.acTemp;
  const clampedBedAcTemp = patch.bedroomAcTemp !== undefined
    ? Math.min(30, Math.max(16, Math.round(patch.bedroomAcTemp)))
    : current.bedroomAcTemp;

  const updated: SmartHomeState = {
    ...current,
    ...patch,
    acTemp: clampedAcTemp,
    bedroomAcTemp: clampedBedAcTemp,
    lights: {
      ...current.lights,
      ...(patch.lights || {}),
    },
    apartmentCode: aptCode,
    lastUpdated: new Date().toISOString()
  };

  inMemorySmartHomeMap.set(aptCode, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_smarthome_update', { detail: updated }));
    if (persistDevices && aptCode) {
      const slug = aptCode.toLowerCase();
      fetch('/api/smarthome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          apartmentCode: aptCode,
          devices: [
            { id: `dev-lock-${slug}`, name: 'Khóa Thông Minh FaceID Cửa Chính', device_type: 'door', status: updated.doorLocked ? 'locked' : 'unlocked', set_value: 0 },
            { id: `dev-ac-${slug}`, name: 'Điều Hòa Daikin Trung Tâm', device_type: 'ac', status: updated.acPower ? 'on' : 'off', set_value: updated.acTemp },
            { id: `dev-bed-ac-${slug}`, name: 'Điều Hòa Phòng Ngủ Master', device_type: 'ac', status: updated.bedroomAcPower ? 'on' : 'off', set_value: updated.bedroomAcTemp ?? 26 },
            { id: `dev-curtain-${slug}`, name: 'Rèm Cửa Tự Động Ban Công', device_type: 'curtain', status: updated.curtainsOpen ? 'open' : 'closed', set_value: updated.curtainsOpen ? 100 : 0 },
            { id: `dev-light-living-${slug}`, name: 'Đèn Phòng Khách', device_type: 'light', status: updated.lights.livingRoom ? 'on' : 'off', set_value: updated.lights.livingRoom ? 100 : 0 },
            { id: `dev-light-bed1-${slug}`, name: 'Đèn Phòng Ngủ Master', device_type: 'light', status: updated.lights.bedroomMaster ? 'on' : 'off', set_value: updated.lights.bedroomMaster ? 80 : 0 },
            { id: `dev-light-bed2-${slug}`, name: 'Đèn Phòng Ngủ 2', device_type: 'light', status: updated.lights.bedroom2 ? 'on' : 'off', set_value: updated.lights.bedroom2 ? 80 : 0 },
            { id: `dev-light-bed3-${slug}`, name: 'Đèn Phòng Ngủ 3', device_type: 'light', status: updated.lights.bedroom3 ? 'on' : 'off', set_value: updated.lights.bedroom3 ? 80 : 0 },
            { id: `dev-light-study-${slug}`, name: 'Đèn Phòng Đa Năng / Sky Lounge', device_type: 'light', status: updated.lights.studyLounge ? 'on' : 'off', set_value: updated.lights.studyLounge ? 90 : 0 },
            { id: `dev-light-kitchen-${slug}`, name: 'Đèn Gian Bếp', device_type: 'light', status: updated.lights.kitchen ? 'on' : 'off', set_value: updated.lights.kitchen ? 100 : 0 },
            { id: `dev-light-balcony-${slug}`, name: 'Đèn Ban Công', device_type: 'light', status: updated.lights.balcony ? 'on' : 'off', set_value: updated.lights.balcony ? 100 : 0 },
            { id: `dev-scene-${slug}`, name: 'Ngữ Cảnh Hoạt Động', device_type: 'sensor', status: updated.activeScene, set_value: 0 },
          ],
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            const msg = errJson?.message || `Không thể đồng bộ lệnh công tắc lên hệ thống (HTTP ${res.status}).`;
            inMemorySmartHomeMap.set(aptCode, previousSnapshot);
            window.dispatchEvent(new CustomEvent('skyline_smarthome_update', { detail: previousSnapshot }));
            onSyncError?.(previousSnapshot, msg);
          }
        })
        .catch(() => {
          const msg = 'Mất kết nối máy chủ điều khiển nhà thông minh. Đã khôi phục trạng thái công tắc trước đó.';
          inMemorySmartHomeMap.set(aptCode, previousSnapshot);
          window.dispatchEvent(new CustomEvent('skyline_smarthome_update', { detail: previousSnapshot }));
          onSyncError?.(previousSnapshot, msg);
        });
    }
  }

  return updated;
}


export function createGuestPin(
  aptCode: string, 
  label: string, 
  durationMinutes: number = 60,
  creatorName: string = 'Chủ Hộ (Master)',
  creatorRole: string = 'Quản trị viên'
): { state: SmartHomeState; newPin: GuestPin } {
  const current = getSmartHomeState(aptCode);
  const randomPin = `${Math.floor(100 + Math.random() * 900)} ${Math.floor(100 + Math.random() * 900)}`;
  const now = new Date();
  const expireTime = new Date(now.getTime() + durationMinutes * 60 * 1000);
  
  const newPin: GuestPin = {
    id: `pin_${Date.now()}`,
    pin: randomPin,
    label: label || 'Mã Khách Tạm Thời',
    createdAt: now.toISOString(),
    expiresAt: expireTime.toISOString(),
    status: 'ACTIVE',
    maxUses: durationMinutes >= 720 ? 5 : 1,
    usedCount: 0
  };

  const newLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: now.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
    userName: creatorName,
    role: creatorRole,
    method: 'PIN_OTP',
    status: 'SUCCESS',
    detail: `Đã khởi tạo mã PIN khách tạm thời (${newPin.pin}) cho: ${newPin.label} (Hiệu lực ${durationMinutes} phút)`
  };

  const updatedPins = [newPin, ...(current.guestPins || [])];
  const updatedLogs = [newLog, ...(current.doorAccessLogs || [])].slice(0, 20);

  const updated = saveSmartHomeState(
    aptCode,
    {
      guestPins: updatedPins,
      doorAccessLogs: updatedLogs
    },
    false
  );

  if (typeof window !== 'undefined') {
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        apartmentCode: aptCode,
        guestPin: {
          ...newPin,
          createdBy: creatorName,
          expiresAt: expireTime.toISOString(),
        },
        doorLog: {
          ...newLog,
          timestamp: now.toISOString(),
        },
      }),
    }).catch(() => {});
  }

  return { state: updated, newPin };
}

export function revokeGuestPin(
  aptCode: string, 
  pinId: string,
  revokerName: string = 'Chủ Hộ (Master)',
  revokerRole: string = 'Quản trị viên'
): SmartHomeState {
  const current = getSmartHomeState(aptCode);
  const targetPin = current.guestPins.find(p => p.id === pinId);
  const updatedPins = current.guestPins.filter(p => p.id !== pinId);
  const now = new Date();

  const newLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: now.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
    userName: revokerName,
    role: revokerRole,
    method: 'PIN_OTP',
    status: 'DENIED',
    detail: `Đã thu hồi / hủy mã PIN khách tạm thời (#${targetPin?.pin || pinId})`
  };

  if (typeof window !== 'undefined' && aptCode) {
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        apartmentCode: aptCode,
        revokePinId: pinId,
        doorLog: {
          ...newLog,
          timestamp: now.toISOString(),
        },
      }),
    }).catch(() => {});
  }

  return saveSmartHomeState(
    aptCode,
    {
      guestPins: updatedPins,
      doorAccessLogs: [newLog, ...current.doorAccessLogs].slice(0, 20)
    },
    false
  );
}

export function verifyAndUseGuestPin(
  aptCode: string,
  inputPin: string
): { success: boolean; message: string; pin?: GuestPin; state?: SmartHomeState } {
  const current = getSmartHomeState(aptCode);
  const cleanInput = inputPin.replace(/\s+/g, '');

  // 1. Kiểm tra chốt ban đêm
  if (current.doorNightLatch) {
    const deniedLog: SmartDoorAccessLog = {
      id: `log_${Date.now()}`,
      timestamp: 'Vừa xong',
      userName: 'Khách / Shipper',
      role: 'Khách Tạm Thời',
      method: 'PIN_OTP',
      status: 'DENIED',
      detail: `Từ chối mở cửa bằng PIN [${inputPin}]: Chốt riêng tư ban đêm (Night Latch) đang gài cưỡng bức từ bên trong`
    };
    const nextState = saveSmartHomeState(aptCode, {
      doorAccessLogs: [deniedLog, ...current.doorAccessLogs].slice(0, 20)
    });
    return {
      success: false,
      message: 'Chốt riêng tư ban đêm đang bật! Cửa không thể mở từ bên ngoài.',
      state: nextState
    };
  }

  // 2. Tìm mã PIN hợp lệ (kiểm tra cả thời hạn hiệu lực thực tế)
  const nowMs = Date.now();
  const matchedIndex = current.guestPins.findIndex(
    p =>
      p.pin.replace(/\s+/g, '') === cleanInput &&
      p.status === 'ACTIVE' &&
      (Number.isNaN(Date.parse(p.expiresAt)) || Date.parse(p.expiresAt) > nowMs)
  );

  if (matchedIndex === -1) {
    const deniedLog: SmartDoorAccessLog = {
      id: `log_${Date.now()}`,
      timestamp: 'Vừa xong',
      userName: 'Bàn Phím Số Khóa Cửa',
      role: 'Khách Thử Mã',
      method: 'PIN_OTP',
      status: 'DENIED',
      detail: `Mã PIN không đúng hoặc đã hết hạn [${inputPin}] • Chốt cửa vẫn khóa`
    };
    const nextState = saveSmartHomeState(aptCode, {
      doorAccessLogs: [deniedLog, ...current.doorAccessLogs].slice(0, 20)
    });
    return {
      success: false,
      message: 'Mã PIN không chính xác hoặc đã hết hiệu lực!',
      state: nextState
    };
  }

  const matchedPin = current.guestPins[matchedIndex];
  const nextUsedCount = (matchedPin.usedCount || 0) + 1;
  const isNowExpired = nextUsedCount >= (matchedPin.maxUses || 1);

  const updatedPinList = [...current.guestPins];
  updatedPinList[matchedIndex] = {
    ...matchedPin,
    usedCount: nextUsedCount,
    status: isNowExpired ? 'EXPIRED' : 'ACTIVE'
  };

  const now = new Date();
  const successLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: now.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }),
    userName: matchedPin.label || 'Khách Có Mã OTP',
    role: 'Khách Mở Cửa Bằng PIN',
    method: 'PIN_OTP',
    status: 'SUCCESS',
    detail: `Nhập đúng mã PIN OTP [${matchedPin.pin}] (${matchedPin.label}) tại bàn phím số cảm ứng • Đã mở chốt cửa an toàn`
  };

  const activeRemainingPins = updatedPinList.filter((p) => p.status === 'ACTIVE');

  if (typeof window !== 'undefined' && aptCode) {
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        apartmentCode: aptCode,
        guestPin: {
          ...updatedPinList[matchedIndex],
          expiresAt: matchedPin.expiresAt,
        },
        doorLog: {
          ...successLog,
          timestamp: now.toISOString(),
        },
      }),
    }).catch(() => {});
  }

  const nextState = saveSmartHomeState(aptCode, {
    doorLocked: false,
    guestPins: activeRemainingPins,
    doorAccessLogs: [successLog, ...current.doorAccessLogs].slice(0, 20)
  });

  return {
    success: true,
    message: `Mã PIN hợp lệ: ${matchedPin.label}! Cửa đã mở chốt.`,
    pin: updatedPinList[matchedIndex],
    state: nextState
  };
}

export function addDoorAccessLog(aptCode: string, log: Omit<SmartDoorAccessLog, 'id' | 'timestamp'>): SmartHomeState {
  const current = getSmartHomeState(aptCode);
  const now = new Date();
  const timeStr = now.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  const entry: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: timeStr,
    ...log
  };
  if (typeof window !== 'undefined' && aptCode) {
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        apartmentCode: aptCode,
        doorLog: {
          ...entry,
          timestamp: now.toISOString(),
        },
      }),
    }).catch(() => {});
  }
  return saveSmartHomeState(
    aptCode,
    {
      doorAccessLogs: [entry, ...current.doorAccessLogs].slice(0, 20)
    },
    false
  );
}

export function applyScene(aptCode: string, scene: SceneType): { state: SmartHomeState; message: string } {
  let patch: Partial<SmartHomeState> = { activeScene: scene };
  let message = '';

  switch (scene) {
    case 'WELCOME':
      patch = {
        activeScene: 'WELCOME',
        lights: { livingRoom: true, bedroomMaster: true, bedroom2: true, bedroom3: false, studyLounge: true, kitchen: true, balcony: true },
        acPower: true,
        acTemp: 24,
        bedroomAcPower: false,
        curtainsOpen: true,
        doorLocked: false
      };
      message = 'Đã kích hoạt [Về Nhà]: Bật đèn đón khách, mở rèm ban công, điều hòa 24°C và mở chốt cửa.';
      break;

    case 'AWAY':
      patch = {
        activeScene: 'AWAY',
        lights: { livingRoom: false, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: false, balcony: false },
        acPower: false,
        bedroomAcPower: false,
        curtainsOpen: false,
        doorLocked: true
      };
      message = 'Đã kích hoạt [Đi Vắng]: Tắt toàn bộ đèn & điều hòa các phòng, đóng kín rèm và khóa chốt 2 lớp.';
      break;

    case 'SLEEP':
      patch = {
        activeScene: 'SLEEP',
        lights: { livingRoom: false, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: false, balcony: false },
        acPower: false,
        bedroomAcPower: true,
        bedroomAcTemp: 26,
        acTemp: 26,
        curtainsOpen: false,
        doorLocked: true
      };
      message = 'Đã kích hoạt [Đi Ngủ]: Tắt toàn bộ đèn sinh hoạt, bật điều hòa phòng ngủ 26°C êm dịu, đóng rèm và khóa an toàn.';
      break;

    case 'CINEMA':
      patch = {
        activeScene: 'CINEMA',
        lights: { livingRoom: false, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: false, balcony: true },
        acPower: true,
        acTemp: 23,
        curtainsOpen: false
      };
      message = 'Đã kích hoạt [Xem Phim]: Giảm ánh sáng phòng khách, giữ đèn hắt ban công, đóng kín rèm và điều hòa 23°C.';
      break;

    case 'DINING':
      patch = {
        activeScene: 'DINING',
        lights: { livingRoom: true, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: true, balcony: true },
        acPower: true,
        acTemp: 23,
        curtainsOpen: true
      };
      message = 'Đã kích hoạt [Ăn Tối]: Bật sáng đảo bếp & bàn ăn, mở rèm ngắm cảnh đêm, điều hòa 23°C.';
      break;

    case 'WORK_FOCUS':
      patch = {
        activeScene: 'WORK_FOCUS',
        lights: { livingRoom: true, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: true, kitchen: false, balcony: false },
        acPower: true,
        acTemp: 24,
        bedroomAcPower: false,
        curtainsOpen: true,
        doorLocked: true
      };
      message = 'Đã kích hoạt [Làm Việc Tập Trung]: Sáng rõ góc làm việc / đọc sách, mở rèm đón sáng tự nhiên, điều hòa 24°C.';
      break;

    case 'FAMILY_PARTY':
      patch = {
        activeScene: 'FAMILY_PARTY',
        lights: { livingRoom: true, bedroomMaster: true, bedroom2: true, bedroom3: true, studyLounge: true, kitchen: true, balcony: true },
        acPower: true,
        acTemp: 22,
        bedroomAcPower: true,
        bedroomAcTemp: 24,
        curtainsOpen: true
      };
      message = 'Đã kích hoạt [Tiệc Sum Họp]: Bật toàn bộ đèn các không gian & ban công, mở rèm panorama, làm mát nhanh 22°C.';
      break;

    case 'ECO_SAVING':
      patch = {
        activeScene: 'ECO_SAVING',
        lights: { livingRoom: true, bedroomMaster: false, bedroom2: false, bedroom3: false, studyLounge: false, kitchen: false, balcony: false },
        acPower: true,
        acTemp: 27,
        bedroomAcPower: false,
        curtainsOpen: false,
        doorLocked: true
      };
      message = 'Đã kích hoạt [Tiết Kiệm Điện Eco]: Chỉ giữ đèn sinh hoạt chính, điều hòa Inverter 27°C và đóng rèm cản nhiệt.';
      break;

    default:
      patch = { activeScene: 'NONE' };
      message = 'Đã khôi phục chế độ tùy chỉnh thủ công.';
  }

  const updated = saveSmartHomeState(aptCode, patch);
  return { state: updated, message };
}

export function getAutomationRules(aptCode: string = ''): AutomationRule[] {
  if (!inMemoryRulesMap.has(aptCode)) {
    inMemoryRulesMap.set(aptCode, DEFAULT_RULES.map((r) => ({ ...r })));
  }
  return inMemoryRulesMap.get(aptCode)!;
}

export function toggleAutomationRule(aptCode: string, ruleId: string): AutomationRule[] {
  const rules = getAutomationRules(aptCode);
  const updated = rules.map(r => r.id === ruleId ? { ...r, enabled: !r.enabled } : r);
  inMemoryRulesMap.set(aptCode, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_automation_rules_update', { detail: updated }));
    const changed = updated.find((r) => r.id === ruleId);
    if (changed && aptCode) {
      const dbId = aptCode.toUpperCase() === 'CH-06' && ['rule_morning', 'rule_sunset', 'rule_night_secure'].includes(changed.id)
        ? changed.id
        : `${changed.id}_${aptCode.toLowerCase()}`;
      fetch('/api/smarthome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          apartmentCode: aptCode,
          rules: [{ ...changed, id: dbId }],
        }),
      }).catch(() => {});
    }
  }
  return updated;
}

