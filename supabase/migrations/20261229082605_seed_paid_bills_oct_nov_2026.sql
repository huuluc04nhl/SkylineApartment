-- Seed Paid utility bills & line items for Tháng 10/2026 and Tháng 11/2026 across all 12 occupied apartments
WITH seed_apts(slug, apt_code, owner_name, area, parking_qty, parking_unit_price, elec_oct, water_oct, elec_nov, water_nov, pay_oct, pay_nov, paid_day_oct, paid_day_nov) AS (
  VALUES
    ('bs08-ch04', 'BS08-CH04', 'Lê Hoàng Nam',     65.0, 2,  660000, 310, 19, 325, 20, 'VIETQR', 'VNPAY',  '2026-10-29 03:15:00+00', '2026-11-28 08:40:00+00'),
    ('bs08-ch07', 'BS08-CH07', 'Đỗ Thu Hà',        43.0, 1,  120000, 215, 13, 228, 14, 'VNPAY',  'VIETQR', '2026-10-30 06:20:00+00', '2026-11-29 10:12:00+00'),
    ('bs08-ch08', 'BS08-CH08', 'Nguyễn Văn Cường', 42.5, 0,       0, 205, 12, 218, 13, 'VIETQR', 'VIETQR', '2026-11-01 04:05:00+00', '2026-11-30 07:45:00+00'),
    ('bs09-ch05', 'BS09-CH05', 'Phạm Minh Tuấn',   63.5, 1, 1200000, 298, 18, 312, 19, 'VNPAY',  'VNPAY',  '2026-10-28 09:30:00+00', '2026-11-27 11:25:00+00'),
    ('bs09-ch10', 'BS09-CH10', 'Vũ Quang Huy',     41.0, 2,  660000, 225, 14, 236, 15, 'VIETQR', 'VNPAY',  '2026-11-02 02:50:00+00', '2026-12-01 05:18:00+00'),
    ('bs09-ch12', 'BS09-CH12', 'Lê Đức Hải',       40.5, 0,       0, 196, 12, 210, 13, 'VIETQR', 'VIETQR', '2026-10-29 07:10:00+00', '2026-11-28 09:05:00+00'),
    ('bs10-ch02', 'BS10-CH02', 'Vũ Cát Thịnh',     35.0, 0,       0, 172, 10, 184, 11, 'VNPAY',  'VIETQR', '2026-11-03 08:00:00+00', '2026-12-02 06:30:00+00'),
    ('bs10-ch09', 'BS10-CH09', 'Hoàng Anh Dũng',   65.5, 0,       0, 320, 20, 334, 21, 'VIETQR', 'VNPAY',  '2026-10-31 05:40:00+00', '2026-11-29 12:15:00+00'),
    ('bs10-ch11', 'BS10-CH11', 'Đặng Phương Linh', 44.0, 2,  660000, 230, 14, 242, 15, 'VNPAY',  'VIETQR', '2026-11-01 11:20:00+00', '2026-12-01 09:50:00+00'),
    ('ch-01',     'CH-01',     'Nguyễn Thị Mai',   64.0, 2,  660000, 305, 19, 318, 20, 'VIETQR', 'VIETQR', '2026-10-28 04:15:00+00', '2026-11-28 04:55:00+00'),
    ('ch-03',     'CH-03',     'Bùi Văn Thành',    46.5, 1,  120000, 238, 15, 250, 16, 'VNPAY',  'VNPAY',  '2026-11-02 10:10:00+00', '2026-12-03 08:22:00+00'),
    ('ch-06',     'CH-06',     'Trần Hữu Lực',     42.0, 2,  660000, 285, 17, 296, 18, 'VIETQR', 'VNPAY',  '2026-10-29 08:30:00+00', '2026-11-29 07:40:00+00')
),
months_expanded AS (
  SELECT
    'bill-2026-10-' || slug AS bill_id,
    apt_code,
    owner_name,
    'Tháng 10/2026'::varchar AS billing_month,
    '2026-11-05 23:59:59+00'::timestamptz AS due_date,
    '2026-10-25 02:00:00+00'::timestamptz AS created_at,
    paid_day_oct::timestamptz AS paid_at,
    pay_oct::varchar AS payment_method,
    CASE WHEN pay_oct = 'VIETQR' THEN 'SEPAY_WEBHOOK:BIDV' ELSE 'VNPAY_IPN' END AS confirmed_by,
    CASE WHEN pay_oct = 'VIETQR' THEN 'SEPAY-202610-' || UPPER(REPLACE(slug, '-', '')) ELSE 'VNP-202610-' || UPPER(REPLACE(slug, '-', '')) END AS transaction_ref,
    area, parking_qty, parking_unit_price,
    elec_oct AS elec_kwh,
    water_oct AS water_m3
  FROM seed_apts
  UNION ALL
  SELECT
    'bill-2026-11-' || slug AS bill_id,
    apt_code,
    owner_name,
    'Tháng 11/2026'::varchar AS billing_month,
    '2026-12-05 23:59:59+00'::timestamptz AS due_date,
    '2026-11-25 02:00:00+00'::timestamptz AS created_at,
    paid_day_nov::timestamptz AS paid_at,
    pay_nov::varchar AS payment_method,
    CASE WHEN pay_nov = 'VIETQR' THEN 'SEPAY_WEBHOOK:BIDV' ELSE 'VNPAY_IPN' END AS confirmed_by,
    CASE WHEN pay_nov = 'VIETQR' THEN 'SEPAY-202611-' || UPPER(REPLACE(slug, '-', '')) ELSE 'VNP-202611-' || UPPER(REPLACE(slug, '-', '')) END AS transaction_ref,
    area, parking_qty, parking_unit_price,
    elec_nov AS elec_kwh,
    water_nov AS water_m3
  FROM seed_apts
)
INSERT INTO public.bills (
  id, apartment_code, owner_name, billing_month, due_date, total_amount,
  status, payment_method, transaction_ref, has_ai_anomaly,
  created_at, paid_at, confirmed_by, confirmed_at, payment_status
)
SELECT
  bill_id,
  apt_code,
  owner_name,
  billing_month,
  due_date,
  ROUND(area * 18000) + (elec_kwh * 3200) + (water_m3 * 18000) + (parking_qty * parking_unit_price) + 220000,
  'Paid',
  payment_method,
  transaction_ref,
  FALSE,
  created_at,
  paid_at,
  confirmed_by,
  paid_at,
  'PAID'
