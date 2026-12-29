import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sanitizePostgrestValue } from '@/lib/server/postgrestSafe';
import type { Database } from '@/lib/supabase/database.types';
import {
  type GeneratedVisitorPass,
  type VerificationScanResult,
  type GateAuditLog,
  extractPassLookupKey,
  buildVisitorPassQrUrl,
} from '@/lib/visitorStore';
import { getEffectiveVisitorPassStatus } from '@/lib/validationUtils';

type VisitorPassRow = Database['public']['Tables']['visitor_passes']['Row'];

const DEFAULT_CHECKPOINT = 'Sảnh Chính Lobby BS-07';

function rowToVisitorPass(r: VisitorPassRow): GeneratedVisitorPass {
  const effectiveStatus = getEffectiveVisitorPassStatus({
    status: r.status || 'ACTIVE',
    validUntil: r.valid_until,
  });
  return {
    id: r.id,
    apartmentCode: r.apartment_code,
    hostName: r.host_name,
    hostPhone: r.host_phone,
    towerName: r.tower_name ?? undefined,
    visitorName: r.visitor_name,
    phoneNumber: r.visitor_phone ?? undefined,
    visitorIdCard: r.visitor_id_card ?? undefined,
    idVerified: Boolean(r.id_verified),
    licensePlate: r.license_plate ?? undefined,
    entryType: (r.entry_type === 'MULTI' ? 'MULTI' : 'SINGLE') as 'SINGLE' | 'MULTI',
    purpose: r.purpose ?? undefined,
    purposeLabel: r.purpose_label || 'Khách Thăm Căn Hộ',
    validHours: r.valid_hours ?? 4,
    createdAt: r.created_at ?? new Date().toISOString(),
    validUntil: r.valid_until,
    qrData: r.qr_data,
    pinCode: r.pin_code,
    note: r.note ?? undefined,
    status: effectiveStatus,
    checkedInAt: r.checked_in_at ?? undefined,
    checkedOutAt: r.checked_out_at ?? undefined,
  };
}

