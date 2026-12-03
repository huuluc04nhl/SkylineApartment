-- ============================================================================
-- MIGRATION 20261204000000: PAYMENT_TRANSACTIONS TABLE
-- Lưu trữ lịch sử giao dịch VNPay theo từng txn_ref, phục vụ đối soát & chống trùng lặp
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id text NOT NULL,
  txn_ref text NOT NULL UNIQUE,
  amount numeric NOT NULL,
  status text NOT NULL CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'DUPLICATE_SUCCESS')),
  vnp_transaction_no text,
  vnp_response_code text,
  bank_code text,
  raw_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_bill_id
  ON public.payment_transactions (bill_id);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_status
  ON public.payment_transactions (status);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read payment_transactions" ON public.payment_transactions;
CREATE POLICY "Admin read payment_transactions"
  ON public.payment_transactions
  FOR SELECT
  TO authenticated
  USING (public.current_role() = 'ADMIN');
