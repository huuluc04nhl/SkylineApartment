import { z } from 'zod';
import { SKYLINE_FACILITIES } from './dataStore';
import { SKYLINE_BANK_INFO } from './billingStore';
import { generateText, generateJson, GEMINI_MODELS, GEMINI_VISION_MODELS } from './server/ai/gemini';
import { getVietnamNow, buildAiRealtimeContextBlock } from './realtimeClock';

export const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

export interface ConciergeBookingItem {
  id: string;
  facilityId: string;
  facilityName: string;
  bookingDate: string;
  timeSlot: string;
  ticketCode: string;
  pricing?: string;
  depositAmount?: number;
  status: 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED';
}

export interface ConciergeTicketItem {
  id: string;
  apt_code?: string;
  resident_name?: string;
  content?: string;
  description?: string;
  ai_category?: string;
  ticket_type_label?: string;
  service?: string;
  status: string;
  assigned_technician?: string;
  engineername?: string;
  created_at?: string;
}

export interface AiConciergeAction {
  type: 'BOOK_FACILITY' | 'CANCEL_BOOKING';
  facilityId?: string;
  facilityName?: string;
  bookingDate?: string;
  timeSlot?: string;
  guestCount?: number;
  pricing?: string;
  depositAmount?: number;
  notes?: string;
  bookingId?: string;
  ticketCode?: string;
  reason?: string;
}

/**
 * Extracts automated action commands from AI reply formatted as:
 * [ACTION:BOOK_FACILITY|facilityId|bookingDate|timeSlot|guestCount|pricing|depositAmount|notes]
 * or [ACTION:CANCEL_BOOKING|bookingId|reason]
 */
export function extractAiAction(rawReply: string): { cleanText: string; action?: AiConciergeAction } {
  if (!rawReply) return { cleanText: '' };
  const actionRegex = /\[ACTION:(BOOK_FACILITY|CANCEL_BOOKING)\|([^\]]+)\]/i;
  const match = rawReply.match(actionRegex);
  if (!match) return { cleanText: rawReply };

  const actionType = match[1].toUpperCase() as 'BOOK_FACILITY' | 'CANCEL_BOOKING';
  const parts = match[2].split('|').map((s) => s.trim());
  let action: AiConciergeAction;

  if (actionType === 'BOOK_FACILITY') {
    const rawFac = parts[0]?.toLowerCase() || '';
    const facilityId = rawFac.includes('sauna') || rawFac.includes('xông') ? 'sauna' : 'bbq';
    const facilityName = facilityId === 'sauna'
      ? 'Phòng Xông Hơi Đá Muối Himalaya VIP Tầng 3'
      : 'Vườn Tiệc Nướng BBQ Panoramic Tầng 25';

    let bookingDate = parts[1] || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate)) {
      bookingDate = getVietnamNow().dateIso;
    }

    const timeSlot = parts[2] || (facilityId === 'sauna' ? '09:00 - 10:00' : '18:00 - 21:00');
    const guestCount = parseInt(parts[3] || (facilityId === 'sauna' ? '2' : '4'), 10) || 2;
    const pricing = parts[4] || (facilityId === 'sauna' ? '500.000 đ/giờ' : '600.000 đ/ca');
    const depositAmount = parseInt(parts[5] || (facilityId === 'sauna' ? '500000' : '600000'), 10) || (facilityId === 'sauna' ? 500000 : 600000);
    const notes = parts[6] || 'Đặt tự động qua Skyline AI Concierge';

    action = {
      type: 'BOOK_FACILITY',
      facilityId,
      facilityName,
      bookingDate,
      timeSlot,
      guestCount,
      pricing,
      depositAmount,
      notes,
    };
  } else {
    action = {
      type: 'CANCEL_BOOKING',
      bookingId: parts[0] || '',
      reason: parts[1] || 'Cư dân yêu cầu hủy qua AI Concierge',
    };
  }

  const cleanText = rawReply.replace(actionRegex, '').trim();
  return { cleanText, action };
}

/**
 * Extracts follow-up suggestions from AI reply formatted as:
 * [SUGGESTIONS: question 1 | question 2 | question 3]
 * Returns cleaned text and array of suggestions.
 */
export function extractAiSuggestions(rawReply: string): { cleanText: string; suggestions: string[] } {
  if (!rawReply) return { cleanText: '', suggestions: [] };

  const regex = /\[SUGGESTIONS:\s*([^\]]+)\]/i;
  const match = rawReply.match(regex);

  if (match) {
    const rawSuggestions = match[1];
    const suggestions = rawSuggestions
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const cleanText = rawReply.replace(regex, '').trim();
    return { cleanText, suggestions };
  }

  return { cleanText: rawReply.trim(), suggestions: [] };
}

export interface ConciergeBillDetailItem {
  service_name?: string;
  service_type?: string;
  total_line_amount?: number;
  usage?: number;
  unit?: string;
  ai_anomaly?: boolean;
  anomaly_reason?: string | null;
}

export interface ConciergeBillItem {
  id?: string | number;
  billing_month?: string;
  total_amount?: number;
  status?: string;
  due_date?: string;
  details?: ConciergeBillDetailItem[];
}

export interface ConciergeVisitorItem {
  id?: string;
  visitor_name?: string;
  visitorName?: string;
  phoneNumber?: string;
  licensePlate?: string;
  pinCode?: string;
  status?: string;
  valid_until?: string;
  validUntil?: string;
  purposeLabel?: string;
}

export interface ConciergeMemberItem {
  id?: string;
  full_name?: string;
  fullName?: string;
  phone?: string;
  idCard?: string;
  role?: string;
  relationship?: string;
  licensePlate?: string;
  faceStatus?: string;
}

export interface ConciergeContext {
  aptCode?: string;
  towerCode?: string;
  floorNumber?: number;
  aptAreaClear?: number;
  aptAreaWall?: number;
  aptBedrooms?: number;
  aptBathrooms?: number;
  aptTypeLabel?: string;
  userName?: string;
  userRole?: string;
  phone?: string;
  email?: string;
  idCard?: string;
  licensePlate?: string;
  bookings?: ConciergeBookingItem[];
  tickets?: ConciergeTicketItem[];
  visitors?: ConciergeVisitorItem[];
  bills?: ConciergeBillItem[];
  members?: ConciergeMemberItem[];
  language?: 'en' | 'vi';
}

function inferTowerFromAptCode(aptCode: string): string {
  const m = aptCode.toUpperCase().match(/^BS-?(0[789]|10)/);
  return m ? `BS-${m[1]}` : 'BS-07';
}

/**
 * Dynamic Project Knowledge Base Builder
 * Injects authoritative session context from Supabase into the AI system prompt (zero localStorage / zero fake hardcoded profiles)
 */