async function insertGateLogDb(params: {
  pass: GeneratedVisitorPass;
  action: 'SCAN' | 'CHECK_IN' | 'CHECK_OUT';
  result: 'VALID' | 'EXPIRED' | 'INVALID';
  checkpoint?: string;
  actorName?: string;
  extraNote?: string;
  scannedAt: string;
}) {
  const noteParts: string[] = [];
  if (params.actorName) noteParts.push(`Thực hiện bởi: ${params.actorName}`);
  if (params.extraNote) noteParts.push(params.extraNote);
  const { error } = await supabaseAdmin.from('visitor_gate_logs').insert({
    id: `LOG-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
    pass_id: params.pass.id,
    apartment_code: params.pass.apartmentCode,
    host_name: params.pass.hostName,
    visitor_name: params.pass.visitorName,
    license_plate: params.pass.licensePlate ?? null,
    checkpoint: params.checkpoint?.trim() || DEFAULT_CHECKPOINT,
    action: params.action,
    result: params.result,
    scanned_at: params.scannedAt,
    notes: noteParts.length > 0 ? noteParts.join(' | ') : null,
  });
  if (error) {
    console.warn('Không thể ghi visitor_gate_logs:', error.message);
  }
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateVisitorPassId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += BASE32_ALPHABET[bytes[i] % 32];
  }
  return `SKY-PASS-${suffix}`;
}

export async function findVisitorPassByIdOrPinDb(
  idOrPin: string,
  allowPinLookup = true
): Promise<GeneratedVisitorPass | null> {
  const clean = sanitizePostgrestValue(extractPassLookupKey(idOrPin));
  if (!clean) return null;
  let query = supabaseAdmin.from('visitor_passes').select('*');
  if (allowPinLookup) {
    query = query.or(`id.eq.${clean},pin_code.eq.${clean}`);
  } else {
    query = query.eq('id', clean);
  }
  const { data, error } = await query.limit(1).maybeSingle();
  if (error) throw new Error(`Supabase visitor_passes select error: ${error.message}`);
  return data ? rowToVisitorPass(data) : null;
}

export async function createVisitorPassDb(params: {
  apartmentCode: string;
  hostName?: string;
  hostPhone?: string;
  towerName?: string;
  visitorName: string;
  phoneNumber?: string;
  visitorIdCard?: string;
  licensePlate?: string;
  entryType: 'SINGLE' | 'MULTI';
  validHours: number;
  note?: string;
  baseUrl?: string;
}): Promise<GeneratedVisitorPass> {
  const now = new Date();
  const validHours = params.validHours || 4;
  const validUntil = new Date(now.getTime() + validHours * 3600 * 1000);
  const randBytes = new Uint32Array(1);
  const effectiveBaseUrl = params.baseUrl || process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';

  for (let attempt = 0; attempt < 5; attempt++) {
    crypto.getRandomValues(randBytes);
    const pinCode = String(100000 + (randBytes[0] % 900000));
    const id = generateVisitorPassId();
    const qrData = buildVisitorPassQrUrl(id, pinCode, effectiveBaseUrl);

    const { data, error } = await supabaseAdmin
      .from('visitor_passes')
      .insert({
        id,
        apartment_code: params.apartmentCode,
        host_name: params.hostName || 'Chủ Hộ',
        host_phone: params.hostPhone || '',
        tower_name: params.towerName ?? null,
        visitor_name: params.visitorName,
        visitor_phone: params.phoneNumber ?? null,
        visitor_id_card: params.visitorIdCard ?? null,
        id_verified: false,
        license_plate: params.licensePlate ?? null,
        entry_type: params.entryType,
        valid_hours: validHours,
        qr_data: qrData,
        pin_code: pinCode,
        status: 'ACTIVE',
        valid_until: validUntil.toISOString(),
        created_at: now.toISOString(),
        note: params.note ?? null,
      })
      .select('*')
      .single();

    if (!error) {
      return rowToVisitorPass(data);
    }

    const isUniqueViolation =
      (error as { code?: string }).code === '23505' ||
      /duplicate key|unique constraint/i.test(error.message || '');
    if (!isUniqueViolation || attempt === 4) {
      throw new Error(`Supabase visitor_passes insert error: ${error.message}`);
    }
  }

  throw new Error('Không thể sinh mã thẻ khách thăm duy nhất sau 5 lần thử.');
}

export async function verifyVisitorQrDb(
  qrCode: string,
  checkpoint: string = DEFAULT_CHECKPOINT,
  actorName?: string
): Promise<VerificationScanResult> {
  const scannedAt = new Date().toISOString();
  const dbPass = await findVisitorPassByIdOrPinDb(qrCode);

  if (!dbPass) {
    return {
      scanResult: 'INVALID',
      title: 'Mã thẻ không hợp lệ',
      message: 'Không tìm thấy thẻ khách thăm hoặc mã PIN tương ứng trong hệ thống.',
      canEnter: false,
      scannedAt,
      checkpoint,
    };
  }

  const expired = new Date(dbPass.validUntil).getTime() < Date.now() || dbPass.status === 'EXPIRED';
  if (expired && dbPass.status !== 'EXPIRED' && dbPass.status !== 'CHECKED_IN' && dbPass.status !== 'COMPLETED') {
    await supabaseAdmin.from('visitor_passes').update({ status: 'EXPIRED' }).eq('id', dbPass.id);
  }
  const singleUsed = dbPass.entryType === 'SINGLE' && dbPass.status === 'COMPLETED';
  await insertGateLogDb({
    pass: dbPass,
    action: 'SCAN',
    result: expired ? 'EXPIRED' : singleUsed ? 'INVALID' : 'VALID',
    checkpoint,
    actorName,
    scannedAt,
  });

  const visitorInfo: VerificationScanResult['visitor'] = {
    passId: dbPass.id,
    visitorName: dbPass.visitorName,
    phoneNumber: dbPass.phoneNumber,
    visitorIdCard: dbPass.visitorIdCard,
    idVerified: dbPass.idVerified,
    licensePlate: dbPass.licensePlate,
    entryType: dbPass.entryType,
    validHours: dbPass.validHours,
    createdAt: dbPass.createdAt,
    validUntil: dbPass.validUntil,
    status: expired ? 'EXPIRED' : dbPass.status,
    checkedInAt: dbPass.checkedInAt,
    checkedOutAt: dbPass.checkedOutAt,
    pinCode: dbPass.pinCode,
  };

  const hostInfo: VerificationScanResult['host'] = {
    apartmentCode: dbPass.apartmentCode,
    hostName: dbPass.hostName,
    hostPhone: dbPass.hostPhone,
    towerName: dbPass.towerName || 'Tropical BS-07',
  };

  if (expired) {
    return {
      scanResult: 'EXPIRED',
      title: 'Thẻ khách đã hết hạn',
      message: `Thẻ ${dbPass.id} của khách ${dbPass.visitorName} đã hết hạn hiệu lực.`,
      canEnter: false,
      scannedAt,
      checkpoint,
      host: hostInfo,
      visitor: visitorInfo,
    };
  }

  if (singleUsed) {
    return {
      scanResult: 'INVALID',
      title: 'Thẻ vào 1 lần đã sử dụng',
      message: `Thẻ ${dbPass.id} (SINGLE) đã hoàn tất lượt ra vào trước đó.`,
      canEnter: false,
      scannedAt,
      checkpoint,
      host: hostInfo,
      visitor: visitorInfo,
    };
  }

  return {
    scanResult: 'VALID',
    title: 'Thẻ khách hợp lệ',
    message: `Hợp lệ: Khách ${dbPass.visitorName} lên căn ${dbPass.apartmentCode}.`,
    canEnter: true,
    scannedAt,
    checkpoint,
    host: hostInfo,
    visitor: visitorInfo,
  };
}

export async function checkInVisitorPassDb(
  passId: string,
  checkpoint: string = DEFAULT_CHECKPOINT,
  actorName?: string,
  options?: {
    idVerified?: boolean;
    verifiedIdCard?: string;
    verificationNote?: string;
  }
): Promise<GeneratedVisitorPass | null> {
  const pass = await findVisitorPassByIdOrPinDb(passId);
  if (!pass) return null;

  const now = new Date().toISOString();
  if (pass.status === 'CHECKED_IN') {
    await insertGateLogDb({
      pass,
      action: 'CHECK_IN',
      result: 'INVALID',
      checkpoint,
      actorName,
      scannedAt: now,
    });
    throw new Error('Khách này hiện đã check-in và đang ở trong tòa nhà.');
  }

  const expired = new Date(pass.validUntil).getTime() < Date.now() || pass.status === 'EXPIRED';
  if (expired) {
    await supabaseAdmin.from('visitor_passes').update({ status: 'EXPIRED' }).eq('id', pass.id);
    await insertGateLogDb({
      pass,
      action: 'CHECK_IN',
      result: 'EXPIRED',
      checkpoint,
      actorName,
      scannedAt: now,
    });
    throw new Error('Thẻ khách đã hết hạn hiệu lực, không thể check-in.');
  }

  if (pass.entryType === 'SINGLE' && pass.status === 'COMPLETED') {
    await insertGateLogDb({
      pass,
      action: 'CHECK_IN',
      result: 'INVALID',
      checkpoint,
      actorName,
      scannedAt: now,
    });
    throw new Error('Thẻ khách vào 1 lần (SINGLE) đã hoàn tất lượt thăm, không thể check-in lại.');
  }

  const cleanedVerifiedId = (options?.verifiedIdCard || '').replace(/\D/g, '');
  const registeredId = (pass.visitorIdCard || '').replace(/\D/g, '');
  if (cleanedVerifiedId && registeredId) {
    const matched =
      cleanedVerifiedId.length === 4
        ? registeredId.endsWith(cleanedVerifiedId)
        : registeredId === cleanedVerifiedId;
    if (!matched) {
      await insertGateLogDb({
        pass,
        action: 'CHECK_IN',
        result: 'INVALID',
        checkpoint,
        actorName,
        extraNote: 'Từ chối: Số CCCD đối chiếu tại quầy không khớp hồ sơ chủ hộ đăng ký',
        scannedAt: now,
      });
      throw new Error('ID_MISMATCH: Số CCCD đối chiếu tại quầy không khớp với số CCCD chủ hộ đã đăng ký!');
    }
  }

  const updatePatch: Database['public']['Tables']['visitor_passes']['Update'] = {
    status: 'CHECKED_IN',
    checked_in_at: now,
    id_verified: Boolean(options?.idVerified ?? true),
  };
  if (!registeredId && cleanedVerifiedId.length === 12) {
    updatePatch.visitor_id_card = cleanedVerifiedId;
  }

  const { data, error } = await supabaseAdmin
    .from('visitor_passes')
    .update(updatePatch)
    .eq('id', pass.id)
    .select('*')
    .single();
  if (error) throw new Error(`Supabase visitor_passes check-in error: ${error.message}`);

  const updated = rowToVisitorPass(data);
  const displayId = updated.visitorIdCard || cleanedVerifiedId;
  const maskedSuffix = displayId ? ` (****${displayId.slice(-4)})` : '';
  const verifySummary = [
    `Đã đối chiếu CCCD/VNeID${maskedSuffix}`,
    options?.verificationNote?.trim() || '',
  ]
    .filter(Boolean)
    .join(' — ');

  await insertGateLogDb({
    pass: updated,
    action: 'CHECK_IN',
    result: 'VALID',
    checkpoint,
    actorName,
    extraNote: verifySummary,
    scannedAt: now,
  });

  return updated;
}

export async function checkOutVisitorPassDb(
  passId: string,
  checkpoint: string = DEFAULT_CHECKPOINT,
  actorName?: string
): Promise<GeneratedVisitorPass | null> {
  const pass = await findVisitorPassByIdOrPinDb(passId);
  if (!pass) return null;
  const now = new Date().toISOString();

  if (pass.status === 'COMPLETED') {
    throw new Error('Khách này đã hoàn tất check-out rời tòa nhà trước đó.');
  }
  if (pass.status !== 'CHECKED_IN') {
    throw new Error('Không thể check-out: khách chưa được xác nhận vào tòa nhà (chưa check-in).');
  }

  const { data, error } = await supabaseAdmin
    .from('visitor_passes')
    .update({ status: 'COMPLETED', checked_out_at: now })
    .eq('id', pass.id)
    .select('*')
    .single();
  if (error) throw new Error(`Supabase visitor_passes check-out error: ${error.message}`);

  const updated = rowToVisitorPass(data);
  await insertGateLogDb({
    pass: updated,
    action: 'CHECK_OUT',
    result: 'VALID',
    checkpoint,
    actorName,
    scannedAt: now,
  });

  return updated;
}

export async function deleteVisitorPassDb(passId: string): Promise<boolean> {
  const clean = passId.trim();
  if (!clean) return false;
  await supabaseAdmin.from('visitor_gate_logs').delete().eq('pass_id', clean);
  const { data, error } = await supabaseAdmin
    .from('visitor_passes')
    .delete()
    .eq('id', clean)
    .select('id');
  if (error) throw new Error(`Supabase visitor_passes delete error: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}

export async function purgeExpiredVisitorPassesDb(): Promise<number> {
  const now = new Date().toISOString();
  // Tuyệt đối không tự động xóa khách đang ở trong tòa nhà (CHECKED_IN) dù quá giờ lưu trú
  const { data: expiredRows, error: selectErr } = await supabaseAdmin
    .from('visitor_passes')
    .select('id')
    .neq('status', 'CHECKED_IN')
    .or(`status.eq.EXPIRED,valid_until.lt.${now}`);
  if (selectErr) throw new Error(`Supabase visitor_passes expired query error: ${selectErr.message}`);

  const ids = (expiredRows ?? []).map((r) => r.id);
  if (ids.length === 0) return 0;

  await supabaseAdmin.from('visitor_gate_logs').delete().in('pass_id', ids);
  const { error: delErr } = await supabaseAdmin.from('visitor_passes').delete().in('id', ids);
  if (delErr) throw new Error(`Supabase visitor_passes purge error: ${delErr.message}`);
  return ids.length;
}

export async function listVisitorPassesDb(filter?: {
  apartmentCode?: string;
  limit?: number;
  offset?: number;
}): Promise<GeneratedVisitorPass[]> {
  const limit = filter?.limit ?? 100;
  const offset = filter?.offset ?? 0;
  let query = supabaseAdmin
    .from('visitor_passes')
    .select('*')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (filter?.apartmentCode) {
    query = query.ilike('apartment_code', filter.apartmentCode.trim());
  }

  const { data, error } = await query;
  if (error) throw new Error(`Supabase visitor_passes list error: ${error.message}`);
  return (data ?? []).map(rowToVisitorPass);
}

export async function listGateLogsDb(filter?: {
  apartmentCode?: string;
  limit?: number;
  offset?: number;
}): Promise<GateAuditLog[]> {
  const limit = filter?.limit ?? 100;
  const offset = filter?.offset ?? 0;
  let query = supabaseAdmin
    .from('visitor_gate_logs')
    .select('*')
    .order('scanned_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (filter?.apartmentCode) {
    query = query.ilike('apartment_code', filter.apartmentCode.trim());
  }

  const { data, error } = await query;
  if (error) throw new Error(`Supabase visitor_gate_logs list error: ${error.message}`);
  return (data ?? []).map((r) => {
    const scannedAt = r.scanned_at ?? new Date().toISOString();
    return {
      id: r.id,
      passId: r.pass_id || '',
      apartmentCode: r.apartment_code,
      hostName: r.host_name || '',
      visitorName: r.visitor_name || '',
      licensePlate: r.license_plate ?? undefined,
      checkpoint: r.checkpoint || DEFAULT_CHECKPOINT,
      action: (r.action as GateAuditLog['action']) || 'CHECK_IN',
      result: (r.result as GateAuditLog['result']) || 'VALID',
      scannedAt,
      timestamp: scannedAt,
      note: r.notes || '',
      notes: r.notes || undefined,
    };
  });
}
