import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRequireAuth = vi.fn();
const mockGetApartmentByCodeDb = vi.fn();
const mockDeleteApartmentDb = vi.fn();
const mockListMeterReadingsDb = vi.fn();
const mockInsertMeterReadingDb = vi.fn();
const mockListParkingSlotsDb = vi.fn();
const mockAssignParkingSlotDb = vi.fn();
const mockGetTicketByIdDb = vi.fn();
const mockDeleteTicketDb = vi.fn();

const bqlMocks = {
  usersWithCccd: [] as any[],
  existingDevice: null as any,
};

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/server/userDb', () => ({
  registerOwnerUserDb: vi.fn().mockResolvedValue({
    id: 'user-new-1',
    username: '0912345678',
    fullname: 'Nguyễn Văn Bàn Giao',
    phone: '0912345678',
    email: 'owner@skyline.vn',
    id_number: '079092005566',
    apartment_code: 'CH-12',
  }),
}));

vi.mock('@/lib/server/apartmentDb', () => ({
  listApartmentsDb: vi.fn().mockResolvedValue([]),
  getApartmentByCodeDb: (...args: unknown[]) => mockGetApartmentByCodeDb(...args),
  createApartmentDb: vi.fn(async (x: any) => x),
  updateApartmentDb: vi.fn(async (_c: string, p: any) => p),
  deleteApartmentDb: (...args: unknown[]) => mockDeleteApartmentDb(...args),
  assignApartmentResidentDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/server/billingDb', () => ({
  listMeterReadingsDb: (...args: unknown[]) => mockListMeterReadingsDb(...args),
  insertMeterReadingDb: (...args: unknown[]) => mockInsertMeterReadingDb(...args),
}));

vi.mock('@/lib/server/parkingDb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/parkingDb')>();
  return {
    ...actual,
    listParkingSlotsDb: (...args: unknown[]) => mockListParkingSlotsDb(...args),
    assignParkingSlotDb: (...args: unknown[]) => mockAssignParkingSlotDb(...args),
  };
});

vi.mock('@/lib/server/communityVotingDb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/communityVotingDb')>();
  return {
    ...actual,
    countEligibleApartmentsDb: vi.fn().mockResolvedValue(20),
    createVotingTopicDb: vi.fn(async (p: any) => ({ id: 'vote-1', ...p })),
  };
});

vi.mock('@/lib/server/ticketDb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/ticketDb')>();
  return {
    ...actual,
    getTicketByIdDb: (...args: unknown[]) => mockGetTicketByIdDb(...args),
    deleteTicketDb: (...args: unknown[]) => mockDeleteTicketDb(...args),
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table === 'users') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              limit: async () => ({
                data: bqlMocks.usersWithCccd.filter((u) => u.id_card_no === val),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'apartment_members') {
        return {
          select: () => ({
            eq: () => ({ limit: async () => ({ data: [], error: null }) }),
          }),
        };
      }
      if (table === 'building_devices') {
        return {
          select: () => ({
            ilike: () => ({
              ilike: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: bqlMocks.existingDevice, error: null }),
                }),
              }),
            }),
          }),
          insert: (row: any) => ({
            select: () => ({ single: async () => ({ data: row, error: null }) }),
          }),
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    }),
  },
}));

import { POST as handoverPost } from '@/app/api/user/handover/route';
import { POST as aptPost, DELETE as aptDelete } from '@/app/api/apartments/route';
import { POST as meterPost } from '@/app/api/billing/meter-ocr/route';
import { POST as parkingPost } from '@/app/api/parking/route';
import { POST as devicesPost } from '@/app/api/devices/route';
import { POST as votingPost } from '@/app/api/voting/route';
import { DELETE as ticketsDelete } from '@/app/api/tickets/route';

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

