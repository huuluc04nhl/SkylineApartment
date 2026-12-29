ALTER TABLE public.visitor_passes
  ADD COLUMN IF NOT EXISTS visitor_id_card VARCHAR(20),
  ADD COLUMN IF NOT EXISTS id_verified BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_visitor_passes_id_card
  ON public.visitor_passes (visitor_id_card)
  WHERE visitor_id_card IS NOT NULL;
