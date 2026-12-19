import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getEffectiveVisitorPassStatus,
  isVisitorPassOverstay,
  getVisitorNoteValidationError,
} from '@/lib/validationUtils';

const mockRequireAuth = vi.fn();
const state = {
  passes: new Map<string, any>(),
};

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/visitorDb', () => ({
  findVisitorPassByIdOrPinDb: vi.fn(async (idOrPin: string) => {
    return Array.from(state.passes.values()).find((p) => p.id === idOrPin || p.pinCode === idOrPin) || null;
  }),
  createVisitorPassDb: vi.fn(async (params: any) => {
    const validHours = params.validHours ?? 4;
    const pass = {
      id: `SKY-PASS-${state.passes.size + 2001}`,
      apartmentCode: params.apartmentCode,
      hostName: params.hostName || 'Chủ Hộ',
      hostPhone: params.hostPhone || '',
      visitorName: params.visitorName,
      phoneNumber: params.phoneNumber,
      licensePlate: params.licensePlate,
      entryType: params.entryType || 'MULTI',
      validHours,
      createdAt: new Date().toISOString(),
      validUntil: new Date(Date.now() + validHours * 3600 * 1000).toISOString(),
      qrData: '{}',
      pinCode: String(700000 + state.passes.size),
      status: 'ACTIVE',
    };
    state.passes.set(pass.id, pass);
    return pass;
  }),
  listVisitorPassesDb: vi.fn(async (filter?: { apartmentCode?: string }) => {
    const all = Array.from(state.passes.values());
    if (filter?.apartmentCode) {
      return all.filter((p) => p.apartmentCode.toUpperCase() === filter.apartmentCode!.toUpperCase());
    }
    return all;
  }),
  listGateLogsDb: vi.fn(async () => []),
  verifyVisitorQrDb: vi.fn(async () => ({ scanResult: 'INVALID', canEnter: false })),
  checkInVisitorPassDb: vi.fn(async (passId: string) => {
    const pass = state.passes.get(passId);
    if (!pass) return null;
    if (pass.status === 'CHECKED_IN') {
      throw new Error('Khách này hiện đã check-in và đang ở trong tòa nhà.');
    }
    if (new Date(pass.validUntil).getTime() < Date.now() || pass.status === 'EXPIRED') {
      throw new Error('Thẻ khách đã hết hạn hiệu lực, không thể check-in.');
    }
    pass.status = 'CHECKED_IN';
    pass.checkedInAt = new Date().toISOString();
    return pass;
  }),
  checkOutVisitorPassDb: vi.fn(async (passId: string) => {
    const pass = state.passes.get(passId);
    if (!pass) return null;
    if (pass.status === 'COMPLETED') {
      throw new Error('Khách này đã hoàn tất check-out rời tòa nhà trước đó.');
    }
    if (pass.status !== 'CHECKED_IN') {
      throw new Error('Không thể check-out: khách chưa được xác nhận vào tòa nhà (chưa check-in).');
    }
    pass.status = 'COMPLETED';
    pass.checkedOutAt = new Date().toISOString();
    return pass;
  }),
  deleteVisitorPassDb: vi.fn(async (passId: string) => state.passes.delete(passId)),
  purgeExpiredVisitorPassesDb: vi.fn(async () => 0),
}));

import { POST as visitorPost, DELETE as visitorDelete } from '@/app/api/visitor/route';

const ownerSession = (apt = 'CH-06') => ({
  ok: true,
  session: {
    authUserId: `owner-${apt}`,
    role: 'OWNER',
    apartment_code: apt,
    profile: { full_name: 'Trần Hữu Lực', phone: '0364967082' },
  },
});

const adminSession = () => ({
  ok: true,
  session: {
    authUserId: 'admin-1',
    role: 'ADMIN',
    apartment_code: null,
    email: 'admin@skyline.vn',
    profile: { full_name: 'Ban Quản Lý Skyline' },
  },
});

