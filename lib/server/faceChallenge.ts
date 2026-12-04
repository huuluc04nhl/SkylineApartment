import 'server-only';
import crypto from 'crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';

const CHALLENGE_PREFIX = 'SKYLINE_FACE_CHALLENGE_V1.';

export type FaceChallengeAction = 'turn_left' | 'turn_right';

export interface FaceChallengePayload {
  jti: string;
  actions: ['front', FaceChallengeAction];
  iat: number;
  exp: number;
}

function getChallengeSecret(): string {
  const secret = (
    process.env.FACE_CHALLENGE_SECRET ||
    process.env.RESIDENT_CARD_SECRET ||
    ''
  ).trim();
  if (secret.length < 32) {
    throw new Error(
      'Thiếu hoặc sai biến môi trường FACE_CHALLENGE_SECRET / RESIDENT_CARD_SECRET (tối thiểu 32 ký tự).'
    );
  }
  return secret;
}

export function signFaceChallengeToken(
  params?: { actions?: ['front', FaceChallengeAction]; ttlSeconds?: number; jti?: string }
): {
  token: string;
  payload: FaceChallengePayload;
  issuedAt: string;
  expiresAt: string;
  expiresIn: number;
} {
  const ttlSeconds = params?.ttlSeconds ?? 60;
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + ttlSeconds;
  const secondAction: FaceChallengeAction =
    crypto.randomInt(0, 2) === 0 ? 'turn_left' : 'turn_right';
  const payload: FaceChallengePayload = {
    jti: params?.jti || crypto.randomUUID(),
    actions: params?.actions || ['front', secondAction],
    iat,
    exp,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getChallengeSecret())
    .update(encodedPayload)
    .digest('base64url');

  return {
    token: `${CHALLENGE_PREFIX}${encodedPayload}.${sig}`,
    payload,
    issuedAt: new Date(iat * 1000).toISOString(),
    expiresAt: new Date(exp * 1000).toISOString(),
    expiresIn: ttlSeconds,
  };
}

export function verifyFaceChallengeToken(
  rawToken: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
):
  | { valid: true; payload: FaceChallengePayload }
  | { valid: false; reason: 'INVALID_FORMAT' | 'INVALID_SIGNATURE' | 'EXPIRED' } {
  const clean = (rawToken || '').trim();
  if (!clean.startsWith(CHALLENGE_PREFIX)) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  const body = clean.slice(CHALLENGE_PREFIX.length);
  const parts = body.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getChallengeSecret())
    .update(encodedPayload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  let payload: FaceChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  if (
    !payload ||
    typeof payload.jti !== 'string' ||
    !payload.jti.trim() ||
    !Array.isArray(payload.actions) ||
    payload.actions.length !== 2 ||
    payload.actions[0] !== 'front' ||
    (payload.actions[1] !== 'turn_left' && payload.actions[1] !== 'turn_right') ||
    typeof payload.exp !== 'number'
  ) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }

  if (payload.exp <= nowEpochSeconds) {
    return { valid: false, reason: 'EXPIRED' };
  }

  return { valid: true, payload };
}

export async function issueFaceChallengeDb(userHint?: string | null): Promise<{
  challengeToken: string;
  actions: ['front', FaceChallengeAction];
  expiresAt: string;
  expiresIn: number;
}> {
  const signed = signFaceChallengeToken({ ttlSeconds: 60 });
  const { error } = await supabaseAdmin.from('face_challenges').insert({
    jti: signed.payload.jti,
    user_hint: userHint ? userHint.trim().slice(0, 120) : null,
    issued_at: signed.issuedAt,
    expires_at: signed.expiresAt,
    used_at: null,
  });

  if (error) {
    throw new Error(`Supabase face_challenges insert error: ${error.message}`);
  }

  return {
    challengeToken: signed.token,
    actions: signed.payload.actions,
    expiresAt: signed.expiresAt,
    expiresIn: signed.expiresIn,
  };
}

export async function consumeFaceChallengeDb(
  rawToken: string
): Promise<
  | { ok: true; payload: FaceChallengePayload }
  | { ok: false; reason: 'INVALID_FORMAT' | 'INVALID_SIGNATURE' | 'EXPIRED' | 'REPLAYED_OR_MISSING' }
> {
  const verified = verifyFaceChallengeToken(rawToken);
  if (!verified.valid) {
    return { ok: false, reason: verified.reason };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabaseAdmin
    .from('face_challenges')
    .update({ used_at: nowIso })
    .eq('jti', verified.payload.jti)
    .is('used_at', null)
    .gt('expires_at', nowIso)
    .select('jti')
    .maybeSingle();

  if (error || !data) {
    return { ok: false, reason: 'REPLAYED_OR_MISSING' };
  }

  return { ok: true, payload: verified.payload };
}
