// ============================================================================
// SMART HOME STORE & SCENE AUTOMATION - SKYLINE RESIDENCE (SRS COMPLIANT)
// Quản lý trạng thái thiết bị thực tế, Ngữ cảnh 1-chạm & Kịch bản tự động hóa
// ============================================================================

export type SceneType = 'WELCOME' | 'AWAY' | 'SLEEP' | 'CINEMA' | 'DINING' | 'NONE';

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
    kitchen: boolean;
    balcony: boolean;
  };
  acPower: boolean;
  acTemp: number;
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
    kitchen: true,
    balcony: false
  },
  acPower: true,
  acTemp: 24,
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
  const pins: any[] = Array.isArray(data?.guestPins) ? data.guestPins : [];
  const logs: any[] = Array.isArray(data?.doorAccessLogs) ? data.doorAccessLogs : [];
  const current = getSmartHomeState(aptCode);
  const next: SmartHomeState = { ...current };
  for (const d of devices) {
    if (d.device_type === 'door') next.doorLocked = d.status === 'locked';
    if (d.device_type === 'ac') {
      next.acPower = d.status === 'on';
      if (typeof d.set_value === 'number' && d.set_value > 0) next.acTemp = d.set_value;
    }
    if (d.device_type === 'curtain') next.curtainsOpen = d.status === 'open';
  }
  if (pins.length > 0) {
    next.guestPins = pins.map((p: any) => ({
      id: p.id,
      pin: p.pin_code || p.pin || '',
      label: p.label || 'Mã khách',
      createdAt: p.created_at ? new Date(p.created_at).toLocaleString('vi-VN') : '',
      expiresAt: p.expires_at ? new Date(p.expires_at).toLocaleString('vi-VN') : '',
      status: (p.status || 'ACTIVE') as GuestPin['status'],
      maxUses: p.max_uses ?? 1,
      usedCount: p.used_count ?? 0,
    }));
  }
  if (logs.length > 0) {
    next.doorAccessLogs = logs.map((l: any) => ({
      id: l.id,
      timestamp: l.timestamp ? new Date(l.timestamp).toLocaleString('vi-VN') : '',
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

export function saveSmartHomeState(aptCode: string, patch: Partial<SmartHomeState>): SmartHomeState {
  const current = getSmartHomeState(aptCode);
  const updated: SmartHomeState = {
    ...current,
    ...patch,
    apartmentCode: aptCode,
    lastUpdated: new Date().toISOString()
  };

  inMemorySmartHomeMap.set(aptCode, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_smarthome_update', { detail: updated }));
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apartmentCode: aptCode,
        devices: [
          { id: `dev-lock-${aptCode.toLowerCase()}`, name: 'Khóa Thông Minh FaceID', device_type: 'door', status: updated.doorLocked ? 'locked' : 'unlocked', set_value: 0 },
          { id: `dev-ac-${aptCode.toLowerCase()}`, name: 'Điều Hòa Daikin Inverter', device_type: 'ac', status: updated.acPower ? 'on' : 'off', set_value: updated.acTemp },
          { id: `dev-curtain-${aptCode.toLowerCase()}`, name: 'Rèm Cửa Tự Động', device_type: 'curtain', status: updated.curtainsOpen ? 'open' : 'closed', set_value: updated.curtainsOpen ? 100 : 0 },
        ],
      }),
    }).catch((err) => console.error('Lỗi lưu SmartHome lên Supabase:', err));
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
    createdAt: `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')} Hôm nay`,
    expiresAt: `${expireTime.getHours().toString().padStart(2, '0')}:${expireTime.getMinutes().toString().padStart(2, '0')} Hôm nay`,
    status: 'ACTIVE',
    maxUses: 1,
    usedCount: 0
  };

  const newLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: 'Vừa xong',
    userName: creatorName,
    role: creatorRole,
    method: 'PIN_OTP',
    status: 'SUCCESS',
    detail: `Đã khởi tạo mã PIN khách tạm thời (${newPin.pin}) cho: ${newPin.label} (Hiệu lực ${durationMinutes} phút)`
  };

  const updatedPins = [newPin, ...(current.guestPins || [])];
  const updatedLogs = [newLog, ...(current.doorAccessLogs || [])].slice(0, 20);

  const updated = saveSmartHomeState(aptCode, {
    guestPins: updatedPins,
    doorAccessLogs: updatedLogs
  });

  if (typeof window !== 'undefined') {
    fetch('/api/smarthome', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        apartmentCode: aptCode,
        guestPin: {
          ...newPin,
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
  
  const newLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: 'Vừa xong',
    userName: revokerName,
    role: revokerRole,
    method: 'PIN_OTP',
    status: 'DENIED',
    detail: `Đã thu hồi / hủy mã PIN khách tạm thời (#${targetPin?.pin || pinId})`
  };

  return saveSmartHomeState(aptCode, {
    guestPins: updatedPins,
    doorAccessLogs: [newLog, ...current.doorAccessLogs].slice(0, 20)
  });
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

  // 2. Tìm mã PIN hợp lệ
  const matchedIndex = current.guestPins.findIndex(
    p => p.pin.replace(/\s+/g, '') === cleanInput && p.status === 'ACTIVE'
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

  const successLog: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: 'Vừa xong',
    userName: matchedPin.label || 'Khách Có Mã OTP',
    role: 'Khách Mở Cửa Bằng PIN',
    method: 'PIN_OTP',
    status: 'SUCCESS',
    detail: `Nhập đúng mã PIN OTP [${matchedPin.pin}] (${matchedPin.label}) tại bàn phím số cảm ứng • Đã mở chốt cửa an toàn`
  };

  const nextState = saveSmartHomeState(aptCode, {
    doorLocked: false,
    guestPins: updatedPinList,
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
  const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')} Hôm nay`;
  const entry: SmartDoorAccessLog = {
    id: `log_${Date.now()}`,
    timestamp: timeStr,
    ...log
  };
  if (typeof window !== 'undefined') {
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
  return saveSmartHomeState(aptCode, {
    doorAccessLogs: [entry, ...current.doorAccessLogs].slice(0, 20)
  });
}

export function applyScene(aptCode: string, scene: SceneType): { state: SmartHomeState; message: string } {
  const current = getSmartHomeState(aptCode);
  let patch: Partial<SmartHomeState> = { activeScene: scene };
  let message = '';

  switch (scene) {
    case 'WELCOME':
      patch = {
        activeScene: 'WELCOME',
        lights: { livingRoom: true, bedroomMaster: true, kitchen: true, balcony: true },
        acPower: true,
        acTemp: 24,
        curtainsOpen: true,
        doorLocked: false // Mở chốt đón cư dân
      };
      message = '🏡 Đã kích hoạt [Ngữ Cảnh Về Nhà]: Bật đèn đón, mở rèm ban công, điều hòa 24°C và mở chốt cửa an toàn.';
      break;

    case 'AWAY':
      patch = {
        activeScene: 'AWAY',
        lights: { livingRoom: false, bedroomMaster: false, kitchen: false, balcony: false },
        acPower: false,
        curtainsOpen: false,
        doorLocked: true
      };
      message = '🚪 Đã kích hoạt [Ngữ Cảnh Ra Ngoài]: Tắt toàn bộ đèn, tắt điều hòa, đóng rèm và chốt khóa FaceID.';
      break;

    case 'SLEEP':
      patch = {
        activeScene: 'SLEEP',
        lights: { livingRoom: false, bedroomMaster: false, kitchen: false, balcony: false },
        acPower: true,
        acTemp: 26,
        curtainsOpen: false,
        doorLocked: true
      };
      message = '🌙 Đã kích hoạt [Ngữ Cảnh Đi Ngủ]: Tắt toàn bộ đèn, điều hòa duy trì 26°C êm dịu, đóng rèm và khóa an toàn.';
      break;

    case 'CINEMA':
      patch = {
        activeScene: 'CINEMA',
        lights: { livingRoom: false, bedroomMaster: false, kitchen: false, balcony: true },
        acPower: true,
        acTemp: 23,
        curtainsOpen: false
      };
      message = '🎬 Đã kích hoạt [Ngữ Cảnh Xem Phim]: Giảm ánh sáng 85%, đóng kín rèm và bật điều hòa mát lạnh 23°C.';
      break;

    case 'DINING':
      patch = {
        activeScene: 'DINING',
        lights: { livingRoom: true, bedroomMaster: false, kitchen: true, balcony: true },
        acPower: true,
        acTemp: 23,
        curtainsOpen: true
      };
      message = '🍽️ Đã kích hoạt [Ngữ Cảnh Ăn Tối & Tiệc]: Bật sáng khu bếp và bàn ăn, mở rèm ngắm cảnh đêm, điều hòa 23°C.';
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
    inMemoryRulesMap.set(aptCode, [...DEFAULT_RULES]);
  }
  return inMemoryRulesMap.get(aptCode)!;
}

export function toggleAutomationRule(aptCode: string, ruleId: string): AutomationRule[] {
  const rules = getAutomationRules(aptCode);
  const updated = rules.map(r => r.id === ruleId ? { ...r, enabled: !r.enabled } : r);
  inMemoryRulesMap.set(aptCode, updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_automation_rules_update', { detail: updated }));
  }
  return updated;
}

