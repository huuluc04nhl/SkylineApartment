import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/guard';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const guard = await requireAuth(['ADMIN']);
    if (!guard.ok) return guard.response;

    const { searchParams } = new URL(req.url);
    const feature = (searchParams.get('feature') || '').trim();
    const limitParam = Number(searchParams.get('limit') || 25);
    const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(5, limitParam)) : 25;

    let query = supabaseAdmin
      .from('ai_action_logs')
      .select('id, feature, entity_type, entity_id, input_summary, output, confidence, applied, fallback, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (feature && feature !== 'ALL') {
      query = query.eq('feature', feature);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Supabase ai_action_logs select error: ${error.message}`);
    }

    const logs = data ?? [];
    const appliedCount = logs.filter((l) => l.applied).length;
    const fallbackCount = logs.filter((l) => l.fallback).length;

    return NextResponse.json({
      success: true,
      logs,
      stats: {
        total: logs.length,
        appliedCount,
        fallbackCount,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: (err instanceof Error ? err.message : String(err)) || 'Lỗi tải nhật ký AI.',
      },
      { status: 500 }
    );
  }
}