FROM months_expanded
ON CONFLICT (id) DO NOTHING;

-- Insert detailed line items for Tháng 10/2026 and Tháng 11/2026 bills
WITH seed_apts(slug, apt_code, area, parking_qty, parking_unit_price, elec_oct, water_oct, elec_nov, water_nov) AS (
  VALUES
    ('bs08-ch04', 'BS08-CH04', 65.0, 2,  660000, 310, 19, 325, 20),
    ('bs08-ch07', 'BS08-CH07', 43.0, 1,  120000, 215, 13, 228, 14),
    ('bs08-ch08', 'BS08-CH08', 42.5, 0,       0, 205, 12, 218, 13),
    ('bs09-ch05', 'BS09-CH05', 63.5, 1, 1200000, 298, 18, 312, 19),
    ('bs09-ch10', 'BS09-CH10', 41.0, 2,  660000, 225, 14, 236, 15),
    ('bs09-ch12', 'BS09-CH12', 40.5, 0,       0, 196, 12, 210, 13),
    ('bs10-ch02', 'BS10-CH02', 35.0, 0,       0, 172, 10, 184, 11),
    ('bs10-ch09', 'BS10-CH09', 65.5, 0,       0, 320, 20, 334, 21),
    ('bs10-ch11', 'BS10-CH11', 44.0, 2,  660000, 230, 14, 242, 15),
    ('ch-01',     'CH-01',     64.0, 2,  660000, 305, 19, 318, 20),
    ('ch-03',     'CH-03',     46.5, 1,  120000, 238, 15, 250, 16),
    ('ch-06',     'CH-06',     42.0, 2,  660000, 285, 17, 296, 18)
),
months_expanded AS (
  SELECT 'bill-2026-10-' || slug AS bill_id, area, parking_qty, parking_unit_price, elec_oct AS elec_kwh, water_oct AS water_m3 FROM seed_apts
  UNION ALL
  SELECT 'bill-2026-11-' || slug AS bill_id, area, parking_qty, parking_unit_price, elec_nov AS elec_kwh, water_nov AS water_m3 FROM seed_apts
),
line_items AS (
  SELECT 'bd-' || bill_id || '-mgmt' AS id, bill_id, 'Management_Fee' AS service_type, 'Phí Quản Lý Vận Hành' AS service_name, area AS usage, 'm²' AS unit, 18000::numeric AS unit_price, ROUND(area * 18000)::numeric AS total_line_amount FROM months_expanded
  UNION ALL
  SELECT 'bd-' || bill_id || '-elec' AS id, bill_id, 'Electricity' AS service_type, 'Tiền Điện Sinh Hoạt' AS service_name, elec_kwh::numeric AS usage, 'kWh' AS unit, 3200::numeric AS unit_price, (elec_kwh * 3200)::numeric AS total_line_amount FROM months_expanded
  UNION ALL
  SELECT 'bd-' || bill_id || '-water' AS id, bill_id, 'Water' AS service_type, 'Tiền Nước Sinh Hoạt' AS service_name, water_m3::numeric AS usage, 'm³' AS unit, 18000::numeric AS unit_price, (water_m3 * 18000)::numeric AS total_line_amount FROM months_expanded
  UNION ALL
  SELECT 'bd-' || bill_id || '-inet' AS id, bill_id, 'Internet' AS service_type, 'Cáp Quang Internet VNPT Fiber 300Mbps' AS service_name, 1::numeric AS usage, 'tháng' AS unit, 220000::numeric AS unit_price, 220000::numeric AS total_line_amount FROM months_expanded
  UNION ALL
  SELECT 'bd-' || bill_id || '-parking' AS id, bill_id, 'Parking' AS service_type, 'Phí Gửi Xe (' || parking_qty || ' phương tiện)' AS service_name, parking_qty::numeric AS usage, 'xe' AS unit, parking_unit_price::numeric AS unit_price, (parking_qty * parking_unit_price)::numeric AS total_line_amount FROM months_expanded WHERE parking_qty > 0
)
INSERT INTO public.bill_details (
  id, bill_id, service_type, service_name, usage, unit, unit_price, total_line_amount, ai_anomaly
)
SELECT id, bill_id, service_type, service_name, usage, unit, unit_price, total_line_amount, FALSE
FROM line_items
ON CONFLICT (id) DO NOTHING;

-- Sync exact total_amount from bill_details sum for the newly seeded bills
UPDATE public.bills b
SET total_amount = sub.sum_amt
FROM (
  SELECT bill_id, SUM(total_line_amount) AS sum_amt
  FROM public.bill_details
  WHERE bill_id LIKE 'bill-2026-10-%' OR bill_id LIKE 'bill-2026-11-%'
  GROUP BY bill_id
) sub
WHERE b.id = sub.bill_id;
