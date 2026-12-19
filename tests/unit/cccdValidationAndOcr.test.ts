import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  isValidCccdNumber,
  getCccdValidationError,
  getFullNameValidationError,
  getEmailValidationError,
  getLicensePlateValidationError,
  getDobValidationError,
  getIdDateValidationError,
  getPlaceTextValidationError,
} from '@/lib/validationUtils';

const { mockRequireAuth, mockCheckRateLimit, mockParseCccdWithGeminiVision } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockCheckRateLimit: vi.fn(),
  mockParseCccdWithGeminiVision: vi.fn(),
}));

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock('@/lib/server/rateLimit', () => ({
  checkRateLimit: mockCheckRateLimit,
}));

vi.mock('@/lib/geminiClient', () => ({
  parseCccdWithGeminiVision: mockParseCccdWithGeminiVision,
}));

import { POST as ocrCccdPost } from '@/app/api/ai/ocr-cccd/route';

function makePngDataUrl(width: number, height: number, fillByte: number, sizeBytes = 20000): string {
  const buf = Buffer.alloc(sizeBytes, fillByte);
  buf[0] = 0x89;
  buf[1] = 0x50;
  buf[2] = 0x4e;
  buf[3] = 0x47;
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return 'data:image/png;base64,' + buf.toString('base64');
}

describe('CCCD & Profile Validation Utilities', () => {
  it('validates Vietnamese 12-digit CCCD structure strictly', () => {
    expect(isValidCccdNumber('067204000961')).toBe(true);
    expect(isValidCccdNumber('079204001234')).toBe(true);
    expect(getCccdValidationError('067204000961')).toBeNull();

    // Too short
    expect(isValidCccdNumber('06720400')).toBe(false);
    expect(getCccdValidationError('06720400')).toContain('12');

    // Invalid province prefix (000 or > 096)
    expect(isValidCccdNumber('000204000961')).toBe(false);
    expect(isValidCccdNumber('999204000961')).toBe(false);
    expect(getCccdValidationError('999204000961')).toContain('001');

    // All identical digits
    expect(isValidCccdNumber('111111111111')).toBe(false);
    expect(isValidCccdNumber('000000000000')).toBe(false);

    // Invalid century/gender 4th digit (> 5)
    expect(isValidCccdNumber('079904001234')).toBe(false);
  });

  it('validates full name, email, license plate, DOB, issue date, and places', () => {
    expect(getFullNameValidationError('TRẦN HỮU LỰC')).toBeNull();
    expect(getFullNameValidationError('Lực')).not.toBeNull();
    expect(getFullNameValidationError('Trần Lực 123')).not.toBeNull();
    expect(getFullNameValidationError('Trần @@@')).not.toBeNull();

    expect(getEmailValidationError('huuluc04@gmail.com')).toBeNull();
    expect(getEmailValidationError('invalid-email')).not.toBeNull();
    expect(getEmailValidationError('abc@localhost')).not.toBeNull();

    expect(getLicensePlateValidationError('')).toBeNull();
    expect(getLicensePlateValidationError('51K-889.99')).toBeNull();
    expect(getLicensePlateValidationError('59P1-886.79')).toBeNull();
    expect(getLicensePlateValidationError('ABC-XYZ')).not.toBeNull();

    expect(getDobValidationError('2004-08-18')).toBeNull();
    expect(getDobValidationError('31/02/2000')).not.toBeNull();
    expect(getDobValidationError('2099-01-01')).not.toBeNull();
    expect(getDobValidationError('1890-01-01')).not.toBeNull();

    expect(getIdDateValidationError('2022-08-18', '2004-08-18')).toBeNull();
    expect(getIdDateValidationError('2099-01-01', '2004-08-18')).not.toBeNull();
    expect(getIdDateValidationError('2010-05-01', '2004-08-18')).not.toBeNull();
    expect(getIdDateValidationError('2002-01-01', '2004-08-18')).not.toBeNull();

    expect(getPlaceTextValidationError('Cục Cảnh sát QLHC về TTXH', 'Nơi cấp', 'Issue place')).toBeNull();
    expect(getPlaceTextValidationError('ab', 'Nơi cấp', 'Issue place')).not.toBeNull();
    expect(getPlaceTextValidationError('TP <script>', 'Quê quán', 'Hometown')).not.toBeNull();
  });
});

