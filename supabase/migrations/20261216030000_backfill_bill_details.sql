-- Backfill missing Management_Fee and Parking line items for bills without Management_Fee
INSERT INTO public.bill_details (
  id, bill_id, service_type, service_name, usage, unit_price, total_line_amount
)
SELECT
  'bd-' || b.id || '-mgmt',
  b.id,
  'Management_Fee',
  'Phí Quản Lý Vận Hành',
  COALESCE(a.clear_area, 65),
  18000,
  ROUND(COALESCE(a.clear_area, 65) * 18000)
FROM public.bills b
LEFT JOIN public.apartments a ON a.apt_code = b.apartment_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.bill_details d
  WHERE d.bill_id = b.id AND d.service_type = 'Management_Fee'
)
ON CONFLICT (id) DO NOTHING;

UPDATE public.bills b
SET total_amount = COALESCE((
  SELECT SUM(d.total_line_amount) FROM public.bill_details d WHERE d.bill_id = b.id
), b.total_amount)
WHERE COALESCE(b.total_amount, 0) = 0;