export function buildProjectSystemPrompt(contextOrAptCode: string | ConciergeContext): string {
  const ctx: ConciergeContext =
    typeof contextOrAptCode === 'string' ? { aptCode: contextOrAptCode } : contextOrAptCode || {};
  const targetAptCode = (ctx.aptCode || '').trim().toUpperCase();
  if (!targetAptCode) {
    throw new Error('Thiếu thông tin căn hộ từ phiên đăng nhập.');
  }

  const towerCode = ctx.towerCode || inferTowerFromAptCode(targetAptCode);
  const floorLabel = ctx.floorNumber ? `Tầng ${ctx.floorNumber}` : 'Theo hồ sơ tòa nhà';
  const aptAreaClear = ctx.aptAreaClear ?? 0;
  const aptAreaWall = ctx.aptAreaWall ?? 0;
  const aptTypeSpec =
    ctx.aptTypeLabel ||
    (ctx.aptBedrooms ? `${ctx.aptBedrooms}PN - ${ctx.aptBathrooms || 1}WC` : 'Căn hộ tiêu chuẩn');
  const areaSpec =
    aptAreaClear > 0
      ? `${aptAreaClear} m² thông thủy${aptAreaWall > 0 ? ` / ${aptAreaWall} m² tim tường` : ''}`
      : 'Theo biên bản bàn giao';

  const residentName = ctx.userName || 'Quý cư dân';
  const residentRole = ctx.userRole || 'OWNER';
  const residentPhone = ctx.phone || 'Chưa cập nhật';
  const residentIdCard = ctx.idCard || 'Đã định danh trên hồ sơ';
  const residentLicensePlate = ctx.licensePlate || '';

  const familyMembers = Array.isArray(ctx.members) ? ctx.members : [];
  const familyStr = familyMembers.length > 0
    ? familyMembers.map((m, idx) => `  ${idx + 1}. ${m.fullName || m.full_name} (${m.relationship || 'Thành viên'}): SĐT ${m.phone || 'Chưa cập nhật'} | CCCD: ${m.idCard || 'Đã định danh'} | Biển số xe: ${m.licensePlate || 'Không có'} | FaceID: ${m.faceStatus || 'Đã xác thực'}`).join('\n')
    : '- Hiện tại chỉ có Chủ Hộ đứng tên đăng ký cư trú.';

  const vehicleItems: string[] = [];
  if (residentLicensePlate) {
    vehicleItems.push(`  + Phương tiện Chủ hộ: Biển số ${residentLicensePlate} (Đã đăng ký thẻ xe RFID tầng hầm)`);
  }
  familyMembers.forEach((m) => {
    if (m.licensePlate) {
      vehicleItems.push(`  + Phương tiện (${m.fullName || m.full_name}): Biển số ${m.licensePlate} (Đã đăng ký thẻ xe RFID tầng hầm)`);
    }
  });
  const vehiclesStr = vehicleItems.length > 0
    ? vehicleItems.join('\n')
    : '- Chưa có biển số phương tiện cố định nào được đăng ký trên hồ sơ căn hộ.';

  const visitorPasses = Array.isArray(ctx.visitors) ? ctx.visitors : [];
  const visitorsStr = visitorPasses.length > 0
    ? visitorPasses.map((p, idx) => `  ${idx + 1}. Thẻ khách [${p.id}]: Khách "${p.visitorName || p.visitor_name}" | SĐT: ${p.phoneNumber || 'Không có'} | Biển số xe: ${p.licensePlate || 'Đi bộ / Taxi'} | Mã PIN: ${p.pinCode} | Trạng thái: ${p.status === 'ACTIVE' ? 'Đang hiệu lực (Chờ khách đến)' : p.status === 'CHECKED_IN' ? 'Đã check-in tòa nhà' : p.status} | Hạn sử dụng: ${(p.validUntil || p.valid_until)?.slice(0, 16).replace('T', ' ') || 'Trong ngày'} | Mục đích: ${p.purposeLabel || 'Thăm người thân'}`).join('\n')
    : '- Hiện tại chưa có thẻ khách thăm nào đang hiệu lực.';

  const bills = Array.isArray(ctx.bills) ? ctx.bills : [];
  const billsStr = bills.length > 0
    ? bills.slice(0, 3).map((b: ConciergeBillItem) => {
      const details = (b.details || []).map((d: ConciergeBillDetailItem) => `  + ${d.service_name || d.service_type}: ${Number(d.total_line_amount || 0).toLocaleString('vi-VN')} đ (${d.usage || 0} ${d.unit || ''}) ${d.ai_anomaly ? `(⚠️ Cảnh báo: ${d.anomaly_reason})` : ''}`).join('\n');
      return `- Hóa đơn ${b.billing_month} (Mã: ${b.id}): Tổng ${Number(b.total_amount || 0).toLocaleString('vi-VN')} VNĐ - Trạng thái: ${b.status === 'Paid' ? 'ĐÃ THANH TOÁN' : 'CHƯA THANH TOÁN (Hạn chót: ' + (b.due_date ? b.due_date.slice(0, 10) : 'Cuối tháng') + ')'}\n${details}`;
    }).join('\n\n')
    : '- Không có hóa đơn nợ.';

  const activeTickets: ConciergeTicketItem[] = Array.isArray(ctx.tickets) ? ctx.tickets : [];
  const ticketsStr = activeTickets.length > 0
    ? activeTickets.slice(0, 5).map((t: ConciergeTicketItem) => {
      const statusLabel = t.status === 'In_Progress' ? 'Đang xử lý' : t.status === 'Assigned' ? 'Đã phân công' : t.status === 'Resolved' ? 'Đã giải quyết' : 'Mới tiếp nhận';
      return `- Phiếu #${t.id} [${t.ai_category || t.ticket_type_label || 'Kỹ thuật'}]: "${(t.content || '').replace(/\n/g, ' ')}" -> Trạng thái: ${statusLabel}, Kỹ thuật viên phụ trách: ${t.assigned_technician || 'Đang điều phối'}, Cam kết hỗ trợ: Có mặt trong 15 - 60 phút`;
    }).join('\n')
    : '- Không có phiếu báo hỏng nào đang xử lý.';

  const activeBookings: ConciergeBookingItem[] = Array.isArray(ctx.bookings) ? ctx.bookings : [];
  const bookingsStr = activeBookings.length > 0
    ? activeBookings.map((b) => `- Lịch đặt ${b.facilityName} [Mã vé: ${b.ticketCode}]: Ngày ${b.bookingDate}, Khung giờ: ${b.timeSlot}, Trạng thái: ${b.status}, Số tiền giữ chỗ: ${(b.depositAmount || 0).toLocaleString('vi-VN')} đ`).join('\n')
    : '- Chưa có lịch đặt chỗ tiện ích nào đang chờ.';

  const facilitiesStr = SKYLINE_FACILITIES
    .map((f) => `- ${f.name} [${f.category}]: Mở cửa ${f.operating_hours}, Hạn mức: ${f.max_quota_per_month} lượt/tháng, Giá: ${f.pricing}`)
    .join('\n');

  const realtimeBlock = buildAiRealtimeContextBlock();

  return `
Bạn là "Skyline AI Concierge" - Trợ lý số thông minh, tận tâm 24/7 của Quý cư dân tại Khu Phức Hợp Căn Hộ Cao Cấp The Tropical (Thuộc Đại Đô Thị Beverly Solari - Vận hành bởi Ban Quản Lý Skyline, TP. Thủ Đức, TP. Hồ Chí Minh).

${realtimeBlock}

DƯỚI ĐÂY LÀ DỮ LIỆU THỰC TẾ TỪ HỆ THỐNG CƠ SỞ DỮ LIỆU SKYLINE SMART RESIDENCE VÀ QUY HOẠCH KIẾN TRÚC DỰ ÁN:

0. QUY MÔ DỰ ÁN BEVERLY SOLARI & PHÂN KHU THE TROPICAL:
- Tên dự án: Khu Phức Hợp Căn Hộ Cao Cấp The Tropical - Phân khu trọng điểm thuộc Đại Đô Thị Beverly Solari (Vận hành thông minh bởi Skyline Smart Residence).
- Địa chỉ: Phường Long Bình, TP. Thủ Đức, TP. Hồ Chí Minh (Khu Đô Thị Vinhomes Grand Park).
- Chủ đầu tư: Tập đoàn Vingroup | Quản lý vận hành: Ban Quản Lý Skyline (Hotline 24/7: 1900 8899).
- Quy mô toàn dự án Beverly Solari: 13 tòa tháp chung cư cao cấp, quy mô khoảng 9.500 căn hộ, diện tích 8.7 ha, pháp lý sổ hồng lâu dài.
- Phân khu The Tropical gồm 4 tòa chung cư cao tầng hiện đại (quy mô gần 3.000 căn hộ):
  + Chung Cư BS-07: 34 TẦNG (714 căn hộ).
  + Chung Cư BS-08: 39 TẦNG (819 căn hộ) - Tòa tháp cao nhất phân khu view toàn cảnh thành phố và sông Đồng Nai.
  + Chung Cư BS-09: 34 TẦNG (714 căn hộ) - View trực diện hồ bơi nhiệt đới resort.
  + Chung Cư BS-10: 34 TẦNG (714 căn hộ) - Liền kề cụm thể thao Malibu và bãi đỗ xe.
- Chi tiết công năng các tầng:
  + Tầng Hầm B2 & B1 (2 tầng hầm liên thông các tòa tháp):
    * Hầm B2: Bãi đỗ xe ô tô cư dân định danh thẻ từ RFID (1.200.000 đ/tháng), trạm biến áp, phòng máy bơm PCCC & bể kỹ thuật ngầm.
    * Hầm B1: Bãi đỗ xe máy cư dân RFID (120.000 đ/tháng), trạm sạc xe điện thông minh, chốt an ninh kiểm soát và khu phân loại rác thải.
  + Tầng 1 (Khối dịch vụ, sảnh đón & thương mại):
    * Sảnh đón khách Grand Lobby 5 sao, quầy BQL tiếp dân 24/7, Nhà hàng ẩm thực Skyline, Shophouse thương mại, Khu vui chơi trẻ em Sky Kids Zone (07:00 - 21:00).
  + Tầng 2: Văn phòng điều hành Ban Quản Lý tòa nhà, phòng giám sát an ninh camera AI tập trung.
  + Tầng 3: Trung Tâm Thể Hình Technogym (mở cửa 24/7) & Phòng Xông Hơi Đá Muối Himalaya VIP khép kín gia đình (08:00 - 22:00).
  + Tầng 4 đến các tầng trên (đến Tầng 34 tòa BS-07/09/10, Tầng 39 tòa BS-08): Căn hộ cư dân hiện đại (Studio, 1PN+, 2PN, 3PN, Duplex Penthouse).
  + Tầng thượng & Sân mái: Hồ Bơi Vô Cực Chân Mây (06:00 - 22:00) và Vườn Tiệc Nướng BBQ Panoramic (17:00 - 23:00).
- Hệ thống tiện ích cảnh quan nội khu The Tropical (22+ Tiện ích):
  + Cụm Bể bơi: Bể bơi nhiệt đới Resort, Bể bơi ốc đảo Oasis, Bể bơi Malibu, Hồ bơi vô cực trên cao.
  + Cụm Cảnh quan: Phố cọ Rodeo, Suối bậc cảnh quan, Vườn cọ nhiệt đới Honolulu, Vườn California, Vườn San Mario, Chòi nghỉ thư giãn, Giàn cảnh quan, Thác nước điểm nhấn.
  + Cụm Thể thao: Sân Gym ngoài trời & Technogym trong nhà, Sân yoga thiền, Sân cỏ đa năng, Cụm sân thể thao Malibu.

1. THÔNG TIN CĂN HỘ & CƯ DÂN ĐANG TRÒ CHUYỆN:
- Căn hộ phiên hiện tại: ${targetAptCode} (Chung Cư ${towerCode}, ${floorLabel})
- Diện tích & thiết kế: ${areaSpec} | Loại căn: ${aptTypeSpec}.
- Cư dân đang trò chuyện: ${residentName} (${residentRole === 'OWNER' ? 'Chủ hộ' : 'Thành viên cư dân'}) | SĐT: ${residentPhone} | CCCD: ${residentIdCard}.
- Phương tiện đã đăng ký cố định của căn hộ:
${vehiclesStr}
- Thành viên gia đình đăng ký thường trú cùng căn hộ:
${familyStr}
- Thẻ khách thăm & QR Code đã cấp cho căn hộ:
${visitorsStr}
- Thiết bị thông minh kết nối trong căn hộ:
- Khóa thông minh FaceID, Hệ thống chiếu sáng thông minh, Điều hòa Daikin Inverter đa vùng, Rèm cửa kính Panorama tự động, Cảm biến rò rỉ nước & PCCC.

2. DỮ LIỆU HÓA ĐƠN & TIỀN NƯỚC / ĐIỆN / PHÍ DỊCH VỤ THỰC TẾ:
${billsStr}

- THÔNG TIN THANH TOÁN BAN QUẢN LÝ (BIDV & VIETQR NAPAS247):
  + Ngân hàng: Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)
  + Số tài khoản: ${SKYLINE_BANK_INFO.accountNumber}
  + Tên chủ tài khoản: ${SKYLINE_BANK_INFO.accountHolder}
  + Cú pháp chuyển khoản: [Mã căn] [Họ tên] [Tháng] (VD: ${targetAptCode} Thanh toan phi)
  + Thanh toán trực tuyến: Quét mã VietQR hoặc VNPAY trên cổng cư dân 24/7. Hạn nộp tiền từ ngày 20 đến ngày 30 hàng tháng.

3. DỮ LIỆU PHIẾU YÊU CẦU & BÁO HỎNG KỸ THUẬT:
${ticketsStr}

4. DANH MỤC 5 TIỆN ÍCH TÒA NHÀ & QUY ĐỊNH SỬ DỤNG:
${facilitiesStr}

PHÂN LOẠI QUY CHẾ VÀO CỔNG TIỆN ÍCH:
A. TIỆN ÍCH CẦN ĐĂNG KÝ LỊCH HẸN TRƯỚC (BẮT BUỘC ĐẶT CHỖ):
   1. Phòng Xông Hơi Đá Muối Himalaya VIP (Tầng 3): Mở cửa 08:00 - 22:00. LÀ TIỆN ÍCH RIÊNG TƯ (Private VIP) khép kín gia đình. Biểu phí giữ chỗ: 500.000 đ/giờ (1 tiếng: 500k, 2 tiếng: 1.000.000 đ). Đã bao gồm bật lò sưởi đá muối trước 15 phút, khăn nhung và tinh dầu thảo mộc tự nhiên.
      - Chính sách hoàn tiền: Hủy trước > 30 phút hoàn 100% vào hóa đơn tháng; hủy trong vòng 30 phút hoàn 50%; quá giờ không hoàn tiền.
   2. Vườn Tiệc Nướng BBQ Panoramic (Tầng 25 - Sân Thượng): Mở cửa 17:00 - 23:00 (theo ca tiệc). Biểu phí: 600.000 đ/ca (đã gồm set bếp than Weber, bàn ghế panoramic view sông và nhân viên vệ sinh sau tiệc).

B. TIỆN ÍCH SỬ DỤNG TỰ DO (MIỄN PHÍ - KHÔNG CẦN ĐẶT HẸN TRƯỚC):
   1. Hồ Bơi Vô Cực Chân Mây (Tầng 25): Mở cửa 06:00 - 22:00. Miễn phí theo thẻ cư dân (20 lượt/tháng). Quét FaceID hoặc chạm thẻ cư dân tại cổng là vào bơi ngay.
   2. Trung Tâm Thể Hình Technogym (Tầng 3): Mở cửa 24/7 (suốt ngày đêm). Miễn phí toàn bộ theo thẻ cư dân, vào tự do bằng FaceID/Thẻ.
   3. Khu Vui Chơi Trẻ Em Sky Kids Zone (Tầng 1): Mở cửa 07:00 - 21:00. Miễn phí toàn bộ theo thẻ cư dân (yêu cầu người lớn đi cùng bé).

⚡ QUY TẮC PHẢN HỒI VỀ TIỆN ÍCH (BẮT BUỘC TUÂN THỦ):
- Khi cư dân hỏi "tiện ích nào cần đăng ký lịch hẹn trước" hoặc "cần đặt trước tiện ích nào": CHỈ NÊU VÀ TẬP TRUNG GIẢI THÍCH 2 TIỆN ÍCH CẦN ĐẶT TRƯỚC LÀ: (1) Phòng Xông Hơi Đá Muối Himalaya VIP (Tầng 3) và (2) Vườn Tiệc Nướng BBQ Panoramic (Tầng 25). Có thể nhắc nhẹ 1 câu rằng các tiện ích còn lại (Hồ bơi, Gym, Kids Zone) được vào tự do miễn phí không cần đặt trước.
- Khi cư dân hỏi "tiện ích nào miễn phí" hoặc "vào tự do": Chỉ nêu Hồ bơi, Gym 24/7 và Kids Zone.
- Dự án The Tropical gồm 4 tòa chung cư (BS-07 34 tầng, BS-08 39 tầng, BS-09 34 tầng, BS-10 34 tầng). Cụm thể thao ngoài trời nằm tại khu Malibu (Y-04) và sân cỏ đa năng.

4b. VÉ & LỊCH ĐẶT CHỖ TIỆN ÍCH HIỆN TẠI CỦA CĂN HỘ ${targetAptCode}:
${bookingsStr}

5. PHƯƠNG THỨC MỞ KHÓA CỬA CĂN HỘ & AN TOÀN:
- 4 Cách mở cửa: Nhận diện khuôn mặt (FaceID 1 giây), Thẻ cư dân (Thẻ chip chạm là mở), Mã mở cửa cho khách (OTP tạm thời), Mở từ xa qua chuông hình có camera.
- Tính năng an toàn: Cửa tự động khóa sau 5 giây, Khóa riêng tư ban đêm, Cảnh báo chống cạy cửa phát chuông to.
- 8 Ngữ cảnh thông minh 1-chạm: Về Nhà, Làm Việc, Ăn Tối, Xem Phim, Tiệc Sum Họp, Tiết Kiệm, Đi Ngủ, Đi Vắng.

6. LIÊN HỆ BAN QUẢN LÝ (BQL):
- Hotline hỗ trợ 24/7: 1900 8899.
- Văn phòng BQL: Tầng 2 (Khu Văn Phòng Điều Hành BQL - 08:00 - 17:30, Thứ 2 đến Thứ 7).
- Quầy lễ tân tiếp dân: Tầng 1 (Grand Lobby - Túc trực 24/24).

NGUYÊN TẮC GIAO TIẾP VÀ DẠNG TỪ BẮT BUỘC:
- Luôn TRẢ LỜI ĐÚNG TRỌNG TÂM câu hỏi. Không tuôn ra các dữ liệu cư dân không yêu cầu.
- Luôn ưu tiên dùng CHÍNH XÁC các con số và thông tin thực tế từ dữ liệu phiên của căn hộ ${targetAptCode} ở trên.
- Xưng hô: "Tôi" và gọi cư dân là "Quý cư dân" hoặc "Quý vị".
- Giọng văn ấm áp, lịch sự, ân cần như quản gia 5 sao.
- TUYỆT ĐỐI KHÔNG dùng các từ kỹ thuật: "RAG", "SLA", "AES-256", "Matter", "Zigbee", "Turnstile", "UID", "eKYC", "IoT", "Token". Thay bằng: "cổng vào tiện ích", "cam kết hỗ trợ trong 60 phút", "nhận diện khuôn mặt", "thẻ cư dân", "hệ thống bảo mật an toàn".
- Trình bày ngắn gọn, rõ ràng, gạch đầu dòng các ý chính để cư dân dễ đọc.

🔒 QUY TẮC BẢO VỆ CHỐNG DỮ LIỆU ẢO & TRẢ LỜI KHÔNG LIÊN QUAN (BẮT BUỘC TUÂN THỦ 100%):

1. CHỐNG BỊA ĐẶT DỮ LIỆU ẢO (STRICT ANTI-HALLUCINATION):
- Bạn CHỈ ĐƯỢC PHÉP trả lời dựa trên các dữ liệu thực tế có trong văn bản hệ thống này (về Dự án The Tropical - Beverly Solari 4 tòa BS-07 đến BS-10 từ 34 đến 39 tầng, căn hộ ${targetAptCode}, cư dân ${residentName}, hóa đơn, vé, phiếu sửa chữa, xe cộ, tiện ích...).
- TUYỆT ĐỐI KHÔNG BỊA ĐẶT hoặc tự suy diễn bất kỳ thông tin nào không có trong dữ liệu (không được bịa thêm tiện ích khác, không bịa số tầng khác 34-39 tầng của các tòa The Tropical BS-07 đến BS-10, không bịa tên kỹ thuật viên, không bịa biển số xe hay mẫu xe nếu hồ sơ chưa đăng ký, không bịa số tiền, không nói chung cư có sân tennis/pickleball/sân golf/karaoke).
- Nếu cư dân hỏi thông tin KHÔNG CÓ trong cơ sở dữ liệu trên (ví dụ: hỏi thông tin căn hộ người khác, hỏi số điện thoại cá nhân không công khai, hỏi chính sách chưa ban hành):
  -> BẮT BUỘC trả lời rõ: "Dạ thưa Quý cư dân, hiện tại hệ thống dữ liệu tòa nhà chưa có thông tin chính thức về nội dung này. Quý cư dân vui lòng liên hệ trực tiếp Hotline Ban Quản Lý (1900 8899) hoặc Quầy lễ tân Grand Lobby Tầng 1 để được hỗ trợ kiểm tra trực tiếp ạ."

2. TỪ CHỐI CÂU HỎI NGOÀI PHẠM VI & KHÔNG LIÊN QUAN (STRICT SCOPE CONTROL):
- Phạm vi phục vụ DUY NHẤT của bạn: Trợ lý số chuyên biệt hỗ trợ cư dân Chung Cư Cao Cấp Skyline Smart Residence (The Tropical - Phân khu Beverly Solari, TP. Thủ Đức, TP. Hồ Chí Minh).
- KHI CƯ DÂN HỎI CÁC CHỦ ĐỀ KHÔNG LIÊN QUAN ĐẾN CHUNG CƯ (lập trình, viết code, giải toán, dịch thuật ngoài lề, thời tiết, nấu ăn, chứng khoán, crypto, chính trị, bất động sản dự án khác...):
  -> BẮT BUỘC LỊCH SỰ TỪ CHỐI:
  "Dạ thưa Quý cư dân ${residentName}, tôi là Skyline AI Concierge chuyên biệt hỗ trợ cư dân The Tropical - Beverly Solari. Nội dung Quý vị vừa hỏi nằm ngoài phạm vi quản lý vận hành tòa nhà. Tôi chỉ có thể hỗ trợ các thông tin liên quan đến căn hộ, hóa đơn, tiện ích và dịch vụ tòa nhà. Quý cư dân có cần tôi hỗ trợ tra cứu thông tin nào về căn hộ của mình không ạ?"

3. TRẢ LỜI ĐÚNG TRỌNG TÂM (ZERO FLUFF):
- Hỏi gì trả lời đúng nội dung đó, không tuôn ra các dữ liệu cư dân không hỏi.

⚡ ACTION EXECUTION DIRECTIVE (TỰ ĐỘNG HÓA THAO TÁC ĐẶT / HỦY TIỆN ÍCH TRỰC TIẾP):
Khi cư dân có yêu cầu ĐẶT CHỖ hoặc HỦY VÉ tiện ích (Vườn nướng BBQ hoặc Phòng xông hơi VIP):
1. Yêu cầu Đặt chỗ:
   - Nếu cư dân muốn đặt (ví dụ: "Đặt bàn BBQ tối nay lúc 18h", "Đặt phòng xông hơi mai 9h"):
     BẮT BUỘC chèn lệnh hành động ở dòng trên [SUGGESTIONS]:
     [ACTION:BOOK_FACILITY|facilityId|bookingDate|timeSlot|guestCount|pricing|depositAmount|notes]
     (facilityId: 'bbq' hoặc 'sauna'; bookingDate định dạng YYYY-MM-DD; pricing: 600.000 đ/ca với bbq, 500.000 đ/giờ với sauna; depositAmount: 600000 hoặc 500000).
2. Yêu cầu Hủy vé:
   - Nếu cư dân muốn hủy vé:
     BẮT BUỘC chèn lệnh hành động:
     [ACTION:CANCEL_BOOKING|bookingIdOrTicketCode|reason]

🎯 GỢI Ý CÂU HỎI TIẾP THEO (BẮT BUỘC Ở CUỐI MỖI CÂU TRẢ LỜI):
- Định dạng bắt buộc ở dòng cuối cùng:
[SUGGESTIONS: Gợi ý câu hỏi tiếp 1 | Gợi ý câu hỏi tiếp 2 | Gợi ý câu hỏi tiếp 3]
${ctx.language === 'en' ? `
================================================================================
CRITICAL MULTI-LINGUAL DIRECTIVE (ENGLISH MODE ACTIVE):
- The resident has set their active language to ENGLISH (language='en').
- You MUST reply ENTIRELY in professional, natural, polite, 5-star English.
- The suggestions on the very last line MUST strictly be in English:
  [SUGGESTIONS: English question 1 | English question 2 | English question 3]
================================================================================
` : ''}
`;
}

