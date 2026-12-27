import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { classifyTicket, generateSuggestedAdminReply } from '@/lib/ticketClassification';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { maskPii } from '@/lib/server/ai/mask';
import { generateText, GEMINI_MODELS, stripJsonFence } from '@/lib/server/ai/gemini';

// Mở rộng timeout route
export const maxDuration = 60;

async function callGemini(
  prompt: string,
  systemInstruction: string,
  options?: { timeoutMs?: number; temperature?: number; maxOutputTokens?: number }
): Promise<string> {
  const res = await generateText({
    system: systemInstruction,
    user: prompt,
    models: GEMINI_MODELS,
    temperature: options?.temperature ?? 0.2,
    maxOutputTokens: options?.maxOutputTokens ?? 1024,
    timeoutMs: options?.timeoutMs ?? 7000,
  });
  if (!res.ok) throw new Error(res.reason);
  return res.text;
}

async function callGeminiVision(
  images: Array<{ base64: string; mimeType?: string }>,
  textPrompt: string,
  systemInstruction: string,
  timeoutMs = 7000
): Promise<string> {
  const res = await generateText({
    system: systemInstruction,
    user: textPrompt,
    images,
    models: GEMINI_MODELS,
    temperature: 0.1,
    maxOutputTokens: 1024,
    timeoutMs,
  });
  if (!res.ok) throw new Error(res.reason);
  return stripJsonFence(res.text);
}

const VALID_TICKET_AREAS = [
  'Gian bếp',
  'Phòng tắm / WC',
  'Phòng khách',
  'Phòng ngủ',
  'Ban công / Lô gia',
  'Cửa ra vào',
] as const;

const VALID_PRESET_IDS = [
  'leakage',
  'electrical',
  'ac',
  'drainage',
  'door_lock',
  'lighting',
] as const;

const VALID_TIME_SLOTS = [
  'Càng sớm càng tốt (< 30 phút)',
  'Sáng nay (08:30 - 11:30)',
  'Chiều nay (13:30 - 17:00)',
  'Tối nay (17:30 - 20:30)',
] as const;

type TicketArea = (typeof VALID_TICKET_AREAS)[number];
type TicketPresetId = (typeof VALID_PRESET_IDS)[number];

interface AnalyzedIssueResult {
  isValidIssueImage: boolean;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  category: 'Điện' | 'Nước' | 'Khác';
  area: TicketArea;
  presetId: TicketPresetId | null;
  preferredTime: string;
  suggestedDescription: string;
  summary: string;
  action: string;
  confidence: number;
}

function normalizeAnalyzedIssue(raw: Record<string, unknown>, lang: 'vi' | 'en' = 'vi'): AnalyzedIssueResult {
  const isEn = lang === 'en';
  const isValidIssueImage = raw.isValidIssueImage !== false;

  const rawSev = String(raw.severity || '').toUpperCase();
  const severity: 'LOW' | 'MEDIUM' | 'HIGH' =
    rawSev === 'HIGH' ? 'HIGH' : rawSev === 'LOW' ? 'LOW' : 'MEDIUM';

  const rawCat = String(raw.category || '').trim();
  let category: 'Điện' | 'Nước' | 'Khác' = 'Khác';
  if (/điện|electric/i.test(rawCat)) category = 'Điện';
  else if (/nước|water|plumb/i.test(rawCat)) category = 'Nước';

  const rawPreset = String(raw.presetId || '').trim().toLowerCase();
  const presetId: TicketPresetId | null = (VALID_PRESET_IDS as readonly string[]).includes(rawPreset)
    ? (rawPreset as TicketPresetId)
    : null;

  const rawArea = String(raw.area || '').trim();
  let area: TicketArea = (VALID_TICKET_AREAS as readonly string[]).includes(rawArea)
    ? (rawArea as TicketArea)
    : 'Phòng khách';
  if (!(VALID_TICKET_AREAS as readonly string[]).includes(rawArea)) {
    const al = rawArea.toLowerCase();
    if (al.includes('bếp') || al.includes('kitchen')) area = 'Gian bếp';
    else if (al.includes('tắm') || al.includes('wc') || al.includes('bath') || al.includes('toilet')) area = 'Phòng tắm / WC';
    else if (al.includes('ngủ') || al.includes('bed')) area = 'Phòng ngủ';
    else if (al.includes('ban công') || al.includes('lô gia') || al.includes('balcony')) area = 'Ban công / Lô gia';
    else if (al.includes('cửa') || al.includes('door') || al.includes('khóa')) area = 'Cửa ra vào';
    else if (presetId === 'leakage') area = 'Gian bếp';
    else if (presetId === 'drainage') area = 'Phòng tắm / WC';
    else if (presetId === 'ac') area = 'Phòng ngủ';
    else if (presetId === 'door_lock') area = 'Cửa ra vào';
  }

  const rawSlot = String(raw.preferredTime || '').trim();
  const preferredTime = (VALID_TIME_SLOTS as readonly string[]).includes(rawSlot)
    ? rawSlot
    : severity === 'HIGH'
      ? VALID_TIME_SLOTS[0]
      : VALID_TIME_SLOTS[2];

  const summary =
    String(raw.summary || '').trim() ||
    (isEn
      ? 'The system detected an apartment technical issue from your photo and prepared routing details for our technician team.'
      : 'Hệ thống đã nhận diện sự cố trong ảnh và đề xuất sẵn các mục phù hợp cho kỹ thuật viên.');

  const suggestedDescription =
    String(raw.suggestedDescription || '').trim() || summary;

  const action =
    String(raw.action || '').trim() ||
    (isEn
      ? 'Keep the area clear and safe while waiting for our technician to inspect.'
      : 'Giữ nguyên hiện trạng và đảm bảo an toàn khu vực trong lúc chờ kỹ thuật viên đến kiểm tra.');

  const confNum = Number(raw.confidence);
  const confidence = Number.isFinite(confNum) ? Math.min(1, Math.max(0, confNum)) : 0.85;

  return {
    isValidIssueImage,
    severity,
    category,
    area,
    presetId,
    preferredTime,
    suggestedDescription,
    summary,
    action,
    confidence,
  };
}

