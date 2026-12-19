import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { type StoredUser } from '@/lib/userStore';
import { 
  BILLING_TOOLS, 
  GEMINI_BILLING_TOOL_DECLARATIONS, 
  buildResidentSystemPrompt 
} from '@/lib/billingAiService';
import { GEMINI_API_KEY } from '@/lib/geminiClient';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const session = await getAuthenticatedUser();
    const user: StoredUser | null = session ? session.profile : null;
    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' },
        { status: 401 }
      );
    }

    // Rate Limiting (Postgres-backed, 20 req/min/user)
    const allowed = await checkRateLimit(`ai:${session!.authUserId}`, 20, 60);
    if (!allowed) {
      return NextResponse.json(
        { success: false, message: 'Bạn gửi quá nhiều yêu cầu. Vui lòng chờ 1 phút trước khi hỏi tiếp.' },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const message = (body.message || body.prompt || '').trim();
    const chatHistory = Array.isArray(body.history) ? body.history : [];

    if (!message) {
      return NextResponse.json(
        { success: false, message: 'Vui lòng cung cấp nội dung câu hỏi.' },
        { status: 400 }
      );
    }

    const isAdmin = user.role === 'ADMIN';
    const toolCtx = { user, isAdmin };

    // Set up Server-Sent Event / Text streaming response
    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    (async () => {
      try {
        if (!GEMINI_API_KEY) {
          // Intelligent fallback generator when offline/no key
          const fallbackText = await generateSmartBillingResponse(message, toolCtx);
          for (let i = 0; i < fallbackText.length; i += 8) {
            await writer.write(encoder.encode(fallbackText.slice(i, i + 8)));
            await new Promise(r => setTimeout(r, 20));
          }
          await writer.close();
          return;
        }

        // Call Gemini with Tool Calling
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`;
        const geminiHeaders = {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
        };
        const systemPrompt = buildResidentSystemPrompt(user);

        const contents = [
          { role: 'user', parts: [{ text: systemPrompt }] },
          { role: 'model', parts: [{ text: 'Tôi đã hiểu các quy tắc bảo mật và phạm vi dữ liệu. Tôi sẵn sàng hỗ trợ cư dân về hóa đơn và chi phí.' }] },
          ...chatHistory.slice(-6).map((h: { role?: string; content?: unknown }) => ({
            role: h.role === 'user' ? 'user' : 'model',
            parts: [{ text: String(h.content || '') }],
          })),
          { role: 'user', parts: [{ text: message }] },
        ];

        let geminiRes = await fetch(url, {
          method: 'POST',
          headers: geminiHeaders,
          body: JSON.stringify({
            contents,
            tools: [{ functionDeclarations: GEMINI_BILLING_TOOL_DECLARATIONS }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 1024,
            },
          }),
        });

        if (!geminiRes.ok) {
          // Model error fallback
          const fallbackText = await generateSmartBillingResponse(message, toolCtx);
          for (let i = 0; i < fallbackText.length; i += 8) {
            await writer.write(encoder.encode(fallbackText.slice(i, i + 8)));
            await new Promise(r => setTimeout(r, 15));
          }
          await writer.close();
          return;
        }

        let result = await geminiRes.json();
        let candidate = result?.candidates?.[0]?.content?.parts?.[0];

        // Handle tool calls loop (up to 3 turns)
        let loopCount = 0;
        while (candidate?.functionCall && loopCount < 3) {
          loopCount++;
          const call = candidate.functionCall;
          const fnName = call.name as keyof typeof BILLING_TOOLS;
          const fnArgs = call.args || {};

          let toolOutput: unknown = { error: 'Tool không tồn tại' };
          if (typeof BILLING_TOOLS[fnName] === 'function') {
            const toolFn = BILLING_TOOLS[fnName] as (
              args: Record<string, unknown>,
              ctx: typeof toolCtx
            ) => Promise<unknown>;
            toolOutput = await toolFn((fnArgs || {}) as Record<string, unknown>, toolCtx);
          }

          contents.push({
            role: 'model',
            parts: [{ functionCall: call }],
          });
          contents.push({
            role: 'function',
            parts: [{
              functionResponse: {
                name: fnName,
                response: toolOutput,
              },
            }],
          });

          const followUpRes = await fetch(url, {
            method: 'POST',
            headers: geminiHeaders,
            body: JSON.stringify({
              contents,
              tools: [{ functionDeclarations: GEMINI_BILLING_TOOL_DECLARATIONS }],
              generationConfig: {
                temperature: 0.2,
                maxOutputTokens: 1024,
              },
            }),
          });

          if (!followUpRes.ok) break;
          result = await followUpRes.json();
          candidate = result?.candidates?.[0]?.content?.parts?.[0];
        }

        const finalText = candidate?.text || (await generateSmartBillingResponse(message, toolCtx));
        for (let i = 0; i < finalText.length; i += 12) {
          await writer.write(encoder.encode(finalText.slice(i, i + 12)));
          await new Promise(r => setTimeout(r, 15));
        }
        await writer.close();
      } catch (streamErr) {
        console.error('Billing AI Stream Error:', streamErr);
        try {
          const errFallback = 'Xin lỗi quý cư dân, hệ thống AI đang bận xử lý dữ liệu. Vui lòng xem bảng kê chi tiết tại tab hóa đơn hoặc thử lại sau.';
          await writer.write(encoder.encode(errFallback));
          await writer.close();
        } catch {}
      }
    })();

    return new Response(stream.readable, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, message: (err instanceof Error ? err.message : String(err)) || 'Lỗi xử lý trợ lý hóa đơn.' },
      { status: 500 }
    );
  }
}

/**
 * Intelligent Rule-Based Engine (Guarantees zero-failure when LLM network cuts out)
 */
async function generateSmartBillingResponse(query: string, ctx: { user: StoredUser; isAdmin: boolean }): Promise<string> {
  const norm = query.toLowerCase();
  const aptCode = ctx.user.apartment_code || '';
  const noteFooter = '\n\n*Số liệu trích tự động từ hóa đơn — bạn có thể xem thêm tại bảng kê chi tiết.*';

  // 1. Câu hỏi về thanh toán QR / VNPAY
  if (norm.includes('qr') || norm.includes('vnpay') || norm.includes('cách đóng') || norm.includes('hướng dẫn thanh toán') || norm.includes('how to pay')) {
    return `Để thanh toán hóa đơn căn **${aptCode}** nhanh nhất, bạn làm theo 2 bước:\n\n1. Bấm nút **Thanh Toán** ngay trên hóa đơn cần đóng.\n2. Chọn **Quét mã VietQR** (dùng app ngân hàng bất kỳ) hoặc **VNPAY** — hệ thống tự động gạch nợ sau vài giây.\n\nNếu cần hỗ trợ thêm, bạn có thể gọi hotline Ban Quản Lý **1900 8899** (24/7).`;
  }

  // 2. Câu hỏi về nợ / khoản chưa thanh toán
  if (norm.includes('nợ') || norm.includes('chưa trả') || norm.includes('chưa đóng') || norm.includes('chưa thanh toán') || norm.includes('phải nộp') || norm.includes('unpaid')) {
    const debt = await BILLING_TOOLS.getDebtSummary({}, ctx);
    if (debt.unpaid_count === 0) {
      return `Tin vui cho căn **${aptCode}**: bạn đã thanh toán đủ tất cả hóa đơn, hiện **không còn khoản nào chưa đóng**. Cảm ơn bạn đã thanh toán đúng hạn!${noteFooter}`;
    }
    const billList = debt.unpaid_bills
      .map(b => `• **${b.billing_month}**: **${b.total_amount.toLocaleString('vi-VN')} đ** (hạn đóng: ${b.due_date ? new Date(b.due_date).toLocaleDateString('vi-VN') : 'cuối tháng'})`)
      .join('\n');
    return `Hiện căn **${aptCode}** còn **${debt.unpaid_count} hóa đơn** chưa thanh toán, tổng cộng **${debt.total_debt_amount.toLocaleString('vi-VN')} đ**:\n\n${billList}\n\nBạn có thể bấm thanh toán bằng **VietQR** hoặc **VNPAY** ngay trên màn hình để hệ thống cập nhật tự động.${noteFooter}`;
  }

  // 3. Câu hỏi tóm tắt hóa đơn hoặc điện/nước
  if (
    norm.includes('tóm tắt') ||
    norm.includes('tháng này') ||
    norm.includes('điện') ||
    norm.includes('nước') ||
    norm.includes('tăng') ||
    norm.includes('giảm') ||
    norm.includes('summarize') ||
    norm.includes('electric') ||
    norm.includes('water')
  ) {
    const invoices = await BILLING_TOOLS.getInvoices({}, ctx);
    const latestBill = invoices.bills[0];
    if (latestBill) {
      const detail = await BILLING_TOOLS.getInvoiceDetail({ billId: latestBill.id }, ctx);
      const detailLines = 'details' in detail && Array.isArray(detail.details) ? detail.details : [];
      const waterLine = detailLines.find((d) => d.service_type === 'Water');
      const elecLine = detailLines.find((d) => d.service_type === 'Electricity');
      const mgmtLine = detailLines.find((d) => d.service_type === 'Management_Fee');

      const lines: string[] = [];
      if (elecLine) {
        lines.push(`• **Tiền điện:** ${elecLine.usage} kWh — **${elecLine.total_line_amount.toLocaleString('vi-VN')} đ**`);
      }
      if (waterLine) {
        const alertText = waterLine.ai_anomaly
          ? ` ⚠️ *(${waterLine.anomaly_reason || 'Tăng cao bất thường, nên kiểm tra vòi nước'})*`
          : '';
        lines.push(`• **Tiền nước:** ${waterLine.usage} m³ — **${waterLine.total_line_amount.toLocaleString('vi-VN')} đ**${alertText}`);
      }
      if (mgmtLine) {
        lines.push(`• **Phí quản lý:** **${mgmtLine.total_line_amount.toLocaleString('vi-VN')} đ** (cố định hằng tháng)`);
      }

      const statusLabel = latestBill.status === 'Paid' ? 'Đã thanh toán' : 'Chưa thanh toán';
      const tip = waterLine?.ai_anomaly
        ? '\n\nGợi ý: Tiền nước tăng bất thường — bạn có thể gửi yêu cầu ở mục **Báo Hỏng / Kỹ Thuật** để kỹ thuật viên kiểm tra vòi nước miễn phí.'
        : '';

      return `Tóm tắt hóa đơn **${latestBill.billing_month}** căn **${aptCode}** (tổng **${latestBill.total_amount.toLocaleString('vi-VN')} đ** • ${statusLabel}):\n\n${lines.join('\n')}${tip}${noteFooter}`;
    }
  }

  // 4. Câu hỏi về cách tính phí quản lý
  if (norm.includes('quản lý') || norm.includes('phí ql') || norm.includes('tính thế nào') || norm.includes('tính như thế nào') || norm.includes('công thức') || norm.includes('management')) {
    const invoices = await BILLING_TOOLS.getInvoices({}, ctx);
    let aptMgmtNote = '';
    if (invoices.bills[0]) {
      const detail = await BILLING_TOOLS.getInvoiceDetail({ billId: invoices.bills[0].id }, ctx);
      const detailLines = 'details' in detail && Array.isArray(detail.details) ? detail.details : [];
      const mgmtLine = detailLines.find((d) => d.service_type === 'Management_Fee');
      if (mgmtLine) {
        aptMgmtNote = `\n\nVới căn **${aptCode}** của bạn, phí quản lý cố định mỗi tháng là **${mgmtLine.total_line_amount.toLocaleString('vi-VN')} đ**.`;
      }
    }
    return `Phí quản lý tại Skyline Residence được tính rất đơn giản:\n\n• **Đơn giá:** **18.000 đ / m² / tháng**\n• **Công thức:** Diện tích căn hộ (m²) × 18.000 đ\n• **Đã bao gồm:** Bảo vệ 24/7, vệ sinh khu vực chung, thang máy, hồ bơi Resort và phòng Gym miễn phí.${aptMgmtNote}${noteFooter}`;
  }

  // 5. Mặc định
  const debt = await BILLING_TOOLS.getDebtSummary({}, ctx);
  return `Chào bạn ở căn **${aptCode}**! Mình có thể giúp bạn xem nhanh:\n\n• Tóm tắt hóa đơn tháng này và lý do tiền điện/nước thay đổi.\n• Kiểm tra hóa đơn chưa đóng (hiện căn mình có **${debt.unpaid_count} hóa đơn** chờ thanh toán).\n• Giải thích cách tính phí quản lý, gửi xe và hướng dẫn quét mã QR.\n\nBạn cứ chọn nhanh một gợi ý bên dưới hoặc nhắn câu hỏi nhé!`;
}
