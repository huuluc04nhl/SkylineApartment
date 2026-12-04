-- Server-managed Phone OTP table (RLS enabled, service_role only)

CREATE TABLE IF NOT EXISTS public.login_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164 text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_otps_phone_created
  ON public.login_otps (phone_e164, created_at DESC);

ALTER TABLE public.login_otps ENABLE ROW LEVEL SECURITY;
-- No anon or authenticated policies: only service_role may read/write public.login_otps.