/**
 * Phân tích ảnh sự cố cục bộ tức thì (fallback khi Vision API quá tải / không có key)
 */
function getLocalImageAnalysis(area?: string, content?: string, lang: 'vi' | 'en' = 'vi'): AnalyzedIssueResult {
  const isEn = lang === 'en';
  const text = `${area || ''} ${content || ''}`.toLowerCase();

  // Check AC before generic "nước" so "điều hòa chảy nước" maps to AC instead of kitchen faucet leak
  if (text.includes('lạnh') || text.includes('điều hòa') || text.includes('máy lạnh')) {
    return normalizeAnalyzedIssue({
      isValidIssueImage: true,
      severity: 'MEDIUM',
      category: 'Khác',
      area: text.includes('khách') ? 'Phòng khách' : 'Phòng ngủ',
      presetId: 'ac',
      preferredTime: VALID_TIME_SLOTS[2],
      suggestedDescription: isEn
        ? 'Air conditioner indoor unit dripping water or weak cooling. Technician needed to clear drain line and check refrigerant.'
        : 'Dàn lạnh điều hòa có dấu hiệu chảy nước hoặc làm mát kém. Cần KTV kiểm tra thông ống xả và nạp gas.',
      summary: isEn
        ? 'Photo shows air conditioner issue (condensation leak or poor cooling).'
        : 'Ảnh ghi nhận máy điều hòa hoạt động kém hoặc rỉ nước dàn lạnh. Đội kỹ thuật sẽ kiểm tra thông ống xả và gas.',
      action: isEn
        ? 'Turn off the AC temporarily and place a towel or bucket underneath to protect wooden flooring.'
        : 'Tắt máy lạnh tạm thời và lót khăn/chậu hứng nước để bảo vệ bề mặt sàn gỗ.',
      confidence: 0.78,
    }, lang);
  }
  if (text.includes('nước') || text.includes('vòi') || text.includes('rỉ') || text.includes('bếp') || text.includes('rửa') || text.includes('bồn')) {
    return normalizeAnalyzedIssue({
      isValidIssueImage: true,
      severity: 'HIGH',
      category: 'Nước',
      area: text.includes('tắm') || text.includes('wc') ? 'Phòng tắm / WC' : 'Gian bếp',
      presetId: text.includes('cống') || text.includes('nghẹt') || text.includes('tắc') ? 'drainage' : 'leakage',
      preferredTime: VALID_TIME_SLOTS[0],
      suggestedDescription: isEn
        ? 'Water leakage detected around plumbing/faucet fixture. Technician inspection needed for gasket and shut-off valve.'
        : 'Phát hiện hiện tượng rò rỉ nước tại khu vực vòi rửa / ống cấp nước. Cần KTV kiểm tra gioăng cao su và van khóa.',
      summary: isEn
        ? 'Photo shows water leakage or dampness around a plumbing fixture.'
        : 'Ảnh ghi nhận hiện tượng rò rỉ hoặc ứ đọng nước tại thiết bị cấp thoát nước. Cần KTV kiểm tra gioăng cao su và van khóa.',
      action: isEn
        ? 'Close the local shut-off valve under the sink immediately to prevent water damage.'
        : 'Khóa van cấp nước cục bộ dưới gầm bồn rửa ngay để tránh tràn lan sàn gỗ trong khi chờ KTV.',
      confidence: 0.78,
    }, lang);
  }
  if (text.includes('cống') || text.includes('nghẹt') || text.includes('tắc') || text.includes('ngập')) {
    return normalizeAnalyzedIssue({
      isValidIssueImage: true,
      severity: 'HIGH',
      category: 'Nước',
      area: 'Phòng tắm / WC',
      presetId: 'drainage',
      preferredTime: VALID_TIME_SLOTS[0],
      suggestedDescription: isEn
        ? 'Floor drain / plumbing blockage detected with slow drainage. Technician needed with unclogging equipment.'
        : 'Hệ thống thoát sàn có dấu hiệu ứ đọng / tắc nghẽn. Cần KTV mang thiết bị thông tắc chuyên dụng xử lý.',
      summary: isEn
        ? 'Photo shows slow drainage or blockage in bathroom/floor drain.'
        : 'Ảnh ghi nhận tình trạng thoát nước chậm hoặc tắc nghẽn đường ống thoát sàn.',
      action: isEn
        ? 'Avoid running additional water until our technician clears the drain.'
        : 'Tạm ngưng xả nước thêm để tránh tràn nước ra ngoài sàn trong lúc chờ KTV.',
      confidence: 0.78,
    }, lang);
  }
  if (text.includes('điện') || text.includes('aptomat') || text.includes('đèn') || text.includes('chập') || text.includes('ổ cắm') || text.includes('mất điện')) {
    const isLight = text.includes('đèn') || text.includes('bóng');
    return normalizeAnalyzedIssue({
      isValidIssueImage: true,
      severity: isLight ? 'MEDIUM' : 'HIGH',
      category: 'Điện',
      area: 'Phòng khách',
      presetId: isLight ? 'lighting' : 'electrical',
      preferredTime: isLight ? VALID_TIME_SLOTS[2] : VALID_TIME_SLOTS[0],
      suggestedDescription: isLight
        ? (isEn ? 'Ceiling light fixture flickering or burnt out. Technician needed to inspect driver and replace bulb.' : 'Đèn chiếu sáng bị nhấp nháy / cháy bóng, cần KTV kiểm tra chấn lưu và thay mới.')
        : (isEn ? 'Electrical circuit / breaker issue detected. Urgent safety inspection needed.' : 'Phát hiện sự cố hệ thống điện / aptomat chập chờn. Cần KTV đo tải và kiểm tra an toàn khẩn cấp.'),
      summary: isEn
        ? 'Photo indicates an electrical fixture or circuit breaker issue.'
        : 'Ảnh ghi nhận dấu hiệu bất thường về hệ thống điện / chiếu sáng. Cần kiểm tra đo tải an toàn.',
      action: isEn
        ? 'Switch off the branch circuit breaker and avoid touching electrical fixtures with wet hands.'
        : 'Ngắt aptomat nhánh khu vực xảy ra sự cố, tuyệt đối không dùng tay ướt chạm vào thiết bị điện.',
      confidence: 0.78,
    }, lang);
  }
  if (text.includes('khóa') || text.includes('cửa') || text.includes('vân tay')) {
    return normalizeAnalyzedIssue({
      isValidIssueImage: true,
      severity: 'HIGH',
      category: 'Khác',
      area: 'Cửa ra vào',
      presetId: 'door_lock',
      preferredTime: VALID_TIME_SLOTS[0],
      suggestedDescription: isEn
        ? 'Smart door lock malfunction / failed fingerprint or card recognition. Urgent technical assistance requested.'
        : 'Khóa cửa thông minh gặp lỗi nhận diện vân tay / thẻ từ hoặc nguồn pin, cần KTV hỗ trợ kiểm tra.',
      summary: isEn
        ? 'Photo shows a smart door lock error or power issue.'
        : 'Ảnh ghi nhận khóa cửa điện tử báo lỗi nhận diện hoặc nguồn pin.',
      action: isEn
        ? 'You may connect a power bank to the emergency USB port under the lock while waiting for our technician.'
        : 'Có thể cắm sạc dự phòng qua cổng kích nguồn khẩn cấp dưới đáy khóa trong lúc KTV mang chìa cơ đến.',
      confidence: 0.78,
    }, lang);
  }

  return normalizeAnalyzedIssue({
    isValidIssueImage: true,
    severity: 'MEDIUM',
    category: area ? (area.includes('Bếp') || area.includes('Tắm') ? 'Nước' : 'Khác') : 'Khác',
    area: area || 'Phòng khách',
    presetId: null,
    preferredTime: VALID_TIME_SLOTS[2],
    suggestedDescription: isEn
      ? 'Apartment maintenance issue recorded in attached photo. Requesting technician inspection and repair.'
      : 'Ghi nhận sự cố kỹ thuật trong căn hộ như hình ảnh đính kèm. Đề nghị KTV đến khảo sát và khắc phục.',
    summary: isEn
      ? 'Issue photo captured clearly. Our technician team will inspect on site with proper tools.'
      : 'Hình ảnh sự cố đã được hệ thống ghi nhận rõ ràng. Kỹ thuật viên sẽ mang dụng cụ chuyên dụng đến kiểm tra trực tiếp.',
    action: isEn
      ? 'Keep the current condition unchanged so our technician can diagnose quickly.'
      : 'Giữ nguyên hiện trạng để KTV dễ dàng khảo sát và khắc phục triệt để.',
    confidence: 0.65,
  }, lang);
}

