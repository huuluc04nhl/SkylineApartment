import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRequireAuth = vi.fn();
const mockGetApartmentByCodeDb = vi.fn();
const mockCreateApartmentDb = vi.fn();
const mockAssignApartmentResidentDb = vi.fn();
const mockRegisterOwnerUserDb = vi.fn();
const mockCheckDuplicateCccdDb = vi.fn();

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/apartmentDb', () => ({
  listApartmentsDb: vi.fn().mockResolvedValue([]),
  getApartmentByCodeDb: (...args: unknown[]) => mockGetApartmentByCodeDb(...args),
  createApartmentDb: (...args: unknown[]) => mockCreateApartmentDb(...args),
  updateApartmentDb: vi.fn(async (_c: string, p: unknown) => p),
  deleteApartmentDb: vi.fn().mockResolvedValue(true),
  assignApartmentResidentDb: (...args: unknown[]) => mockAssignApartmentResidentDb(...args),
}));

vi.mock('@/lib/server/userDb', () => ({
  registerOwnerUserDb: (...args: unknown[]) => mockRegisterOwnerUserDb(...args),
}));

vi.mock('@/lib/server/cccdGuard', () => ({
  checkDuplicateCccdDb: (...args: unknown[]) => mockCheckDuplicateCccdDb(...args),
}));

import { POST as aptPost } from '@/app/api/apartments/route';
import { POST as handoverPost } from '@/app/api/user/handover/route';

const adminGuard = {
  ok: true,
  session: {
    authUserId: 'admin-1',
    role: 'ADMIN',
    email: 'admin@skyline.vn',
    apartment_code: null,
    profile: { id: 'admin-1', full_name: 'Ban Quản Lý Skyline', fullname: 'Ban Quản Lý Skyline', role: 'ADMIN' },
  },
};

const jsonReq = (url: string, body: Record<string, unknown>) =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('Apartment creation & key handover flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue(adminGuard);
    mockCheckDuplicateCccdDb.mockResolvedValue({ conflict: false });
    mockCreateApartmentDb.mockImplementation(async (input: Record<string, unknown>) => ({ ...input }));
    mockRegisterOwnerUserDb.mockResolvedValue({
      id: 'user-owner-999',
      username: '0912345678',
      fullname: 'Trần Văn Minh',
      phone: '0912345678',
      email: 'minh@skyline.vn',
      id_number: '079092005566',
      apartment_code: 'BS08-17-CH-05',
    });
    mockAssignApartmentResidentDb.mockImplementation(async (params: Record<string, unknown>) => ({
      apt_code: params.aptCode,
      status: 'OCCUPIED',
      owner_id: params.ownerId,
      handover_date: params.handoverDate,
      handover_protocol: params.protocolCode,
    }));
  });

  it('creates an apartment on any valid BS block & normalizes legacy A/B tower and DD/MM/YYYY date', async () => {
    mockGetApartmentByCodeDb.mockResolvedValueOnce(null);
    const res = await aptPost(
      jsonReq('http://localhost/api/apartments', {
        apt_code: 'BS09-17-CH-22',
        tower: 'B',
        towerName: 'The Tropical BS-09',
        block_id: 886,
        floor_number: 17,
        apt_type: '2PN',
        clear_area: 78.5,
        wall_area: 83.2,
        bedrooms: 2,
        bathrooms: 2,
        price_billion: 4.85,
        handover_date: '29/12/2026',
      })
    );

    expect(res.status).toBe(201);
    expect(mockCreateApartmentDb).toHaveBeenCalledTimes(1);
    const createdArg = mockCreateApartmentDb.mock.calls[0][0];
    expect(createdArg.tower_code).toBe('BS-09');
    expect(createdArg.block_id).toBe(886);
    expect(createdArg.floor_number).toBe(17);
    expect(createdArg.handover_date).toBe('2026-12-29');
  });

  it('auto-creates a synthesized vacant floor-plan unit on handover and normalizes DD/MM/YYYY dates to ISO', async () => {
    mockGetApartmentByCodeDb.mockResolvedValueOnce(null);

    const res = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'BS08-17-CH-05',
        fullName: 'Trần Văn Minh',
        phone: '0912345678',
        email: 'minh@skyline.vn',
        idCard: '079092005566',
        dob: '15/06/1992',
        pob: 'TP. Hồ Chí Minh',
        handoverProtocol: {
          protocolCode: 'BBBG-SKYLINE-BS08-17-CH-05-20261229',
          handoverDate: '29/12/2026',
          keysCount: 3,
          cardsCount: 2,
          initialElectricMeter: 15,
          initialWaterMeter: 1.5,
        },
        unitMeta: {
          towerCode: 'BS-08',
          floorNumber: 17,
          aptType: '2PN',
          typeLabel: '2 Phòng Ngủ - 2WC',
          area: 72,
          wallArea: 77.8,
          bedrooms: 2,
          bathrooms: 2,
          priceBillion: 4.5,
        },
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    // Apartment must be created before registering owner so FK constraints pass
    expect(mockCreateApartmentDb).toHaveBeenCalledTimes(1);
    expect(mockCreateApartmentDb.mock.calls[0][0].apt_code).toBe('BS08-17-CH-05');
    expect(mockCreateApartmentDb.mock.calls[0][0].tower_code).toBe('BS-08');
    expect(mockCreateApartmentDb.mock.calls[0][0].floor_number).toBe(17);

    // Dates must be normalized to Postgres ISO YYYY-MM-DD
    expect(mockRegisterOwnerUserDb).toHaveBeenCalledWith(
      expect.objectContaining({ dob: '1992-06-15', apartmentCode: 'BS08-17-CH-05' })
    );
    expect(mockAssignApartmentResidentDb).toHaveBeenCalledWith(
      expect.objectContaining({
        aptCode: 'BS08-17-CH-05',
        ownerId: 'user-owner-999',
        handoverDate: '2026-12-29',
      })
    );
  });

  it('rejects unknown apartment without unitMeta (404) and skips auto-create on duplicate CCCD (409)', async () => {
    mockGetApartmentByCodeDb.mockResolvedValueOnce(null);
    const notFound = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'UNKNOWN-99',
        fullName: 'Trần Văn Minh',
        phone: '0912345678',
        idCard: '079092005566',
      })
    );
    expect(notFound.status).toBe(404);
    expect(mockCreateApartmentDb).not.toHaveBeenCalled();

    mockGetApartmentByCodeDb.mockResolvedValueOnce(null);
    mockCheckDuplicateCccdDb.mockResolvedValueOnce({ conflict: true, message: 'Số CCCD đã tồn tại.' });
    const dupRes = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'BS08-17-CH-05',
        fullName: 'Trần Văn Minh',
        phone: '0912345678',
        idCard: '079092005566',
        unitMeta: { towerCode: 'BS-08', floorNumber: 17 },
      })
    );
    expect(dupRes.status).toBe(409);
    expect(mockCreateApartmentDb).not.toHaveBeenCalled();
  });
});
