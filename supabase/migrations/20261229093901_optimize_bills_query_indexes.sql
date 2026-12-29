-- Composite & FK indexes to speed up 3-month recent billing window and archive lookups
CREATE INDEX IF NOT EXISTS idx_bills_apt_month_created
  ON public.bills (apartment_code, billing_month, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bills_billing_month
  ON public.bills (billing_month, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bill_details_bill_id
  ON public.bill_details (bill_id);
