import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FACILITY_OPERATING_HOURS,
  validateBookingDateAndSlot,
  withSlotLock,
} from '@/lib/bookingValidation';
import { getVietnamNow } from '@/lib/realtimeClock';

const mockRequireAuth = vi.fn();
const mockGetAuthenticatedUser = vi.fn();
const mockListApartmentMembersDb = vi.fn();
const mockUpsertApartmentMemberDb = vi.fn();
const mockRemoveApartmentMemberDb = vi.fn();
const mockUpdateUserProfileDb = vi.fn();

const dbMocks = {
  usersWithCccd: [] as any[],
  membersWithCccd: [] as any[],
  smartDevicesUpserted: [] as any[],
};

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/auth', () => ({
  getAuthenticatedUser: () => mockGetAuthenticatedUser(),
}));

vi.mock('@/lib/server/userDb', () => ({
  listApartmentMembersDb: (...args: unknown[]) => mockListApartmentMembersDb(...args),
  upsertApartmentMemberDb: (...args: unknown[]) => mockUpsertApartmentMemberDb(...args),
  updateApartmentMemberDb: vi.fn().mockResolvedValue([]),
  removeApartmentMemberDb: (...args: unknown[]) => mockRemoveApartmentMemberDb(...args),
  findUserByIdentifierDb: vi.fn().mockResolvedValue(null),
  updateUserProfileDb: (...args: unknown[]) => mockUpdateUserProfileDb(...args),
}));

vi.mock('@/lib/server/ekycDb', () => ({
  submitEkycRequestDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: vi.fn((table: string) => {
      if (table === 'users') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              limit: async () => ({
                data: dbMocks.usersWithCccd.filter((u) => u.id_card_no === val),
                error: null,
              }),
            }),
            or: async () => ({ data: [], error: null }),
          }),
        };
      }
      if (table === 'apartment_members') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              limit: async () => ({
                data: dbMocks.membersWithCccd.filter((m) => m.id_card === val),
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'smart_devices') {
        return {
          upsert: async (rows: any[]) => {
            dbMocks.smartDevicesUpserted.push(...rows);
            return { error: null };
          },
        };
      }
      if (table === 'smart_guest_pins') {
        return {
          upsert: async () => ({ error: null }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
      };
    }),
  },
}));

import { POST as familyPost, DELETE as familyDelete } from '@/app/api/user/family/route';
import { POST as smartHomePost } from '@/app/api/smarthome/route';
import { POST as updateCccdPost } from '@/app/api/user/updateCccd/route';
import { POST as facilityBookingPost } from '@/app/api/facilities/bookings/route';
import { POST as serviceBookingPost } from '@/app/api/resident-services/route';

const ownerGuard = {
  ok: true,
  session: {
    authUserId: 'auth-owner-6',
    role: 'OWNER',
    apartment_code: 'CH-06',
    email: 'owner6@skyline.vn',
    profile: {
      id: 'user-owner-6',
      fullname: 'Trần Hữu Lực',
      phone: '0364967082',
      email: 'owner6@skyline.vn',
      id_card_no: '067204000961',
    },
  },
};

