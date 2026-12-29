/**
 * Skyline Smart Residence & The Tropical - Apartment Management Store
 * Client/Server Store backed by Supabase (/api/apartments).
 * Zero LocalStorage. Zero External Mock APIs. Zero Dummy Generator Loops.
 */

import { ApartmentRecord, TowerId } from './db/schema';
import { getApartmentImagesByType } from './dataStore';
import { getVietnamNow } from './realtimeClock';

const apartmentsByCode = new Map<string, ApartmentRecord>();
import {
  ApartmentMember,
  registerNewOwnerUser,
  getApartmentMembers,
  addApartmentMember,
  removeApartmentMember,
  updateApartmentMember,
  clearApartmentMembers
} from './userStore';
import {
  getEkycRequests,
  approveEkycRequest,
  rejectEkycRequest
} from './ekycStore';
import { updateEnrolledFaceStatus } from './faceEnrollStore';

export type { TowerId };
export type ApartmentType = 'STUDIO' | '1PN' | '2PN' | '3PN' | 'DUPLEX_PENTHOUSE';
export type ApartmentStatus = 'OCCUPIED' | 'VACANT' | 'MAINTENANCE' | 'HANDOVER_PENDING';

export interface ApartmentVehicle {
  id: string;
  type: 'CAR' | 'MOTORBIKE' | 'BICYCLE';
  plate: string;
  brand?: string;
  cardNo: string;
  slot?: string;
}

export interface ApartmentBilling {
  monthlyFee: number;
  parkingFee: number;
  serviceFee: number;
  totalAmount: number;
  status: 'PAID' | 'UNPAID';
  period: string;
  dueDate: string;
  lastPaidDate?: string;
}

export interface ApartmentMaintenanceRecord {
  id: string;
  date: string;
  title: string;
  technician: string;
  status: 'COMPLETED' | 'IN_PROGRESS';
  cost: number;
  note?: string;
}

export interface ApartmentHandoverProtocol {
  protocolCode: string;
  handoverDate: string;
  handoverOfficer: string;
  keysCount: number;
  cardsCount: number;
  initialElectricMeter: number;
  initialWaterMeter: number;
  notes?: string;
  pdfUrl?: string;
}

export interface ApartmentResidentOwner {
  name: string;
  phone: string;
  email?: string;
  cccd?: string;
  avatar?: string;
  avatarUrl?: string;
  eKycApproved?: boolean;
  handoverDate?: string;
  occupiedSince?: string;
  idCard?: string;
  role?: 'Owner' | string;
  dob?: string;
  pob?: string;
  handoverProtocol?: ApartmentHandoverProtocol;
}

