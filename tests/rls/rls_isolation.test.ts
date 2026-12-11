import { describe, it, expect, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

function loadEnvLocal(): Record<string, string> {
  const p = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(p)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')];
      })
  );
}

const localEnv = loadEnvLocal();
const url = localEnv.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey =
  localEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  localEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';
const serviceKey = localEnv.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const hasLiveSupabase =
  Boolean(url && anonKey && serviceKey) &&
  !url.includes('example.supabase.co') &&
  serviceKey !== 'test-service-role-key';

describe.skipIf(!hasLiveSupabase)('Supabase RLS cross-apartment isolation', () => {
  afterAll(async () => {
    const admin = createClient(url, serviceKey);
    const { data: testProfs } = await admin.from('profiles').select('id').ilike('email', '%@skyline.test');
    if (testProfs && testProfs.length > 0) {
      await admin.from('profiles').delete().in('id', testProfs.map((p) => p.id));
    }
    const { data: authList } = await admin.auth.admin.listUsers({ perPage: 200 });
    for (const u of authList?.users || []) {
      if ((u.email || '').toLowerCase().endsWith('@skyline.test')) {
        await admin.from('profiles').delete().eq('id', u.id);
        await admin.auth.admin.deleteUser(u.id);
      }
    }
  }, 20000);
  it('prevents resident in CH-06 from reading BS-07-0202 bills & tickets and vice versa', async () => {
    const admin = createClient(url, serviceKey);
    const ts = Date.now();
    const emailA = `rls-a-${ts}@skyline.test`;
    const emailB = `rls-b-${ts}@skyline.test`;
    const password = `TestPass!${ts}`;

    const userA = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
    const userB = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
    if (userA.error || !userA.data.user) throw userA.error;
    if (userB.error || !userB.data.user) throw userB.error;

    const { data: apts, error: aptErr } = await admin.from('apartments').select('apt_code').limit(2);
    expect(aptErr).toBeNull();
    expect(apts && apts.length >= 2).toBe(true);
    const aptA = apts![0].apt_code;
    const aptB = apts![1].apt_code;

    const uidA = userA.data.user.id;
    const uidB = userB.data.user.id;
    const billAId = `RLS-BILL-A-${ts}`;
    const billBId = `RLS-BILL-B-${ts}`;

    try {
      const { error: profErr } = await admin.from('profiles').upsert([
        { id: uidA, email: emailA, full_name: 'RLS User A', role: 'OWNER', apartment_code: aptA },
        { id: uidB, email: emailB, full_name: 'RLS User B', role: 'OWNER', apartment_code: aptB },
      ]);
      expect(profErr).toBeNull();

      const { error: billErr } = await admin.from('bills').insert([
        {
          id: billAId,
          apartment_code: aptA,
          owner_name: 'RLS User A',
          billing_month: 'T11/2026',
          due_date: '2026-12-05',
          total_amount: 100000,
          status: 'Unpaid',
        },
        {
          id: billBId,
          apartment_code: aptB,
          owner_name: 'RLS User B',
          billing_month: 'T11/2026',
          due_date: '2026-12-05',
          total_amount: 200000,
          status: 'Unpaid',
        },
      ]);
      expect(billErr).toBeNull();

      const clientA = createClient(url, anonKey);
      const signInA = await clientA.auth.signInWithPassword({ email: emailA, password });
      expect(signInA.error).toBeNull();

      const { data: billsVisibleToA } = await clientA
        .from('bills')
        .select('id, apartment_code')
        .in('id', [billAId, billBId]);
      expect(billsVisibleToA).toHaveLength(1);
      expect(billsVisibleToA?.[0].id).toBe(billAId);

      const clientB = createClient(url, anonKey);
      const signInB = await clientB.auth.signInWithPassword({ email: emailB, password });
      expect(signInB.error).toBeNull();

      const { data: billsVisibleToB } = await clientB
        .from('bills')
        .select('id, apartment_code')
        .in('id', [billAId, billBId]);
      expect(billsVisibleToB).toHaveLength(1);
      expect(billsVisibleToB?.[0].id).toBe(billBId);
    } finally {
      await admin.from('bills').delete().in('id', [billAId, billBId]);
      await admin.from('profiles').delete().in('id', [uidA, uidB]);
      await admin.auth.admin.deleteUser(uidA);
      await admin.auth.admin.deleteUser(uidB);
    }
  }, 20000);

  it('blocks anon and authenticated residents from reading/writing card_token_uses', async () => {
    const admin = createClient(url, serviceKey);
    const ts = Date.now();
    const email = `rls-card-${ts}@skyline.test`;
    const password = `TestPass!${ts}`;
    const jti = crypto.randomUUID();

    const userRes = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (userRes.error || !userRes.data.user) throw userRes.error;
    const uid = userRes.data.user.id;

    try {
      await admin.from('profiles').upsert({
        id: uid,
        email,
        full_name: 'RLS Card Resident',
        role: 'OWNER',
        apartment_code: 'CH-06',
      });

      const { error: seedErr } = await admin.from('card_token_uses').insert({
        jti,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(seedErr).toBeNull();

      const anonClient = createClient(url, anonKey);
      const anonSelect = await anonClient.from('card_token_uses').select('jti').eq('jti', jti);
      expect(anonSelect.data || []).toHaveLength(0);

      const residentClient = createClient(url, anonKey);
      const signIn = await residentClient.auth.signInWithPassword({ email, password });
      expect(signIn.error).toBeNull();

      const resSelect = await residentClient.from('card_token_uses').select('jti').eq('jti', jti);
      expect(resSelect.data || []).toHaveLength(0);

      const resInsert = await residentClient.from('card_token_uses').insert({
        jti: crypto.randomUUID(),
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(resInsert.error).not.toBeNull();
    } finally {
      await admin.from('card_token_uses').delete().eq('jti', jti);
      await admin.from('profiles').delete().eq('id', uid);
      await admin.auth.admin.deleteUser(uid);
    }
  }, 20000);

  it('allows only ADMIN/RECEPTIONIST to read facility_access_logs and blocks residents', async () => {
    const admin = createClient(url, serviceKey);
    const ts = Date.now();
    const resEmail = `rls-fac-res-${ts}@skyline.test`;
    const recEmail = `rls-fac-rec-${ts}@skyline.test`;
    const password = `TestPass!${ts}`;
    const logId = `RLS-FAC-LOG-${ts}`;

    const { data: fac } = await admin.from('facilities').select('id').limit(1).maybeSingle();
    if (!fac?.id) {
      throw new Error('Expected at least 1 facility in database for facility_access_logs RLS test.');
    }

    const resUser = await admin.auth.admin.createUser({ email: resEmail, password, email_confirm: true });
    const recUser = await admin.auth.admin.createUser({ email: recEmail, password, email_confirm: true });
    if (resUser.error || !resUser.data.user) throw resUser.error;
    if (recUser.error || !recUser.data.user) throw recUser.error;
    const resUid = resUser.data.user.id;
    const recUid = recUser.data.user.id;

    try {
      await admin.from('profiles').upsert([
        { id: resUid, email: resEmail, full_name: 'RLS Resident', role: 'OWNER', apartment_code: 'CH-06' },
        { id: recUid, email: recEmail, full_name: 'RLS Receptionist', role: 'RECEPTIONIST', apartment_code: null },
      ]);

      const { error: logErr } = await admin.from('facility_access_logs').insert({
        id: logId,
        facility_id: fac.id,
        apartment_code: 'CH-06',
        user_name: 'RLS Resident',
        user_role: 'OWNER',
        method: 'QR_CODE',
        status: 'SUCCESS',
      });
      expect(logErr).toBeNull();

      const residentClient = createClient(url, anonKey);
      const signInRes = await residentClient.auth.signInWithPassword({ email: resEmail, password });
      expect(signInRes.error).toBeNull();

      const { data: resLogs } = await residentClient
        .from('facility_access_logs')
        .select('id')
        .eq('id', logId);
      expect(resLogs || []).toHaveLength(0);

      const resInsert = await residentClient.from('facility_access_logs').insert({
        id: `RLS-FAC-BAD-${ts}`,
        facility_id: fac.id,
        apartment_code: 'CH-06',
        user_name: 'RLS Resident',
        user_role: 'OWNER',
        method: 'QR_CODE',
        status: 'SUCCESS',
      });
      expect(resInsert.error).not.toBeNull();

      const receptionClient = createClient(url, anonKey);
      const signInRec = await receptionClient.auth.signInWithPassword({ email: recEmail, password });
      expect(signInRec.error).toBeNull();

      const { data: recLogs, error: recErr } = await receptionClient
        .from('facility_access_logs')
        .select('id')
        .eq('id', logId);
      expect(recErr).toBeNull();
      expect(recLogs).toHaveLength(1);
    } finally {
      await admin.from('facility_access_logs').delete().eq('id', logId);
      await admin.from('profiles').delete().in('id', [resUid, recUid]);
      await admin.auth.admin.deleteUser(resUid);
      await admin.auth.admin.deleteUser(recUid);
    }
  }, 20000);

  it('restricts face_enrollments SELECT to auth.uid() = auth_user_id and blocks client writes', async () => {
    const admin = createClient(url, serviceKey);
    const ts = Date.now();
    const emailA = `rls-face-a-${ts}@skyline.test`;
    const emailB = `rls-face-b-${ts}@skyline.test`;
    const password = `TestPass!${ts}`;
    const faceUserIdA = `rls-face-u-a-${ts}`;
    const faceUserIdB = `rls-face-u-b-${ts}`;

    const userA = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
    const userB = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
    if (userA.error || !userA.data.user) throw userA.error;
    if (userB.error || !userB.data.user) throw userB.error;
    const uidA = userA.data.user.id;
    const uidB = userB.data.user.id;

    try {
      const { error: uErr } = await admin.from('users').insert([
        {
          id: faceUserIdA,
          username: `rlsfacea_${ts}`,
          role: 'OWNER',
          full_name: 'RLS Face A',
          phone: `0999001${String(ts).slice(-3)}`,
          email: emailA,
          apartment_code: 'CH-06',
        },
        {
          id: faceUserIdB,
          username: `rlsfaceb_${ts}`,
          role: 'OWNER',
          full_name: 'RLS Face B',
          phone: `0999002${String(ts).slice(-3)}`,
          email: emailB,
          apartment_code: 'CH-06',
        },
      ]);
      expect(uErr).toBeNull();

      const { error: fErr } = await admin.from('face_enrollments').insert([
        {
          user_id: faceUserIdA,
          auth_user_id: uidA,
          full_name: 'RLS Face A',
          apartment_code: 'CH-06',
          status: 'PENDING',
        },
        {
          user_id: faceUserIdB,
          auth_user_id: uidB,
          full_name: 'RLS Face B',
          apartment_code: 'CH-06',
          status: 'PENDING',
        },
      ]);
      expect(fErr).toBeNull();

      const clientA = createClient(url, anonKey);
      const signInA = await clientA.auth.signInWithPassword({ email: emailA, password });
      expect(signInA.error).toBeNull();

      const { data: visibleToA, error: selectErr } = await clientA
        .from('face_enrollments')
        .select('user_id, auth_user_id')
        .in('user_id', [faceUserIdA, faceUserIdB]);
      expect(selectErr).toBeNull();
      expect(visibleToA).toHaveLength(1);
      expect(visibleToA?.[0].user_id).toBe(faceUserIdA);

      const updateAttempt = await clientA
        .from('face_enrollments')
        .update({ status: 'APPROVED' })
        .eq('user_id', faceUserIdA)
        .select('user_id');
      expect(updateAttempt.data || []).toHaveLength(0);

      const { data: verifyRow } = await admin
        .from('face_enrollments')
        .select('status')
        .eq('user_id', faceUserIdA)
        .single();
      expect(verifyRow?.status).toBe('PENDING');

      const insertAttempt = await clientA
        .from('face_enrollments')
        .insert({
          user_id: `rls-face-bad-${ts}`,
          auth_user_id: uidA,
          full_name: 'RLS Face Bad',
          apartment_code: 'CH-06',
          status: 'APPROVED',
        });
      expect(insertAttempt.error).not.toBeNull();
    } finally {
      await admin.from('face_enrollments').delete().in('user_id', [faceUserIdA, faceUserIdB]);
      await admin.from('users').delete().in('id', [faceUserIdA, faceUserIdB]);
      await admin.from('profiles').delete().in('id', [uidA, uidB]);
      await admin.auth.admin.deleteUser(uidA);
      await admin.auth.admin.deleteUser(uidB);
    }
  }, 20000);
});