function postReq(url: string, body: Record<string, unknown>) {
  return new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Comprehensive traps: Booking/Slots, Family, SmartHome, Duplicate CCCD', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMocks.usersWithCccd = [];
    dbMocks.membersWithCccd = [];
    dbMocks.smartDevicesUpserted = [];
    mockListApartmentMembersDb.mockResolvedValue([]);
    mockUpsertApartmentMemberDb.mockResolvedValue([]);
    mockUpdateUserProfileDb.mockResolvedValue({
      id: 'user-owner-6',
      fullname: 'Trần Hữu Lực',
      id_number: '067204000961',
      id_date: '2021-05-10',
      id_place: 'Cục Cảnh sát QLHC về TTXH',
    });
  });

  it('rejects past date, >30 days future, invalid slot range, outside operating hours, and past today slot', async () => {
    const fakeNow = new Date('2026-12-20T15:30:00+07:00');
    const today = getVietnamNow(fakeNow).dateIso;
    const yesterday = '2026-12-19';
    const farFuture = '2027-02-25';

    expect(
      validateBookingDateAndSlot({
        bookingDate: yesterday,
        timeSlot: '18:00 - 20:00',
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).reason
    ).toBe('PAST_DATE');

    expect(
      validateBookingDateAndSlot({
        bookingDate: farFuture,
        timeSlot: '18:00 - 20:00',
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).reason
    ).toBe('TOO_FAR_DATE');

    expect(
      validateBookingDateAndSlot({
        bookingDate: today,
        timeSlot: '20:00 - 18:00',
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).reason
    ).toBe('INVALID_SLOT');

    expect(
      validateBookingDateAndSlot({
        bookingDate: '2026-12-21',
        timeSlot: '07:00 - 09:00', // Sauna opens at 09:00
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).reason
    ).toBe('OUTSIDE_HOURS');

    expect(
      validateBookingDateAndSlot({
        bookingDate: today,
        timeSlot: '14:00 - 16:00', // Already started before 15:30
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).reason
    ).toBe('PAST_SLOT');

    expect(
      validateBookingDateAndSlot({
        bookingDate: today,
        timeSlot: '18:00 - 20:00',
        operatingHours: FACILITY_OPERATING_HOURS['fac-sauna'],
        now: fakeNow,
      }).ok
    ).toBe(true);

    // Verify API routes reject bad facility & service bookings with 400
    mockRequireAuth.mockResolvedValue(ownerGuard);
    const badFacRes = await facilityBookingPost(
      postReq('http://localhost/api/facilities/bookings', {
        facilityId: 'fac-sauna',
        bookingDate: '2020-01-01',
        timeSlot: '18:00 - 20:00',
      })
    );
    expect(badFacRes.status).toBe(400);

    const badSrvRes = await serviceBookingPost(
      postReq('http://localhost/api/resident-services', {
        serviceId: 'srv-car-detailing', // closes at 19:30
        packageId: 'pkg-car-moto',
        scheduledDate: '2026-12-25',
        scheduledTimeSlot: '19:00 - 20:30',
      })
    );
    expect(badSrvRes.status).toBe(400);
  });

  it('serializes concurrent slot bookings cleanly via withSlotLock', async () => {
    const order: string[] = [];
    await Promise.all([
      withSlotLock('fac:fac-sauna:2026-12-25', async () => {
        order.push('start-1');
        await new Promise((r) => setTimeout(r, 25));
        order.push('end-1');
      }),
      withSlotLock('fac:fac-sauna:2026-12-25', async () => {
        order.push('start-2');
        order.push('end-2');
      }),
    ]);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2']);
  });

  it('traps invalid family member inputs, duplicate phone/CCCD with owner or members, and blocks deleting owner', async () => {
    mockRequireAuth.mockResolvedValue(ownerGuard);

    // Invalid name / phone / plate -> 400
    const badName = await familyPost(
      postReq('http://localhost/api/user/family', { fullName: '12345', phone: '0912345678' })
    );
    expect(badName.status).toBe(400);

    const badPlate = await familyPost(
      postReq('http://localhost/api/user/family', {
        fullName: 'Nguyễn Thị Hoa',
        phone: '0912345678',
        licensePlate: 'BAD!!!',
      })
    );
    expect(badPlate.status).toBe(400);

    // Duplicate phone with owner -> 409
    const dupOwnerPhone = await familyPost(
      postReq('http://localhost/api/user/family', {
        fullName: 'Nguyễn Thị Hoa',
        phone: '0364967082',
      })
    );
    expect(dupOwnerPhone.status).toBe(409);

    // Duplicate member already in apartment -> 409
    mockListApartmentMembersDb.mockResolvedValueOnce([
      { id: 'mem-1', fullName: 'Trần Thị Mai', phone: '0912345678', idCard: '079095001234', role: 'Family' },
    ]);
    const dupMember = await familyPost(
      postReq('http://localhost/api/user/family', {
        fullName: 'Trần Thị Mai',
        phone: '0912345678',
      })
    );
    expect(dupMember.status).toBe(409);

    // Deleting owner -> 403
    const delOwner = await familyDelete(
      new Request('http://localhost/api/user/family', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ memberId: 'user-owner-6' }),
      })
    );
    expect(delOwner.status).toBe(403);
  });

  it('traps invalid SmartHome switch commands, unsafe AC temp, cross-apartment IDOR, and invalid door PINs', async () => {
    mockRequireAuth.mockResolvedValue(ownerGuard);

    // Unsafe AC temp 45°C -> 400
    const hotAc = await smartHomePost(
      postReq('http://localhost/api/smarthome', {
        devices: [{ id: 'dev-ac-ch-06', name: 'AC PK', device_type: 'ac', status: 'on', set_value: 45 }],
      })
    );
    expect(hotAc.status).toBe(400);

    // Cross-apartment device IDOR -> 403
    const idorDev = await smartHomePost(
      postReq('http://localhost/api/smarthome', {
        devices: [{ id: 'dev-lock-bs08-ch08', name: 'Door Other', device_type: 'door', status: 'unlocked', set_value: 0 }],
      })
    );
    expect(idorDev.status).toBe(403);

    // Invalid light status -> 400
    const badLight = await smartHomePost(
      postReq('http://localhost/api/smarthome', {
        devices: [{ id: 'dev-light-living-ch-06', name: 'Đèn PK', device_type: 'light', status: 'explode', set_value: 100 }],
      })
    );
    expect(badLight.status).toBe(400);

    // Invalid guest door PIN (not 6 digits) -> 400
    const badPin = await smartHomePost(
      postReq('http://localhost/api/smarthome', {
        guestPin: { id: 'pin-1', pin: '123', expiresAt: new Date(Date.now() + 3600_000).toISOString() },
      })
    );
    expect(badPin.status).toBe(400);

    // Valid switch update -> 200
    const goodSwitch = await smartHomePost(
      postReq('http://localhost/api/smarthome', {
        devices: [{ id: 'dev-ac-ch-06', name: 'AC PK', device_type: 'ac', status: 'on', set_value: 24 }],
      })
    );
    expect(goodSwitch.status).toBe(200);
  });

  it('blocks duplicate CCCD owned by another resident (409) while allowing self-update (200)', async () => {
    mockGetAuthenticatedUser.mockResolvedValue(ownerGuard.session);

    // Another resident already holds CCCD 079092001122
    dbMocks.usersWithCccd = [
      { id: 'user-other-99', email: 'other@skyline.vn', phone: '0988777666', id_card_no: '079092001122' },
    ];
    const dupRes = await updateCccdPost(
      postReq('http://localhost/api/user/updateCccd', {
        number: '079092001122',
        fullName: 'Trần Hữu Lực',
      })
    );
    expect(dupRes.status).toBe(409);
    const dupJson = await dupRes.json();
    expect(dupJson.code).toBe('DUPLICATE_CCCD');

    // Own CCCD 067204000961 belongs to self -> allowed (200)
    dbMocks.usersWithCccd = [
      { id: 'user-owner-6', email: 'owner6@skyline.vn', phone: '0364967082', id_card_no: '067204000961' },
    ];
    const selfRes = await updateCccdPost(
      postReq('http://localhost/api/user/updateCccd', {
        number: '067204000961',
        fullName: 'Trần Hữu Lực',
      })
    );
    expect(selfRes.status).toBe(200);
  });
});