export interface ApartmentUnit {
  id?: string;
  code: string;
  fullCode?: string;
  usableArea?: number;
  balconyDirection?: string;
  doorDirection?: string;
  priceVnd?: number;
  handoverStatus?: string;
  tower: TowerId;
  towerName: string;
  floor: number;
  type: ApartmentType;
  typeLabel: string;
  area: number;        // Diện tích thông thủy (m2)
  wallArea: number;    // Diện tích tim tường (m2)
  bedrooms: number;
  bathrooms: number;
  direction: string;   // Hướng ban công
  mainDoorDirection?: string;
  priceBillion: number;
  status: ApartmentStatus;
  statusLabel: string;
  owner?: ApartmentResidentOwner;
  handoverProtocol?: ApartmentHandoverProtocol;
  membersCount: number;
  members?: ApartmentMember[];
  vehicles?: ApartmentVehicle[];
  billing?: ApartmentBilling;
  maintenanceHistory?: ApartmentMaintenanceRecord[];
  description?: string;
  imageUrl?: string;
  floorPlanUrl?: string;
  handoverDate?: string;
  wing?: 'NORTH' | 'SOUTH' | 'WEST' | 'CENTRAL' | 'EAST';
  wingLabel?: string;
  isApiSynced?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SkylineApartmentRaw {
  id: number;
  title: string;
  slug: string;
  code: string;
  area: string;
  bed: string;
  wc: string;
  floor: string;
  ownerid?: string;
  block?: {
    ID: number;
    post_title: string;
  };
  created_at?: string;
  updated_at?: string;
}

export async function fetchSkylineApartmentRaws(): Promise<SkylineApartmentRaw[]> {
  if (typeof window === 'undefined') return [];
  try {
    const res = await fetch('/api/apartments', { credentials: 'include' });
    if (!res.ok) return [];
    const data = await res.json();
    const rows: ApartmentRecord[] = Array.isArray(data?.apartments) ? data.apartments : [];
    return rows.map((r, idx) => ({
      id: idx + 1,
      title: `Tropical ${r.tower_code} ${r.apt_code}`,
      slug: `${r.tower_code.toLowerCase()}-${r.apt_code.toLowerCase()}`,
      code: r.apt_code,
      area: String(r.clear_area),
      bed: String(r.bedrooms),
      wc: String(r.bathrooms),
      floor: String(r.floor_number),
      ownerid: r.owner_id || '',
      block: { ID: r.block_id, post_title: `Tropical ${r.tower_code}` },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export const SKYLINE_FLOOR_ARCH_UNITS = [
  { num: '01', code: 'CH-01', wing: 'NORTH' as const, wingLabel: 'Cánh Bắc', type: '2PN' as ApartmentType, typeLabel: '2PN Góc (Căn Phụ)', beds: 2, baths: 2, area: 68.4, dir: 'Đông Bắc', defaultPrice: 3.15 },
  { num: '02', code: 'CH-02', wing: 'NORTH' as const, wingLabel: 'Cánh Bắc', type: '1PN' as ApartmentType, typeLabel: '1PN Tiêu Chuẩn', beds: 1, baths: 1, area: 38.2, dir: 'Đông Bắc', defaultPrice: 2.8 },
  { num: '03', code: 'CH-03', wing: 'NORTH' as const, wingLabel: 'Cánh Bắc', type: '1PN' as ApartmentType, typeLabel: '1PN+ Đa Năng', beds: 1, baths: 1, area: 46.5, dir: 'Đông Bắc', defaultPrice: 2.7 },
  { num: '04', code: 'CH-04', wing: 'NORTH' as const, wingLabel: 'Cánh Bắc', type: '2PN' as ApartmentType, typeLabel: '2PN Ban Công Kính', beds: 2, baths: 2, area: 59.1, dir: 'Đông Bắc', defaultPrice: 3.3 },
  { num: '05', code: 'CH-05', wing: 'NORTH' as const, wingLabel: 'Cánh Bắc', type: '2PN' as ApartmentType, typeLabel: '2PN Góc Đẹp', beds: 2, baths: 2, area: 69.2, dir: 'Đông Bắc', defaultPrice: 3.18 },
  { num: '06', code: 'CH-06', wing: 'SOUTH' as const, wingLabel: 'Cánh Nam', type: '1PN' as ApartmentType, typeLabel: '1PN View Hồ Bơi (Căn Chủ Hộ)', beds: 1, baths: 1, area: 42.0, dir: 'Đông Nam', defaultPrice: 2.65 },
  { num: '07', code: 'CH-07', wing: 'SOUTH' as const, wingLabel: 'Cánh Nam', type: '2PN' as ApartmentType, typeLabel: '2PN Gia Đình', beds: 2, baths: 2, area: 59.0, dir: 'Đông Nam', defaultPrice: 3.2 },
  { num: '08', code: 'CH-08', wing: 'SOUTH' as const, wingLabel: 'Cánh Nam', type: '1PN' as ApartmentType, typeLabel: '1PN+ Đa Năng', beds: 1, baths: 1, area: 46.5, dir: 'Đông Nam', defaultPrice: 3.25 },
  { num: '09', code: 'CH-09', wing: 'SOUTH' as const, wingLabel: 'Cánh Nam', type: '2PN' as ApartmentType, typeLabel: '2PN Góc Thoáng', beds: 2, baths: 2, area: 69.5, dir: 'Đông Nam', defaultPrice: 3.4 },
  { num: '10', code: 'CH-10', wing: 'SOUTH' as const, wingLabel: 'Cánh Nam', type: 'STUDIO' as ApartmentType, typeLabel: 'Studio Tiện Nghi', beds: 1, baths: 1, area: 35.0, dir: 'Đông Nam', defaultPrice: 3.05 },
  { num: '11', code: 'CH-11', wing: 'WEST' as const, wingLabel: 'Cánh Tây', type: '2PN' as ApartmentType, typeLabel: '2PN Tây Bắc', beds: 2, baths: 2, area: 62.0, dir: 'Tây Bắc', defaultPrice: 3.35 },
  { num: '12', code: 'CH-12', wing: 'WEST' as const, wingLabel: 'Cánh Tây', type: '1PN' as ApartmentType, typeLabel: '1PN Tiện Ích', beds: 1, baths: 1, area: 44.5, dir: 'Tây Bắc', defaultPrice: 3.1 },
];

function blockIdFromCode(blockCode?: string): number | undefined {
  if (!blockCode) return undefined;
  const clean = blockCode.toUpperCase().trim();
  if (clean.includes('08')) return 883;
  if (clean.includes('09')) return 886;
  if (clean.includes('10')) return 889;
  if (clean.includes('07')) return 880;
  return undefined;
}

function blockCodeFromId(blockId: number): string {
  switch (blockId) {
    case 883: return 'BS-08';
    case 886: return 'BS-09';
    case 889: return 'BS-10';
    default: return 'BS-07';
  }
}

/**
 * Ánh xạ ApartmentRecord chuẩn từ Supabase sang ApartmentUnit hiển thị cho UI
 */
export function recordToApartmentUnit(rec: ApartmentRecord): ApartmentUnit {
  const bCode = blockCodeFromId(rec.block_id);
  const blockTitle = `The Tropical ${bCode}`;

  const handoverProtocol: ApartmentHandoverProtocol | undefined = rec.handover_protocol
    ? {
        protocolCode: rec.handover_protocol,
        handoverDate: rec.handover_date || '',
        handoverOfficer: 'Ban Quản Lý Skyline',
        keysCount: 3,
        cardsCount: 2,
        initialElectricMeter: 0,
        initialWaterMeter: 0,
        notes: 'Đã hoàn tất nghiệm thu bàn giao căn hộ, chìa khóa cơ và thẻ từ cư dân.',
      }
    : undefined;

  const owner: ApartmentResidentOwner | undefined = rec.owner?.name
    ? {
        name: rec.owner.name,
        phone: rec.owner.phone || '',
        email: rec.owner.email || undefined,
        cccd: rec.owner.cccd || undefined,
        idCard: rec.owner.cccd || undefined,
        dob: rec.owner.dob || undefined,
        pob: rec.owner.pob || undefined,
        avatar: rec.owner.avatar || undefined,
        avatarUrl: rec.owner.avatar || undefined,
        handoverDate: rec.owner.handoverDate || rec.handover_date || undefined,
        eKycApproved: rec.owner.eKycApproved ?? rec.status === 'OCCUPIED',
        role: 'Owner',
        handoverProtocol,
      }
    : undefined;

  // Merge DB members from /api/apartments with any locally added members (deduplicated by id/phone)
  const dbMembers: ApartmentMember[] = (rec.members || []).map((m) => ({
    id: m.id,
    username: m.username || m.phone || m.id,
    fullName: m.fullName,
    role: m.role === 'Tenant' ? 'Tenant' : 'Family',
    relationship: m.relationship || 'Người nhà',
    phone: m.phone || '',
    email: m.email,
    idCard: m.idCard || '',
    idDate: m.idDate,
    idPlace: m.idPlace,
    dob: m.dob,
    gender: m.gender,
    pob: m.pob,
    licensePlate: m.licensePlate,
    vehicleType: m.vehicleType,
    avatarUrl: m.avatarUrl,
    faceStatus: m.faceStatus || 'Chưa Đăng Ký FaceID',
    addedDate: m.addedDate || '',
  }));
  const localMembers: ApartmentMember[] = getApartmentMembers(rec.apt_code);
  const seenKeys = new Set<string>();
  const members: ApartmentMember[] = [];
  for (const m of [...dbMembers, ...localMembers]) {
    const phoneKey = (m.phone || '').replace(/\D/g, '');
    const key = phoneKey ? `p:${phoneKey}` : `id:${m.id}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    members.push(m);
  }

  const floorStr = rec.floor_number.toString().padStart(2, '0');
  const fullCode = `${floorStr}-${rec.apt_code}`;

  return {
    id: rec.id,
    code: rec.apt_code,
    fullCode,
    tower: rec.tower_code,
    towerName: blockTitle,
    floor: rec.floor_number,
    type: rec.apt_type,
    typeLabel: rec.type_label,
    bedrooms: rec.bedrooms,
    bathrooms: rec.bathrooms,
    area: rec.clear_area,
    usableArea: rec.clear_area,
    wallArea: rec.wall_area,
    direction: rec.balcony_direction,
    balconyDirection: rec.balcony_direction,
    doorDirection: rec.main_door_direction,
    mainDoorDirection: rec.main_door_direction,
    status: rec.status,
    statusLabel: rec.status === 'OCCUPIED' ? 'Đã Bàn Giao' : rec.status === 'MAINTENANCE' ? 'Đang Sửa Chữa / Bảo Trì' : 'Căn Hộ Trống',
    priceBillion: rec.price_billion,
    priceVnd: rec.price_vnd,
    handoverStatus: rec.status === 'OCCUPIED' ? 'HANDED_OVER' : 'NOT_HANDED_OVER',
    handoverDate: rec.handover_date || undefined,
    handoverProtocol,
    owner,
    membersCount: (owner ? 1 : 0) + members.length,
    members,
    vehicles: (rec.vehicles || []).map(v => ({
      id: v.id,
      type: v.type,
      plate: v.plate,
      brand: v.brand,
      cardNo: v.cardNo,
      slot: v.slot
    })),
    maintenanceHistory: [],
    billing: {
      monthlyFee: Math.round(rec.clear_area * 18000),
      parkingFee: rec.status === 'OCCUPIED' ? 120000 : 0,
      serviceFee: 50000,
      totalAmount: Math.round(rec.clear_area * 18000) + (rec.status === 'OCCUPIED' ? 170000 : 50000),
      status: 'PAID',
      period: getVietnamNow().billingMonthVi,
      dueDate: getVietnamNow().endOfMonthVi
    },
    description: rec.description || `Căn hộ ${rec.type_label} tầng ${rec.floor_number} tòa ${blockTitle}.`,
    imageUrl: rec.image_url || getApartmentImagesByType(rec.apt_type).imageUrl,
    floorPlanUrl: rec.floor_plan_url || getApartmentImagesByType(rec.apt_type).floorPlanUrl,
    wing: rec.wing,
    wingLabel: rec.wing === 'NORTH' ? 'Cánh Bắc' : rec.wing === 'SOUTH' ? 'Cánh Nam' : rec.wing === 'WEST' ? 'Cánh Tây' : 'Khu Trung Tâm',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

/**
 * Trả về danh sách căn hộ thực tế đã đồng bộ từ Supabase
 */
export function generateSkylineBlockUnits(
  _nksApts?: any[],
  blockCode: string = 'BS-07',
  _totalFloors?: number
): ApartmentUnit[] {
  return getApartmentUnits(blockCode);
}

export function getApartmentStorageKey(blockCode: string = 'BS-07'): string {
  return `skyline_apartments_${blockCode}_db`;
}

/**
 * Lấy danh sách căn hộ theo Block từ bộ nhớ đồng bộ với Supabase
 */
export function getApartmentUnits(blockCode: string = 'BS-07'): ApartmentUnit[] {
  const all = Array.from(apartmentsByCode.values());
  const bId = blockIdFromCode(blockCode);
  const records = bId !== undefined
    ? all.filter(a => a.block_id === bId || a.tower_code.toUpperCase() === blockCode.toUpperCase())
    : all;

  return records.map(recordToApartmentUnit);
}

/**
 * Đồng bộ danh sách căn hộ từ /api/apartments (Supabase)
 */
export async function syncApartmentsFromApi(blockCode: string = 'BS-07'): Promise<ApartmentUnit[]> {
  if (typeof window !== 'undefined') {
    try {
      const qs = blockCode ? `?block=${encodeURIComponent(blockCode)}` : '';
      const res = await fetch(`/api/apartments${qs}`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        const rows: ApartmentRecord[] = Array.isArray(data?.apartments) ? data.apartments : [];
        rows.forEach(r => {
          apartmentsByCode.set(r.apt_code.toUpperCase(), r);
        });
        window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { blockCode } }));
      }
    } catch (err) {
      console.warn('syncApartmentsFromApi error:', err);
    }
  }
  return getApartmentUnits(blockCode);
}
export const syncApartmentsLegacy = syncApartmentsFromApi;

/**
 * Tìm 1 căn hộ theo mã căn từ dữ liệu đã đồng bộ
 */
export function getApartmentByCode(code: string, blockCode?: string): ApartmentUnit | undefined {
  if (!code) return undefined;
  const clean = code.trim().toUpperCase();
  const allUnits = getApartmentUnits(blockCode);

  // 1. Khớp chính xác mã căn (ví dụ 'CH-06', '30-CH-06')
  const exact = allUnits.find(u => u.code.toUpperCase() === clean || u.fullCode?.toUpperCase() === clean);
  if (exact) return exact;

  // 2. Khớp tiền tố/hậu tố tầng
  const partial = allUnits.find(u =>
    u.code.toUpperCase().endsWith(`-${clean}`) ||
    clean.endsWith(`-${u.code.toUpperCase()}`) ||
    (u.fullCode && u.fullCode.toUpperCase().endsWith(clean))
  );
  if (partial) return partial;

  return undefined;
}

/**
 * Lưu danh sách căn hộ vào Supabase qua /api/apartments
 */
export function saveApartmentsList(units: ApartmentUnit[], blockCode?: string): boolean {
  units.forEach(u => {
    updateApartmentUnit(u.code, u, blockCode);
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { units, blockCode } }));
  }
  return true;
}

function resolveBlockCode(unit: ApartmentUnit, blockCode?: string): TowerId {
  const candidates = [blockCode, unit.tower, unit.towerName];
  for (const cand of candidates) {
    if (!cand) continue;
    const upper = String(cand).toUpperCase();
    const match = upper.match(/BS-(07|08|09|10)/);
    if (match) return `BS-${match[1]}` as TowerId;
  }
  return 'BS-07';
}

function buildApartmentRecordPayload(unit: ApartmentUnit, blockCode?: string): { bCode: TowerId; record: ApartmentRecord } {
  const bCode = resolveBlockCode(unit, blockCode);
  const bId = blockIdFromCode(bCode) || 880;
  const cleanCode = unit.code.toUpperCase().trim();

  const record: ApartmentRecord = {
    id: unit.id || `apt-${bCode.toLowerCase()}-${cleanCode.toLowerCase()}`,
    apt_code: cleanCode,
    block_id: bId,
    tower_code: bCode,
    floor_number: unit.floor,
    wing: (unit.wing || 'NORTH') as any,
    apt_type: unit.type,
    type_label: unit.typeLabel,
    wall_area: Math.max(unit.wallArea || unit.area, unit.area),
    clear_area: unit.area,
    bedrooms: unit.bedrooms,
    bathrooms: unit.bathrooms,
    balcony_direction: unit.direction || unit.balconyDirection || 'Đông Nam',
    main_door_direction: unit.mainDoorDirection || unit.doorDirection || 'Tây Bắc',
    price_billion: unit.priceBillion,
    price_vnd: unit.priceVnd || (unit.priceBillion * 1000000000),
    status: unit.status,
    owner_id: null,
    handover_date: unit.status === 'OCCUPIED' ? getVietnamNow().dateIso : null,
    handover_protocol: unit.handoverProtocol?.protocolCode || null,
    description: unit.description,
    vehicles: (unit.vehicles || []).map(v => ({
      id: v.id,
      type: v.type === 'CAR' ? 'CAR' : 'MOTORBIKE',
      plate: v.plate,
      brand: v.brand || '',
      cardNo: v.cardNo,
      slot: v.slot || ''
    }))
  };

  return { bCode, record };
}

/**
 * Thêm một căn hộ mới vào Supabase qua /api/apartments (bất đồng bộ, trả lỗi thực từ server)
 */
export async function addApartmentUnitAsync(
  unit: ApartmentUnit,
  blockCode?: string
): Promise<{ success: boolean; message?: string; apartment?: ApartmentUnit }> {
  const { bCode, record } = buildApartmentRecordPayload(unit, blockCode);
  const cleanCode = record.apt_code.toUpperCase();

  if (typeof window === 'undefined') {
    apartmentsByCode.set(cleanCode, record);
    return { success: true, apartment: recordToApartmentUnit(record) };
  }

  try {
    const res = await fetch('/api/apartments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(record),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || `Không thể tạo căn hộ mới (HTTP ${res.status}).`,
      };
    }

    const savedRow: ApartmentRecord = data.apartment || record;
    apartmentsByCode.set(savedRow.apt_code.toUpperCase(), savedRow);
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { blockCode: bCode } }));
    return {
      success: true,
      apartment: recordToApartmentUnit(savedRow),
    };
  } catch (err: unknown) {
    return {
      success: false,
      message: (err instanceof Error ? err.message : String(err)) || 'Lỗi kết nối máy chủ khi tạo căn hộ mới.',
    };
  }
}

/**
 * Thêm một căn hộ mới vào Supabase qua /api/apartments
 */
export function addApartmentUnit(unit: ApartmentUnit, blockCode?: string): boolean {
  const { bCode, record: newRec } = buildApartmentRecordPayload(unit, blockCode);
  const cleanCode = newRec.apt_code.toUpperCase();
  if (apartmentsByCode.has(cleanCode)) return false;

  apartmentsByCode.set(cleanCode, newRec);
  if (typeof window !== 'undefined') {
    fetch('/api/apartments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(newRec),
    }).catch(err => console.warn('POST /api/apartments error:', err));
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { blockCode: bCode } }));
  }
  return true;
}

/**
 * Cập nhật thông số căn hộ qua /api/apartments
 */
export function updateApartmentUnit(code: string, patch: Partial<ApartmentUnit>, blockCode?: string): boolean {
  const cleanCode = code.toUpperCase().trim();
  const existing = Array.from(apartmentsByCode.values()).find(a =>
    a.apt_code.toUpperCase() === cleanCode ||
    a.id?.toUpperCase() === cleanCode ||
    `${a.floor_number.toString().padStart(2, '0')}-${a.apt_code}`.toUpperCase() === cleanCode
  );
  if (!existing) return false;

  const dbPatch: Partial<ApartmentRecord> = {};
  if (patch.status) dbPatch.status = patch.status;
  if (patch.priceBillion !== undefined) dbPatch.price_billion = patch.priceBillion;
  if (patch.priceVnd !== undefined) dbPatch.price_vnd = patch.priceVnd;
  if (patch.area !== undefined) dbPatch.clear_area = patch.area;
  if (patch.wallArea !== undefined) dbPatch.wall_area = patch.wallArea;
  if (patch.description !== undefined) dbPatch.description = patch.description;
  if (patch.handoverDate !== undefined) dbPatch.handover_date = patch.handoverDate;
  if (patch.handoverProtocol?.protocolCode) dbPatch.handover_protocol = patch.handoverProtocol.protocolCode;
  if (patch.vehicles) {
    dbPatch.vehicles = patch.vehicles.map(v => ({
      id: v.id,
      type: v.type === 'CAR' ? 'CAR' : 'MOTORBIKE',
      plate: v.plate,
      brand: v.brand || '',
      cardNo: v.cardNo,
      slot: v.slot || ''
    }));
  }

  const cachePatch: Partial<ApartmentRecord> = { ...dbPatch };
  if (patch.owner) {
    cachePatch.owner = {
      name: patch.owner.name,
      phone: patch.owner.phone,
      email: patch.owner.email,
      cccd: patch.owner.cccd || patch.owner.idCard,
      dob: patch.owner.dob,
      pob: patch.owner.pob,
      avatar: patch.owner.avatar || patch.owner.avatarUrl,
      handoverDate: patch.owner.handoverDate || patch.handoverDate,
      eKycApproved: patch.owner.eKycApproved ?? true,
    };
  }

  apartmentsByCode.set(existing.apt_code.toUpperCase(), { ...existing, ...cachePatch });
  if (typeof window !== 'undefined') {
    fetch('/api/apartments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ apt_code: existing.apt_code, ...dbPatch }),
    }).catch(err => console.warn('PATCH /api/apartments error:', err));
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode: code, blockCode } }));
  }
  return true;
}

export function addApartmentMaintenanceRecord(code: string, record: ApartmentMaintenanceRecord, blockCode?: string): boolean {
  const cleanCode = code.toUpperCase().trim();
  const existing = apartmentsByCode.get(cleanCode);
  if (!existing) return false;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode: code, blockCode } }));
  }
  return true;
}

export function deleteApartmentUnit(code: string, blockCode?: string): boolean {
  const cleanCode = code.toUpperCase().trim();
  const existing = Array.from(apartmentsByCode.values()).find(a =>
    a.apt_code.toUpperCase() === cleanCode ||
    a.id?.toUpperCase() === cleanCode
  );
  if (!existing) return false;

  apartmentsByCode.delete(existing.apt_code.toUpperCase());
  if (typeof window !== 'undefined') {
    fetch(`/api/apartments?code=${encodeURIComponent(existing.apt_code)}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(err => console.warn('DELETE /api/apartments error:', err));
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode: code, blockCode } }));
  }
  return true;
}

/**
 * Bàn giao căn hộ & gán chủ hộ mới
 */
export function assignApartmentResident(
  code: string,
  owner: ApartmentResidentOwner,
  protocol?: ApartmentHandoverProtocol,
  blockCode?: string
): boolean {
  try {
    registerNewOwnerUser({
      name: owner.name,
      phone: owner.phone,
      email: owner.email || '',
      cccd: owner.cccd || '',
      apartmentCode: code,
      dob: owner.dob,
      pob: owner.pob,
      avatarUrl: owner.avatar || owner.avatarUrl || ''
    });
  } catch (e) {
    console.warn('Sync new resident to userStore error:', e);
  }

  const todayStr = new Date().toLocaleDateString('vi-VN');
  const codeClean = code.toUpperCase().trim();
  const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const blockTitle = blockCode ? `The Tropical ${blockCode}` : 'The Tropical';

  const finalProtocol: ApartmentHandoverProtocol = protocol || owner.handoverProtocol || {
    protocolCode: `BBBG-TROPICAL-${codeClean}-${dateCode}`,
    handoverDate: owner.handoverDate || todayStr,
    handoverOfficer: 'Ban Quản Lý Skyline',
    keysCount: 3,
    cardsCount: 2,
    initialElectricMeter: 0,
    initialWaterMeter: 0,
    notes: 'Đã hoàn tất nghiệm thu kỹ thuật bàn giao căn hộ, bàn giao chìa khóa cơ và cấp thẻ từ cư dân.'
  };

  return updateApartmentUnit(code, {
    status: 'OCCUPIED',
    statusLabel: 'Đang Sinh Sống',
    owner: { ...owner, handoverProtocol: finalProtocol },
    handoverProtocol: finalProtocol,
    handoverDate: owner.handoverDate || finalProtocol.handoverDate
  }, blockCode);
}

/**
 * Thu hồi căn hộ về trạng thái trống
 */
export function evictApartmentResident(code: string, blockCode?: string): boolean {
  clearApartmentMembers(code, blockCode);

  const cleanCode = code.toUpperCase().trim();
  const existing = apartmentsByCode.get(cleanCode);
  if (existing) {
    existing.status = 'VACANT';
    existing.owner_id = null;
    existing.owner = null;
    existing.members = [];
    existing.handover_date = null;
    existing.handover_protocol = null;
    existing.vehicles = [];
    if (typeof window !== 'undefined') {
      fetch('/api/apartments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          apt_code: existing.apt_code,
          status: 'VACANT',
          owner_id: null,
          handover_date: null,
          handover_protocol: null,
          vehicles: [],
        }),
      }).catch(err => console.warn('PATCH /api/apartments evict error:', err));
      window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode: code, blockCode } }));
    }
    return true;
  }
  return false;
}

