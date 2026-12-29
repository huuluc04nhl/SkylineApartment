import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/guard';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { askGeminiConcierge, generateSmartProjectFallback, extractAiSuggestions, extractAiAction, ConciergeContext } from '@/lib/geminiClient';
import { findUserByIdentifierDb, listApartmentMembersDb } from '@/lib/server/userDb';
import { listBillsWithDetailsDb } from '@/lib/server/billingDb';
import { listTicketsDb } from '@/lib/server/ticketDb';
import { listVisitorPassesDb } from '@/lib/server/visitorDb';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { isAiAutomationEnabled } from '@/lib/server/ai/flags';
import { generateJson } from '@/lib/server/ai/gemini';
import { maskPii } from '@/lib/server/ai/mask';
import { buildAiRealtimeContextBlock } from '@/lib/realtimeClock';

export const maxDuration = 60;

const ConciergeReplySchema = z.object({
  reply: z.string().min(1),
  suggestions: z.array(z.string()).max(4).optional(),
});

function formatFriendlyBillStatus(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'PAID') return 'Đã thanh toán';
  if (s === 'OVERDUE') return 'Quá hạn thanh toán';
  if (s === 'PARTIAL') return 'Thanh toán một phần';
  return 'Chưa thanh toán';
}

function formatFriendlyTicketStatus(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'RESOLVED' || s === 'CLOSED') return 'Đã xử lý xong';
  if (s === 'IN_PROGRESS') return 'Kỹ thuật viên đang xử lý';
  if (s === 'ASSIGNED') return 'Đã phân công kỹ thuật viên';
  return 'Mới tiếp nhận';
}

function formatFriendlyVisitorStatus(status?: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'CHECKED_IN') return 'Khách đang ở trong tòa nhà';
  if (s === 'COMPLETED') return 'Khách đã ra về';
  if (s === 'EXPIRED') return 'Thẻ đã hết hạn';
  return 'Đang hiệu lực (chờ khách đến)';
}

function buildGroundedContext(params: {
  aptCode: string;
  bills: Awaited<ReturnType<typeof listBillsWithDetailsDb>>;
  tickets: Awaited<ReturnType<typeof listTicketsDb>>;
  bookings: NonNullable<ConciergeContext['bookings']>;
  visitors: Awaited<ReturnType<typeof listVisitorPassesDb>>;
}): string {
  const billsText = params.bills.length
    ? params.bills
        .slice(0, 5)
        .map((b) => {
          const detailLines = Array.isArray(b.details) && b.details.length > 0
            ? ' | Chi tiết: ' +
              b.details
                .map(
                  (d) =>
                    `${d.service_name || d.service_type}: ${Number(d.total_line_amount || 0).toLocaleString('vi-VN')} đ` +
                    (d.usage ? ` (${d.usage} ${d.unit || ''})` : '') +
                    (d.ai_anomaly && d.anomaly_reason ? ` [Lưu ý: ${d.anomaly_reason}]` : '')
                )
                .join('; ')
            : '';
          return `- Kỳ ${b.billing_month}: ${b.total_amount.toLocaleString('vi-VN')} đ | Trạng thái: ${formatFriendlyBillStatus(b.status)} | Hạn đóng: ${b.due_date}${detailLines}`;
        })
        .join('\n')
    : '(Hiện chưa có hóa đơn nào)';

  const ticketsText = params.tickets.length
    ? params.tickets
        .slice(0, 5)
        .map((t) => `- Phiếu #${t.id} (${t.ai_category || 'Kỹ thuật'}) — ${formatFriendlyTicketStatus(t.status)}: ${maskPii(t.content).slice(0, 120)}`)
        .join('\n')
    : '(Không có yêu cầu sửa chữa đang mở)';

  const bookingsText = params.bookings.length
    ? params.bookings
        .slice(0, 5)
        .map((bk) => `- ${bk.facilityName} | Ngày ${bk.bookingDate} (${bk.timeSlot}) | ${bk.status === 'CONFIRMED' ? 'Đã xác nhận' : bk.status === 'CHECKED_IN' ? 'Đã sử dụng' : 'Đã hủy'}`)
        .join('\n')
    : '(Chưa có lịch đặt tiện ích nào)';

  const visitorsText = params.visitors.length
    ? params.visitors
        .slice(0, 5)
        .map((v) => `- ${maskPii(v.visitorName)} | ${formatFriendlyVisitorStatus(v.status)} | Hiệu lực đến: ${v.validUntil}`)
        .join('\n')
    : '(Chưa có thẻ mời khách nào)';

  return maskPii(
    [
      `Căn hộ phiên hiện tại: ${params.aptCode || 'Chưa gắn căn hộ'}`,
      `Hóa đơn gần đây:\n${billsText}`,
      `Yêu cầu sửa chữa:\n${ticketsText}`,
      `Lịch đặt tiện ích:\n${bookingsText}`,
      `Thẻ mời khách:\n${visitorsText}`,
    ].join('\n\n')
  );
}

