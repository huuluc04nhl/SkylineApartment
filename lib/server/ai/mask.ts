const PHONE_PATTERN =
  /(?:\+?84|0)(?:[.\-\s]?\d){8,10}\b/g;

const ID_PATTERN = /\b\d{9,12}\b/g;

/**
 * Ẩn thông tin nhạy cảm (số điện thoại, số CCCD/CMND 9-12 chữ số) trước khi gửi qua AI hoặc ghi log.
 */
export function maskPii(text: string): string {
  if (!text) return text;
  return text
    .replace(PHONE_PATTERN, '[PHONE]')
    .replace(ID_PATTERN, '[ID]');
}
