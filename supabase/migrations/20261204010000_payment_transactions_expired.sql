-- ============================================================================
-- MIGRATION 20261204010000: ADD EXPIRED STATUS TO PAYMENT_TRANSACTIONS
-- Cho phép đánh dấu EXPIRED các giao dịch PENDING quá 20 phút
-- ============================================================================

ALTER TABLE public.payment_transactions
  DROP CONSTRAINT IF EXISTS payment_transactions_status_check;

ALTER TABLE public.payment_transactions
  ADD CONSTRAINT payment_transactions_status_check
  CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'DUPLICATE_SUCCESS', 'EXPIRED'));