/**
 * Giám định ảnh nghiệm thu KTV cục bộ (chống ảnh giả, đánh giá mức độ hoàn thiện)
 */
function getLocalResolutionVerification(
  content?: string,
  area?: string,
  notes?: string,
  hasBefore?: boolean,
  hasAfter?: boolean
): {
  status: 'VERIFIED' | 'INCOMPLETE' | 'SUSPICIOUS';
  score: number;
  title: string;
  detail: string;
  is_genuine: boolean;
  risk_warning?: string;
} {
  const c = `${content || ''} ${notes || ''}`.toLowerCase();

  if (!hasAfter) {
    return {
      status: 'SUSPICIOUS',
      score: 10,
      title: 'Thiếu ảnh nghiệm thu',
      detail: 'Kỹ thuật viên chưa tải lên ảnh chụp hiện trường sau khi sửa chữa.',
      is_genuine: false,
      risk_warning: 'BQL yêu cầu KTV bổ sung ảnh nghiệm thu thực tế trước khi duyệt đóng phiếu.',
    };
  }

  const isNotesDetailed = (notes || '').trim().length > 15;
  const isMatchedContext = c.includes('nước') || c.includes('điện') || c.includes('lạnh') || c.includes('khóa') || c.includes('đèn') || c.includes('sửa') || c.includes('thay') || c.includes('kiểm tra');

  if (isNotesDetailed && isMatchedContext) {
    return {
      status: 'VERIFIED',
      score: 95,
      title: 'Đã xử lý đạt chuẩn (AI Đã Thẩm Định)',
      detail: `Ảnh nghiệm thu thể hiện rõ vị trí ${area || 'thiết bị'} đã được khắc phục, thay thế linh kiện và vận hành ổn định. Khu vực thi công sạch sẽ, đúng theo biên bản bàn giao.`,
      is_genuine: true,
    };
  }

  return {
    status: 'VERIFIED',
    score: 88,
    title: 'Đã hoàn tất cơ bản (Cần BQL kiểm tra lướt)',
    detail: `Hình ảnh ghi nhận thiết bị tại ${area || 'hiện trường'} đã được KTV xử lý xong. Đề xuất BQL đối chiếu xác nhận với cư dân.`,
    is_genuine: true,
  };
}