function postJson(body: Record<string, unknown>) {
  return visitorPost(
    new Request('http://localhost/api/visitor', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
}

describe('Visitor invitation & BQL management validation traps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.passes.clear();
  });

  it('rejects invalid visitor name, phone, license plate, note, and out-of-range validHours', async () => {
    mockRequireAuth.mockResolvedValue(ownerSession('CH-06'));

    const badPayloads = [
      { action: 'GENERATE', visitorName: '' },
      { action: 'GENERATE', visitorName: 'Minh' },
      { action: 'GENERATE', visitorName: '12345 67890' },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', phoneNumber: '12345' },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', phoneNumber: '0112345678' },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', licensePlate: 'INVALID-PLATE' },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', note: '<script>alert(1)</script>' },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', note: 'a'.repeat(251) },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', validHours: 0 },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', validHours: -5 },
      { action: 'GENERATE', visitorName: 'Nguyễn Văn An', validHours: 48 }, // Resident max is 24h
    ];

    for (const payload of badPayloads) {
      const res = await postJson(payload);
      expect(res.status, `Expected 400 for ${JSON.stringify(payload)}`).toBe(400);
    }
  });

  it('blocks duplicate active pass (same guest or same license plate) and enforces 10-pass cap per apartment', async () => {
    mockRequireAuth.mockResolvedValue(ownerSession('CH-06'));

    const first = await postJson({
      action: 'GENERATE',
      visitorName: 'Nguyễn Minh Quân',
      phoneNumber: '0912345678',
      licensePlate: '51K-889.99',
      validHours: 4,
    });
    expect(first.status).toBe(200);

    // Duplicate by name
    const dupName = await postJson({
      action: 'GENERATE',
      visitorName: 'nguyễn minh quân',
      phoneNumber: '0912345678',
      validHours: 2,
    });
    expect(dupName.status).toBe(409);

    // Duplicate by license plate even with different visitor name
    const dupPlate = await postJson({
      action: 'GENERATE',
      visitorName: 'Trần Thị Mai',
      licensePlate: '51K-889.99',
      validHours: 2,
    });
    expect(dupPlate.status).toBe(409);

    // Duplicate by phone number even with different visitor name
    const dupPhone = await postJson({
      action: 'GENERATE',
      visitorName: 'Anh Quân Bạn Cũ',
      phoneNumber: '0912345678',
      validHours: 2,
    });
    expect(dupPhone.status).toBe(409);

    // Duplicate blocked even when existing guest is already CHECKED_IN inside building
    const firstJson = await first.json();
    const storedFirst = state.passes.get(firstJson.pass.id);
    if (storedFirst) storedFirst.status = 'CHECKED_IN';
    const dupCheckedIn = await postJson({
      action: 'GENERATE',
      visitorName: 'Nguyễn Minh Quân',
      phoneNumber: '0912345678',
      validHours: 2,
    });
    expect(dupCheckedIn.status).toBe(409);
    if (storedFirst) storedFirst.status = 'ACTIVE';

    // Fill up to 10 active passes
    const names = [
      'Lê Hoàng Nam',
      'Phạm Gia Bảo',
      'Võ Thanh Tùng',
      'Đặng Thu Hà',
      'Bùi Quốc Khánh',
      'Đỗ Ngọc Anh',
      'Hồ Minh Trí',
      'Ngô Quỳnh Như',
      'Dương Hải Đăng',
    ];
    for (const n of names) {
      const r = await postJson({ action: 'GENERATE', visitorName: n, validHours: 4 });
      expect(r.status).toBe(200);
    }

    // 11th active pass must be rejected (409)
    const eleventh = await postJson({ action: 'GENERATE', visitorName: 'Trương Vô Kỵ', validHours: 4 });
    expect(eleventh.status).toBe(409);
  });

  it('enforces state machine traps on CHECK_IN, CHECK_OUT, VERIFY, and CANCEL/DELETE permissions', async () => {
    mockRequireAuth.mockResolvedValueOnce(ownerSession('CH-06'));
    const created = await postJson({ action: 'GENERATE', visitorName: 'Phạm Văn Bình', validHours: 4 });
    expect(created.status).toBe(200);
    const { pass } = await created.json();

    // Empty VERIFY rejected with 400
    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const emptyVerify = await postJson({ action: 'VERIFY', qrCode: '   ' });
    expect(emptyVerify.status).toBe(400);

    // CHECK_OUT before CHECK_IN rejected with 400
    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const earlyCheckout = await postJson({ action: 'CHECK_OUT', passId: pass.id });
    expect(earlyCheckout.status).toBe(400);

    // Other resident cannot CANCEL CH-06's pass (403)
    mockRequireAuth.mockResolvedValueOnce(ownerSession('BS08-CH08'));
    const otherCancel = await postJson({ action: 'CANCEL', passId: pass.id });
    expect(otherCancel.status).toBe(403);

    // Admin checks in guest -> second check-in rejected (400)
    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const ci1 = await postJson({ action: 'CHECK_IN', passId: pass.id });
    expect(ci1.status).toBe(200);

    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const ci2 = await postJson({ action: 'CHECK_IN', passId: pass.id });
    expect(ci2.status).toBe(400);

    // Neither owner nor admin can delete a CHECKED_IN pass (409)
    mockRequireAuth.mockResolvedValueOnce(ownerSession('CH-06'));
    const ownerDelCheckedIn = await postJson({ action: 'CANCEL', passId: pass.id });
    expect(ownerDelCheckedIn.status).toBe(409);

    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const adminDelCheckedIn = await postJson({ action: 'DELETE', passId: pass.id });
    expect(adminDelCheckedIn.status).toBe(409);

    // Check out -> then owner can cancel/delete via DELETE endpoint
    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const co1 = await postJson({ action: 'CHECK_OUT', passId: pass.id });
    expect(co1.status).toBe(200);

    // Double check-out rejected (400)
    mockRequireAuth.mockResolvedValueOnce(adminSession());
    const co2 = await postJson({ action: 'CHECK_OUT', passId: pass.id });
    expect(co2.status).toBe(400);

    // Resident can cancel their own non-checked-in pass via DELETE
    mockRequireAuth.mockResolvedValueOnce(ownerSession('CH-06'));
    const delRes = await visitorDelete(new Request(`http://localhost/api/visitor?id=${pass.id}`, { method: 'DELETE' }));
    expect(delRes.status).toBe(200);
  });

  it('computes effective EXPIRED status and CHECKED_IN overstay accurately in realtime', () => {
    const now = Date.now();
    const past = new Date(now - 60_000).toISOString();
    const future = new Date(now + 60_000).toISOString();

    expect(getEffectiveVisitorPassStatus({ status: 'ACTIVE', validUntil: past }, now)).toBe('EXPIRED');
    expect(getEffectiveVisitorPassStatus({ status: 'ACTIVE', validUntil: future }, now)).toBe('ACTIVE');
    expect(getEffectiveVisitorPassStatus({ status: 'CHECKED_IN', validUntil: past }, now)).toBe('CHECKED_IN');
    expect(isVisitorPassOverstay({ status: 'CHECKED_IN', validUntil: past }, now)).toBe(true);
    expect(isVisitorPassOverstay({ status: 'CHECKED_IN', validUntil: future }, now)).toBe(false);
    expect(isVisitorPassOverstay({ status: 'ACTIVE', validUntil: past }, now)).toBe(false);
    expect(getVisitorNoteValidationError('<b>test</b>')).toBeTruthy();
    expect(getVisitorNoteValidationError('Thăm gia đình buổi chiều')).toBeNull();
  });
});
