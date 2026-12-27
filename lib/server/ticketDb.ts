import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Database } from '@/lib/supabase/database.types';
import type { ServiceTicketRecord, TechnicianRecord } from '@/lib/db/schema';
import {
  type ExtendedServiceRequest,
  type TechnicianProfile,
  serviceTicketRecordToRequest,
  extendedServiceRequestToRecord,
  technicianRecordToProfile,
} from '@/lib/ticketStore';
import { classifyTicket } from '@/lib/ticketClassification';
import { isAiAutomationEnabled } from '@/lib/server/ai/flags';
import { maskPii } from '@/lib/server/ai/mask';
import { aiTriageTicket } from '@/lib/server/ai/ticketTriage';

type TicketRow = Database['public']['Tables']['service_tickets']['Row'];
type TicketInsert = Database['public']['Tables']['service_tickets']['Insert'];
type TicketUpdate = Database['public']['Tables']['service_tickets']['Update'];
type TechRow = Database['public']['Tables']['technicians']['Row'];

function rowToTicketRecord(row: TicketRow): ServiceTicketRecord {
  return {
    id: row.id,
    apartment_code: row.apartment_code,
    resident_name: row.resident_name,
    resident_phone: row.resident_phone,
    content: row.content,
    ai_category: row.ai_category,
    ai_priority: ((row.ai_priority ?? 2) as 1 | 2 | 3),
    priority_color: row.priority_color ?? '#D97706',
    sla_deadline: row.sla_deadline ?? undefined,
    status: (row.status ?? 'Open') as ServiceTicketRecord['status'],
    ticket_type: row.ticket_type as ServiceTicketRecord['ticket_type'],
    ticket_type_label: row.ticket_type_label ?? undefined,
    handled_by: row.handled_by as ServiceTicketRecord['handled_by'],
    ai_reply: row.ai_reply ?? undefined,
    ai_replied_at: row.ai_replied_at ?? undefined,
    admin_reply: row.admin_reply ?? undefined,
    admin_replied_at: row.admin_replied_at ?? undefined,
    admin_replied_by: row.admin_replied_by ?? undefined,
    assigned_technician_id: row.assigned_technician_id ?? undefined,
    assigned_technician_name: row.assigned_technician_name ?? undefined,
    assigned_technician_phone: row.assigned_technician_phone ?? undefined,
    scheduled_time: row.scheduled_time ?? undefined,
    auto_dispatched: row.auto_dispatched ?? undefined,
    ai_dispatch_reason: row.ai_dispatch_reason ?? undefined,
    rating: row.rating ?? undefined,
    resident_feedback: row.resident_feedback ?? undefined,
    rated_at: row.rated_at ?? undefined,
    before_image: row.before_image ?? undefined,
    after_image: row.after_image ?? undefined,
    created_at: row.created_at ?? new Date().toISOString(),
    resolved_at: row.resolved_at ?? undefined,
    updated_at: row.updated_at ?? undefined,
  };
}

function rowToTechRecord(row: TechRow): TechnicianRecord {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    phone: row.phone,
    email: row.email ?? '',
    specialty: row.specialty,
    base_salary: row.base_salary,
    pay_per_ticket: row.pay_per_ticket,
    bonus_per_fivestar: row.bonus_per_fivestar,
    status: (row.status ?? 'AVAILABLE') as TechnicianRecord['status'],
  };
}

export async function listTechniciansDb(): Promise<TechnicianProfile[]> {
  const { data, error } = await supabaseAdmin
    .from('technicians')
    .select('*')
    .order('id', { ascending: true });
  if (error) throw new Error(`Supabase technicians select error: ${error.message}`);
  return (data ?? []).map((r) => technicianRecordToProfile(rowToTechRecord(r)));
}

export async function getTechnicianByIdDb(id: string): Promise<TechnicianProfile | null> {
  const { data, error } = await supabaseAdmin
    .from('technicians')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`Supabase technician select error: ${error.message}`);
  return data ? technicianRecordToProfile(rowToTechRecord(data)) : null;
}

export async function updateTechnicianStatusDb(
  id: string,
  status: 'AVAILABLE' | 'BUSY' | 'OFF_DUTY'
): Promise<void> {
  const { error } = await supabaseAdmin
    .from('technicians')
    .update({ status })
    .eq('id', id);
  if (error) throw new Error(`Supabase technician update error: ${error.message}`);
}