export async function POST(req: NextRequest) {
  let userMessage = '';
  let fallbackContext: ConciergeContext = {
    aptCode: '',
    userName: 'Cư dân Skyline',
    userRole: 'OWNER',
  };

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
    const {
      message,
      history,
      bookings,
      visitors,
      tickets,
      bills,
      members,
      language,
    } = body;

    userMessage = message || '';

    if (!message || typeof message !== 'string' || !message.trim()) {
      return NextResponse.json(
        { success: false, error: 'Tin nhắn không được để trống.' },
        { status: 400 }
      );
    }

    const sessionUser = guard.session.profile;
    const targetApt = (guard.session.apartment_code || '').trim();
    const residentPhone = sessionUser.phone || '';

    if (isAiAutomationEnabled() && targetApt) {
      const [actualBills, actualTickets, actualVisitors, bookingsRes] = await Promise.all([
        targetApt ? listBillsWithDetailsDb(targetApt) : Promise.resolve([]),
        targetApt ? listTicketsDb(targetApt) : Promise.resolve([]),
        targetApt ? listVisitorPassesDb({ apartmentCode: targetApt }) : Promise.resolve([]),
        targetApt
          ? supabaseAdmin
              .from('facility_bookings')
              .select('id, facility_id, booking_date, time_slot, ticket_code, status')
              .ilike('apartment_code', targetApt)
              .order('created_at', { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [] }),
      ]);

      const actualBookings: NonNullable<ConciergeContext['bookings']> = (bookingsRes?.data || []).map((b) => ({
        id: b.id,
        facilityId: b.facility_id,
        facilityName: b.facility_id,
        bookingDate: b.booking_date,
        timeSlot: b.time_slot,
        ticketCode: b.ticket_code,
        status: (b.status as 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED') || 'CONFIRMED',
      }));

      const groundedContext = buildGroundedContext({
        aptCode: targetApt,
        bills: actualBills,
        tickets: actualTickets,
        bookings: actualBookings,
        visitors: actualVisitors,
      });

      const realtimeBlock = buildAiRealtimeContextBlock();
      const historyLines = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h: { role?: string; text?: unknown }) => {
              const speaker = h.role === 'user' ? 'Cư dân' : 'Trợ lý';
              return `${speaker}: ${maskPii(String(h.text || '')).slice(0, 220)}`;
            })
            .filter(Boolean)
            .join('\n')
        : '';

      const system = [
        'Bạn là Trợ lý Cư dân Skyline (Skyline AI Concierge) — phong thái tận tâm, tự nhiên, lịch sự như quản gia chung cư 5 sao tại The Tropical (BS-07..BS-10, Beverly Solari).',
        realtimeBlock,
        'QUY TẮC BẮT BUỘC:',
        '1. Trả lời đúng trọng tâm, giọng văn tự nhiên, gần gũi, dễ hiểu (không lặp lại kiểu văn mẫu cứng nhắc). Nếu cư dân hỏi bằng tiếng Anh hoặc ngôn ngữ đang là EN, trả lời hoàn toàn bằng tiếng Anh tự nhiên.',
        '2. CHỈ sử dụng số liệu thực tế thuộc căn hộ của phiên đăng nhập ở bên dưới. Nếu thiếu thông tin hoặc cư dân hỏi về căn hộ khác, trả lời lịch sự rằng bạn chỉ tra cứu được thông tin căn hộ của chính mình — TUYỆT ĐỐI không bịa số liệu.',
        '3. TUYỆT ĐỐI KHÔNG in ra đường dẫn kỹ thuật (như /portal?tab=...), không dùng từ ngữ lập trình hay hệ thống (như SQL, API, Database, JSON, UNPAID, ACTIVE, CHẾ ĐỘ CHỈ ĐỌC). Thay vào đó hãy gọi tên mục thân thiện (như mục Hóa Đơn, mục Báo Hỏng & Sửa Chữa, mục Tiện Ích Cư Dân, mục Mã QR Khách, Hotline Ban Quản Lý 1900 8899).',
        '4. Chỉ trả về JSON: {"reply": string, "suggestions": string[]} với 2–3 gợi ý hỏi tiếp tự nhiên theo đúng ngữ cảnh câu chuyện.',
      ].join('\n');

      const userPrompt = [
        `Thông tin thực tế của căn hộ (đã ẩn thông tin nhạy cảm):\n${groundedContext}`,
        historyLines ? `Hội thoại gần đây:\n${historyLines}` : '',
        `Câu hỏi mới của cư dân (${language === 'en' ? 'EN' : 'VI'}): ${maskPii(message)}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const aiRes = await generateJson({
        system,
        user: userPrompt,
        schema: ConciergeReplySchema,
        temperature: 0.45,
      });

      if (aiRes.ok) {
        return NextResponse.json({
          success: true,
          reply: aiRes.data.reply,
          suggestions: aiRes.data.suggestions ?? [],
          action: undefined,
          grounded: true,
          timestamp: new Date().toISOString(),
        });
      }

      return NextResponse.json({
        success: true,
        reply: targetApt
          ? language === 'en'
            ? `Skyline AI is briefly busy right now. You can view the latest details for Unit ${targetApt} directly in Bills, Repairs, Amenities, or Visitor QR on your portal, or call Management Hotline 1900 8899.`
            : `Trợ lý AI hiện đang tạm bận đôi chút. Quý cư dân có thể xem thông tin mới nhất của căn hộ ${targetApt} ngay tại mục Hóa Đơn, Báo Hỏng, Tiện Ích hoặc Mã QR Khách trên cổng cư dân, hoặc gọi Hotline Ban Quản Lý 1900 8899 ạ.`
          : language === 'en'
          ? 'Your account is not linked to an apartment unit yet. Please contact Building Management (1900 8899) for assistance.'
          : 'Tài khoản hiện tại chưa được gắn mã căn hộ nên chưa có thông tin để tra cứu. Quý cư dân vui lòng liên hệ Ban Quản Lý (1900 8899).',
        suggestions: [],
        action: undefined,
        grounded: true,
        isFallback: true,
        timestamp: new Date().toISOString(),
      });
    }

    const dynamicUser = targetApt ? await findUserByIdentifierDb(targetApt) : undefined;

    // Always resolve authoritative data from Supabase for the session's apartment
    const queryAptMeta = async () => {
      if (!targetApt) return undefined;
      try {
        const q = supabaseAdmin
          .from('apartments')
          .select('apt_code, tower_code, floor_number, clear_area, wall_area, bedrooms, bathrooms, type_label')
          .ilike('apt_code', targetApt);
        const res = typeof (q as { limit?: unknown }).limit === 'function' ? await q.limit(1) : undefined;
        return Array.isArray(res?.data) ? res.data[0] : undefined;
      } catch {
        return undefined;
      }
    };

    const [actualBills, actualTickets, actualVisitors, actualMembers, bookingsRes, aptRow] = await Promise.all([
      targetApt ? listBillsWithDetailsDb(targetApt) : Promise.resolve([]),
      targetApt ? listTicketsDb(targetApt, residentPhone) : Promise.resolve([]),
      targetApt ? listVisitorPassesDb({ apartmentCode: targetApt }) : Promise.resolve([]),
      targetApt ? listApartmentMembersDb(targetApt) : Promise.resolve([]),
      targetApt
        ? supabaseAdmin.from('facility_bookings').select('*').ilike('apartment_code', targetApt).order('created_at', { ascending: false }).limit(10)
        : Promise.resolve({ data: [] }),
      queryAptMeta(),
    ]);
    const actualBookings: NonNullable<ConciergeContext['bookings']> = (bookingsRes?.data || []).map((b) => ({
      id: b.id,
      facilityId: b.facility_id,
      facilityName: b.facility_id,
      bookingDate: b.booking_date,
      timeSlot: b.time_slot,
      ticketCode: b.ticket_code,
      status: (b.status as 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED') || 'CONFIRMED',
    }));

    const context: ConciergeContext = {
      aptCode: targetApt,
      towerCode: aptRow?.tower_code || undefined,
      floorNumber: aptRow?.floor_number ?? undefined,
      aptAreaClear: aptRow?.clear_area ? Number(aptRow.clear_area) : undefined,
      aptAreaWall: aptRow?.wall_area ? Number(aptRow.wall_area) : undefined,
      aptBedrooms: aptRow?.bedrooms ?? undefined,
      aptBathrooms: aptRow?.bathrooms ?? undefined,
      aptTypeLabel: aptRow?.type_label || undefined,
      userName: sessionUser.fullname || sessionUser.full_name || dynamicUser?.fullname || dynamicUser?.full_name || 'Cư dân Skyline',
      userRole: guard.session.role,
      phone: residentPhone || dynamicUser?.phone || '',
      email: guard.session.email || sessionUser.email || dynamicUser?.email || '',
      idCard: dynamicUser?.id_number || dynamicUser?.id_card_no || '',
      licensePlate: dynamicUser?.license_plate || '',
      bookings: actualBookings,
      tickets: actualTickets,
      visitors: actualVisitors,
      bills: actualBills,
      members: actualMembers,
      language: language === 'en' ? 'en' : 'vi',
    };

    fallbackContext = context;

    const rawReply = await askGeminiConcierge(message, history || [], context);
    const { cleanText: textAfterAction, action } = extractAiAction(rawReply);
    const { cleanText, suggestions } = extractAiSuggestions(textAfterAction);

    return NextResponse.json({
      success: true,
      reply: cleanText,
      suggestions,
      action,
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error('Handled error in /api/ai/concierge:', error);
    // Never fail the user: return instant smart project data answer using resident's prompt!
    const fallbackAnswer = generateSmartProjectFallback(userMessage || '', fallbackContext);
    const { cleanText: textAfterAction, action } = extractAiAction(fallbackAnswer);
    const { cleanText, suggestions } = extractAiSuggestions(textAfterAction);
    return NextResponse.json({
      success: true,
      reply: cleanText,
      suggestions,
      action,
      timestamp: new Date().toISOString(),
      isFallback: true,
    });
  }
}

