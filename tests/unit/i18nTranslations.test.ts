import { describe, it, expect, beforeAll } from 'vitest';
import { loadLocaleDictionary, translateString } from '@/lib/languageContext';
import { RESIDENT_SERVICES_CATALOG } from '@/lib/residentServiceStore';
import { detectAiBookingIntent } from '@/lib/aiBookingIntent';

const VN_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;
// Strip standard English/French loanwords & proper names intentionally preserved verbatim
const stripAllowedForeign = (s: string) =>
  s.replace(/Café|à la carte|entrée|Nguyễn Văn An|Trần Hữu Lực/gi, '');

describe('i18n translation coverage for recent updates', () => {
  beforeAll(async () => {
    await loadLocaleDictionary('en');
    await loadLocaleDictionary('vi');
  });

  it('translates every resident service and package cleanly to English without Vietnamese leakage', () => {
    for (const service of RESIDENT_SERVICES_CATALOG) {
      for (const field of [
        service.name,
        service.tagline,
        service.description,
        service.location,
        service.operatingHours,
        service.badge,
      ]) {
        if (!field) continue;
        const translated = translateString(field, 'en');
        expect(stripAllowedForeign(translated), `Missing EN translation for service field: "${field}"`).not.toMatch(VN_DIACRITIC_RE);
      }
      for (const pkg of service.packages) {
        for (const field of [pkg.name, pkg.description, pkg.unit, pkg.estimatedDuration]) {
          if (!field) continue;
          const translated = translateString(field, 'en');
          expect(stripAllowedForeign(translated), `Missing EN translation for package field: "${field}"`).not.toMatch(VN_DIACRITIC_RE);
        }
      }
    }
  });

  it('translates shortened amenity descriptions, hours, and refund policies cleanly to English', () => {
    const samples = [
      'Mở cửa 24/7',
      '09:00 - 21:00 (Theo giờ đặt)',
      '17:00 - 23:00 (Theo ca)',
      'Thảm tập ngoài trời, yên tĩnh',
      'Cây xanh thoáng mát',
      '48°C • Tinh dầu Himalaya',
      '500.000 đ / giờ (phòng riêng)',
      'Miễn phí • Đặt trước',
      '600.000 đ / ca 3 giờ (gồm bếp Weber)',
      'Hoàn Tiền 100% (Hủy Trước Giờ Hẹn > 30 Phút)',
      'Hỗ Trợ Hoàn Tiền 50% (Hủy Sát Giờ Hẹn < 30 Phút)',
      'Không Hoàn Trả (Đã Quá Khung Giờ Đặt Chỗ)',
    ];
    for (const sample of samples) {
      const en = translateString(sample, 'en');
      expect(en, `Failed to translate: "${sample}"`).not.toMatch(VN_DIACRITIC_RE);
    }
  });

  it('translates dynamic server validation & gate access messages cleanly to English', () => {
    const dynamicSamples = [
      'Căn hộ CH-06 đã dùng hết 30/30 lượt vào Phòng Gym Technogym trong Tháng 12/2026.',
      'Khung giờ 18:00 - 20:00 ngày 2026-12-21 đã kín chỗ (1/1 lượt). Khung giờ đã được khóa, vui lòng chọn khung giờ khác.',
      'Khách "Nguyễn Văn An" đã có thẻ mời còn hiệu lực (Mã PIN: 123456). Vui lòng dùng lại mã cũ hoặc hoàn tất/hủy thẻ trước khi tạo mới.',
      'Số CCCD 0792****1234 đã được đăng ký cho một tài khoản cư dân khác trên hệ thống. Mỗi số CCCD chỉ được gắn với 01 cư dân duy nhất.',
      'Biển số xe 51G-123.45 đã được đăng ký tại vị trí đỗ B2-01 (Căn CH-06).',
      'Không thể xóa căn hộ CH-06 đang có cư dân sinh sống (OCCUPIED). Vui lòng hoàn tất thu hồi bàn giao trước khi xóa.',
      'Đã mở cổng Phòng Gym Technogym cho Trần Hữu Lực (Thẻ Cư Dân định danh • Lượt 1/30 trong Tháng 12/2026).',
      'Phòng Gym Technogym hiện đang đóng cửa (Giờ mở cửa: 06:00 - 22:00, hiện tại là 23:15).',
      'Không thể đồng bộ lệnh công tắc lên hệ thống (HTTP 503).',
      'Ghi chú quá dài (260/250 ký tự).',
    ];
    for (const sample of dynamicSamples) {
      const en = translateString(sample, 'en');
      expect(stripAllowedForeign(en), `Dynamic translation leaked Vietnamese: "${sample}" -> "${en}"`).not.toMatch(VN_DIACRITIC_RE);
    }
  });

  it('produces English AI booking replies without Vietnamese characters', () => {
    const facProposal = detectAiBookingIntent('book rooftop bbq tonight for 4 guests');
    expect(facProposal?.replyTextEn).toBeTruthy();
    expect(facProposal?.replyTextEn).not.toMatch(VN_DIACRITIC_RE);

    const srvProposal = detectAiBookingIntent('book housekeeping tomorrow afternoon');
    expect(srvProposal?.replyTextEn).toBeTruthy();
    expect(srvProposal?.replyTextEn).not.toMatch(VN_DIACRITIC_RE);
  });

  it('translates newly added billing archive, visitor verification, apartment, and AI report strings cleanly to English', () => {
    const recentUpdates = [
      'Kho Hóa Đơn Cũ',
      '3 Tháng Gần Nhất',
      'Xem Kho Hóa Đơn Cũ',
      'Thêm Căn Hộ Mới Vào Tòa Nhà',
      'Số CCCD Khách (12 số)',
      'Vào 1 Lần (Mặc định)',
      'Đối Chiếu CCCD Trước Khi Check-In',
      'Trợ Lý Báo Cáo Tài Chính BQL',
      'Danh Sách Ưu Tiên Nhắc Phí',
      'Tổng Hợp Thu Phí Theo Tòa',
      'Điều Phối Sự Cố AI',
      'Rà Soát Hóa Đơn Định Kỳ',
      'Đọc Chỉ Số Đồng Hồ Bằng Hình Ảnh AI',
      'Bắt buộc xác nhận đã đối chiếu CCCD/VNeID bản gốc của khách trước khi Check-In.',
      'Số CCCD đối chiếu tại quầy không khớp với số CCCD chủ hộ đã đăng ký!',
      'Phân Tích AI',
      'Phân Tích AI Ban Quản Lý',
      'Công Nợ Cần Thu',
      'Phiếu Kỹ Thuật Đang Mở',
      'An Ninh & Hồ Sơ Duyệt',
      'Thiết Bị & Bãi Đỗ Xe',
      'Không tìm thấy căn hộ BS08-12-CH-01 trong hệ thống.',
      'Căn hộ BS08-12-CH-22 đã tồn tại.',
      'Hợp lệ: Khách Nguyễn Văn An lên căn CH-06.',
      'Thực hiện bởi: Ban Quản Lý Skyline | Đã đối chiếu CCCD/VNeID (****5566)',
    ];
    for (const sample of recentUpdates) {
      const en = translateString(sample, 'en');
      expect(stripAllowedForeign(en), `Failed to translate recent update: "${sample}" -> "${en}"`).not.toMatch(VN_DIACRITIC_RE);
    }
  });
});
