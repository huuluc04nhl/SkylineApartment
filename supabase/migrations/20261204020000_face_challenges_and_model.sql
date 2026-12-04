-- ============================================================================
-- MIGRATION 20261204020000: FACE_CHALLENGES & DESCRIPTOR_MODEL
-- 1. Thêm descriptor_model vào face_enrollments (chỉ cho phép face-api-resnet128-v1 đăng nhập)
-- 2. Tạo bảng face_challenges (jti dùng một lần, TTL 60s) chỉ cho service_role truy cập
-- ============================================================================

ALTER TABLE public.face_enrollments
  ADD COLUMN IF NOT EXISTS descriptor_model text;

CREATE TABLE IF NOT EXISTS public.face_challenges (
  jti uuid PRIMARY KEY,
  user_hint text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_face_challenges_expires_at
  ON public.face_challenges (expires_at);

ALTER TABLE public.face_challenges ENABLE ROW LEVEL SECURITY;
-- Không tạo policy cho anon/authenticated: chỉ server dùng service_role được phép đọc/ghi/dọn jti.
