import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  },
}));

const MOCK_TECHS = [
  {
    id: 'KTV-01',
    user_id: 'u-1',
    name: 'Nguyễn Văn Điện',
    phone: '0901111111',
    email: 'ktv1@skyline.example.com',
    specialty: 'Cơ Điện',
    base_salary: 10000000,
    pay_per_ticket: 50000,
    bonus_per_fivestar: 20000,
    status: 'AVAILABLE',
  },
  {
    id: 'KTV-02',
    user_id: 'u-2',
    name: 'Trần Văn Bận',
    phone: '0902222222',
    email: 'ktv2@skyline.example.com',
    specialty: 'Nước',
    base_salary: 10000000,
    pay_per_ticket: 50000,
    bonus_per_fivestar: 20000,
    status: 'BUSY',
  },
];

describe('Ticket AI Triage integration (createTicketFromFormDb)', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;
  let insertedTicketRow: Record<string, unknown> | null = null;
  let assignedTicketRow: Record<string, unknown> | null = null;
  let aiActionLogs: Record<string, unknown>[] = [];
  let ticketEvents: Record<string, unknown>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, GEMINI_API_KEY: 'test-gemini-key', AI_AUTOMATION_ENABLED: 'true' };
    insertedTicketRow = null;
    assignedTicketRow = null;
    aiActionLogs = [];
    ticketEvents = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === 'technicians') {
        return {
          select: () => ({
            order: async () => ({ data: MOCK_TECHS, error: null }),
          }),
        };
      }

      if (table === 'service_tickets') {
        return {
          insert: (payload: Record<string, unknown>) => {
            insertedTicketRow = { ...payload };
            return {
              select: () => ({
                single: async () => ({ data: insertedTicketRow, error: null }),
              }),
            };
          },
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: assignedTicketRow || insertedTicketRow,
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'ticket_events') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            ticketEvents.push(payload);
            return { error: null };
          },
        };
      }

      if (table === 'ai_action_logs') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            aiActionLogs.push(payload);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    mockRpc.mockImplementation(async (fn: string, params: Record<string, unknown>) => {
      if (fn === 'assign_ticket_tx' && insertedTicketRow) {
        assignedTicketRow = {
          ...insertedTicketRow,
          status: 'Assigned',
          assigned_technician_id: params.p_technician_id,
          assigned_technician_name: 'Nguyễn Văn Điện',
          assigned_technician_phone: '0901111111',
          scheduled_time: params.p_scheduled_time,
          auto_dispatched: params.p_auto_dispatched,
          ai_dispatch_reason: params.p_ai_dispatch_reason,
        };
      }
      return { error: null };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('tin cậy cao (>=0.75) với KTV hợp lệ -> tự gán qua RPC, autoDispatched=true, actor AI, mask PII', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      category: 'Điện',
                      urgency: 'HIGH',
                      technicianId: 'KTV-01',
                      confidence: 0.92,
                      reason: 'Sự cố chập điện cần KTV Cơ Điện xử lý gấp',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const { createTicketFromFormDb } = await import('@/lib/server/ticketDb');
    const created = await createTicketFromFormDb({
      apt_code: 'CH-06',
      resident_name: 'Cư dân Test',
      resident_phone: '0900000001',
      content: 'Ổ cắm phòng khách bị chập điện, gọi 0912345678 hoặc CCCD 079123456789',
      ai_category: 'Khác',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const fetchBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
    const promptSent = fetchBody.contents[0].parts[0].text as string;
    expect(promptSent).not.toContain('0912345678');
    expect(promptSent).not.toContain('079123456789');
    expect(promptSent).toContain('[PHONE]');
    expect(promptSent).toContain('[ID]');

    expect(mockRpc).toHaveBeenCalledWith(
      'assign_ticket_tx',
      expect.objectContaining({
        p_technician_id: 'KTV-01',
        p_actor_role: 'AI',
        p_auto_dispatched: true,
        p_ai_dispatch_reason: 'Sự cố chập điện cần KTV Cơ Điện xử lý gấp',
      })
    );
    expect(created.status).toBe('Assigned');
    expect(created.auto_dispatched).toBe(true);
    expect(created.ai_category).toBe('Điện');
    expect(created.ai_priority).toBe(1);

    expect(aiActionLogs).toHaveLength(1);
    expect(aiActionLogs[0]).toMatchObject({
      feature: 'ticket_triage',
      applied: true,
      fallback: false,
      confidence: 0.92,
    });
    expect(String(aiActionLogs[0].input_summary)).not.toContain('0912345678');
  });

  it('tin cậy thấp (<0.75) -> không gán, chỉ gắn nhãn urgency/category và ghi ticket_events actor AI', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      category: 'Điều hòa',
                      urgency: 'LOW',
                      technicianId: 'KTV-01',
                      confidence: 0.55,
                      reason: 'Mô tả chưa rõ ràng, cần admin xác nhận thêm',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const { createTicketFromFormDb } = await import('@/lib/server/ticketDb');
    const created = await createTicketFromFormDb({
      apt_code: 'CH-06',
      resident_name: 'Cư dân Test',
      resident_phone: '0900000001',
      content: 'Máy lạnh hơi ồn nhẹ',
      ticket_type: 'REPAIR',
      ai_category: 'Khác',
    });

    expect(mockRpc).not.toHaveBeenCalled();
    expect(created.status).toBe('Open');
    expect(created.ai_category).toBe('Điều hòa');
    expect(created.ai_priority).toBe(3);

    expect(ticketEvents).toHaveLength(1);
    expect(ticketEvents[0]).toMatchObject({
      event_type: 'AI_REPLIED',
      actor_role: 'AI',
    });
    expect(aiActionLogs[0]).toMatchObject({
      applied: false,
      fallback: false,
      confidence: 0.55,
    });
  });

  it('AI trả KTV không tồn tại hoặc không AVAILABLE -> coi như null, không gán', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      category: 'Nước',
                      urgency: 'HIGH',
                      technicianId: 'KTV-02', // BUSY, không AVAILABLE
                      confidence: 0.95,
                      reason: 'Rò rỉ nước bồn rửa',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const { createTicketFromFormDb } = await import('@/lib/server/ticketDb');
    const created = await createTicketFromFormDb({
      apt_code: 'CH-06',
      resident_name: 'Cư dân Test',
      resident_phone: '0900000001',
      content: 'Bồn rửa bị rỉ nước',
      ticket_type: 'REPAIR',
      ai_category: 'Nước',
    });

    expect(mockRpc).not.toHaveBeenCalled();
    expect(created.status).toBe('Open');
    expect(created.ai_dispatch_reason).toBe('Rò rỉ nước bồn rửa');
    expect(aiActionLogs[0]).toMatchObject({
      applied: false,
      fallback: false,
      output: expect.objectContaining({ technicianId: null }),
    });
  });

  it('deleteTicketDb tự giải phóng KTV đang BUSY về AVAILABLE khi không còn phiếu hoạt động', async () => {
    const techUpdates: Array<Record<string, unknown>> = [];
    mockFrom.mockImplementation((table: string) => {
      if (table === 'service_tickets') {
        return {
          select: (cols?: string) => {
            if (cols === 'assigned_technician_id') {
              return {
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { assigned_technician_id: 'KTV-02' },
                    error: null,
                  }),
                }),
              };
            }
            return {
              eq: () => ({
                in: () => ({
                  limit: async () => ({ data: [], error: null }),
                }),
              }),
            };
          },
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      if (table === 'technicians') {
        return {
          update: (payload: Record<string, unknown>) => {
            techUpdates.push(payload);
            return {
              eq: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const { deleteTicketDb } = await import('@/lib/server/ticketDb');
    await deleteTicketDb('TICK-STALE-1');
    expect(techUpdates).toEqual([{ status: 'AVAILABLE' }]);
  });

  it('Gemini lỗi -> fallback về hành vi từ khóa cũ mà không throw, ghi fallback=true', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('Gemini network down')) as unknown as typeof fetch;

    const { createTicketFromFormDb } = await import('@/lib/server/ticketDb');
    const created = await createTicketFromFormDb({
      apt_code: 'CH-06',
      resident_name: 'Cư dân Test',
      resident_phone: '0900000001',
      content: 'Đèn hành lang bị hỏng',
      ticket_type: 'REPAIR',
      ai_category: 'Điện',
    });

    expect(mockRpc).not.toHaveBeenCalled();
    expect(created.status).toBe('Open');
    expect(created.ai_category).toBe('Điện');
    expect(created.ai_priority).toBe(1);
    expect(created.ai_dispatch_reason).toBe('Kỹ thuật viên chuyên trách Điện phù hợp nhất.');
    expect(aiActionLogs[0]).toMatchObject({
      applied: false,
      fallback: true,
    });
  });

  it('cờ AI_AUTOMATION_ENABLED tắt -> không gọi Gemini và giữ nguyên luồng cũ', async () => {
    process.env.AI_AUTOMATION_ENABLED = 'false';
    const fetchMock = vi.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    const { createTicketFromFormDb } = await import('@/lib/server/ticketDb');
    const created = await createTicketFromFormDb({
      apt_code: 'CH-06',
      resident_name: 'Cư dân Test',
      resident_phone: '0900000001',
      content: 'Vòi nước bị rỉ nhẹ',
      ticket_type: 'REPAIR',
      ai_category: 'Nước',
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(aiActionLogs).toHaveLength(0);
    expect(created.status).toBe('Open');
    expect(created.ai_category).toBe('Nước');
    expect(created.ai_dispatch_reason).toBe('Kỹ thuật viên chuyên trách Nước phù hợp nhất.');
  });
});