export function updateApartmentBillingStatus(code: string, _status: 'PAID' | 'UNPAID'): boolean {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode: code } }));
  }
  return true;
}

export function addApartmentVehicle(code: string, vehicle: ApartmentVehicle): boolean {
  const cleanCode = code.toUpperCase().trim();
  const existing = apartmentsByCode.get(cleanCode);
  if (!existing) return false;

  const currentVehicles = existing.vehicles || [];
  const cleanPlate = vehicle.plate.trim().toUpperCase().replace(/[-.\s]/g, '');
  const existingIdx = currentVehicles.findIndex(
    v => v.plate.trim().toUpperCase().replace(/[-.\s]/g, '') === cleanPlate
  );

  let updatedVehicles: ApartmentVehicle[];
  if (existingIdx >= 0) {
    updatedVehicles = [...currentVehicles];
    updatedVehicles[existingIdx] = { ...currentVehicles[existingIdx], ...vehicle };
  } else {
    updatedVehicles = [...currentVehicles, vehicle];
  }

  return updateApartmentUnit(code, { vehicles: updatedVehicles });
}

export function removeApartmentVehicle(code: string, vehicleId: string): boolean {
  const cleanCode = code.toUpperCase().trim();
  const existing = apartmentsByCode.get(cleanCode);
  if (!existing || !existing.vehicles) return false;

  const updatedVehicles = existing.vehicles.filter(v => v.id !== vehicleId);
  return updateApartmentUnit(code, { vehicles: updatedVehicles });
}