export async function listTicketsDb(
  aptCode?: string,
  phone?: string,
  status?: string
): Promise<ExtendedServiceRequest[]> {
  let query = supabaseAdmin
    .from('service_tickets')
    .select('*')
    .order('created_at', { ascending: false });

  const cleanCode = aptCode ? aptCode.trim().toUpperCase() : '';
  const cleanPhone = phone ? phone.trim() : '';

  if (status) {
    query = query.eq('status', status);
  }
  if (cleanCode && !cleanPhone) {
    query = query.ilike('apartment_code', cleanCode);
  } else if (cleanPhone && !cleanCode) {
    query = query.eq('resident_phone', cleanPhone);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Supabase service_tickets select error: ${error.message}`);

  let list = (data ?? []).map((r) => serviceTicketRecordToRequest(rowToTicketRecord(r)));
  if (cleanCode && cleanPhone) {
    list = list.filter(
      (t) =>
        t.apt_code?.trim().toUpperCase() === cleanCode &&
        t.resident_phone?.trim() === cleanPhone
    );
  } else if (cleanCode || cleanPhone) {
    list = list.filter((t) => {
      const matchApt = cleanCode && t.apt_code?.trim().toUpperCase() === cleanCode;
      const matchPhone = cleanPhone && t.resident_phone?.trim() === cleanPhone;
      return Boolean(matchApt || matchPhone);
    });
  }
  return list;
}

export async function getTicketByIdDb(id: string): Promise<ExtendedServiceRequest | null> {
  const { data, error } = await supabaseAdmin
    .from('service_tickets')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`Supabase service_tickets getById error: ${error.message}`);
  return data ? serviceTicketRecordToRequest(rowToTicketRecord(data)) : null;
}

export async function insertTicketDb(req: ExtendedServiceRequest): Promise<ExtendedServiceRequest> {
  const rec = extendedServiceRequestToRecord(req);
  const payload: TicketInsert = {
    id: rec.id,
    apartment_code: rec.apartment_code,
    resident_name: rec.resident_name,
    resident_phone: rec.resident_phone,
    content: rec.content,
    ai_category: rec.ai_category,
    ai_priority: rec.ai_priority,
    priority_color: rec.priority_color,
    sla_deadline: rec.sla_deadline ?? null,
    status: rec.status,
    ticket_type: rec.ticket_type,
    ticket_type_label: rec.ticket_type_label ?? null,
    handled_by: rec.handled_by,
    ai_reply: rec.ai_reply ?? null,
    ai_replied_at: rec.ai_replied_at ?? null,
    admin_reply: rec.admin_reply ?? null,
    admin_replied_at: rec.admin_replied_at ?? null,
    admin_replied_by: rec.admin_replied_by ?? null,
    assigned_technician_id: rec.assigned_technician_id ?? null,
    assigned_technician_name: rec.assigned_technician_name ?? null,
    assigned_technician_phone: rec.assigned_technician_phone ?? null,
    scheduled_time: rec.scheduled_time ?? null,
    auto_dispatched: rec.auto_dispatched ?? false,
    ai_dispatch_reason: rec.ai_dispatch_reason ?? null,
    rating: rec.rating ?? null,
    resident_feedback: rec.resident_feedback ?? null,
    rated_at: rec.rated_at ?? null,
    before_image: rec.before_image || null,
    after_image: rec.after_image || null,
    created_at: rec.created_at,
    resolved_at: rec.resolved_at ?? null,
    updated_at: rec.updated_at ?? new Date().toISOString(),
  };

  const { data, error } = await supabaseAdmin
    .from('service_tickets')
    .insert(payload)
    .select('*')
    .single();
  if (error) throw new Error(`Supabase service_tickets insert error: ${error.message}`);
  return serviceTicketRecordToRequest(rowToTicketRecord(data));
}

function urgencyToSla(urgency: 'LOW' | 'MEDIUM' | 'HIGH'): {
  priority: 1 | 2 | 3;
  color: string;
  minutes: number;
} {
  if (urgency === 'HIGH') return { priority: 1, color: '#DC2626', minutes: 45 };
  if (urgency === 'LOW') return { priority: 3, color: '#10B981', minutes: 240 };
  return { priority: 2, color: '#D97706', minutes: 120 };
}

async function logAiTriageAction(params: {
  ticketId: string;
  content: string;
  output: Database['public']['Tables']['ai_action_logs']['Insert']['output'];
  confidence: number | null;
  applied: boolean;
  fallback: boolean;
}): Promise<void> {
  try {
    await supabaseAdmin.from('ai_action_logs').insert({
      feature: 'ticket_triage',
      entity_type: 'service_ticket',
      entity_id: params.ticketId,
      input_summary: maskPii(params.content).slice(0, 500),
      output: params.output,
      confidence: params.confidence,
      applied: params.applied,
      fallback: params.fallback,
    });
  } catch {
    // Best-effort audit log; never block ticket creation
  }
}

export async function createTicketFromFormDb(payload: {
  apartment_id?: string;
  apt_code: string;
  resident_name: string;
  resident_phone: string;
  content: string;
  ticket_type?: ExtendedServiceRequest['ticket_type'];
  ticket_type_label?: string;
  ai_category?: string;
  before_image?: string;
}): Promise<ExtendedServiceRequest> {
  const cat = payload.ai_category || 'Khác';
  const isUrgent = cat === 'Nước' || cat === 'Điện';
  const classification = classifyTicket(payload.content, payload.ai_category);
  const ticketType = payload.ticket_type || classification.type;
  const handler = ticketType === 'REPAIR' ? 'TECHNICIAN' : 'MANAGEMENT';
  const isAutoResolved =
    ticketType === 'FEEDBACK' &&
    Boolean(classification.canAutoResolve && classification.autoReplyText);

  let techs: TechnicianProfile[] = [];
  let suggestedTech: TechnicianProfile | undefined;
  if (ticketType === 'REPAIR') {
    techs = await listTechniciansDb();
    if (techs.length > 0) {
      if (cat === 'Điện' || cat === 'Nước') {
        suggestedTech =
          techs.find((t) => t.specialty.includes('Cơ Điện') || t.specialty.includes('Điện')) ||
          techs[0];
      } else if (cat === 'Vệ sinh') {
        suggestedTech = techs.find((t) => t.specialty.includes('Vệ Sinh')) || techs[0];
      } else {
        suggestedTech = techs.find((t) => t.specialty.includes('Đa Năng')) || techs[0];
      }
    }
  }

  let finalCategory = cat;
  let finalPriority: 1 | 2 | 3 = isUrgent ? 1 : 2;
  let finalPriorityColor = isUrgent ? '#DC2626' : '#D97706';
  let finalSlaMinutes = isUrgent ? 45 : 120;
  let aiOutcome: Awaited<ReturnType<typeof aiTriageTicket>> | null = null;

  if (isAiAutomationEnabled()) {
    try {
      aiOutcome = await aiTriageTicket({
        content: payload.content,
        category: payload.ai_category,
        technicians: techs,
      });
      if (aiOutcome.ok) {
        finalCategory = aiOutcome.data.category;
        const mapped = urgencyToSla(aiOutcome.data.urgency);
        finalPriority = mapped.priority;
        finalPriorityColor = mapped.color;
        finalSlaMinutes = mapped.minutes;
      }
    } catch {
      aiOutcome = {
        ok: false,
        reason: 'AI_TRIAGE_EXCEPTION',
        maskedContent: maskPii(payload.content),
      };
    }
  }

  const now = new Date().toISOString();
  const newTicket: ExtendedServiceRequest = {
    id: `TICK-${Date.now().toString().slice(-6)}`,
    apartment_id: payload.apartment_id || `apt-${payload.apt_code.toLowerCase()}`,
    apt_code: payload.apt_code,
    resident_name: payload.resident_name,
    resident_phone: payload.resident_phone,
    content: payload.content,
    ticket_type: ticketType === 'REPAIR' ? 'REPAIR' : 'FEEDBACK',
    ticket_type_label:
      payload.ticket_type_label ||
      (ticketType === 'REPAIR' ? 'Sửa Chữa Kỹ Thuật' : 'Phản Ánh & Ý Kiến'),
    handled_by: handler,
    ai_category: finalCategory,
    ai_priority: finalPriority,
    priority_color: finalPriorityColor,
    sla_deadline: new Date(Date.now() + finalSlaMinutes * 60000).toISOString(),
    sla_minutes_left: finalSlaMinutes,
    status: isAutoResolved ? 'Resolved' : 'Open',
    admin_reply: isAutoResolved ? classification.autoReplyText : undefined,
    admin_replied_at: isAutoResolved ? now : undefined,
    admin_replied_by: isAutoResolved ? 'Hệ Thống Quản Lý Skyline (AI Tự Động)' : undefined,
    ai_suggested_reply: classification.suggestedAdminReply || classification.autoReplyText,
    suggested_technician: suggestedTech?.name,
    suggested_technician_id: suggestedTech?.id,
    suggested_technician_phone: suggestedTech?.phone,
    suggested_match_score: suggestedTech ? 95 : undefined,
    ai_dispatch_reason:
      aiOutcome?.ok && (!aiOutcome.data.technicianId || aiOutcome.data.confidence < 0.75)
        ? aiOutcome.data.reason
        : suggestedTech
          ? `Kỹ thuật viên chuyên trách ${cat} phù hợp nhất.`
          : undefined,
    before_image: payload.before_image || undefined,
    created_at: now,
    updated_at: now,
  };

  let created = await insertTicketDb(newTicket);

  if (aiOutcome) {
    if (aiOutcome.ok) {
      const canAutoAssign =
        ticketType === 'REPAIR' &&
        !isAutoResolved &&
        aiOutcome.data.confidence >= 0.75 &&
        Boolean(aiOutcome.data.technicianId);

      let applied = false;
      let fallback = false;

      if (canAutoAssign && aiOutcome.data.technicianId) {
        try {
          const assigned = await assignTicketRpcDb({
            ticketId: created.id,
            technicianId: aiOutcome.data.technicianId,
            actorId: 'ai-triage',
            actorName: 'AI Triage',
            actorRole: 'AI',
            autoDispatched: true,
            aiDispatchReason: aiOutcome.data.reason,
          });
          if (assigned) {
            created = assigned;
            applied = true;
          }
        } catch {
          fallback = true;
        }
      } else {
        try {
          await insertTicketEventDb({
            ticketId: created.id,
            eventType: 'AI_REPLIED',
            oldStatus: created.status,
            newStatus: created.status,
            actorId: 'ai-triage',
            actorName: 'AI Triage',
            actorRole: 'AI',
            note: `AI gắn nhãn [${aiOutcome.data.category} / ${aiOutcome.data.urgency}] (confidence=${aiOutcome.data.confidence.toFixed(2)}): ${aiOutcome.data.reason}`,
          });
        } catch {
          // Best-effort event log
        }
      }

      await logAiTriageAction({
        ticketId: created.id,
        content: payload.content,
        output: aiOutcome.data,
        confidence: aiOutcome.data.confidence,
        applied,
        fallback,
      });
    } else {
      await logAiTriageAction({
        ticketId: created.id,
        content: payload.content,
        output: { reason: aiOutcome.reason },
        confidence: null,
        applied: false,
        fallback: true,
      });
    }
  }

  return created;
}

export async function updateTicketDb(
  id: string,
  patch: TicketUpdate
): Promise<ExtendedServiceRequest | null> {
  const { data, error } = await supabaseAdmin
    .from('service_tickets')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`Supabase service_tickets update error: ${error.message}`);
  return data ? serviceTicketRecordToRequest(rowToTicketRecord(data)) : null;
}

export async function deleteTicketDb(id: string): Promise<void> {
  const { data: existing } = await supabaseAdmin
    .from('service_tickets')
    .select('assigned_technician_id')
    .eq('id', id)
    .maybeSingle();

  const { error } = await supabaseAdmin.from('service_tickets').delete().eq('id', id);
  if (error) throw new Error(`Supabase service_tickets delete error: ${error.message}`);

  const techId = existing?.assigned_technician_id;
  if (techId) {
    const { data: remaining } = await supabaseAdmin
      .from('service_tickets')
      .select('id')
      .eq('assigned_technician_id', techId)
      .in('status', ['Assigned', 'In_Progress'])
      .limit(1);
    if (!remaining || remaining.length === 0) {
      await supabaseAdmin
        .from('technicians')
        .update({ status: 'AVAILABLE' })
        .eq('id', techId)
        .eq('status', 'BUSY');
    }
  }
}

export class TicketRpcError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function throwMappedRpcError(error: { message: string }): never {
  const msg = error.message || 'Database RPC error';
  if (msg.includes('TICKET_NOT_FOUND:') || msg.includes('TECH_NOT_FOUND:')) {
    throw new TicketRpcError(404, msg.replace(/^(TICKET_NOT_FOUND|TECH_NOT_FOUND):\s*/, ''));
  }
  if (msg.includes('INVALID_TRANSITION:') || msg.includes('TECH_NOT_AVAILABLE:')) {
    throw new TicketRpcError(409, msg.replace(/^(INVALID_TRANSITION|TECH_NOT_AVAILABLE):\s*/, ''));
  }
  throw new Error(`Supabase ticket RPC error: ${msg}`);
}

export async function insertTicketEventDb(params: {
  ticketId: string;
  eventType: Database['public']['Tables']['ticket_events']['Insert']['event_type'];
  oldStatus?: string | null;
  newStatus?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  note?: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin.from('ticket_events').insert({
    id: `EVT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ticket_id: params.ticketId,
    event_type: params.eventType,
    old_status: params.oldStatus ?? null,
    new_status: params.newStatus ?? null,
    actor_id: params.actorId ?? null,
    actor_name: params.actorName ?? null,
    actor_role: params.actorRole ?? null,
    note: params.note ?? null,
  });
  if (error) throw new Error(`Supabase ticket_events insert error: ${error.message}`);
}

