import { EnrolledFaceProfile, FaceBiometricSamples } from './biometricFaceEngine';
export type { EnrolledFaceProfile, FaceBiometricSamples } from './biometricFaceEngine';
import { FaceEnrollmentRecord } from './db/schema';

const faceEnrollCache: FaceEnrollmentRecord[] = [];

export function getAllEnrolledFaceProfiles(): EnrolledFaceProfile[] {
  const seen = new Set<string>();
  const list: EnrolledFaceProfile[] = [];

  faceEnrollCache.forEach(p => {
    const uid = typeof p.userId === 'string' ? p.userId : '';
    const hasValidDescriptor = Array.isArray(p.descriptor) && p.descriptor.length === 128 && p.descriptor.some(v => v !== 0);
    if (uid && !seen.has(uid) && hasValidDescriptor) {
      seen.add(uid);
      list.push({
        userId: uid,
        fullName: p.fullName || '',
        phone: p.phone || '',
        apartmentCode: p.apartmentCode || '',
        avatarUrl: p.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.fullName || 'User')}&background=1C2533&color=C5A880`,
        faceScore: Number(p.faceScore || 99),
        descriptor: p.descriptor,
        samples: p.samples as any || { front: '', left: '', right: '', smile: '' },
        enrolledAt: p.enrolledAt,
        status: p.status,
      });
    }
  });
  return list;
}

export function getEnrolledFaceProfile(userId: string): EnrolledFaceProfile | null {
  if (typeof userId !== 'string' || !userId.trim()) return null;
  const clean = userId.toLowerCase().trim();
  const trimmed = userId.trim();
  const rec = faceEnrollCache.find(p =>
    (typeof p.userId === 'string' && p.userId.toLowerCase() === clean) ||
    (typeof p.phone === 'string' && p.phone.trim() === trimmed)
  );
  if (!rec) return null;
  const hasValidDescriptor = Array.isArray(rec.descriptor) && rec.descriptor.length === 128 && rec.descriptor.some(v => v !== 0);
  const samplesObj = (rec.samples && typeof rec.samples === 'object') ? rec.samples as any : { front: '', left: '', right: '', smile: '' };
  const hasSamples = Boolean(samplesObj.front || samplesObj.left || samplesObj.right || samplesObj.smile);
  if (!hasValidDescriptor && !hasSamples) return null;

  return {
    userId: rec.userId,
    fullName: rec.fullName || '',
    phone: rec.phone || '',
    apartmentCode: rec.apartmentCode || '',
    avatarUrl: rec.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(rec.fullName || 'User')}&background=1C2533&color=C5A880`,
    faceScore: Number(rec.faceScore || 99),
    descriptor: Array.isArray(rec.descriptor) ? rec.descriptor : [],
    samples: samplesObj,
    enrolledAt: rec.enrolledAt,
    status: rec.status,
  };
}

export function normalizeEnrolledFaceProfile(profile: unknown): EnrolledFaceProfile | null {
  if (!profile || typeof profile !== 'object') return null;
  const raw = profile as Record<string, any>;
  const userId =
    typeof raw.userId === 'string' && raw.userId.trim()
      ? raw.userId.trim()
      : typeof raw.user_id === 'string'
      ? raw.user_id.trim()
      : '';
  if (!userId) return null;

  const rawStatus = String(raw.status || '').trim().toUpperCase();
  const normalizedStatus: EnrolledFaceProfile['status'] =
    rawStatus === 'ACTIVE' || rawStatus === 'APPROVED' || rawStatus === 'VERIFIED'
      ? 'ACTIVE'
      : rawStatus === 'PENDING_OWNER'
      ? 'PENDING_OWNER'
      : rawStatus === 'PENDING'
      ? 'PENDING'
      : rawStatus === 'REVOKED' || rawStatus === 'REJECTED'
      ? 'REVOKED'
      : 'PENDING';

  const rawSamples = raw.samples && typeof raw.samples === 'object' ? raw.samples : {};
  const fullName = raw.fullName ?? raw.full_name ?? '';
  const enrolledAtRaw = raw.enrolledAt ?? raw.enrolled_at ?? raw.updated_at ?? raw.created_at ?? '';

  return {
    userId,
    fullName,
    phone: raw.phone ?? '',
    apartmentCode: raw.apartmentCode ?? raw.apartment_code ?? '',
    avatarUrl:
      raw.avatarUrl ??
      raw.avatar_url ??
      `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName || 'User')}&background=1C2533&color=C5A880`,
    faceScore: Number(raw.faceScore ?? raw.face_score ?? 99),
    descriptor: Array.isArray(raw.descriptor) ? raw.descriptor : [],
    samples: {
      front: rawSamples.front || '',
      left: rawSamples.left || '',
      right: rawSamples.right || '',
      smile: rawSamples.smile || '',
    },
    enrolledAt: typeof enrolledAtRaw === 'string' ? enrolledAtRaw : '',
    status: normalizedStatus,
  };
}

export function saveEnrolledFaceProfile(
  profile: EnrolledFaceProfile | Record<string, any>,
  options?: { silent?: boolean }
): boolean {
  const normalized = normalizeEnrolledFaceProfile(profile);
  if (!normalized) return false;

  const rec: FaceEnrollmentRecord = {
    userId: normalized.userId,
    fullName: normalized.fullName,
    phone: normalized.phone,
    apartmentCode: normalized.apartmentCode,
    avatarUrl: normalized.avatarUrl,
    faceScore: normalized.faceScore,
    descriptor: normalized.descriptor,
    samples: normalized.samples,
    enrolledAt: normalized.enrolledAt,
    status: normalized.status,
  };

  const idx = faceEnrollCache.findIndex(p => p.userId === normalized.userId);
  if (idx >= 0) {
    faceEnrollCache[idx] = rec;
  } else {
    faceEnrollCache.push(rec);
  }

  if (!options?.silent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_faceid_enrolled', { detail: rec }));
  }
  return true;
}

export function updateEnrolledFaceStatus(userId: string, status: 'ACTIVE' | 'PENDING' | 'PENDING_OWNER' | 'REVOKED'): EnrolledFaceProfile | null {
  const idx = faceEnrollCache.findIndex(p => p.userId === userId);
  if (idx < 0) return null;

  faceEnrollCache[idx] = { ...faceEnrollCache[idx], status };
  const updatedRec = faceEnrollCache[idx];
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_faceid_enrolled', { detail: updatedRec }));
  }

  return {
    userId: updatedRec.userId,
    fullName: updatedRec.fullName,
    phone: updatedRec.phone,
    apartmentCode: updatedRec.apartmentCode || '',
    avatarUrl: updatedRec.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(updatedRec.fullName)}&background=1C2533&color=C5A880`,
    faceScore: updatedRec.faceScore || 99,
    descriptor: updatedRec.descriptor,
    samples: updatedRec.samples as any || { front: '', left: '', right: '', smile: '' },
    enrolledAt: updatedRec.enrolledAt,
    status: updatedRec.status,
  };
}

export function removeEnrolledFaceProfile(userId: string): void {
  const idx = faceEnrollCache.findIndex(p => p.userId === userId);
  if (idx >= 0) faceEnrollCache.splice(idx, 1);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skyline_faceid_enrolled', { detail: { userId, removed: true } }));
  }
}
