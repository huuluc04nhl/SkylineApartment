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

export function getFaceMatchMaxDistance(): number {
  const raw = Number.parseFloat(process.env.FACE_MATCH_MAX_DISTANCE || '0.5');
  return Number.isFinite(raw) && raw > 0 ? raw : 0.5;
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
  enrollment: EnrollmentVectorsInput
): {
  minDistance: number;
  maxDistance: number;
  passed: boolean;
  displayScore: number;
} {
  const threshold = getFaceMatchMaxDistance();
  const candidates: number[][] = [];

  const mainCheck = validateDescriptor(enrollment.descriptor);
  if (mainCheck.valid) {
    candidates.push(mainCheck.vector);
  }

  if (enrollment.descriptorsByAngle && typeof enrollment.descriptorsByAngle === 'object') {
    for (const key of ['front', 'left', 'right', 'smile'] as const) {
      const check = validateDescriptor(enrollment.descriptorsByAngle[key]);
      if (check.valid) {
        candidates.push(check.vector);
      }
    }
  }

  if (liveVecs.length === 0 || candidates.length === 0) {
    return {
      minDistance: Number.POSITIVE_INFINITY,
      maxDistance: Number.POSITIVE_INFINITY,
      passed: false,
      displayScore: 0,
    };
  }

  let overallMin = Number.POSITIVE_INFINITY;
  let worstBestDistance = 0;

  for (const live of liveVecs) {
    const liveCheck = validateDescriptor(live);
    if (!liveCheck.valid) {
      return {
        minDistance: Number.POSITIVE_INFINITY,
        maxDistance: Number.POSITIVE_INFINITY,
        passed: false,
        displayScore: 0,
      };
    }

    let bestForLive = Number.POSITIVE_INFINITY;
    for (const cand of candidates) {
      const dist = euclideanDistance(liveCheck.vector, cand);
      if (dist < bestForLive) bestForLive = dist;
    }

    if (bestForLive < overallMin) overallMin = bestForLive;
    if (bestForLive > worstBestDistance) worstBestDistance = bestForLive;
  }

  const passed = worstBestDistance <= threshold;
  return {
    minDistance: overallMin,
    maxDistance: worstBestDistance,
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