describe('POST /api/ai/ocr-cccd strict authenticity guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: { authUserId: 'user-owner-1', role: 'OWNER', apartment_code: 'CH-06' },
    });
    mockCheckRateLimit.mockResolvedValue(true);
  });

  it('rejects square / portrait / low-res non-card images with 400', async () => {
    const squareAvatar = makePngDataUrl(500, 500, 1);
    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: squareAvatar }),
      }) as any
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(mockParseCccdWithGeminiVision).not.toHaveBeenCalled();
  });

  it('rejects identical front and back images with 400 DUPLICATE_SIDES', async () => {
    const img = makePngDataUrl(800, 500, 7);
    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: img, backImage: img }),
      }) as any
    );
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('DUPLICATE_SIDES');
  });

  it('rejects random landscape photos (not a CCCD) with 422 NOT_A_CCCD', async () => {
    const randomFront = makePngDataUrl(800, 500, 2);
    const randomBack = makePngDataUrl(800, 500, 3);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: false,
      isValidBackCccd: false,
      detectedFrontSide: 'OTHER',
      detectedBackSide: 'OTHER',
      frontReadable: false,
      backReadable: false,
      frontBackSameImage: false,
      frontBackConsistent: false,
      frontIssue: 'Ảnh mặt trước không phải thẻ CCCD Việt Nam.',
      backIssue: '',
      rejectionReason: 'Ảnh mặt trước không phải thẻ CCCD Việt Nam.',
      idNumber: '',
      fullName: '',
      dob: '',
      gender: '1',
      pob: '',
      residence: '',
      province: '',
      idDate: '',
      idPlace: '',
      confidence: 0,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: randomFront, backImage: randomBack }),
      }) as any
    );
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('NOT_A_CCCD');
  });

  it('rejects swapped front and back sides with 422 SWAPPED_SIDES', async () => {
    const backUploadedAsFront = makePngDataUrl(800, 500, 14);
    const frontUploadedAsBack = makePngDataUrl(800, 500, 15);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: false,
      isValidBackCccd: false,
      detectedFrontSide: 'BACK',
      detectedBackSide: 'FRONT',
      frontReadable: true,
      backReadable: true,
      frontBackSameImage: false,
      frontBackConsistent: true,
      frontIssue: 'Ô Mặt Trước đang chứa ảnh Mặt Sau.',
      backIssue: 'Ô Mặt Sau đang chứa ảnh Mặt Trước.',
      rejectionReason: 'Tải ngược vị trí 2 mặt thẻ.',
      idNumber: '067204000961',
      fullName: 'TRẦN HỮU LỰC',
      dob: '2004-08-18',
      gender: '1',
      pob: 'Quảng Trị',
      residence: 'TP. Hồ Chí Minh',
      province: 'TP. Hồ Chí Minh',
      idDate: '2022-08-15',
      idPlace: 'Cục Cảnh sát QLHC về TTXH',
      confidence: 0,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: backUploadedAsFront, backImage: frontUploadedAsBack }),
      }) as any
    );
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('SWAPPED_SIDES');
  });

  it('rejects blurry/glare back side even when front is valid with 422 BLURRY_BACK', async () => {
    const front = makePngDataUrl(800, 500, 16);
    const blurryBack = makePngDataUrl(800, 500, 17);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: true,
      isValidBackCccd: true,
      detectedFrontSide: 'FRONT',
      detectedBackSide: 'BACK',
      frontReadable: true,
      backReadable: false,
      frontBackSameImage: false,
      frontBackConsistent: true,
      frontIssue: '',
      backIssue: 'Ảnh Mặt Sau bị lóa sáng không đọc rõ ngày cấp.',
      rejectionReason: '',
      idNumber: '067204000961',
      fullName: 'TRẦN HỮU LỰC',
      dob: '2004-08-18',
      gender: '1',
      pob: 'Quảng Trị',
      residence: 'TP. Hồ Chí Minh',
      province: 'TP. Hồ Chí Minh',
      idDate: '',
      idPlace: '',
      confidence: 0,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: front, backImage: blurryBack }),
      }) as any
    );
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('BLURRY_BACK');
  });

  it('rejects mismatched front & back cards (MRZ mismatch) with 422 SIDES_MISMATCH', async () => {
    const frontA = makePngDataUrl(800, 500, 18);
    const backB = makePngDataUrl(800, 500, 19);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: true,
      isValidBackCccd: true,
      detectedFrontSide: 'FRONT',
      detectedBackSide: 'BACK',
      frontReadable: true,
      backReadable: true,
      frontBackSameImage: false,
      frontBackConsistent: false,
      frontIssue: '',
      backIssue: '',
      rejectionReason: 'Mã MRZ trên Mặt Sau không khớp số CCCD ở Mặt Trước.',
      idNumber: '067204000961',
      fullName: 'TRẦN HỮU LỰC',
      dob: '2004-08-18',
      gender: '1',
      pob: 'Quảng Trị',
      residence: 'TP. Hồ Chí Minh',
      province: 'TP. Hồ Chí Minh',
      idDate: '2022-08-15',
      idPlace: 'Cục Cảnh sát QLHC về TTXH',
      confidence: 0,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: frontA, backImage: backB }),
      }) as any
    );
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('SIDES_MISMATCH');
  });

  it('rejects valid front + invalid back side with 422 NOT_A_CCCD', async () => {
    const front = makePngDataUrl(800, 500, 4);
    const fakeBack = makePngDataUrl(800, 500, 5);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: true,
      isValidBackCccd: false,
      detectedFrontSide: 'FRONT',
      detectedBackSide: 'OTHER',
      frontReadable: true,
      backReadable: false,
      frontBackSameImage: false,
      frontBackConsistent: true,
      frontIssue: '',
      backIssue: 'Ảnh mặt sau không phải mặt sau thẻ CCCD gắn chip.',
      rejectionReason: 'Ảnh mặt sau không phải mặt sau thẻ CCCD gắn chip.',
      idNumber: '067204000961',
      fullName: 'TRẦN HỮU LỰC',
      dob: '2004-08-18',
      gender: '1',
      pob: 'Quảng Trị',
      residence: 'TP. Hồ Chí Minh',
      province: 'TP. Hồ Chí Minh',
      idDate: '',
      idPlace: '',
      confidence: 0,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: front, backImage: fakeBack }),
      }) as any
    );
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('NOT_A_CCCD');
  });

  it('accepts verified dual-side CCCD photos with valid extracted fields', async () => {
    const front = makePngDataUrl(800, 500, 10);
    const back = makePngDataUrl(800, 500, 11);
    mockParseCccdWithGeminiVision.mockResolvedValueOnce({
      isValidFrontCccd: true,
      isValidBackCccd: true,
      detectedFrontSide: 'FRONT',
      detectedBackSide: 'BACK',
      frontReadable: true,
      backReadable: true,
      frontBackSameImage: false,
      frontBackConsistent: true,
      frontIssue: '',
      backIssue: '',
      rejectionReason: '',
      idNumber: '067204000961',
      fullName: 'TRẦN HỮU LỰC',
      dob: '2004-08-18',
      gender: '1',
      pob: 'Triệu Trạch, Triệu Phong, Quảng Trị',
      residence: 'TP. Hồ Chí Minh',
      province: 'TP. Hồ Chí Minh',
      idDate: '2022-08-15',
      idPlace: 'Cục Cảnh sát QLHC về TTXH',
      confidence: 99,
    });

    const res = await ocrCccdPost(
      new Request('http://localhost/api/ai/ocr-cccd', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ frontImage: front, backImage: back }),
      }) as any
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.idNumber).toBe('067204000961');
    expect(json.data.fullName).toBe('TRẦN HỮU LỰC');
  });
});
