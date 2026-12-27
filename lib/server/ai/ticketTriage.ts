import 'server-only';
import { z } from 'zod';
import { generateJson } from './gemini';
import { maskPii } from './mask';
import type { TechnicianProfile } from '@/lib/ticketStore';

export const TicketTriageSchema = z.object({
  category: z.enum(['Điện', 'Nước', 'Điều hòa', 'Vệ sinh', 'Khác']),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  technicianId: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string().max(200),
});

export type TicketTriageResult = z.infer<typeof TicketTriageSchema>;

export type AiTriageOutcome =
  | { ok: true; data: TicketTriageResult; model: string; maskedContent: string }
  | { ok: false; reason: string; maskedContent: string };

export async function aiTriageTicket(params: {
  content: string;
  category?: string;
  technicians: TechnicianProfile[];
}): Promise<AiTriageOutcome> {
  const maskedContent = maskPii(params.content || '');
  const availableTechs = params.technicians.filter((t) => t.status === 'AVAILABLE');
  const availableIds = new Set(availableTechs.map((t) => t.id));

  const techListText =
    availableTechs.length > 0
      ? availableTechs
          .map((t) => `- ${t.id}: ${t.name} (chuyên môn: ${t.specialty})`)
          .join('\n')
      : '(Không có kỹ thuật viên nào đang AVAILABLE)';

  const system = [
    'Bạn là trợ lý điều phối kỹ thuật của chung cư Skyline Smart Residence.',
    'Hãy phân loại sự cố, đánh giá mức độ khẩn cấp và chọn 1 kỹ thuật viên phù hợp đang ở trạng thái AVAILABLE (hoặc null nếu không có KTV nào phù hợp/đang rảnh).',
    'Ưu tiên KTV có chuyên môn khớp nhất đang AVAILABLE. Nếu chuyên viên chính đang bận nhưng có KTV đa năng / "Kỹ Thuật Tòa Nhà" đang AVAILABLE có thể hỗ trợ xử lý sự cố căn hộ, hãy cân nhắc phân công KTV đó và ghi rõ lý do hỗ trợ trong reason.',
    'Chỉ trả về JSON hợp lệ khớp đúng schema:',
    '{"category":"Điện|Nước|Điều hòa|Vệ sinh|Khác","urgency":"LOW|MEDIUM|HIGH","technicianId":string|null,"confidence":0..1,"reason":string<=200}',
    'Không bịa đặt technicianId ngoài danh sách được cung cấp. reason ngắn gọn tối đa 200 ký tự bằng tiếng Việt.',
  ].join('\n');

  const user = [
    `Danh mục cư dân chọn (nếu có): ${params.category || 'Chưa rõ'}`,
    `Nội dung yêu cầu: ${maskedContent}`,
    `Danh sách kỹ thuật viên đang rảnh (AVAILABLE):\n${techListText}`,
  ].join('\n\n');

  const result = await generateJson({
    system,
    user,
    schema: TicketTriageSchema,
  });

  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      maskedContent,
    };
  }

  const validTechnicianId =
    result.data.technicianId && availableIds.has(result.data.technicianId)
      ? result.data.technicianId
      : null;

  return {
    ok: true,
    data: {
      ...result.data,
      technicianId: validTechnicianId,
    },
    model: result.model,
    maskedContent,
  };
}
