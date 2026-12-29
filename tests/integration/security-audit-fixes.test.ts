import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sanitizePostgrestValue, validateSafeImageInput } from '@/lib/server/postgrestSafe';
import { signResidentCardToken } from '@/lib/server/cardToken';

const mockRequireAuth = vi.fn();
const mockListBillsWithDetailsDb = vi.fn();
const mockListApartmentMembersDb = vi.fn();
const mockUpsertApartmentMemberDb = vi.fn();

const mockUsersRows: any[] = [];
let mockCardProfile: any = null;

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (roles?: string[]) => mockRequireAuth(roles),
}));

vi.mock('@/lib/server/billingDb', () => ({
  listBillsWithDetailsDb: (...args: unknown[]) => mockListBillsWithDetailsDb(...args),
  listBillsScopedWithDetailsDb: (...args: unknown[]) => mockListBillsWithDetailsDb(...args),
  confirmBillPaidByAdminDb: vi.fn(),
  rejectTransferClaimByAdminDb: vi.fn(),
  publishAllDraftBillsDb: vi.fn(),
}));

vi.mock('@/lib/server/userDb', () => ({
  listApartmentMembersDb: (...args: unknown[]) => mockListApartmentMembersDb(...args),
  upsertApartmentMemberDb: (...args: unknown[]) => mockUpsertApartmentMemberDb(...args),
  updateApartmentMemberDb: vi.fn(),
  removeApartmentMemberDb: vi.fn(),
  findUserByIdentifierDb: vi.fn(),
  updateUserProfileDb: vi.fn(),
}));

vi.mock('@/lib/server/ekycDb', () => ({
  submitEkycRequestDb: vi.fn(),
}));

vi.mock('@/lib/server/communityVotingDb', () => ({
  listCommunityPostsDb: vi.fn().mockResolvedValue([]),
  createCommunityPostDb: vi.fn(async (input: any) => input),
  incrementCommunityPostLikesDb: vi.fn(),
  deleteCommunityPostDb: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: vi.fn((table: string) => {
      if (table === 'users') {
        return {
          select: () => ({
            or: async () => ({ data: mockUsersRows, error: null }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockCardProfile, error: null }),
            }),
          }),
        };
      }
      if (table === 'smart_door_access_logs' || table === 'card_token_uses') {
        return {
          insert: async () => ({ error: null }),
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    }),
  },
}));

import { GET as billingGet } from '@/app/api/billing/route';
import { GET as familyGet, POST as familyPost } from '@/app/api/user/family/route';
import { POST as verifyCardPost } from '@/app/api/access/verify-card/route';
import { POST as communityPost } from '@/app/api/community/route';