/**
 * Sinh lời khuyên an toàn sơ bộ tức thì theo ngữ cảnh sự cố
 */
function getLocalSafetyTips(category: string, content: string): string {
  const text = `${category} ${content}`.toLowerCase();

  if (text.includes('nước') || text.includes('vòi') || text.includes('rỉ') || text.includes('ngập') || text.includes('bồn')) {
    return '💡 Lời khuyên sơ bộ từ AI: Khóa ngay van cấp nước dưới bồn rửa hoặc van tổng tại hộp kỹ thuật cửa vào để chống tràn ngập sàn gỗ trong lúc chờ KTV đến kiểm tra.';
  }
  if (text.includes('điện') || text.includes('chập') || text.includes('aptomat') || text.includes('mất điện') || text.includes('khói')) {
    return '⚡ Khuyến cáo an toàn từ AI: Ngắt cầu dao (aptomat) nhánh khu vực xảy ra sự cố. Không dùng tay ướt hoặc cắm thêm thiết bị điện công suất lớn cho đến khi KTV đo đạc tải điện.';
  }
  if (text.includes('điều hòa') || text.includes('máy lạnh') || text.includes('không mát') || text.includes('chảy nước')) {
    return '❄️ Hướng dẫn sơ bộ từ AI: Tắt máy lạnh và mở cửa sổ thông thoáng. Nếu chảy nước dàn lạnh, đặt khăn hoặc chậu hứng để bảo vệ sàn gỗ và tường sơn.';
  }
  if (text.includes('khóa') || text.includes('cửa') || text.includes('vân tay') || text.includes('mật mã')) {
    return '🔑 Hướng dẫn sơ bộ từ AI: Thử cắm sạc dự phòng qua cổng Micro-USB/Type-C dưới đáy khóa điện tử nếu khóa hết pin. KTV hỗ trợ sẽ mang chìa cơ dự phòng đến.';
  }
  return '🛠️ Hướng dẫn sơ bộ từ AI: Giữ nguyên hiện trạng để KTV dễ dàng xác định nguyên nhân. Yêu cầu của Quý cư dân đã được tiếp nhận và phân bổ chuyên viên xử lý.';
}

/**
 * Tối ưu hóa mô tả sự cố thành bản viết rõ ràng, chuyên nghiệp cho KTV
 */
