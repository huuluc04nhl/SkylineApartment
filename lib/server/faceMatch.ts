import 'server-only';

export const DESCRIPTOR_MODEL = 'face-api-resnet128-v1' as const;
export const DESCRIPTOR_LENGTH = 128;

// Chuẩn L2 hợp lệ cho vector đặc trưng ResNet-128 chuẩn hóa (quanh 1.0, cho phép sai số hợp lý)
const MIN_L2_NORM = 0.2;
const MAX_L2_NORM = 3.0;

export type DescriptorValidationResult =
  | { valid: true; vector: number[]; norm: number }
  | { valid: false; reason: string };

export function validateDescriptor(v: unknown): DescriptorValidationResult {
  if (!Array.isArray(v) || v.length !== DESCRIPTOR_LENGTH) {
    return { valid: false, reason: 'INVALID_LENGTH' };
  }

  let sumSq = 0;
  const clean: number[] = new Array(DESCRIPTOR_LENGTH);

  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
    const num = v[i];
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      return { valid: false, reason: 'NON_FINITE_ELEMENT' };
    }
    clean[i] = num;
    sumSq += num * num;
  }

  if (sumSq === 0) {
    return { valid: false, reason: 'ALL_ZERO_VECTOR' };
  }

  const norm = Math.sqrt(sumSq);
  if (norm < MIN_L2_NORM || norm > MAX_L2_NORM) {
    return { valid: false, reason: 'INVALID_L2_NORM' };
  }

  return { valid: true, vector: clean, norm };
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== DESCRIPTOR_LENGTH || b.length !== DESCRIPTOR_LENGTH) {
    return Number.POSITIVE_INFINITY;
  }
  let sumSq = 0;
  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
    const diff = a[i] - b[i];
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq);
}

/**
 * Scale-invariant Cosine Similarity between two 128-D face descriptors.
 * Essential because raw @vladmandic/face-api descriptors have L2 norm ~0.58-0.65 (not 1.0),
 * which shrinks raw Euclidean distance by ~0.6x and can let strangers slip under 0.50 if unchecked.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== DESCRIPTOR_LENGTH || b.length !== DESCRIPTOR_LENGTH) {
    return -1;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return -1;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function getFaceMatchMaxDistance(): number {
  const raw = Number.parseFloat(process.env.FACE_MATCH_MAX_DISTANCE || '0.5');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.5;
}

export function getFaceMatch1NMaxDistance(): number {
  const raw = Number.parseFloat(process.env.FACE_MATCH_1N_MAX_DISTANCE || '0.42');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.42;
}

export function getFaceMatchMinCosine(mode: '1:1' | '1N' = '1:1'): number {
  const envVal =
    mode === '1N'
      ? process.env.FACE_MATCH_1N_MIN_COSINE || '0.85'
      : process.env.FACE_MATCH_1_1_MIN_COSINE || '0.80';
  const raw = Number.parseFloat(envVal);
  return Number.isFinite(raw) && raw > 0 && raw < 1 ? raw : mode === '1N' ? 0.85 : 0.8;
}

export function getDuplicateFaceMaxDistance(): number {
  const raw = Number.parseFloat(process.env.FACE_DUPLICATE_MAX_DISTANCE || '0.45');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.45;
}

export function getAmbiguityMinMargin(): number {
  const raw = Number.parseFloat(process.env.FACE_AMBIGUITY_MIN_MARGIN || '0.08');
  return Number.isFinite(raw) && raw >= 0 ? raw : 0.08;
}

export interface DuplicateCandidateRow {
  user_id?: string | null;
  auth_user_id?: string | null;
  phone?: string | null;
  email?: string | null;
  full_name?: string | null;
  apartment_code?: string | null;
  descriptor?: unknown;
  metadata?: unknown;
}

/**
 * Checks whether the candidate face vectors already belong to a DIFFERENT user account.
 * Prevents the same physical person from enrolling identical biometrics under multiple resident accounts.
 */
export function findDuplicateFaceEnrollment(
  candidateVecs: number[][],
  existingRows: DuplicateCandidateRow[],
  excludeSelf: {
    userId?: string | null;
    authUserId?: string | null;
    phone?: string | null;
    email?: string | null;
  }
): {
  duplicate: boolean;
  matchedRow?: DuplicateCandidateRow;
  minDistance: number;
} {
  const dupThreshold = getDuplicateFaceMaxDistance();
  const selfUserId = (excludeSelf.userId || '').trim();
  const selfAuthId = (excludeSelf.authUserId || '').trim();
  const selfPhone = (excludeSelf.phone || '').trim();
  const selfEmail = (excludeSelf.email || '').trim().toLowerCase();

  let bestRow: DuplicateCandidateRow | undefined;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const row of existingRows) {
    const rUser = (row.user_id || '').trim();
    const rAuth = (row.auth_user_id || '').trim();
    const rPhone = (row.phone || '').trim();
    const rEmail = (row.email || '').trim().toLowerCase();

    const isSameAccount =
      (Boolean(selfUserId) && rUser === selfUserId) ||
      (Boolean(selfAuthId) && rAuth === selfAuthId) ||
      (Boolean(selfPhone) && rPhone === selfPhone) ||
      (Boolean(selfEmail) && rEmail === selfEmail);

    if (isSameAccount) continue;

    const meta = (row.metadata ?? null) as {
      descriptorsByAngle?: Partial<Record<'front' | 'left' | 'right' | 'smile', unknown>>;
    } | null;

    const m = matchEnrollment(candidateVecs, {
      descriptor: row.descriptor,
      descriptorsByAngle: meta?.descriptorsByAngle ?? null,
    });

    if (m.minDistance <= dupThreshold && m.minDistance < bestDist) {
      bestDist = m.minDistance;
      bestRow = row;
    }
  }

  return {
    duplicate: Boolean(bestRow),
    matchedRow: bestRow,
    minDistance: bestDist,
  };
}

