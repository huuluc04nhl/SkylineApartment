-- Bảng lưu log thực thi AI tự động phía server
CREATE TABLE IF NOT EXISTS public.ai_action_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feature TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  input_summary TEXT NOT NULL DEFAULT '',
  output JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence NUMERIC,
  applied BOOLEAN NOT NULL DEFAULT FALSE,
  fallback BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_action_logs_feature_created
  ON public.ai_action_logs (feature, created_at DESC);

ALTER TABLE public.ai_action_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read ai_action_logs" ON public.ai_action_logs;
CREATE POLICY "Admin read ai_action_logs"
  ON public.ai_action_logs
  FOR SELECT
  TO authenticated
  USING (public.current_role() = 'ADMIN');
-- Không tạo policy INSERT/UPDATE/DELETE cho anon/authenticated: chỉ service_role được phép ghi.