export function resetApartmentsToDefault(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated'));
  }
}

/**
 * BQL thêm người nhà vào căn hộ
 */
export function addFamilyMemberByBql(
  aptCode: string,
  member: ApartmentMember,
  autoApprove: boolean = true
): boolean {
  const memberWithStatus: ApartmentMember = {
    ...member,
    faceStatus: autoApprove ? 'Đã Kích Hoạt FaceID' : 'Đang Chờ BQL Phê Duyệt'
  };
  addApartmentMember(aptCode, memberWithStatus);
  if (autoApprove) {
    approveFamilyMemberByBql(aptCode, member.id || member.phone);
  }
  return true;
}

/**
 * BQL xóa người nhà khỏi căn hộ
 */
export function removeFamilyMemberByBql(
  aptCode: string,
  memberId: string
): boolean {
  removeApartmentMember(aptCode, memberId);
  return true;
}

/**
 * BQL phê duyệt hồ sơ người nhà của căn hộ
 */
export function approveFamilyMemberByBql(
  aptCode: string,
  memberId: string,
  approverName: string = 'Ban Quản Lý Skyline'
): boolean {
  updateApartmentMember(aptCode, memberId, {
    faceStatus: 'Đã Kích Hoạt FaceID',
  });

  const ekycList = getEkycRequests();
  const matched = ekycList.find(r =>
    r.userId === memberId ||
    r.phone === memberId ||
    (r.idCardNo && r.idCardNo === memberId)
  );
  if (matched) {
    approveEkycRequest(matched.id, approverName);
  }

  updateEnrolledFaceStatus(memberId, 'ACTIVE');

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_family_updated', { detail: { aptCode, memberId, status: 'APPROVED' } }));
    window.dispatchEvent(new CustomEvent('skyline_ekyc_updated'));
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode } }));
  }
  return true;
}

/**
 * BQL từ chối / yêu cầu người nhà nộp lại hồ sơ
 */
export function rejectFamilyMemberByBql(
  aptCode: string,
  memberId: string,
  reason?: string,
  approverName: string = 'Ban Quản Lý Skyline'
): boolean {
  const finalReason = reason || 'Ban Quản Lý Skyline yêu cầu chụp lại ảnh CCCD và các góc FaceID rõ nét hơn.';

  updateApartmentMember(aptCode, memberId, {
    faceStatus: 'BQL Yêu Cầu Chụp Lại',
    note: finalReason,
  });

  const ekycList = getEkycRequests();
  const matched = ekycList.find(r =>
    r.userId === memberId ||
    r.phone === memberId ||
    (r.idCardNo && r.idCardNo === memberId)
  );
  if (matched) {
    rejectEkycRequest(matched.id, finalReason, approverName);
  }

  updateEnrolledFaceStatus(memberId, 'REVOKED');

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_family_updated', { detail: { aptCode, memberId, status: 'REJECTED', reason: finalReason } }));
    window.dispatchEvent(new CustomEvent('skyline_ekyc_updated'));
    window.dispatchEvent(new CustomEvent('skyline_apartments_updated', { detail: { aptCode } }));
  }
  return true;
}