/**
 * Điểm phần trăm CHỈ dùng để hiển thị giao diện: clamp((1 - d / 0.6) * 100, 0, 100)
 */
export function distanceToDisplayPercent(d: number): number {
  if (!Number.isFinite(d)) return 0;
  const pct = (1 - d / 0.6) * 100;
  const clamped = Math.min(100, Math.max(0, pct));
  return Math.round(clamped * 100) / 100;
}

export interface EnrollmentVectorsInput {
  descriptor?: unknown;
  descriptorsByAngle?: Partial<Record<'front' | 'left' | 'right' | 'smile', unknown>> | null;
}

export function matchEnrollment(
  liveVecs: number[][],
  enrollment: EnrollmentVectorsInput,
  options?: { mode?: '1:1' | '1N' }
): {
  minDistance: number;
  maxDistance: number;
  bestCosine: number;
  minCosine: number;
  passed: boolean;
  displayScore: number;
} {
  const mode = options?.mode || '1:1';
  const threshold = mode === '1N' ? getFaceMatch1NMaxDistance() : getFaceMatchMaxDistance();
  const minCosineThreshold = getFaceMatchMinCosine(mode);

  const frontCandidates: number[][] = [];
  const allCandidates: number[][] = [];

  const mainCheck = validateDescriptor(enrollment.descriptor);
  if (mainCheck.valid) {
    allCandidates.push(mainCheck.vector);
    frontCandidates.push(mainCheck.vector);
  }

  if (enrollment.descriptorsByAngle && typeof enrollment.descriptorsByAngle === 'object') {
    for (const key of ['front', 'left', 'right', 'smile'] as const) {
      const check = validateDescriptor(enrollment.descriptorsByAngle[key]);
      if (check.valid) {
        allCandidates.push(check.vector);
        if (key === 'front' || key === 'smile') {
          frontCandidates.push(check.vector);
        }
      }
    }
  }

  if (liveVecs.length === 0 || allCandidates.length === 0) {
    return {
      minDistance: Number.POSITIVE_INFINITY,
      maxDistance: Number.POSITIVE_INFINITY,
      bestCosine: -1,
      minCosine: -1,
      passed: false,
      displayScore: 0,
    };
  }

  let overallMin = Number.POSITIVE_INFINITY;
  let worstBestDistance = 0;
  let overallBestCosine = -1;
  let worstBestCosine = 1;

  for (let idx = 0; idx < liveVecs.length; idx++) {
    const live = liveVecs[idx];
    const liveCheck = validateDescriptor(live);
    if (!liveCheck.valid) {
      return {
        minDistance: Number.POSITIVE_INFINITY,
        maxDistance: Number.POSITIVE_INFINITY,
        bestCosine: -1,
        minCosine: -1,
        passed: false,
        displayScore: 0,
      };
    }

    // Trong chế độ 1:N, vector nhìn thẳng (idx === 0) phải khớp trực tiếp với nhóm góc chính diện (front/smile/composite),
    // tránh người lạ ăn may khớp vào 1 góc nghiêng nhiễu (left/right).
    const pool =
      mode === '1N' && idx === 0 && frontCandidates.length > 0 ? frontCandidates : allCandidates;

    let bestForLive = Number.POSITIVE_INFINITY;
    let bestCosForLive = -1;
    for (const cand of pool) {
      const dist = euclideanDistance(liveCheck.vector, cand);
      const cos = cosineSimilarity(liveCheck.vector, cand);
      if (dist < bestForLive) bestForLive = dist;
      if (cos > bestCosForLive) bestCosForLive = cos;
    }

    if (bestForLive < overallMin) overallMin = bestForLive;
    if (bestForLive > worstBestDistance) worstBestDistance = bestForLive;
    if (bestCosForLive > overallBestCosine) overallBestCosine = bestCosForLive;
    if (bestCosForLive < worstBestCosine) worstBestCosine = bestCosForLive;
  }

  // Cho phép góc quay (turn) trong 1:N nới nhẹ +0.03 khoảng cách / -0.02 cosine so với góc thẳng,
  // nhưng góc thẳng (overallMin) và tất cả góc phải đạt chuẩn chặt chống false-accept người lạ.
  const maxAllowedForTurn = mode === '1N' ? threshold + 0.03 : threshold;
  const minCosAllowedForTurn = mode === '1N' ? Math.max(0.8, minCosineThreshold - 0.02) : minCosineThreshold;

  const passed =
    overallMin <= threshold &&
    worstBestDistance <= maxAllowedForTurn &&
    overallBestCosine >= minCosineThreshold &&
    worstBestCosine >= minCosAllowedForTurn;

  return {
    minDistance: overallMin,
    maxDistance: worstBestDistance,
    bestCosine: Number(overallBestCosine.toFixed(4)),
    minCosine: Number(worstBestCosine.toFixed(4)),
    passed,
    displayScore: distanceToDisplayPercent(overallMin),
  };
}

export function computeAverageDescriptor(vectors: number[][]): number[] {
  const avg = new Array<number>(DESCRIPTOR_LENGTH).fill(0);
  if (vectors.length === 0) return avg;

  for (const vec of vectors) {
    for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
      avg[i] += vec[i] / vectors.length;
    }
  }

  let sumSq = 0;
  for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
    sumSq += avg[i] * avg[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm > 0) {
    for (let i = 0; i < DESCRIPTOR_LENGTH; i++) {
      avg[i] /= norm;
    }
  }
  return avg;
}