function normalizeScheduledIso(raw?: string): string {
  if (raw && typeof raw === 'string') {
    const trimmed = raw.trim();
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
    const minMatch = trimmed.match(/(\d+)\s*phút/i);
    if (minMatch) {
      return new Date(Date.now() + Number(minMatch[1]) * 60_000).toISOString();
    }
  }
  return new Date(Date.now() + 30 * 60_000).toISOString();
}

export async function assignTicketRpcDb(params: {
  ticketId: string;
  technicianId: string;
  scheduledTime?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  autoDispatched?: boolean;
  aiDispatchReason?: string;
}): Promise<ExtendedServiceRequest | null> {
  const { error } = await supabaseAdmin.rpc('assign_ticket_tx', {
    p_ticket_id: params.ticketId,
    p_technician_id: params.technicianId,
    p_scheduled_time: normalizeScheduledIso(params.scheduledTime),
    p_actor_id: params.actorId,
    p_actor_name: params.actorName,
    p_actor_role: params.actorRole,
    p_auto_dispatched: Boolean(params.autoDispatched),
    p_ai_dispatch_reason: params.aiDispatchReason ?? undefined,
  });
  if (error) throwMappedRpcError(error);
  return getTicketByIdDb(params.ticketId);
}

export async function startTicketWorkRpcDb(params: {
  ticketId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
}): Promise<ExtendedServiceRequest | null> {
  const { error } = await supabaseAdmin.rpc('start_ticket_work_tx', {
    p_ticket_id: params.ticketId,
    p_actor_id: params.actorId,
    p_actor_name: params.actorName,
    p_actor_role: params.actorRole,
  });
  if (error) throwMappedRpcError(error);
  return getTicketByIdDb(params.ticketId);
}

export async function resolveTicketRpcDb(params: {
  ticketId: string;
  afterImage?: string | null;
  actorId: string;
  actorName: string;
  actorRole: string;
  note?: string;
}): Promise<ExtendedServiceRequest | null> {
  const { error } = await supabaseAdmin.rpc('resolve_ticket_tx', {
    p_ticket_id: params.ticketId,
    p_after_image: params.afterImage ?? '',
    p_actor_id: params.actorId,
    p_actor_name: params.actorName,
    p_actor_role: params.actorRole,
    p_note: params.note ?? undefined,
  });
  if (error) throwMappedRpcError(error);
  return getTicketByIdDb(params.ticketId);
}

export async function rejectTicketResolutionRpcDb(params: {
  ticketId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  note?: string;
}): Promise<ExtendedServiceRequest | null> {
  const { error } = await supabaseAdmin.rpc('reject_ticket_resolution_tx', {
    p_ticket_id: params.ticketId,
    p_actor_id: params.actorId,
    p_actor_name: params.actorName,
    p_actor_role: params.actorRole,
    p_note: params.note ?? undefined,
  });
  if (error) throwMappedRpcError(error);
  return getTicketByIdDb(params.ticketId);
}