const jsonReq = (url: string, body: Record<string, unknown>, method = 'POST') =>
  new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('BQL (Admin) validation & security traps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bqlMocks.usersWithCccd = [];
    bqlMocks.existingDevice = null;
    mockRequireAuth.mockResolvedValue(adminGuard);
    mockGetApartmentByCodeDb.mockResolvedValue({ apt_code: 'CH-12', status: 'VACANT', owner_id: null });
    mockDeleteApartmentDb.mockResolvedValue(true);
    mockListMeterReadingsDb.mockResolvedValue([]);
    mockListParkingSlotsDb.mockResolvedValue([]);
  });

  it('traps handover invalid fields, negative meters, and duplicate CCCD (409)', async () => {
    const badCccd = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'CH-12',
        fullName: 'Nguyễn Văn An',
        phone: '0912345678',
        idCard: '000000000000',
      })
    );
    expect(badCccd.status).toBe(400);

    const negMeter = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'CH-12',
        fullName: 'Nguyễn Văn An',
        phone: '0912345678',
        idCard: '079092005566',
        handoverProtocol: { initialElectricMeter: -10 },
      })
    );
    expect(negMeter.status).toBe(400);

    bqlMocks.usersWithCccd = [{ id: 'other-user', email: 'other@skyline.vn', phone: '0988777666', id_card_no: '079092005566' }];
    const dupCccd = await handoverPost(
      jsonReq('http://localhost/api/user/handover', {
        apartmentCode: 'CH-12',
        fullName: 'Nguyễn Văn An',
        phone: '0912345678',
        idCard: '079092005566',
      })
    );
    expect(dupCccd.status).toBe(409);
  });

  it('traps invalid apartment dimensions/tower and blocks deleting OCCUPIED apartment (409)', async () => {
    const badTower = await aptPost(
      jsonReq('http://localhost/api/apartments', { code: 'CH-88', tower: 'BS-99', floor: 10, area: 60 })
    );
    expect(badTower.status).toBe(400);

    mockGetApartmentByCodeDb.mockResolvedValueOnce(null);
    const badArea = await aptPost(
      jsonReq('http://localhost/api/apartments', { code: 'CH-88', tower: 'BS-07', floor: 10, area: 5 })
    );
    expect(badArea.status).toBe(400);

    mockGetApartmentByCodeDb.mockResolvedValueOnce({ apt_code: 'CH-06', status: 'OCCUPIED', owner_id: 'owner-1' });
    const delOccupied = await aptDelete(new Request('http://localhost/api/apartments?code=CH-06', { method: 'DELETE' }));
    expect(delOccupied.status).toBe(409);
  });

  it('traps meter reading lower than previous (400), abnormal spike without confirm (422), and duplicate period reading (409)', async () => {
    mockListMeterReadingsDb.mockResolvedValue([
      { id: 'MTR-1', apartment_code: 'CH-06', meter_type: 'ELECTRIC', reading: 4568, period: '2026-11' },
    ]);

    const lowerReading = await meterPost(
      jsonReq('http://localhost/api/billing/meter-ocr', {
        action: 'save',
        apartment_code: 'CH-06',
        meter_type: 'ELECTRIC',
        reading: 4100,
        confidence: 0.96,
        period: '2026-12',
        is_confirmed: true,
      })
    );
    expect(lowerReading.status).toBe(400);

    const spikeUnconfirmed = await meterPost(
      jsonReq('http://localhost/api/billing/meter-ocr', {
        action: 'save',
        apartment_code: 'CH-06',
        meter_type: 'ELECTRIC',
        reading: 12000,
        confidence: 0.96,
        period: '2026-12',
        is_confirmed: false,
      })
    );
    expect(spikeUnconfirmed.status).toBe(422);

    const dupSamePeriod = await meterPost(
      jsonReq('http://localhost/api/billing/meter-ocr', {
        action: 'save',
        apartment_code: 'CH-06',
        meter_type: 'ELECTRIC',
        reading: 4568,
        confidence: 0.96,
        period: '2026-11',
        is_confirmed: true,
      })
    );
    expect(dupSamePeriod.status).toBe(409);
  });

  it('traps invalid parking plate (400) and duplicate plate across two bays (409)', async () => {
    const badPlate = await parkingPost(
      jsonReq('http://localhost/api/parking', {
        slotCode: 'B2-A09',
        apartmentCode: 'CH-06',
        licensePlate: 'NOT-A-PLATE',
      })
    );
    expect(badPlate.status).toBe(400);

    mockListParkingSlotsDb.mockResolvedValueOnce([
      { slot_code: 'B2-A01', apartment_code: 'CH-06', assigned_license_plate: '51K-889.99', status: 'OCCUPIED' },
    ]);
    const dupPlate = await parkingPost(
      jsonReq('http://localhost/api/parking', {
        slotCode: 'B2-A02',
        apartmentCode: 'BS08-CH08',
        licensePlate: '51K-889.99',
      })
    );
    expect(dupPlate.status).toBe(409);
  });

  it('traps device health_score out of range (400), duplicate device (409), voting past deadline/duplicate options (400), and deleting In_Progress ticket (409)', async () => {
    const badHealth = await devicesPost(
      jsonReq('http://localhost/api/devices', { name: 'Bơm tăng áp P1', location: 'Hầm B2', health_score: 150 })
    );
    expect(badHealth.status).toBe(400);

    bqlMocks.existingDevice = { id: 'dev-1', name: 'Bơm tăng áp P1', location: 'Hầm B2' };
    const dupDev = await devicesPost(
      jsonReq('http://localhost/api/devices', { name: 'Bơm tăng áp P1', location: 'Hầm B2', health_score: 95 })
    );
    expect(dupDev.status).toBe(409);

    const pastVote = await votingPost(
      jsonReq('http://localhost/api/voting', {
        title: 'Biểu quyết lắp đặt trạm sạc EV',
        description: 'Lấy ý kiến cư dân về việc lắp thêm trạm sạc nhanh tầng hầm B2.',
        deadline: '2020-01-01T00:00:00Z',
        options: ['Đồng ý', 'Không đồng ý'],
      })
    );
    expect(pastVote.status).toBe(400);

    const dupVoteOpt = await votingPost(
      jsonReq('http://localhost/api/voting', {
        title: 'Biểu quyết lắp đặt trạm sạc EV',
        description: 'Lấy ý kiến cư dân về việc lắp thêm trạm sạc nhanh tầng hầm B2.',
        deadline: '2027-06-01T00:00:00Z',
        options: ['Đồng ý', 'đồng ý'],
      })
    );
    expect(dupVoteOpt.status).toBe(400);

    mockGetTicketByIdDb.mockResolvedValueOnce({ id: 'TK-99', status: 'In_Progress' });
    const delInProgress = await ticketsDelete(new Request('http://localhost/api/tickets?id=TK-99', { method: 'DELETE' }));
    expect(delInProgress.status).toBe(409);
  });
});
