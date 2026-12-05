import 'server-only';

/**
 * Loại bỏ các ký tự điều khiển bộ lọc PostgREST (.or / .and) như dấu phẩy, ngoặc đơn, ngoặc kép, dấu sao
 * để ngăn chặn hoàn toàn lỗ hổng PostgREST Filter Injection trên kết nối supabaseAdmin.
 */
export function sanitizePostgrestValue(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[,()"'\\*:]/g, '');
}

const MAX_DEFAULT_IMAGE_BYTES = 1_600_000; // ~1.5 MB

/**
 * Kiểm tra đầu vào ảnh đại diện / CCCD an toàn:
 * - Chấp nhận chuỗi rỗng (xóa ảnh), đường dẫn tĩnh nội bộ (/...), URL https://...,
 *   hoặc chuỗi data:image/(jpeg|jpg|png|webp);base64,... dưới ngưỡng dung lượng cho phép.
 */
export function validateSafeImageInput(
  raw: unknown,
  maxBytes = MAX_DEFAULT_IMAGE_BYTES
): { ok: true; value: string } | { ok: false; message: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Định dạng dữ liệu hình ảnh không hợp lệ.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }

  if (Buffer.byteLength(trimmed, 'utf8') > maxBytes * 1.45) {
    return { ok: false, message: 'Dung lượng ảnh vượt quá giới hạn 1.5MB cho phép.' };
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || /[<>"']/.test(trimmed)) {
      return { ok: false, message: 'Đường dẫn ảnh nội bộ không hợp lệ.' };
    }
    return { ok: true, value: trimmed };
  }

  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return { ok: false, message: 'Chỉ chấp nhận đường dẫn ảnh HTTPS an toàn.' };
      }
      return { ok: true, value: trimmed };
    } catch {
      return { ok: false, message: 'URL hình ảnh không hợp lệ.' };
    }
  }

  const dataMatch = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataMatch) {
    const cleanB64 = dataMatch[2].replace(/\s+/g, '');
    const approxBytes = Math.floor((cleanB64.length * 3) / 4);
    if (approxBytes > maxBytes) {
      return { ok: false, message: 'Dung lượng ảnh tải lên vượt quá 1.5MB.' };
    }
    const mime = dataMatch[1].toLowerCase() === 'jpg' ? 'jpeg' : dataMatch[1].toLowerCase();
    return { ok: true, value: `data:image/${mime};base64,${cleanB64}` };
  }

  return {
    ok: false,
    message: 'Chỉ chấp nhận ảnh định dạng JPEG, PNG, WEBP hoặc liên kết HTTPS hợp lệ.',
  };
}