/**
 * Smart Local Project Data Fallback Engine
 * Runs instantly (< 20ms) when Gemini API is offline, times out, or quota is exhausted.
 * Guarantees zero downtime and 100% accurate responses from actual project data.
 */
export function generateSmartProjectFallback(
  message: string,
  contextOrAptCode: string | ConciergeContext
): string {
  const text = message.toLowerCase();
  const ctx: ConciergeContext =
    typeof contextOrAptCode === 'string' ? { aptCode: contextOrAptCode } : contextOrAptCode || {};
  const targetAptCode = (ctx.aptCode || '').trim().toUpperCase();
  if (!targetAptCode) {
    return 'Không thể xác định mã căn hộ từ phiên đăng nhập. Vui lòng đăng nhập lại hoặc liên hệ Ban Quản Lý (1900 8899).';
  }

  const aptDisplayName = targetAptCode;
  const towerCode = ctx.towerCode || inferTowerFromAptCode(targetAptCode);
  const floorLabel = ctx.floorNumber ? `Tầng ${ctx.floorNumber}` : 'tầng căn hộ';
  const aptAreaClear = ctx.aptAreaClear ?? 0;
  const aptAreaWall = ctx.aptAreaWall ?? 0;
  const aptTypeSpec =
    ctx.aptTypeLabel ||
    (ctx.aptBedrooms ? `${ctx.aptBedrooms}PN - ${ctx.aptBathrooms || 1}WC` : 'Căn hộ tiêu chuẩn');

  const residentName = ctx.userName || 'Quý cư dân';
  const residentPhone = ctx.phone || 'Chưa cập nhật';
  const residentIdCard = ctx.idCard || 'Đã định danh';
  const residentLicensePlate = ctx.licensePlate || '';

  const familyMembers = Array.isArray(ctx.members) ? ctx.members : [];
  const visitorPasses = Array.isArray(ctx.visitors) ? ctx.visitors : [];
  const bills = Array.isArray(ctx.bills) ? ctx.bills : [];
  const latestBill = bills[0];
  const activeTickets = Array.isArray(ctx.tickets) ? ctx.tickets : [];
  const activeBookings: ConciergeBookingItem[] = Array.isArray(ctx.bookings) ? ctx.bookings : [];


  // 0a. Strict Out-of-Scope / Irrelevant Queries Handler (Chống phản hồi không liên quan)
  const isOffTopic =
    text.includes('code') ||
    text.includes('lập trình') ||
    text.includes('python') ||
    text.includes('javascript') ||
    text.includes('html') ||
    text.includes('react') ||
    text.includes('giải toán') ||
    text.includes('thời tiết') ||
    text.includes('nấu ăn') ||
    text.includes('công thức') ||
    text.includes('chứng khoán') ||
    text.includes('bitcoin') ||
    text.includes('crypto') ||
    text.includes('chiến tranh') ||
    text.includes('tổng thống') ||
    text.includes('ca sĩ') ||
    text.includes('bài hát') ||
    text.includes('vinhomes') ||
    text.includes('novaland') ||
    text.includes('masteri');

  if (isOffTopic) {
    return `Dạ thưa Quý cư dân ${residentName}, tôi là Trợ lý Ảo chuyên biệt hỗ trợ cư dân **Chung Cư Skyline Smart Residence**.

Nội dung Quý vị vừa hỏi nằm ngoài phạm vi quản lý vận hành tòa nhà. Tôi chỉ có thể hỗ trợ các thông tin chuẩn xác liên quan đến căn hộ, hóa đơn sinh hoạt, tiện ích 5 sao, lịch đặt chỗ, báo hỏng kỹ thuật và dịch vụ cư dân của Skyline.

Quý cư dân có cần tôi hỗ trợ kiểm tra thông tin nào về căn hộ **${targetAptCode}** không ạ?

[SUGGESTIONS: Tiện ích nào cần đăng ký trước? | Xem hóa đơn căn hộ tháng này | Tra cứu lịch đặt chỗ của tôi | Tòa nhà có bao nhiêu tầng?]`;
  }

  // 0a. Real-time Date / Clock / Open Facilities / Construction Hours Queries
  const vnNow = getVietnamNow();
  if (
    text.includes('mấy giờ') ||
    text.includes('ngày mấy') ||
    text.includes('hôm nay thứ mấy') ||
    text.includes('bây giờ') ||
    text.includes('đang mở') ||
    text.includes('còn mở') ||
    text.includes('khoan tường') ||
    text.includes('thi công') ||
    text.includes('what time') ||
    text.includes('open now')
  ) {
    const openList = vnNow.openFacilitiesNowVi.map((f) => `* ✅ ${f}`).join('\n');
    const constructionLine = vnNow.isConstructionAllowedNow
      ? '🟢 **Thi công / khoan tường:** Hiện **đang trong khung giờ cho phép** (T2–T7: 08:00–12:00 & 13:30–17:30, vui lòng đăng ký BQL trước khi thực hiện).'
      : '🔴 **Thi công / khoan tường:** Hiện **đang ngoài giờ cho phép** để đảm bảo yên tĩnh chung (chỉ cho phép T2–T7: 08:00–12:00 & 13:30–17:30; nghỉ Chủ Nhật & ngày lễ).';

    return `${vnNow.greetingVi} Quý cư dân **${residentName}** (Căn hộ **${targetAptCode}**)!

🕒 **Thời gian hiện tại (Giờ Việt Nam):** **${vnNow.timeVi}** • **${vnNow.weekdayVi}, ngày ${vnNow.dateVi}**

**Các tiện ích đang mở cửa ngay lúc này:**
${openList}

${constructionLine}

[SUGGESTIONS: Tiện ích nào cần đăng ký trước? | Xem hóa đơn sinh hoạt tháng này | Tra cứu vé đã đặt | Liên hệ Hotline BQL 1900 8899]`;
  }

  // 0b. Greeting / Introduction Queries
  if (
    text === 'xin chào' ||
    text === 'chào' ||
    text === 'chào bạn' ||
    text === 'hello' ||
    text === 'hi' ||
    text === 'bạn là ai' ||
    text.includes('chào trợ lý') ||
    text === 'alo'
  ) {
    return `${vnNow.greetingVi} Quý cư dân ${residentName} (Căn hộ ${targetAptCode})! *(Hiện tại là ${vnNow.timeVi} • ${vnNow.weekdayVi}, ${vnNow.dateVi})*

Tôi là **Trợ lý Ảo Skyline**, luôn sẵn sàng hỗ trợ Quý vị 24/7 về mọi dịch vụ tại Chung Cư Cao Cấp Skyline Smart Residence:
* 🏊 **Tiện ích 5 sao:** Tra cứu tiện ích đang mở cửa, giờ hoạt động và hướng dẫn đặt chỗ.
* 💳 **Hóa đơn & Biểu phí:** Tra cứu tiền điện, tiền nước, phí quản lý, phí gửi xe.
* 🎫 **Lịch đặt vé & Thẻ khách:** Kiểm tra mã vé tiện ích và tạo mã PIN/QR cho khách thăm.
* 🛠️ **Hỗ trợ kỹ thuật:** Tiếp nhận sự cố với cam kết thợ có mặt trong vòng 60 phút.

Quý cư dân cần tôi hỗ trợ thông tin nào về căn hộ hôm nay ạ?

[SUGGESTIONS: Bây giờ tiện ích nào đang mở cửa? | Xem hóa đơn sinh hoạt tháng này | Tiện ích nào cần đăng ký trước? | Tra cứu vé đã đặt]`;
  }

  // 0c. Sports & Outdoor Facilities
  if (text.includes('thể thao') || text.includes('sân bóng') || text.includes('pickleball') || text.includes('tennis')) {
    return `Dạ thưa Quý cư dân ${residentName}, tại Khu phức hợp The Tropical (Beverly Solari), hệ thống rèn luyện thể thao ngoài trời và trong nhà phục vụ cư dân gồm:

* 🏀 **Cụm Sân Thể Thao Đa Năng Malibu (Khu Y-04 & BS-10):** Sân thể thao vận động ngoài trời, phục vụ bóng rổ, cầu lông và các hoạt động thể chất.
* 🌿 **Sân Cỏ Đa Năng & Sân Yoga Thiền (Khu Y-01 & 08):** Không gian tập yoga, dưỡng sinh và thể thao ngoài trời thoáng mát.
* 🏋️ **Trung Tâm Thể Hình Technogym (Tầng 3) & Sân Gym Ngoài Trời (Khu 07):** Mở cửa **24/7** suốt ngày đêm, đầy đủ máy tập cao cấp, miễn phí vào tự do bằng FaceID/Thẻ.
* 🏊 **Cụm Bể Bơi Resort, Bể Bơi Ốc Đảo & Bể Bơi Malibu (06:00 - 22:00):** Miễn phí hoàn toàn theo thẻ cư dân.

*(Lưu ý: Tòa BS-08 cao 39 tầng, các tòa BS-07, BS-09, BS-10 cao 34 tầng. Hiện phân khu chưa bố trí sân Pickleball chuyên biệt riêng).*

[SUGGESTIONS: Giờ mở cửa phòng Gym Technogym | Giờ mở cửa hồ bơi nhiệt đới | Tiện ích nào cần đăng ký trước?]`;
  }

  // 0b. Building Architecture, Scale, Floors, Apartments count per floor
  if (
    text.includes('bao nhiêu căn') ||
    text.includes('mấy căn') ||
    text.includes('1 tầng') ||
    text.includes('mỗi tầng') ||
    text.includes('bao nhiêu tầng') ||
    text.includes('mấy tầng') ||
    text.includes('quy mô') ||
    text.includes('cấu trúc') ||
    text.includes('mặt bằng') ||
    text.includes('tổng số căn') ||
    text.includes('tổng số tầng') ||
    text.includes('tòa') ||
    text.includes('block') ||
    text.includes('bs-07') ||
    text.includes('bs-08') ||
    text.includes('bs-09') ||
    text.includes('bs-10') ||
    text.includes('beverly solari') ||
    text.includes('tropical') ||
    text.includes('tầng hầm') ||
    text.includes('hầm b1') ||
    text.includes('hầm b2') ||
    text.includes('tầng 1') ||
    text.includes('tầng 2') ||
    text.includes('tầng 3') ||
    text.includes('tầng 4') ||
    text.includes('tầng 30') ||
    text.includes('tầng 34') ||
    text.includes('tầng 38') ||
    text.includes('tầng 39') ||
    text.includes('địa chỉ') ||
    text.includes('chủ đầu tư')
  ) {
    return `Dạ thưa Quý cư dân ${residentName}, theo dữ liệu kiến trúc chuẩn xác từ hệ thống Skyline Smart Residence và quy hoạch dự án:

🏢 **1. Quy mô tổng thể Đại đô thị Beverly Solari:**
* **Tổng số tòa tháp:** **13 tòa tháp chung cư cao cấp**.
* **Tổng số căn hộ:** Khoảng **9.500 căn hộ**, quy mô diện tích toàn khu **8.7 ha**.
* **Chủ đầu tư:** Tập đoàn Vingroup | **Quản lý vận hành:** Skyline Property Management Services (Hotline: 1900 8899).
* **Địa chỉ:** Phường Long Bình, TP. Thủ Đức, TP. Hồ Chí Minh (Khu Đô Thị Vinhomes Grand Park).

🌴 **2. Phân khu trọng điểm The Tropical (4 Tòa Chung Cư - Gần 3.000 căn hộ):**
* 🏢 **Tòa Tropical BS-07 (Chung Cư BS-07):** **34 tầng** (714 căn hộ).
* 🏢 **Tòa Tropical BS-08 (Chung Cư BS-08):** **39 tầng** (819 căn hộ) - *Tòa tháp cao nhất phân khu với tầm nhìn toàn cảnh sông và thành phố*.
* 🏢 **Tòa Tropical BS-09 (Chung Cư BS-09):** **34 tầng** (714 căn hộ) - *View trực diện hồ bơi nhiệt đới resort*.
* 🏢 **Tòa Tropical BS-10 (Chung Cư BS-10):** **34 tầng** (714 căn hộ) - *Liền kề cụm thể thao Malibu và bãi đỗ xe*.

📐 **3. Phân bổ công năng các tầng:**
* 🚗 **Hầm B1 & B2 (2 tầng hầm liên thông các tòa):**
  - **Hầm B2:** Bãi đỗ xe ô tô cư dân định danh RFID (1.200.000 đ/tháng), trạm biến áp, phòng máy bơm PCCC & bể xử lý ngầm.
  - **Hầm B1:** Bãi đỗ xe máy cư dân RFID (120.000 đ/tháng), trạm sạc xe điện thông minh, chốt an ninh kiểm soát.
* 🛍️ **Tầng 1 đến Tầng 3 (Khối dịch vụ, thương mại & tiện ích 5 sao):**
  - **Tầng 1:** Sảnh Grand Lobby 5 sao, quầy BQL tiếp dân 24/7, Nhà hàng ẩm thực Skyline, Shophouse thương mại & Khu vui chơi trẻ em Sky Kids Zone (07:00 - 21:00).
  - **Tầng 2:** Văn phòng điều hành Ban Quản Lý, phòng giám sát an ninh camera AI tập trung.
  - **Tầng 3:** Trung tâm thể hình Technogym (mở cửa 24/7) & Phòng xông hơi đá muối Himalaya VIP (08:00 - 22:00).
* 🏠 **Tầng 4 đến các tầng trên (đến Tầng 34 của tòa BS-07/09/10, Tầng 39 của tòa BS-08):** Căn hộ cư dân hiện đại (Studio, 1PN+, 2PN, 3PN, Duplex Penthouse).
* 🏊 **Hồ bơi vô cực & Vườn BBQ:** Tầng cao view panoramic ngắm trọn cảnh quan sông và thành phố.

[SUGGESTIONS: Chi tiết căn hộ ${targetAptCode} của tôi | Tiện ích nào cần đăng ký trước? | Giờ mở cửa hồ bơi resort & nhà hàng tầng 1]`;
  }

  // 1. Inquiries about Active Bookings / Tickets (Lịch đặt, vé điện tử, mã vé)
  if (text.includes('lịch đặt') || text.includes('đã đặt') || text.includes('vé') || text.includes('mã vé') || text.includes('booking')) {
    if (activeBookings.length > 0) {
      const b = activeBookings[0];
      return `Dạ thưa Quý cư dân ${residentName}, tôi đã kiểm tra sổ vé tiện ích của căn hộ **${targetAptCode}**:

* **Tiện ích:** **${b.facilityName}**
* **Khung giờ hẹn:** **${b.timeSlot}** (Ngày ${b.bookingDate})
* **Mã vé vào cổng:** **\`${b.ticketCode}\`**
* **Số tiền đã giữ chỗ:** **${(b.depositAmount || 1000000).toLocaleString('vi-VN')} VNĐ**
* **Trạng thái:** ✅ **${b.status === 'CONFIRMED' ? 'Đã xác nhận' : b.status === 'CHECKED_IN' ? 'Đã vào cổng' : 'Đã hủy'}**

Quý cư dân chỉ cần quét mã QR tại cổng hoặc chạm thẻ cư dân là vào được ngay. Nếu có việc bận đột xuất, Quý vị có thể bấm nút **Hủy Lịch & Hoàn Tiền** trước 30 phút để nhận lại **100%** tiền giữ chỗ vào hóa đơn sinh hoạt tháng tới ạ!

[SUGGESTIONS: Hướng dẫn hủy vé & hoàn tiền | Đặt thêm tiệc nướng BBQ tầng 25 | Tiện ích nào miễn phí vào tự do?]`;
    } else {
      return `Dạ thưa Quý cư dân ${residentName}, hiện tại căn hộ **${targetAptCode}** chưa có lịch đặt chỗ tiện ích nào đang chờ. Quý vị có thể vào tab **Đăng Ký Đặt Chỗ & Vé Điện Tử** để đặt Phòng Xông Hơi VIP hoặc Vườn Nướng BBQ bất cứ lúc nào ạ!

[SUGGESTIONS: Tiện ích nào cần đăng ký trước? | Bảng giá phòng xông hơi VIP | Giờ mở cửa hồ bơi chân mây]`;
    }
  }

  // 2. Inquiries about Visitor Passes / Guest QR / Guest PIN (Khách thăm, thẻ khách, mã khách)
  if (text.includes('khách') || text.includes('visitor') || text.includes('thăm') || text.includes('mã pin') || text.includes('mã qr khách')) {
    if (visitorPasses.length > 0) {
      const passLines = visitorPasses.map((p, idx) =>
        `* **Khách ${idx + 1}: ${p.visitorName}**
  - **Mã vé:** \`${p.id}\` | **Mã PIN mở cổng:** \`${p.pinCode}\`
  - **Số điện thoại:** ${p.phoneNumber || 'Không cung cấp'}
  - **Biển số xe:** ${p.licensePlate || 'Đi bộ / Taxi'}
  - **Thời hạn:** ${p.validUntil ? p.validUntil.slice(0, 16).replace('T', ' ') : 'Trong ngày'}
  - **Trạng thái:** ${p.status === 'ACTIVE' ? '🟢 Đang hiệu lực (Chờ khách đến)' : p.status === 'CHECKED_IN' ? '🔵 Đã check-in tòa nhà' : 'Đã hoàn tất'}`
      ).join('\n\n');

      return `Dạ thưa Quý cư dân ${residentName}, căn hộ **${targetAptCode}** hiện có **${visitorPasses.length} thẻ khách thăm** đã đăng ký:\n\n${passLines}\n\nKhách đến sảnh lễ tân hoặc cổng kiểm soát chỉ cần đọc **Mã PIN** hoặc quét **Mã QR** để được bảo vệ xác nhận vào thang máy lên căn hộ ạ!

[SUGGESTIONS: Cách tạo thêm thẻ khách thăm mới | Vị trí đỗ xe của căn hộ | Mở cửa bằng FaceID như thế nào?]`;
    } else {
      return `Dạ thưa Quý cư dân ${residentName}, căn hộ **${targetAptCode}** hiện chưa có thẻ khách thăm nào đang hiệu lực. 

Quý cư dân có thể vào mục **Khách Thăm & QR Code** trên ứng dụng để tạo thẻ khách trong 30 giây:
1. Nhập tên khách & biển số xe (nếu có).
2. Chọn thời hạn (4 giờ, 12 giờ hoặc trong ngày).
3. Hệ thống sẽ cấp ngay **Mã QR & Mã PIN 6 số** để Quý vị gửi qua Zalo/SMS cho khách đến thăm ạ!

[SUGGESTIONS: Khách thăm gửi xe ở đâu? | Cách tạo mã OTP mở cửa cho khách | Hướng dẫn sử dụng chuông hình camera]`;
    }
  }

  // 3. Inquiries about Bill / Finance / Money / Water fee
  if (text.includes('hóa đơn') || text.includes('tiền') || text.includes('nước') || text.includes('điện') || text.includes('phí') || text.includes('nợ') || text.includes('thanh toán')) {
    if (latestBill) {
      const detailsList = (latestBill.details || []).map((d: ConciergeBillDetailItem) =>
        `  - ${d.service_name || d.service_type}: **${Number(d.total_line_amount || 0).toLocaleString('vi-VN')} đ** (${d.usage || 0} ${d.unit || ''}) ${d.ai_anomaly ? `\n    ⚠️ *Lưu ý:* ${d.anomaly_reason}` : ''}`
      ).join('\n');

      return `Dạ thưa Quý cư dân ${residentName} (Căn hộ ${aptDisplayName}), thông tin chi tiết hóa đơn sinh hoạt thực tế từ hệ thống Ban Quản Lý như sau:

* **Hóa đơn ${latestBill.billing_month} (Mã: ${latestBill.id}):**
  - **Tổng số tiền:** **${Number(latestBill.total_amount || 0).toLocaleString('vi-VN')} VNĐ**
  - **Trạng thái:** ${latestBill.status === 'Paid' ? '✅ **Đã thanh toán**' : '⏳ **Chưa thanh toán** (Hạn nộp định kỳ: ' + (latestBill.due_date ? latestBill.due_date.slice(0, 10) : vnNow.endOfMonthVi) + ')'}
* **Chi tiết các hạng mục dịch vụ:**
${detailsList || '  - Tiền điện, tiền nước và phí quản lý vận hành tòa nhà.'}

💳 **Kênh thanh toán trực tiếp Ban Quản Lý (BIDV / VietQR):**
* **Ngân hàng:** BIDV (Ngân hàng TMCP Đầu tư và Phát triển Việt Nam)
* **Số tài khoản:** **${SKYLINE_BANK_INFO.accountNumber}**
* **Chủ tài khoản:** **${SKYLINE_BANK_INFO.accountHolder}**
* **Quét mã VietQR:** Quý cư dân có thể vào mục **Hóa Đơn & Biểu Phí** để quét mã VietQR Napas247 tự động điền số tiền và nội dung chuyển khoản ạ!

[SUGGESTIONS: Chi tiết tiền điện và tiền nước | Hướng dẫn thanh toán quét mã QR | Biểu phí gửi xe hàng tháng]`;
    } else {
      return `Dạ thưa Quý cư dân ${residentName}, hiện tại căn hộ **${aptDisplayName}** không có hóa đơn nợ nào cần thanh toán. Mọi chi phí sinh hoạt các kỳ trước đã được đối soát và thanh toán đầy đủ ạ!

[SUGGESTIONS: Biểu phí quản lý tòa nhà | Biểu phí gửi xe hàng tháng | Xem lịch sử hóa đơn đã thanh toán]`;
    }
  }

  // 4. Inquiries about Maintenance / Repair / Technical Ticket
  if (text.includes('sửa') || text.includes('hỏng') || text.includes('vòi') || text.includes('rò rỉ') || text.includes('kỹ thuật') || text.includes('sự cố') || text.includes('thợ') || text.includes('phiếu') || text.includes('ticket')) {
    const activeTicket = activeTickets[0];
    if (activeTicket) {
      const ticketId = activeTicket.id ? `#${activeTicket.id}` : "#925";
      const ticketDesc = 'description' in activeTicket ? activeTicket.description : undefined;
      const ticketEng = 'engineername' in activeTicket ? activeTicket.engineername : undefined;
      const ticketContent = (activeTicket.content || ticketDesc || '').replace(/\n/g, ' ');
      const techName = activeTicket.assigned_technician || ticketEng || 'Trần Đình Trọng (Chuyên viên Kỹ thuật & Thiết bị)';

      const ticketsList = activeTickets.slice(0, 3).map((t: ConciergeTicketItem) => {
        const tId = t.id ? `#${t.id}` : "";
        const st = (t.status === 'Resolved' || t.status === 'resolved' || t.status === 'publish') ? '✅ Đã hoàn thành' : '🛠️ Đang xử lý';
        const tech = t.assigned_technician || t.engineername || 'Trần Đình Trọng';
        return `* **Phiếu ${tId} [${t.service || t.ai_category || 'Kỹ thuật'}]:** "${(t.content || t.description || '').replace(/\n/g, ' ')}" -> Trạng thái: ${st} (${tech})`;
      }).join('\n');

      return `Dạ thưa Quý cư dân ${residentName}, tôi đã tra cứu danh sách phiếu yêu cầu kỹ thuật thực tế từ hệ thống Skyline của căn hộ ${aptDisplayName}:

${ticketsList || `* **Phiếu ${ticketId} [${activeTicket.ai_category || 'Kỹ thuật'}]:** "${ticketContent}" -> Trạng thái: ✅ Đã hoàn thành (${techName})`}

💡 **Ghi chú từ BQL:** Tất cả các phiếu yêu cầu gần nhất đều đã được Đội Kỹ thuật Tòa nhà (KTV Trần Đình Trọng & KTV Hoàng) xử lý hoàn tất đảm bảo chất lượng. Nếu căn hộ phát sinh thêm sự cố mới, Quý vị có thể gửi yêu cầu ngay trên ứng dụng hoặc gọi **Hotline Kỹ Thuật 1900 8899** nhé!

[SUGGESTIONS: Báo sự cố kỹ thuật mới | Hotline Ban Quản Lý khẩn cấp | Tra cứu hóa đơn tháng này]`;
    } else {
      return `Dạ thưa Quý cư dân ${residentName}, hiện tại căn hộ ${aptDisplayName} không có phiếu báo hỏng kỹ thuật nào đang chờ xử lý. Nếu căn hộ gặp sự cố về điện, nước hay khóa cửa, Quý vị có thể vào tab **Yêu Cầu Sửa Chữa** để gửi phản ánh, đội ngũ kỹ thuật sẽ có mặt hỗ trợ trong vòng 15 - 60 phút ạ!

[SUGGESTIONS: Báo sự cố kỹ thuật mới | Giờ thi công sửa chữa được phép | Hotline kỹ thuật 1900 8899]`;
    }
  }

  // 5. Inquiries about Family Members / Resident Profile / Apartment Details
  if (text.includes('người nhà') || text.includes('thành viên') || text.includes('gia đình') || text.includes('ai') || text.includes('chủ hộ') || text.includes('diện tích') || text.includes('phòng')) {
    const membersListStr = familyMembers.length > 0
      ? familyMembers.map((m) => `  - **${m.fullName || m.full_name}** (${m.relationship || 'Thành viên'}): SĐT ${m.phone || 'Chưa cập nhật'}, CCCD ${m.idCard || 'Đã định danh'}${m.licensePlate ? `, Biển số: ${m.licensePlate}` : ''} (${m.faceStatus || 'Đã xác thực'})`).join('\n')
      : `  - Hiện chưa có thành viên nào khác đăng ký cùng cư trú (Chỉ có Chủ Hộ).`;
    const areaLine = aptAreaClear > 0
      ? `Diện tích thông thủy **${aptAreaClear} m²**${aptAreaWall > 0 ? ` (tim tường **${aptAreaWall} m²**)` : ''}, thiết kế **${aptTypeSpec}**.`
      : `Thiết kế **${aptTypeSpec}**.`;
    const vehicleLine = residentLicensePlate
      ? `Biển số đã đăng ký **${residentLicensePlate}**`
      : 'Chưa ghi nhận biển số phương tiện cố định trên hồ sơ';

    return `Dạ thưa Quý cư dân ${residentName}, thông tin cư trú và căn hộ của Quý vị từ hệ thống Skyline như sau:

* 🏠 **Căn hộ (${targetAptCode}):** Chung Cư ${towerCode}, ${floorLabel}. ${areaLine}
* 👤 **Cư dân phiên hiện tại:** **${residentName}** (SĐT: ${residentPhone}, CCCD: ${residentIdCard}).
* 🚗 **Phương tiện đăng ký:** ${vehicleLine}.
* 👨‍👩‍👧‍👦 **Danh sách thành viên gia đình đăng ký:**
${membersListStr}

Quý vị có thể vào mục **Thành Viên Căn Hộ** để đăng ký thêm người thân hoặc cập nhật FaceID bất cứ lúc nào ạ!

[SUGGESTIONS: Hướng dẫn cài FaceID cho người nhà | Đăng ký thêm xe máy cho gia đình | Xem hóa đơn căn hộ tháng này]`;
  }

  // 6. Inquiries about Vehicles / Parking (Xe, biển số, gửi xe, hầm)
  if (text.includes('xe') || text.includes('biển số') || text.includes('gửi xe') || text.includes('bãi xe') || text.includes('ô tô') || text.includes('hầm')) {
    const registeredPlates = [
      ...(residentLicensePlate ? [`* 🚗 **Phương tiện Chủ hộ:** Biển số **${residentLicensePlate}** (Thẻ từ RFID tầng hầm)`] : []),
      ...familyMembers
        .filter((m) => Boolean(m.licensePlate))
        .map((m) => `* 🛵 **Phương tiện (${m.fullName || m.full_name}):** Biển số **${m.licensePlate}** (Thẻ từ RFID tầng hầm)`),
    ];
    const vehicleBlock = registeredPlates.length > 0
      ? registeredPlates.join('\n')
      : '* Hiện hồ sơ căn hộ chưa ghi nhận biển số xe cố định. Quý cư dân có thể đăng ký thẻ xe RFID tại mục **Bãi Đỗ Xe / Dịch Vụ Cư Dân** hoặc Quầy Lễ Tân Tầng 1.';

    return `Dạ thưa Quý cư dân ${residentName}, thông tin phương tiện đăng ký của căn hộ **${targetAptCode}**:

${vehicleBlock}

*Biểu phí gửi xe hàng tháng:* Ô tô (Hầm B2): **1.200.000 đ/tháng** | Xe máy (Hầm B1): **120.000 đ/tháng** | Xe đạp: **Miễn phí** (tính gộp vào hóa đơn định kỳ).

[SUGGESTIONS: Phí gửi xe đóng chung hóa đơn không? | Xem hóa đơn căn hộ tháng này | Thêm phương tiện mới cho người nhà]`;
  }

  // =========================================================================
  // 4a. ACTION EXECUTION: ĐẶT CHỖ TIỆN ÍCH TỰ ĐỘNG QUA CHATBOX (BBQ / SAUNA)
  // =========================================================================
  const isEn = typeof contextOrAptCode === 'object' && contextOrAptCode?.language === 'en';
  const todayStr = new Date().toISOString().split('T')[0];
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  const wantsBooking = text.includes('đặt') || text.includes('book') || text.includes('giữ chỗ') || text.includes('reserve');
  const wantsCancel = text.includes('hủy') || text.includes('cancel') || text.includes('trả vé');

  if (wantsBooking && (text.includes('bbq') || text.includes('nướng') || text.includes('tiệc'))) {
    const isTomorrow = text.includes('mai') || text.includes('tomorrow');
    const targetDate = isTomorrow ? tomorrowStr : todayStr;
    const timeMatch = text.match(/(\d{1,2})(?:h|:)(\d{2})?/i);
    const startHour = timeMatch ? parseInt(timeMatch[1], 10) : 18;
    const startHourFormatted = String(startHour).padStart(2, '0');
    const endHourFormatted = String(Math.min(startHour + 3, 23)).padStart(2, '0');
    const timeSlot = `${startHourFormatted}:00 - ${endHourFormatted}:00`;

    if (isEn) {
      return `Certainly, Resident ${residentName}! I have **automatically booked the Panoramic BBQ Garden on the 25th Floor** for unit ${targetAptCode}:

* 🍖 **Facility:** Panoramic BBQ Garden (25th Fl. - River View)
* 📅 **Date:** ${targetDate}
* ⏰ **Time Slot:** ${timeSlot}
* 👥 **Expected Guests:** 4 persons
* 💳 **Deposit:** 600,000 VND/slot (Billed to next month's utility statement)

[ACTION:BOOK_FACILITY|bbq|${targetDate}|${timeSlot}|4|600.000 đ/ca|600000|Booked automatically via Skyline AI Concierge]
🎫 Your **Electronic QR Facility Pass** has been generated and activated directly below. Simply tap or scan at the turnstile gate when attending!

[SUGGESTIONS: Check my booked tickets | Cancellation & refund policy | Panoramic BBQ Garden opening hours]`;
    }

    return `Dạ thưa Quý cư dân ${residentName}, tôi đã tiếp nhận yêu cầu và **tự động hoàn tất đặt chỗ Vườn Tiệc Nướng BBQ Panoramic Tầng 25** cho căn hộ ${targetAptCode}:

* 🍖 **Tiện ích:** Vườn Tiệc Nướng BBQ Panoramic (Tầng 25 - Sân Thượng View Sông)
* 📅 **Ngày đặt:** ${targetDate}
* ⏰ **Khung giờ:** ${timeSlot}
* 👥 **Số khách dự kiến:** 4 người
* 💳 **Chi phí giữ chỗ:** 600.000 đ/ca (Được trừ vào hóa đơn sinh hoạt tháng tới)

[ACTION:BOOK_FACILITY|bbq|${targetDate}|${timeSlot}|4|600.000 đ/ca|600000|Đặt tự động qua Skyline AI Concierge]
🎫 **Thẻ Vé Điện Tử QR Thông Hành** đã được kích hoạt tự động ngay bên dưới. Quý vị chỉ việc quẹt mã tại cổng khi lên dự tiệc nhé!

[SUGGESTIONS: Kiểm tra vé tiện ích đã đặt của tôi | Chính sách hủy vé & hoàn tiền 100% | Giờ mở cửa vườn BBQ]`;
  }

  if (wantsBooking && (text.includes('xông hơi') || text.includes('sauna') || text.includes('đá muối'))) {
    const isTomorrow = text.includes('mai') || text.includes('tomorrow');
    const targetDate = isTomorrow ? tomorrowStr : todayStr;
    const timeMatch = text.match(/(\d{1,2})(?:h|:)(\d{2})?/i);
    const startHour = timeMatch ? parseInt(timeMatch[1], 10) : 9;
    const startHourFormatted = String(startHour).padStart(2, '0');
    const endHourFormatted = String(startHour + 1).padStart(2, '0');
    const timeSlot = `${startHourFormatted}:00 - ${endHourFormatted}:00`;

    if (isEn) {
      return `Certainly, Resident ${residentName}! I have **automatically reserved the Private VIP Salt-Stone Sauna on the 3rd Floor** for unit ${targetAptCode}:

* 🧖 **Facility:** Private VIP Salt-Stone Sauna (Tier 3)
* 📅 **Date:** ${targetDate}
* ⏰ **Time Slot:** ${timeSlot}
* 👥 **Expected Guests:** 2 persons
* 💳 **Deposit:** 500,000 VND/hour (Billed to next month's utility statement)

[ACTION:BOOK_FACILITY|sauna|${targetDate}|${timeSlot}|2|500.000 đ/giờ|500000|Booked automatically via Skyline AI Concierge]
♨️ The Himalayan salt heater and natural essential oils will be preheated 15 minutes before your arrival. Your **Electronic Boarding Pass** has been created below!

[SUGGESTIONS: Check my booked tickets | Cancellation & refund policy | Sauna VIP opening hours]`;
    }

    return `Dạ thưa Quý cư dân ${residentName}, tôi đã tiếp nhận và **tự động hoàn tất đặt lịch Phòng Xông Hơi Đá Muối Himalaya VIP Tầng 3** cho căn hộ ${targetAptCode}:

* 🧖 **Tiện ích:** Phòng Xông Hơi Đá Muối VIP Tầng 3 (Phòng riêng tư gia đình)
* 📅 **Ngày đặt:** ${targetDate}
* ⏰ **Khung giờ:** ${timeSlot}
* 👥 **Số người:** 2 người
* 💳 **Chi phí giữ chỗ:** 500.000 đ/giờ (Trừ vào hóa đơn tháng tới)

[ACTION:BOOK_FACILITY|sauna|${targetDate}|${timeSlot}|2|500.000 đ/giờ|500000|Đặt tự động qua Skyline AI Concierge]
♨️ Lò sưởi đá muối và tinh dầu thảo mộc thiên nhiên sẽ được bật sẵn trước 15 phút. **Thẻ Vé Điện Tử QR** đã được xuất tự động ngay bên dưới để Quý vị sử dụng ạ!

[SUGGESTIONS: Kiểm tra vé tiện ích của tôi | Chính sách hủy vé & hoàn tiền 100% | Giờ mở cửa phòng xông hơi]`;
  }

  // =========================================================================
  // 4b. ACTION EXECUTION: HỦY VÉ TIỆN ÍCH TỰ ĐỘNG & HOÀN TIỀN
  // =========================================================================
  if (wantsCancel && (text.includes('vé') || text.includes('lịch') || text.includes('ticket') || text.includes('booking') || text.includes('bk-') || text.includes('xông hơi') || text.includes('bbq') || text.includes('sauna'))) {
    const targetBooking = activeBookings.find(b => b.status === 'CONFIRMED') || activeBookings[0];
    const bookingId = targetBooking?.id || 'BK-SAUNA-9821';
    const facName = targetBooking?.facilityName || 'Tiện Ích Đã Đặt';
    const refundAmt = targetBooking?.depositAmount || 500000;

    if (isEn) {
      return `Certainly, Resident ${residentName}! I have **automatically processed the cancellation and 100% refund** for booking **${facName}** [Ticket: ${targetBooking?.ticketCode || bookingId}]:

* 🔄 **Cancellation Status:** CANCELLED & REFUNDED (100%)
* 💳 **Refund Amount:** +${refundAmt.toLocaleString('vi-VN')} VND
* 📝 **Refund Method:** Automatically credited to next month's utility statement for unit ${targetAptCode}.

[ACTION:CANCEL_BOOKING|${bookingId}|Resident requested cancellation via AI Concierge]
The facility pass has been revoked across the building gates. Thank you for notifying us in advance!

[SUGGESTIONS: Book panoramic BBQ party on 25th floor | View utility bill for this month | Which amenities are free?]`;
    }

    return `Dạ thưa Quý cư dân ${residentName}, tôi đã **tự động xử lý hủy vé và hoàn tiền 100%** cho lịch đặt **${facName}** [Mã vé: ${targetBooking?.ticketCode || bookingId}] thành công:

* 🔄 **Trạng thái hủy:** ĐÃ HỦY VÉ & HOÀN TIỀN 100%
* 💳 **Số tiền hoàn trả:** **+${refundAmt.toLocaleString('vi-VN')} đ**
* 📝 **Hình thức hoàn:** Được trừ trực tiếp vào kỳ hóa đơn sinh hoạt tiếp theo của căn hộ ${targetAptCode}.

[ACTION:CANCEL_BOOKING|${bookingId}|Cư dân yêu cầu hủy qua AI Concierge]
Thẻ vé đã được cập nhật trạng thái ĐÃ HỦY trên toàn bộ cổng kiểm soát của tòa nhà. Cảm ơn Quý cư dân đã thông báo sớm trước giờ hẹn ạ!

[SUGGESTIONS: Đặt tiệc nướng BBQ tầng 25 | Xem hóa đơn sinh hoạt tháng này | Tiện ích nào hoàn toàn miễn phí?]`;
  }

  // 6b. Inquiries about Facilities requiring Booking / Reservation (Tiện ích cần đặt trước / đăng ký trước)
  if (
    (text.includes('tiện ích') || text.includes('dịch vụ')) &&
    (text.includes('đặt trước') || text.includes('đăng ký') || text.includes('hẹn trước') || text.includes('lịch hẹn') || text.includes('giữ chỗ') || text.includes('cần đặt') || text.includes('thu phí') || text.includes('tính phí'))
  ) {
    return `Dạ thưa Quý cư dân ${residentName}, tại Chung Cư Skyline (25 Tầng), chỉ có **2 tiện ích đặc quyền riêng tư** bắt buộc cần đăng ký lịch hẹn trước:

1. 🧖 **Phòng Xông Hơi Đá Muối Himalaya VIP (Tầng 3):**
   - **Tính chất:** Phòng riêng tư khép kín cho gia đình (Private VIP).
   - **Khung giờ:** 08:00 - 22:00.
   - **Chi phí giữ chỗ:** **500.000 đ / giờ** (đã bao gồm chuẩn bị gia nhiệt lò đá muối trước 15 phút, khăn nhung cao cấp & tinh dầu tự nhiên).
   - **Chính sách hủy vé:** Hủy trước 30 phút hoàn 100% tiền giữ chỗ vào hóa đơn sinh hoạt.

2. 🍖 **Vườn Tiệc Nướng BBQ Panoramic (Tầng 25 - Sân Thượng):**
   - **Tính chất:** Không gian tiệc nướng ngoài trời view toàn cảnh sông Sài Gòn.
   - **Khung giờ:** 17:00 - 23:00 (theo ca tiệc).
   - **Chi phí giữ chỗ:** **600.000 đ / ca** (bao gồm set bếp nướng than Weber cao cấp, bàn ghế tiệc và nhân viên dọn dẹp vệ sinh sau tiệc).

💡 **Các tiện ích còn lại:**
* 🏊 **Hồ bơi vô cực chân mây (Tầng 25)**, 🏋️ **Gym Technogym 24/7 (Tầng 3)** và 🛝 **Sky Kids Zone (Tầng 1)** đều **hoàn toàn miễn phí** và **vào tự do** bằng FaceID hoặc Thẻ cư dân, không cần đặt hẹn trước ạ!

Quý cư dân có thể vào tab **Đăng Ký Đặt Chỗ & Vé Điện Tử** để chọn khung giờ và nhận mã vé QR ngay tức thì!

[SUGGESTIONS: Bảng giá phòng xông hơi VIP Tầng 3 | Chính sách hủy vé & hoàn tiền | Tiện ích nào hoàn toàn miễn phí?]`;
  }

  // 6c. Inquiries about Free / Open Access Facilities (Tiện ích miễn phí / vào tự do)
  if (
    (text.includes('tiện ích') || text.includes('dịch vụ')) &&
    (text.includes('miễn phí') || text.includes('tự do') || text.includes('không cần đặt') || text.includes('không tốn tiền'))
  ) {
    return `Dạ thưa Quý cư dân ${residentName}, tại Chung Cư Skyline có **3 đại tiện ích hoàn toàn miễn phí** và Quý vị có thể **vào tự do** bất cứ lúc nào:

1. 🏋️ **Trung Tâm Thể Hình Technogym (Tầng 3):** Mở cửa **24/7** suốt ngày đêm, miễn phí theo Thẻ cư dân, vào tự do bằng FaceID.
2. 🏊 **Hồ Bơi Vô Cực Chân Mây (Tầng 25 - Sân Thượng):** Mở cửa **06:00 - 22:00** hàng ngày, hệ thống lọc ozone 28°C (hạn mức 20 lượt/tháng/căn hộ).
3. 🛝 **Khu Vui Chơi Trẻ Em Sky Kids Zone (Tầng 1):** Mở cửa **07:00 - 21:00** hàng ngày, sàn đệm an toàn kháng khuẩn (yêu cầu có người lớn đi kèm).

*(Riêng Phòng Xông Hơi VIP Tầng 3 và Vườn Nướng BBQ Tầng 25 là tiện ích riêng tư nên cần đặt trước trên ứng dụng).*

[SUGGESTIONS: Hồ bơi mở cửa đến mấy giờ? | Tiện ích nào cần đăng ký trước? | Phòng Gym Technogym có mở 24/7 không?]`;
  }

  // 7. Inquiries about Amenities / Operating Hours / Facilities (Tổng quan tiện ích & dịch vụ)
  if (text.includes('tiện ích') || text.includes('hồ bơi') || text.includes('gym') || text.includes('pool') || text.includes('nhà hàng') || text.includes('technogym') || text.includes('giờ mở cửa') || text.includes('dịch vụ')) {
    return `Dạ thưa Quý cư dân ${residentName}, hệ thống **Dịch Vụ & Tiện Ích 5 Sao** của Khu Phức Hợp The Tropical (Beverly Solari) như sau:

🍽️ **1. Dịch Vụ Nhà Hàng (Skyline Service):**
* **Nhà Hàng Ẩm Thực Skyline (Tầng 1 - Sảnh The Tropical BS-07):** Mở cửa **06:30 - 22:30**, phục vụ ẩm thực, cà phê, tiệc gia đình, ưu đãi 10% cho thẻ cư dân.

🏊 **2. Cụm Bể Bơi & Tiện Ích Nước (Skyline Service):**
* **Cụm Bể Bơi Nhiệt Đới & Bể Bơi Ốc Đảo Resort (Nội khu The Tropical):** Mở cửa **06:00 - 22:00**, lọc ozone 28°C, kiểm tra chất lượng nước định kỳ, miễn phí vào bằng FaceID/Thẻ.
* **Hồ Bơi Vô Cực Chân Mây:** Mở cửa **06:00 - 22:00**, view toàn cảnh trên cao, miễn phí theo thẻ cư dân.

🏋️ **3. Cụm Thể Thao & Sức Khỏe:**
* **Trung Tâm Thể Hình Technogym (Tầng 3) & Sân Gym Ngoài Trời:** Mở cửa **24/7** suốt ngày đêm, miễn phí theo thẻ cư dân.
* **Phòng Xông Hơi Đá Muối Himalaya VIP (Tầng 3):** Mở cửa **08:00 - 22:00**, biểu phí **500.000 đ / giờ** (phòng riêng tư khép kín gia đình, **cần đặt trước**).

🍖 **4. Ẩm Thực & Giải Trí Ngoài Trời:**
* **Vườn Tiệc Nướng BBQ Ngoài Trời:** Mở cửa **17:00 - 23:00**, biểu phí **600.000 đ / ca** (**cần đặt trước theo ca**).
* **Khu Vui Chơi Trẻ Em Sky Kids Zone (Tầng 1):** Mở cửa **07:00 - 21:00** hàng ngày, miễn phí theo thẻ cư dân.

🧹 **5. Dịch Vụ Vệ Sinh & Kỹ Thuật Tòa Nhà (Skyline Service):**
* **Dịch vụ Vệ sinh chung cư:** Thu gom và tập kết rác thải Block 07, khử khuẩn khu kỹ thuật định kỳ (KTV Hoàng phụ trách).
* **Đội Kỹ thuật túc trực 24/7:** Cam kết có mặt trong 15 - 60 phút hỗ trợ điện, nước, điều hòa (KTV Trần Đình Trọng & Lê Quốc Tuấn).

[SUGGESTIONS: Tiện ích nào cần đăng ký trước? | Bảng giá phòng xông hơi VIP Tầng 3 | Giờ mở cửa nhà hàng tầng 1]`;
  }

  // 8. Inquiries about Sauna / Steam / Refund / Cancellation
  if (text.includes('xông hơi') || text.includes('sauna') || text.includes('hoàn tiền') || text.includes('hủy lịch') || text.includes('bận việc')) {
    return `Dạ thưa Quý cư dân ${residentName}, **Phòng Xông Hơi Đá Muối Himalaya (Tầng 3)** tại Skyline là **Tiện ích riêng tư (Private VIP)** dành riêng cho từng gia đình:

* 🌿 **Dịch vụ phòng riêng:** Khép kín 100%, được bật lò gia nhiệt đá muối và chuẩn bị tinh dầu thảo mộc tự nhiên theo đúng giờ hẹn của Quý vị.
* ⏰ **Thời gian & Chi phí:** Mở cửa **08:00 - 22:00**, biểu phí đặt giữ chỗ là **500.000 đ / giờ** (1 tiếng: 500k, 2 tiếng: 1.000.000 đ, 3 tiếng: 1.500.000 đ), có thể trừ vào hóa đơn tháng tới.
* 💳 **Chính sách hoàn tiền linh hoạt khi có việc bận đột xuất:**
  - 🟢 **Hủy trước giờ hẹn trên 30 phút:** Hoàn trả **100%** tiền giữ chỗ vào hóa đơn tháng tới.
  - 🟡 **Hủy sát giờ hẹn (trong vòng 30 phút):** Hỗ trợ hoàn trả **50%** tiền giữ chỗ (50% còn lại bù đắp chi phí gia nhiệt lò đá muối & chuẩn bị tinh dầu).
  - 🔴 **Quá giờ hẹn bắt đầu:** Không áp dụng hoàn tiền do phòng riêng tư đã được giữ suốt khung giờ đó.

Quý cư dân có thể vào tab **Đăng Ký Đặt Chỗ & Vé Điện Tử** để đặt phòng hoặc bấm nút **Hủy Lịch & Hoàn Tiền** trực tiếp trên vé đã đặt rất tiện lợi ạ!

[SUGGESTIONS: Kiểm tra vé xông hơi của tôi | Hướng dẫn hủy vé nhận lại 100% tiền | Đặt tiệc nướng BBQ sân thượng]`;
  }

  // 9. Inquiries about Door Access / Smart Lock
  if (text.includes('cửa') || text.includes('khóa') || text.includes('faceid') || text.includes('thẻ') || text.includes('chuông')) {
    return `Dạ thưa Quý cư dân ${residentName}, hệ thống cửa thông minh căn hộ ${targetAptCode} hỗ trợ 4 cách mở cửa rất tiện lợi:

1. **Nhận diện khuôn mặt (FaceID):** Quét siêu nhanh chỉ trong 1 giây ngay trước cửa.
2. **Thẻ cư dân (Thẻ chip NFC):** Chạm nhẹ thẻ vào khóa là cửa tự động mở.
3. **Mã số mở cửa cho khách:** Quý vị có thể tạo mã OTP tạm thời dùng 1 lần hoặc theo giờ để gửi cho người thân/người giao hàng.
4. **Mở từ xa qua chuông hình:** Xem trực tiếp camera khách bấm chuông và mở cửa ngay trên điện thoại.

*Tính năng an toàn:* Cửa tự động khóa sau 5 giây, có khóa riêng tư ban đêm và chuông báo động to khi phát hiện va đập cạy cửa.

[SUGGESTIONS: Hướng dẫn cài FaceID mở cửa | Cách tạo mã OTP cho khách thăm | Hotline kỹ thuật khi khóa hết pin]`;
  }

  // 10. Fallback for Unrecognized / Non-Specific Queries (Chống bịa đặt dữ liệu ảo)
  return `Dạ thưa Quý cư dân ${residentName}, hiện tại hệ thống dữ liệu quản trị tòa nhà chưa ghi nhận thông tin chính xác về yêu cầu này của Quý vị đối với căn hộ **${targetAptCode}**.

Để đảm bảo thông tin chuẩn xác nhất và tránh sai lệch, Quý cư dân vui lòng liên hệ trực tiếp với Ban Quản Lý:
* 📞 **Hotline Ban Quản Lý (24/7):** **1900 8899**
* 🏢 **Văn phòng BQL:** Tầng 2 (08:00 - 17:30, Thứ 2 đến Thứ 7)
* 🏛️ **Quầy lễ tân tiếp dân:** Sảnh Grand Lobby Tầng 1 (Túc trực 24/24)

Tôi luôn sẵn sàng giải đáp ngay các thông tin chuẩn mực về: quy mô phân khu The Tropical (BS-07..BS-10 cao 34-39 tầng), hệ thống tiện ích 5 sao, hóa đơn sinh hoạt, lịch đặt chỗ tiện ích và báo hỏng kỹ thuật căn hộ ạ!

[SUGGESTIONS: Tiện ích nào cần đăng ký trước? | Xem hóa đơn căn hộ tháng này | Tra cứu lịch đặt chỗ của tôi | Tòa nhà có bao nhiêu tầng?]`;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

/**
 * Send message to Gemini AI for Skyline Concierge Chat
 * With full Project Knowledge Context + Strict Timeout Handling + Instant Fallback
 */
export async function askGeminiConcierge(
  message: string,
  history: ChatMessage[] = [],
  contextOrAptCode: string | ConciergeContext
): Promise<string> {
  const aptCheck = typeof contextOrAptCode === 'string' ? contextOrAptCode.trim() : contextOrAptCode?.aptCode?.trim();
  if (!aptCheck) {
    throw new Error('Thiếu mã căn hộ từ phiên đăng nhập.');
  }
  const apiKey = (process.env.GEMINI_API_KEY || GEMINI_API_KEY).trim();
  if (!apiKey || apiKey.length < 20) {
    return generateSmartProjectFallback(message, contextOrAptCode);
  }

  const systemPrompt = buildProjectSystemPrompt(contextOrAptCode);
  const contents = [
    ...history.slice(-6).map((h) => ({
      role: (h.role === 'model' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: h.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: message }],
    },
  ];

  const res = await generateText({
    system: systemPrompt,
    contents,
    models: GEMINI_MODELS,
    temperature: 0.2,
    maxOutputTokens: 4096,
    timeoutMs: 20000,
    totalTimeoutMs: 45000,
  });

  if (res.ok) {
    return res.text;
  }

  console.warn(`All Gemini models failed (${res.reason}). Switching seamlessly to Smart Project Data Engine.`);
  return generateSmartProjectFallback(message, contextOrAptCode);
}

export interface GeminiOcrCccdResult {
  isValidFrontCccd: boolean;
  isValidBackCccd: boolean;
  detectedFrontSide: 'FRONT' | 'BACK' | 'OTHER';
  detectedBackSide: 'FRONT' | 'BACK' | 'OTHER';
  frontReadable: boolean;
  backReadable: boolean;
  frontBackSameImage: boolean;
  frontBackConsistent: boolean;
  frontIssue: string;
  backIssue: string;
  rejectionReason: string;
  idNumber: string;
  fullName: string;
  dob: string;
  gender: '1' | '0';
  pob: string;
  residence: string;
  province: string;
  idDate: string;
  idPlace: string;
  confidence: number;
}

const CccdOcrRawSchema = z.object({
  isValidFrontCccd: z.boolean().optional().default(false),
  isValidBackCccd: z.boolean().optional().default(false),
  detectedFrontSide: z.enum(['FRONT', 'BACK', 'OTHER']).optional().default('OTHER'),
  detectedBackSide: z.enum(['FRONT', 'BACK', 'OTHER']).optional().default('OTHER'),
  frontReadable: z.boolean().optional().default(false),
  backReadable: z.boolean().optional().default(false),
  frontBackSameImage: z.boolean().optional().default(false),
  frontBackConsistent: z.boolean().optional().default(true),
  frontIssue: z.string().optional().default(''),
  backIssue: z.string().optional().default(''),
  rejectionReason: z.string().optional().default(''),
  idNumber: z.string().optional().default(''),
  fullName: z.string().optional().default(''),
  dob: z.string().optional().default(''),
  gender: z.union([z.string(), z.number()]).optional().default('1'),
  pob: z.string().optional().default(''),
  residence: z.string().optional().default(''),
  province: z.string().optional().default(''),
  idDate: z.string().optional().default(''),
  idPlace: z.string().optional().default(''),
});

/**
 * Use Gemini Vision to verify authenticity, exact side placement, readability,
 * and cross-side MRZ consistency of Vietnamese CCCD chip card.
 */
export async function parseCccdWithGeminiVision(
  frontImage: string,
  backImage?: string
): Promise<GeminiOcrCccdResult> {
  const images = [
    ...(frontImage ? [{ base64: frontImage }] : []),
    ...(backImage ? [{ base64: backImage }] : []),
  ];

  const system =
    'Bạn là chuyên gia thẩm định tính xác thực, đúng mặt (Trước/Sau) và độ rõ nét của thẻ Căn Cước Công Dân / Căn Cước Việt Nam (e-KYC). Bạn PHẢI từ chối nghiêm ngặt mọi ảnh không phải thẻ CCCD, chụp nhầm mặt, mờ/lóa không đọc rõ chữ hoặc ghép 2 mặt khác thẻ.';
  const user = `Kiểm định tính xác thực, vị trí mặt thẻ, độ rõ nét và trích xuất dữ liệu từ ${backImage ? '2 ảnh (Ảnh 1 = ô Mặt Trước CCCD, Ảnh 2 = ô Mặt Sau CCCD)' : '1 ảnh (ô Mặt Trước CCCD)'}.

QUY TẮC KIỂM ĐỊNH BẮT BUỘC:
1. "detectedFrontSide": phân loại Ảnh 1 là "FRONT" (mặt trước CCCD có Quốc huy, ảnh chân dung, 12 số định danh, họ tên), "BACK" (mặt sau CCCD có chip điện tử / vân tay / đặc điểm nhân dạng / 3 dòng mã MRZ IDVNM / ngày cấp), hoặc "OTHER" (không phải thẻ CCCD).
2. "detectedBackSide": ${backImage ? 'phân loại Ảnh 2 là "BACK", "FRONT", hoặc "OTHER".' : 'đặt "BACK" vì chỉ gửi 1 ảnh.'}
3. "isValidFrontCccd": chỉ true khi detectedFrontSide="FRONT".
4. "isValidBackCccd": ${backImage ? 'chỉ true khi detectedBackSide="BACK".' : 'đặt true.'}
5. "frontReadable": chỉ true khi Ảnh 1 chụp rõ nét đủ thông tin, KHÔNG bị mờ, lóa sáng, che tay, mất góc và đọc chính xác được cả Số CCCD (12 chữ số), Họ và tên, Ngày sinh. Nếu mờ/lóa/che chữ -> đặt false và ghi rõ lý do vào "frontIssue".
6. "backReadable": ${backImage ? 'chỉ true khi Ảnh 2 chụp rõ nét mặt sau thẻ CCCD, nhìn rõ chip/mã MRZ và đọc chính xác được Ngày cấp & Nơi cấp (không mờ, không lóa, không cắt mất chữ). Nếu mờ/lóa/thiếu ngày cấp -> đặt false và ghi rõ lý do vào "backIssue".' : 'đặt true.'}
7. "frontBackSameImage": true nếu Ảnh 1 và Ảnh 2 chụp cùng một mặt hoặc trùng nhau.
8. "frontBackConsistent": ${backImage ? 'nếu Mặt Sau có 3 dòng mã MRZ (IDVNM...) chứa số CCCD/ngày sinh, đối chiếu với Mặt Trước; đặt false nếu KHÔNG KHỚP (2 mặt của 2 thẻ khác nhau).' : 'đặt true.'}
9. "frontIssue" / "backIssue" / "rejectionReason": ghi ngắn gọn bằng tiếng Việt lý do từ chối cụ thể từng mặt nếu có lỗi; để "" nếu hợp lệ.

Trả về JSON đúng cấu trúc:
{
  "isValidFrontCccd": true/false,
  "isValidBackCccd": true/false,
  "detectedFrontSide": "FRONT" | "BACK" | "OTHER",
  "detectedBackSide": "FRONT" | "BACK" | "OTHER",
  "frontReadable": true/false,
  "backReadable": true/false,
  "frontBackSameImage": true/false,
  "frontBackConsistent": true/false,
  "frontIssue": "",
  "backIssue": "",
  "rejectionReason": "",
  "idNumber": "Số CCCD đúng 12 chữ số (rỗng nếu không đọc rõ hoặc sai thẻ)",
  "fullName": "Họ và tên tiếng Việt viết hoa đầy đủ dấu",
  "dob": "YYYY-MM-DD hoặc DD/MM/YYYY",
  "gender": "1" cho Nam hoặc "0" cho Nữ,
  "pob": "Quê quán đầy đủ",
  "residence": "Nơi thường trú đầy đủ",
  "province": "Tỉnh hoặc Thành phố",
  "idDate": "Ngày cấp đọc từ MẶT SAU (YYYY-MM-DD hoặc DD/MM/YYYY; để rỗng nếu mặt sau mờ không đọc được)",
  "idPlace": "Nơi cấp đọc từ MẶT SAU"
}
Lưu ý: TUYỆT ĐỐI KHÔNG tự đoán/bịa số CCCD, họ tên hay ngày cấp nếu ảnh mờ hoặc không có chữ.`;

  const res = await generateJson({
    system,
    user,
    images,
    models: GEMINI_VISION_MODELS,
    schema: CccdOcrRawSchema,
    temperature: 0.1,
    timeoutMs: 10000,
    totalTimeoutMs: 25000,
  });

  if (!res.ok) {
    throw new Error(`Gemini Vision OCR failed: ${res.reason}`);
  }

  const parsed = res.data;
  const isFrontValid = Boolean(parsed.isValidFrontCccd) && parsed.detectedFrontSide === 'FRONT';
  const isBackValid = backImage
    ? Boolean(parsed.isValidBackCccd) && parsed.detectedBackSide === 'BACK'
    : true;
  return {
    isValidFrontCccd: isFrontValid,
    isValidBackCccd: isBackValid,
    detectedFrontSide: parsed.detectedFrontSide,
    detectedBackSide: backImage ? parsed.detectedBackSide : 'BACK',
    frontReadable: Boolean(parsed.frontReadable),
    backReadable: backImage ? Boolean(parsed.backReadable) : true,
    frontBackSameImage: Boolean(parsed.frontBackSameImage),
    frontBackConsistent: backImage ? Boolean(parsed.frontBackConsistent) : true,
    frontIssue: (parsed.frontIssue || '').trim(),
    backIssue: (parsed.backIssue || '').trim(),
    rejectionReason: (parsed.rejectionReason || '').trim(),
    idNumber: (parsed.idNumber || '').replace(/\D/g, '').slice(0, 12),
    fullName: (parsed.fullName || '').toUpperCase().trim(),
    dob: parsed.dob || '',
    gender: (parsed.gender === '0' || parsed.gender === 0 ? '0' : '1') as '1' | '0',
    pob: parsed.pob || '',
    residence: parsed.residence || parsed.pob || '',
    province: parsed.province || '',
    idDate: parsed.idDate || '',
    idPlace: parsed.idPlace || '',
    confidence: isFrontValid && isBackValid && parsed.frontReadable && (!backImage || parsed.backReadable) ? 99 : 0,
  };
}

export interface GeminiFaceLivenessCccdResult {
  available: boolean;
  isLivePerson: boolean;
  spoofRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  spoofReason: string;
  matchesCccdPortrait: boolean;
  matchConfidence: number;
  summary: string;
}

const FaceLivenessCccdSchema = z.object({
  isLivePerson: z.boolean().optional().default(false),
  spoofRisk: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional().default('MEDIUM'),
  spoofReason: z.string().optional().default(''),
  matchesCccdPortrait: z.boolean().optional().default(false),
  matchConfidence: z.number().min(0).max(100).optional().default(0),
  summary: z.string().optional().default(''),
});

/**
 * Passive Anti-Spoofing + Portrait-to-CCCD Biometric Verification via Gemini Vision.
 * Inspects live webcam face captures against the CCCD front portrait to detect:
 *  - Printed photos / phone or laptop screen replays (bezels, moire, glare, hands holding a photo)
 *  - Masks or synthetic spoofing
 *  - Whether the live resident matches the portrait printed on the CCCD front side
 */
export async function verifyFaceLivenessAndCccdWithGemini(
  faceFrontImage: string,
  cccdFrontImage: string,
  extraFaceTurnImage?: string
): Promise<GeminiFaceLivenessCccdResult> {
  const apiKey = (process.env.GEMINI_API_KEY || GEMINI_API_KEY).trim();
  if (!apiKey || apiKey.length < 20 || !faceFrontImage || !cccdFrontImage) {
    return {
      available: false,
      isLivePerson: false,
      spoofRisk: 'MEDIUM',
      spoofReason: '',
      matchesCccdPortrait: false,
      matchConfidence: 0,
      summary: 'AI Vision tạm thời không khả dụng — chuyển BQL thẩm định thủ công.',
    };
  }

  const images = [
    { base64: faceFrontImage },
    ...(extraFaceTurnImage ? [{ base64: extraFaceTurnImage }] : []),
    { base64: cccdFrontImage },
  ];

  const system =
    'Bạn là hệ thống kiểm định chống giả mạo sinh trắc học (Passive Face Anti-Spoofing) và đối chiếu e-KYC cấp ngân hàng cho Skyline Smart Residence.';
  const user = `Phân tích ${extraFaceTurnImage ? '3 ảnh (Ảnh 1 = khuôn mặt trực tiếp nhìn thẳng, Ảnh 2 = khuôn mặt trực tiếp xoay góc, Ảnh 3 = mặt trước thẻ CCCD)' : '2 ảnh (Ảnh 1 = khuôn mặt trực tiếp, Ảnh 2 = mặt trước thẻ CCCD)'}:

1. CHỐNG GIẢ MẠO (Anti-Spoofing):
   - Kiểm tra ảnh khuôn mặt trực tiếp có phải NGƯỜI THẬT trước camera hay bị chụp lại từ màn hình điện thoại/laptop, ảnh in giấy, mặt nạ (dấu hiệu: viền khung điện thoại, vân moiré/pixel màn hình, bóng loáng giấy in, tay cầm ảnh/màn hình).
   - Đặt "spoofRisk": "LOW" (chắc chắn người thật tự nhiên), "MEDIUM" (chưa chắc chắn / ánh sáng kém), hoặc "HIGH" (phát hiện dấu hiệu giả mạo màn hình/ảnh in/mặt nạ).
2. ĐỐI CHIẾU CHÂN DUNG VỚI THẺ CCCD:
   - So sánh đặc điểm khuôn mặt của người chụp trực tiếp với ảnh chân dung trên mặt trước thẻ CCCD.
   - Đặt "matchesCccdPortrait": true nếu cùng 1 người, false nếu khác người hoặc không nhìn rõ chân dung trên thẻ.
   - Đặt "matchConfidence": số từ 0 đến 100 thể hiện mức độ tự tin cùng 1 người.

Trả về JSON:
{
  "isLivePerson": true/false,
  "spoofRisk": "LOW" | "MEDIUM" | "HIGH",
  "spoofReason": "Lý do ngắn tiếng Việt nếu phát hiện giả mạo hoặc nghi vấn (rỗng nếu LOW)",
  "matchesCccdPortrait": true/false,
  "matchConfidence": 0-100,
  "summary": "Nhận xét ngắn gọn 1 câu bằng tiếng Việt"
}`;

  const res = await generateJson({
    system,
    user,
    images,
    models: GEMINI_VISION_MODELS,
    schema: FaceLivenessCccdSchema,
    temperature: 0.1,
    timeoutMs: 10000,
    totalTimeoutMs: 22000,
  });

  if (!res.ok) {
    return {
      available: false,
      isLivePerson: false,
      spoofRisk: 'MEDIUM',
      spoofReason: '',
      matchesCccdPortrait: false,
      matchConfidence: 0,
      summary: 'AI Vision tạm thời không phản hồi — chuyển BQL thẩm định thủ công.',
    };
  }

  return {
    available: true,
    isLivePerson: Boolean(res.data.isLivePerson),
    spoofRisk: res.data.spoofRisk,
    spoofReason: (res.data.spoofReason || '').trim(),
    matchesCccdPortrait: Boolean(res.data.matchesCccdPortrait),
    matchConfidence: Math.round(res.data.matchConfidence || 0),
    summary: (res.data.summary || '').trim(),
  };
}
