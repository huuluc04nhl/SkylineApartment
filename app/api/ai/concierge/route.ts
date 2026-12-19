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
        .map((b) => `- Kỳ ${b.billing_month}: ${b.total_amount.toLocaleString('vi-VN')} đ | Trạng thái: ${b.status} | Hạn: ${b.due_date}`)
        .join('\n')
    : '(Không có dữ liệu hóa đơn)';

  const ticketsText = params.tickets.length
    ? params.tickets
        .slice(0, 5)
        .map((t) => `- #${t.id} [${t.ai_category}] ${t.status}: ${maskPii(t.content).slice(0, 100)}`)
        .join('\n')
    : '(Không có phiếu sửa chữa)';

  const bookingsText = params.bookings.length
    ? params.bookings
        .slice(0, 5)
        .map((bk) => `- ${bk.facilityName} | ${bk.bookingDate} ${bk.timeSlot} | Trạng thái: ${bk.status}`)
        .join('\n')
    : '(Không có lịch đặt tiện ích)';

  const visitorsText = params.visitors.length
    ? params.visitors
        .slice(0, 5)
        .map((v) => `- ${maskPii(v.visitorName)} | Trạng thái: ${v.status} | Hiệu lực đến: ${v.validUntil}`)
        .join('\n')
    : '(Không có thẻ khách thăm)';

  return maskPii(
    [
      `Căn hộ phiên hiện tại: ${params.aptCode || 'Chưa gắn căn hộ'}`,
      `Hóa đơn:\n${billsText}`,
      `Phiếu sửa chữa:\n${ticketsText}`,
      `Lịch tiện ích:\n${bookingsText}`,
      `Khách thăm:\n${visitorsText}`,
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
      const system = [
        'Bạn là Skyline AI Concierge (CHẾ ĐỘ CHỈ ĐỌC) thân thiện của chung cư Skyline Smart Residence (The Tropical BS-07..BS-10, Beverly Solari).',
        realtimeBlock,
        'QUY TẮC BẮT BUỘC:',
        '1. CHỈ trả lời dựa trên ngữ cảnh dữ liệu căn hộ của phiên đăng nhập và thời gian thực ở trên. Trả lời ngắn gọn, dễ hiểu, thân thiện.',
        '2. Nếu thiếu dữ liệu hoặc cư dân hỏi về căn hộ khác, nói rõ không có dữ liệu / chỉ tra cứu được căn hộ của chính mình, TUYỆT ĐỐI không bịa số liệu.',
        '3. KHÔNG thực hiện bất kỳ hành động thay đổi dữ liệu nào. Nếu cư dân muốn thao tác, hướng dẫn kèm liên kết phù hợp:',
        '   - Hóa đơn & thanh toán VietQR/VNPAY: /portal?tab=resident-finance',
        '   - Phiếu sửa chữa & báo hỏng: /portal?tab=resident-tickets',
        '   - Đặt tiện ích & vé QR: /portal?tab=resident-facilities',
        '   - Khách thăm & mã QR: /portal?tab=resident-visitors',
        '   - Hotline Ban Quản Lý 24/7: 1900 8899.',
        'Chỉ trả về JSON: {"reply": string, "suggestions": string[]}.',
      ].join('\n');

      const userPrompt = [
        `Ngữ cảnh căn hộ (đã ẩn PII):\n${groundedContext}`,
        `Câu hỏi cư dân (${language === 'en' ? 'EN' : 'VI'}): ${maskPii(message)}`,
      ].join('\n\n');

      const aiRes = await generateJson({
        system,
        user: userPrompt,
        schema: ConciergeReplySchema,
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
          ? `Hiện tại không thể kết nối AI để tổng hợp dữ liệu cho căn hộ ${targetApt}. Quý cư dân vui lòng kiểm tra trực tiếp tại Hóa đơn (/portal?tab=resident-finance), Phiếu sửa chữa (/portal?tab=resident-tickets), Tiện ích (/portal?tab=resident-facilities) hoặc Khách thăm (/portal?tab=resident-visitors).`
          : 'Tài khoản hiện tại chưa gắn mã căn hộ nên chưa có dữ liệu để tra cứu.',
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