describe('Security Audit Hardening — Billing, Family, Card Verification & Input Sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsersRows.length = 0;
    mockCardProfile = null;
    process.env.RESIDENT_CARD_SECRET = 'unit-test-resident-card-secret-32-chars!!';
  });

  it('prevents whole-building bill leak when resident apartment_code is null/empty, and allows TENANT with valid apartment', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-unassigned',
        role: 'OWNER',
        apartment_code: null,
        profile: { id: 'u-unassigned' },
      },
    });

    const emptyRes = await billingGet(new Request('http://localhost/api/billing'));
    expect(emptyRes.status).toBe(200);
    const emptyJson = await emptyRes.json();
    expect(emptyJson.bills).toEqual([]);
    expect(mockListBillsWithDetailsDb).not.toHaveBeenCalled();

    mockListBillsWithDetailsDb.mockResolvedValueOnce({
      bills: [{ id: 'bill-ch06', apartment_code: 'CH-06' }],
      archiveCount: 2,
      recentMonths: ['Tháng 12/2026', 'Tháng 11/2026', 'Tháng 10/2026'],
      scope: 'recent',
    });
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-tenant',
        role: 'TENANT',
        apartment_code: 'CH-06',
        profile: { id: 'user-tenant-1' },
      },
    });

    const tenantRes = await billingGet(new Request('http://localhost/api/billing?aptCode=BS08-CH08'));
    expect(tenantRes.status).toBe(200);
    expect(mockListBillsWithDetailsDb).toHaveBeenCalledWith('CH-06', { scope: 'recent', months: 3 });
  });

  it('blocks TENANT from /api/user/family (403), strips bqlAccounts dump, and blocks cross-apartment hijacking (409)', async () => {
    mockRequireAuth.mockImplementationOnce(async (roles?: string[]) => {
      if (roles && !roles.includes('TENANT')) {
        return { ok: false, response: new Response(JSON.stringify({ success: false }), { status: 403 }) };
      }
      return { ok: true, session: {} };
    });

    const deniedTenant = await familyGet(new Request('http://localhost/api/user/family'));
    expect(deniedTenant.status).toBe(403);

    mockListApartmentMembersDb.mockResolvedValueOnce([]);
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-owner',
        role: 'OWNER',
        apartment_code: 'CH-06',
        profile: { id: 'user-owner-1', fullname: 'Chủ Hộ CH-06', apartment_code: 'CH-06' },
      },
    });

    const ownerGet = await familyGet(new Request('http://localhost/api/user/family?aptCode=BS08-CH08'));
    expect(ownerGet.status).toBe(200);
    const ownerJson = await ownerGet.json();
    expect(ownerJson.apartment_code).toBe('CH-06');
    expect(ownerJson.bqlAccounts).toEqual([]);
    expect(mockListApartmentMembersDb).toHaveBeenCalledWith('CH-06');

    // Hijack attempt: trying to add a TENANT already assigned to BS08-CH08
    mockUsersRows.push({
      id: 'user-other-apt',
      username: '0911222333',
      role: 'TENANT',
      full_name: 'Cư Dân Căn Khác',
      phone: '0911222333',
      apartment_code: 'BS08-CH08',
    });
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-owner',
        role: 'OWNER',
        apartment_code: 'CH-06',
        profile: { id: 'user-owner-1', fullname: 'Chủ Hộ CH-06', apartment_code: 'CH-06' },
      },
    });

    const hijackRes = await familyPost(
      new Request('http://localhost/api/user/family', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accountId: 'user-other-apt', relationship: 'Người nhà' }),
      })
    );
    expect(hijackRes.status).toBe(409);
  });

  it('rejects resident QR card when profile apartment_code was revoked (403 APARTMENT_REVOKED)', async () => {
    const signed = signResidentCardToken({
      userId: 'auth-revoked-user',
      apartmentCode: 'CH-06',
      role: 'TENANT',
    });

    mockCardProfile = {
      id: 'auth-revoked-user',
      role: 'TENANT',
      apartment_code: null,
      full_name: 'Cư Dân Đã Chuyển Đi',
      phone: '0900000088',
    };

    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-reception',
        role: 'RECEPTIONIST',
        email: 'reception@skyline.example.com',
        profile: { full_name: 'Lễ Tân Sảnh' },
      },
    });

    const res = await verifyCardPost(
      new Request('http://localhost/api/access/verify-card', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: signed.token }),
      })
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.status).toBe('APARTMENT_REVOKED');
  });

  it('blocks non-ADMIN from posting official BQL announcements on /api/community (403)', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: {
        authUserId: 'u-owner',
        role: 'OWNER',
        apartment_code: 'CH-06',
        profile: { fullname: 'Cư dân CH-06' },
      },
    });

    const res = await communityPost(
      new Request('http://localhost/api/community', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Thông báo giả mạo BQL',
          content: 'Đóng tiền vào tài khoản lạ',
          category: 'ANNOUNCEMENT',
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('sanitizes PostgREST .or() filter injection characters and validates safe image payloads', () => {
    expect(sanitizePostgrestValue('admin,id.neq.0000(test)*:"\'\\')).toBe('adminid.neq.0000test');

    expect(validateSafeImageInput('javascript:alert(1)').ok).toBe(false);
    expect(validateSafeImageInput('data:text/html;base64,PHNjcmlwdD4=').ok).toBe(false);
    expect(validateSafeImageInput('https://images.unsplash.com/photo-123').ok).toBe(true);
    expect(
      validateSafeImageInput(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      ).ok
    ).toBe(true);
  });
});