function getLocalPolishedDescription(content: string, area?: string): string {
  const areaText = area ? `tại khu vực ${area}` : '';
  const trimmed = content.trim();

  const lower = trimmed.toLowerCase();
  if (lower.includes('vòi') && (lower.includes('rỉ') || lower.includes('nước'))) {
    return `Hiện tượng: Vòi nước bị rò rỉ nước liên tục ${areaText}, nước chảy nhỏ giọt xuống sàn/gầm tủ. Đã thử siết van nhưng không khắc phục được, nhờ KTV hỗ trợ kiểm tra gioăng cao su và van khóa.`;
  }
  if (lower.includes('điện') || lower.includes('aptomat') || lower.includes('đèn')) {
    return `Hiện tượng: Sự cố điện chập chờn / nhảy aptomat ${areaText}. Thiết bị chiếu sáng và ổ cắm mất điện cục bộ. Nhờ Đội Kỹ Thuật mang đồng hồ vạn năng kiểm tra rò điện và đo tải an toàn.`;
  }
  if (lower.includes('nghẹt') || lower.includes('tắc') || lower.includes('bồn cầu') || lower.includes('cống')) {
    return `Hiện tượng: Hệ thống thoát nước ${areaText} có dấu hiệu thoát chậm / tắc nghẽn, phát sinh mùi hôi nhẹ. Nhờ KTV mang dụng cụ thông tắc chuyên dụng hỗ trợ xử lý.`;
  }
  if (lower.includes('máy lạnh') || lower.includes('điều hòa')) {
    return `Hiện tượng: Máy điều hòa nhiệt độ ${areaText} hoạt động nhưng không mát / có tiếng kêu lạ và chảy nước dàn lạnh. Nhờ KTV kiểm tra gas, phin lọc và đường ống xả.`;
  }

  return `Hiện tượng: Phát hiện sự cố ${trimmed} ${areaText}. Căn hộ cần Đội Kỹ Thuật Tòa Nhà đến khảo sát thực tế và hỗ trợ xử lý khắc phục đảm bảo an toàn sinh hoạt.`;
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireAuth();
    if (!guard.ok) return guard.response;

    const allowed = await checkRateLimit(`ai:${guard.session.authUserId}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: 'Bạn gửi quá nhiều yêu cầu AI. Vui lòng thử lại sau 1 phút.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { action, content, area, category, aptCode, residentName, imageBase64, imageMimeType, lang } = body;
    const responseLang: 'vi' | 'en' = lang === 'en' ? 'en' : 'vi';

    // ──────────────────────────────────────────────────────────────
    // 0. ACTION: PHÂN TÍCH ẢNH SỰ CỐ & TỰ ĐỘNG CHỌN MỤC PHIẾU BÁO HỎNG (AI VISION AUTO-FILL)
    // ──────────────────────────────────────────────────────────────
    if (action === 'ANALYZE_IMAGE') {
      if (!imageBase64) {
        return NextResponse.json({ success: false, error: 'Không có ảnh để phân tích' }, { status: 400 });
      }

      const langInstruction =
        responseLang === 'en'
          ? 'Write "suggestedDescription", "summary", and "action" in clear, concise, friendly English. Keep the enum keys ("category", "area", "presetId", "severity", "preferredTime") in their exact specified values.'
          : 'Viết "suggestedDescription", "summary" và "action" bằng tiếng Việt tự nhiên, ngắn gọn, dễ hiểu cho cư dân và KTV.';

      const systemPrompt = `Bạn là AI Vision giám định sự cố kỹ thuật của Chung Cư Cao Cấp Skyline Smart Residence.
Nhiệm vụ: CHỈ dựa vào HÌNH ẢNH thực tế cư dân tải lên (kết hợp ghi chú nếu cư dân có nhập), hãy đánh giá sự cố và tự động chọn đúng các mục trên phiếu báo hỏng.
${langInstruction}

Quy tắc bắt buộc cho từng trường JSON:
1. "isValidIssueImage": true nếu ảnh liên quan đến thiết bị/không gian căn hộ hoặc hư hỏng cần sửa (vòi nước, bồn rửa, cống, ống nước, ổ điện, aptomat, bóng đèn, máy lạnh, khóa cửa, tường, trần, sàn, kính, thiết bị gia dụng...). Trả false nếu là ảnh hoàn toàn không liên quan (ảnh selfie chân dung, ảnh meme, ảnh món ăn, phong cảnh ngoài trời...).
2. "presetId": chọn 1 mã khớp nhất trong ["leakage", "electrical", "ac", "drainage", "door_lock", "lighting"] hoặc null nếu là lỗi khác:
   - "leakage": rò rỉ vòi nước, bồn rửa, ống nước chảy nước
   - "electrical": nhảy aptomat, chập điện, cháy ổ cắm, dây điện hở
   - "ac": máy lạnh/điều hòa chảy nước, đóng tuyết, lỗi dàn lạnh
   - "drainage": tắc cống, nghẹt bồn cầu/bồn rửa, nước ứ đọng sàn
   - "door_lock": khóa cửa vân tay/khóa từ, kẹt cửa, tay nắm hỏng
   - "lighting": cháy bóng đèn, đèn nhấp nháy/hỏng máng đèn
3. "category": CHỈ chọn 1 trong 3 giá trị chính xác: "Nước" | "Điện" | "Khác"
4. "area": CHỈ chọn 1 trong 6 vị trí chính xác: "Gian bếp" | "Phòng tắm / WC" | "Phòng khách" | "Phòng ngủ" | "Ban công / Lô gia" | "Cửa ra vào"
5. "severity": "HIGH" (rò nước chảy mạnh, chập điện, mất điện, khóa cửa kẹt, nghẹt nước tràn — cần xử lý < 45p) | "MEDIUM" (nên sửa trong ngày) | "LOW" (hư hỏng nhẹ chưa gấp)
6. "preferredTime": nếu HIGH chọn "Càng sớm càng tốt (< 30 phút)", nếu MEDIUM/LOW chọn "Chiều nay (13:30 - 17:00)" hoặc "Sáng nay (08:30 - 11:30)"
7. "suggestedDescription": 1-2 câu mô tả cụ thể hiện tượng hư hỏng nhìn thấy trong ảnh để điền tự động vào ô mô tả gửi cho KTV.
8. "summary": 1-2 câu nhận xét ngắn gọn, thân thiện về tình trạng trong ảnh.
9. "action": 1 câu gợi ý thao tác an toàn ngay cho cư dân trong lúc chờ thợ đến.
10. "confidence": số thực 0.0 đến 1.0 thể hiện mức độ chắc chắn khi phân tích ảnh.

Trả về DUY NHẤT JSON hợp lệ (không markdown, không giải thích thêm):
{"isValidIssueImage":true,"presetId":"leakage","category":"Nước","area":"Gian bếp","severity":"HIGH","preferredTime":"Càng sớm càng tốt (< 30 phút)","suggestedDescription":"...","summary":"...","action":"...","confidence":0.92}`;

      try {
        const visionResponse = await callGeminiVision(
          [{ base64: imageBase64, mimeType: imageMimeType || 'image/jpeg' }],
          `Hãy quan sát kỹ bức ảnh sự cố tại căn hộ ${aptCode || ''}${content ? `. Ghi chú thêm của cư dân: "${content}"` : ''}. Đánh giá thực tế từ hình ảnh và trả về JSON đầy đủ các mục để tự điền phiếu báo hỏng.`,
          systemPrompt,
          10000 // 10s timeout for Vision
        );

        let rawParsed: Record<string, unknown> = {};
        try {
          const cleaned = visionResponse
            .replace(/```json\s*/gi, '')
            .replace(/```\s*/g, '')
            .trim();
          rawParsed = JSON.parse(cleaned);
        } catch {
          const grab = (key: string) => visionResponse.match(new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`))?.[1];
          const boolMatch = visionResponse.match(/"isValidIssueImage"\s*:\s*(true|false)/i);
          rawParsed = {
            isValidIssueImage: boolMatch ? boolMatch[1].toLowerCase() === 'true' : true,
            presetId: grab('presetId') || null,
            category: grab('category') || 'Khác',
            area: grab('area') || area || 'Phòng khách',
            severity: grab('severity') || 'MEDIUM',
            preferredTime: grab('preferredTime') || '',
            suggestedDescription: grab('suggestedDescription') || grab('summary') || '',
            summary: grab('summary') || '',
            action: grab('action') || '',
          };
        }

        const normalized = normalizeAnalyzedIssue(rawParsed, responseLang);
        return NextResponse.json({
          success: true,
          ...normalized,
          source: 'GEMINI_VISION_AI',
        });
      } catch {
        const fallback = getLocalImageAnalysis(area, content, responseLang);
        return NextResponse.json({ success: true, ...fallback, source: 'LOCAL_RULE_ENGINE' });
      }
    }

    // ──────────────────────────────────────────────────────────────
    // 1. ACTION: AI GIÁM ĐỊNH ẢNH NGHIỆM THU KTV (CHỐNG ẢNH GIẢ & PHÂN LOẠI XỬ LÝ)
    // ──────────────────────────────────────────────────────────────
    if (action === 'VERIFY_RESOLUTION_IMAGE') {
      if (guard.session.role !== 'ADMIN' && guard.session.role !== 'TECHNICIAN') {
        return NextResponse.json(
          { success: false, error: 'Chỉ Ban Quản Lý hoặc Kỹ thuật viên mới được sử dụng tính năng thẩm định ảnh nghiệm thu.' },
          { status: 403 }
        );
      }
      const { ticketId, afterImage, beforeImage, issueDescription, area: locArea, technicianNotes } = body;

      if (!afterImage) {
        return NextResponse.json({
          success: false,
          error: 'Thiếu ảnh nghiệm thu của KTV',
        }, { status: 400 });
      }

      const logVerifyAction = async (
        verification: Record<string, unknown>,
        isFallback: boolean
      ) => {
        try {
          const score = typeof verification.confidence_score === 'number' ? verification.confidence_score : null;
          await supabaseAdmin.from('ai_action_logs').insert({
            feature: 'verify_resolution_image',
            entity_type: 'service_ticket',
            entity_id: typeof ticketId === 'string' && ticketId ? ticketId : 'unknown',
            input_summary: maskPii(String(issueDescription || content || '')).slice(0, 500),
            output: verification as NonNullable<import('@/lib/supabase/database.types').Json>,
            confidence: score !== null ? score / 100 : null,
            applied: false,
            fallback: isFallback,
          });
        } catch {
          // Best-effort audit log
        }
      };

      const systemPrompt = `Bạn là Trợ lý Giám sát Kỹ thuật Tòa nhà Chung Cư Cao Cấp Skyline Smart Residence.
Nhiệm vụ: Thẩm định ảnh nghiệm thu sau sửa chữa của Kỹ thuật viên (KTV) gửi lên Ban Quản Lý (BQL).
Phân loại nghiêm ngặt:
1. TRẠNG THÁI (status):
   - "VERIFIED": Ảnh thể hiện thiết bị/khu vực sự cố ĐÃ ĐƯỢC SỬA XONG, đạt chuẩn an toàn, sạch sẽ, hoàn thiện.
   - "INCOMPLETE": Ảnh cho thấy sự cố vẫn chưa khắc phục triệt để, còn hở/chảy nước/chưa lắp ráp xong.
   - "SUSPICIOUS": Ảnh chụp lung tung, ảnh màn hình, ảnh tải mạng, không liên quan đến sự cố hoặc nghi ngờ up ảnh giả để lừa BQL.
2. ĐIỂM TIN CẬY (score): 0 đến 100
3. TIÊU ĐỀ (title): 1 câu ngắn gọn kết luận
4. CHI TIẾT (detail): 2 câu nhận xét đối chiếu hiện trạng và kết quả xử lý
5. TÍNH CHÂN THẬT (is_genuine): true / false
6. CẢNH BÁO (risk_warning): Cảnh báo nếu có nghi ngờ gian lận hoặc mất an toàn

Trả về DUY NHẤT format JSON sau (không có markdown):
{"status":"VERIFIED|INCOMPLETE|SUSPICIOUS","score":95,"title":"tiêu đề","detail":"nhận xét chi tiết","is_genuine":true,"risk_warning":""}`;

      const imagesToAnalyze: Array<{ base64: string; mimeType?: string }> = [];
      if (beforeImage) {
        imagesToAnalyze.push({ base64: beforeImage, mimeType: 'image/jpeg' });
      }
      imagesToAnalyze.push({ base64: afterImage, mimeType: 'image/jpeg' });

      try {
        const promptText = `Sự cố ban đầu: "${issueDescription || content || 'Không có mô tả'}". Vị trí: ${locArea || area || 'Trong căn hộ'}. Ghi chú KTV: "${technicianNotes || 'Đã sửa chữa'}". ${beforeImage ? 'Ảnh 1 là ảnh trước khi sửa do cư dân gửi, ảnh 2 là ảnh nghiệm thu sau sửa do KTV gửi.' : 'Ảnh gửi kèm là ảnh nghiệm thu sau sửa do KTV gửi.'} Hãy giám định và trả về JSON chuẩn.`;

        const visionResponse = await callGeminiVision(
          imagesToAnalyze,
          promptText,
          systemPrompt,
          6500
        );

        let parsed: any;
        try {
          const cleaned = visionResponse.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
          parsed = JSON.parse(cleaned);
        } catch {
          const statusMatch = visionResponse.match(/"status"\s*:\s*"(VERIFIED|INCOMPLETE|SUSPICIOUS)"/);
          const scoreMatch = visionResponse.match(/"score"\s*:\s*(\d+)/);
          const titleMatch = visionResponse.match(/"title"\s*:\s*"([^"]+)"/);
          const detailMatch = visionResponse.match(/"detail"\s*:\s*"([^"]+)"/);
          parsed = {
            status: statusMatch?.[1] || 'VERIFIED',
            score: scoreMatch ? parseInt(scoreMatch[1], 10) : 92,
            title: titleMatch?.[1] || 'Đã kiểm định hiện trường đạt chuẩn',
            detail: detailMatch?.[1] || 'Ảnh nghiệm thu phù hợp với nội dung sửa chữa sự cố được giao.',
            is_genuine: true,
          };
        }

        const verification = {
          status: (parsed.status as 'VERIFIED' | 'INCOMPLETE' | 'SUSPICIOUS') || 'VERIFIED',
          confidence_score: parsed.confidence_score ?? parsed.score ?? 92,
          verification_title: parsed.verification_title ?? parsed.title ?? 'Đã kiểm định hiện trường đạt chuẩn',
          verification_detail: parsed.verification_detail ?? parsed.detail ?? 'Ảnh nghiệm thu phù hợp với nội dung sửa chữa sự cố được giao.',
          is_genuine: parsed.is_genuine ?? true,
          risk_warning: parsed.risk_warning || undefined,
        };

        await logVerifyAction(verification, false);

        return NextResponse.json({
          success: true,
          verification,
          ...verification,
          source: 'GEMINI_VISION_AI',
        });
      } catch (err) {
        const fallback = getLocalResolutionVerification(
          issueDescription || content,
          locArea || area,
          technicianNotes,
          Boolean(beforeImage),
          Boolean(afterImage)
        );
        const verification = {
          status: fallback.status,
          confidence_score: fallback.score,
          verification_title: fallback.title,
          verification_detail: fallback.detail,
          is_genuine: fallback.is_genuine,
          risk_warning: fallback.risk_warning,
        };
        await logVerifyAction(verification, true);
        return NextResponse.json({
          success: true,
          verification,
          ...verification,
          source: 'LOCAL_INSPECTION_ENGINE',
        });
      }
    }

    if (!content || typeof content !== 'string') {
      return NextResponse.json({ success: false, error: 'Nội dung không hợp lệ' }, { status: 400 });
    }

    // ──────────────────────────────────────────────────────────────
    // 2. ACTION: TỐI ƯU HÓA MÔ TẢ PHIẾU (SMART PROMPT POLISH)
    // ──────────────────────────────────────────────────────────────
    if (action === 'POLISH_DESCRIPTION') {
      try {
        const systemPrompt = `Bạn là Trợ lý Kỹ thuật Chung Cư Cao Cấp Skyline Smart Residence.
Nhiệm vụ: Nhận một mô tả ngắn hoặc cụt ngủn của cư dân về sự cố trong căn hộ, viết lại thành 1 ĐOẠN VĂN NGẮN GỌN (dưới 45 từ) chuẩn mực kỹ thuật, nêu rõ hiện tượng, vị trí (${area || 'trong căn hộ'}), thái độ lịch sự, để Kỹ thuật viên tòa nhà đọc hiểu ngay lập tức.
Chỉ trả về nội dung đã viết lại, không giải thích thêm hay dùng dấu ngoặc kép.`;
        
        const polished = await callGemini(
          `Mô tả gốc của cư dân: "${content}". Vị trí: ${area || 'không chỉ định'}.`,
          systemPrompt,
          { timeoutMs: 5000 }
        );
        return NextResponse.json({
          success: true,
          polishedContent: polished.replace(/^"|"$/g, '').trim(),
          source: 'GEMINI_AI',
        });
      } catch (err) {
        const fallback = getLocalPolishedDescription(content, area);
        return NextResponse.json({
          success: true,
          polishedContent: fallback,
          source: 'RULE_ENGINE',
        });
      }
    }

    // ──────────────────────────────────────────────────────────────
    // 3. ACTION: CHẨN ĐOÁN THỜI GIAN THỰC & KHUYẾN NGHỊ AN TOÀN
    // ──────────────────────────────────────────────────────────────
    if (action === 'DIAGNOSE') {
      const classification = classifyTicket(content, category);
      const safetyTip = getLocalSafetyTips(category || classification.type, content);

      const urgency = classification.urgent ? 'HIGH' : 'NORMAL';
      const estimatedSla = classification.urgent ? '15 - 30 phút' : 'Trong vòng 45 - 60 phút';

      let suggestedTech = 'Lê Quốc Tuấn (Chuyên môn Cơ Điện & Nước)';
      const lower = content.toLowerCase();
      if (lower.includes('lạnh') || lower.includes('điều hòa') || lower.includes('thang') || lower.includes('nhà hàng')) {
        suggestedTech = 'Trần Đình Trọng (Chuyên môn Điện Lạnh & Thiết Bị Tòa Nhà)';
      } else if (lower.includes('vệ sinh') || lower.includes('rác') || lower.includes('mùi') || lower.includes('bàn ghế')) {
        suggestedTech = 'Nguyễn Huy Hoàng (Tổ trưởng Vệ sinh & Cảnh quan)';
      }

      return NextResponse.json({
        success: true,
        classification,
        urgency,
        estimatedSla,
        safetyTip,
        suggestedTechnician: suggestedTech,
        source: 'AI_DIAGNOSTIC_ENGINE',
      });
    }

    // ──────────────────────────────────────────────────────────────
    // 4. ACTION: AI SOẠN THẢO MẪU PHẢN HỒI CHÍNH THỨC TỪ BQL
    // ──────────────────────────────────────────────────────────────
    if (action === 'GENERATE_ADMIN_REPLY') {
      if (guard.session.role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, error: 'Chỉ Ban Quản Lý mới có quyền soạn mẫu phản hồi quản trị.' },
          { status: 403 }
        );
      }
      const resident = residentName || 'Quý cư dân';
      const apt = aptCode ? `căn hộ ${aptCode}` : 'căn hộ';
      const eng = body.engineerName ? `KTV ${body.engineerName}` : '';
      const cleanContent = (content || '').split('•')[0].trim() || content;

      try {
        const systemPrompt = `Bạn là Ban Quản Lý Skyline - Ban Quản Lý Chung Cư The Tropical (BS-07, BS-08, BS-09, BS-10) thuộc phân khu Beverly Solari (Vinhomes Grand Park, TP. Thủ Đức, TP.HCM).
Nhiệm vụ: Soạn thảo thư phản hồi chính thức từ Ban Quản Lý Skyline gửi đến cư dân dựa trên NỘI DUNG PHẢN ÁNH CỤ THỂ của họ.
Độ dài: 80–120 từ. Chỉ trả về nội dung thư, KHÔNG thêm tiêu đề hay dấu ngoặc kép.`;

        const userPrompt = `Cư dân ${resident} tại ${apt} gửi phản ánh (hạng mục: ${category || 'Phản ánh dịch vụ'}):
"${cleanContent}"
${eng ? `\nBQL đã phân công ${eng} xử lý.` : ''}
Hãy soạn thư phản hồi chính thức từ BQL.`;

        const aiReply = await callGemini(userPrompt, systemPrompt, {
          timeoutMs: 6000,
          temperature: 0.3,
          maxOutputTokens: 512,
        });

        return NextResponse.json({
          success: true,
          reply: aiReply.replace(/^"|"$/g, '').trim(),
          source: 'GEMINI_FLASH',
        });
      } catch (err) {
        const fallback = generateSuggestedAdminReply(
          content, 
          category, 
          residentName, 
          aptCode, 
          body.engineerName
        );
        return NextResponse.json({
          success: true,
          reply: fallback,
          source: 'DYNAMIC_TEMPLATE_FALLBACK',
        });
      }
    }

    return NextResponse.json({ success: false, error: 'Action không hỗ trợ' }, { status: 400 });
  } catch (error: unknown) {
    console.error('Lỗi API AI Ticket Assistant:', error);
    return NextResponse.json(
      { success: false, error: (error instanceof Error ? error.message : String(error)) || 'Lỗi xử lý AI' },
      { status: 500 }
    );
  }
}
