-- ============================================================================
-- MIGRATION 20261210000000: DATA CONSISTENCY, STORAGE URLS & DEVICE SEED SYNC
-- 1. Đồng bộ diện tích Phí Quản Lý CH-06 (42 m² khớp apartments.clear_area) & trạng thái Paid bill-2026-07-ch06
-- 2. Đồng bộ căn 20B01 về VACANT khi owner_id IS NULL
-- 3. Chuyển toàn bộ ảnh Unsplash còn sót ở apartment_members, ekyc_submissions, meter_readings sang Supabase Storage
-- 4. Khởi tạo dữ liệu thật cho building_devices (7 thiết bị) và security_alerts (2 cảnh báo)
-- 5. Chuẩn hóa thuật ngữ 'Ban Quản Lý Skyline' trong blocks & RPC transition_ekyc_and_face_tx
-- ============================================================================

-- 1. Đồng bộ diện tích Phí Quản Lý CH-06 = 42 m² (420.000 đ) và tổng hóa đơn
UPDATE public.bill_details
SET usage = 42.0, unit_price = 10000, total_line_amount = 420000
WHERE id IN ('bd-08-3', 'bd-07-3') AND service_type = 'Management_Fee';

UPDATE public.bills b
SET
  total_amount = COALESCE((SELECT SUM(d.total_line_amount) FROM public.bill_details d WHERE d.bill_id = b.id), b.total_amount),
  payment_qr_url = 'https://img.vietqr.io/image/970418-124000088899-compact2.png?amount='
    || ROUND(COALESCE((SELECT SUM(d.total_line_amount) FROM public.bill_details d WHERE d.bill_id = b.id), b.total_amount))::BIGINT::TEXT
    || '&addInfo='
    || regexp_replace('SKYLINE%20' || COALESCE(b.apartment_code, '') || '%20' || COALESCE(b.billing_month, ''), '[^A-Za-z0-9%]', '', 'g')
    || '&accountName=BAN%20QUAN%20LY%20TOA%20NHA%20SKYLINE%20APARTMENT'
WHERE b.id IN ('bill-2026-08-ch06', 'bill-2026-07-ch06');

UPDATE public.bills
SET
  payment_status = COALESCE(payment_status, 'PAID'),
  payment_method = COALESCE(payment_method, 'VNPAY'),
  confirmed_at = COALESCE(confirmed_at, paid_at, NOW()),
  confirmed_by = COALESCE(confirmed_by, 'Ban Quản Lý Skyline')
WHERE status = 'Paid' AND (payment_status IS NULL OR payment_method IS NULL);

-- 2. Đồng bộ căn hộ OCCUPIED nhưng chưa có owner_id về VACANT
UPDATE public.apartments
SET status = 'VACANT', handover_date = NULL, handover_protocol = NULL
WHERE apt_code = '20B01' AND owner_id IS NULL AND status = 'OCCUPIED';

-- 3. Chuyển ảnh Unsplash còn sót sang bucket công khai skyline-assets trên Supabase Storage
UPDATE public.apartment_members
SET avatar_url = 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/avatars/member-ch06.jpg'
WHERE avatar_url LIKE '%images.unsplash.com%';

UPDATE public.ekyc_submissions
SET avatar_url = CASE
  WHEN id = 'EKYC-120' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/avatars/owner-ch06.jpg'
  ELSE 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/avatars/member-ch06.jpg'
END
WHERE avatar_url LIKE '%images.unsplash.com%';

UPDATE public.meter_readings
SET image_url = CASE
  WHEN meter_type = 'ELECTRIC' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/meters/meter-electric.jpg'
  ELSE 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/meters/meter-water.jpg'
END
WHERE image_url LIKE '%images.unsplash.com%';

-- 4. Seed dữ liệu thật cho building_devices và security_alerts
INSERT INTO public.building_devices (id, name, category, location, health_score, predict_date, last_maintenance, status)
VALUES
  ('dev-01', 'Thang máy Otis SkyRise #01 (Tòa BS-07)', 'Thang máy', 'Trục thang máy chính Block BS-07', 94, '2026-11-15', '2026-08-10', 'Hoạt động tốt'),
  ('dev-02', 'Thang máy Otis SkyRise #02 (Tòa BS-07)', 'Thang máy', 'Trục thang máy chính Block BS-07', 72, '2026-09-02', '2026-07-28', 'Cần kiểm tra'),
  ('dev-03', 'Cụm máy bơm tăng áp Grundfos Hydro MPC', 'Máy bơm', 'Phòng kỹ thuật nước Tầng Hầm B2', 96, '2026-12-05', '2026-08-15', 'Hoạt động tốt'),
  ('dev-04', 'Hệ thống báo cháy & chữa cháy tự động Sprinkler', 'Hệ thống PCCC', 'Toàn khu phức hợp The Tropical (BS-07 -> BS-10)', 98, '2027-01-20', '2026-08-20', 'Hoạt động tốt'),
  ('dev-05', 'Trạm biến áp khô ABB 2500kVA', 'Trạm biến áp', 'Trạm điện trung thế Tầng Hầm B1', 89, '2026-10-30', '2026-08-05', 'Hoạt động tốt'),
  ('dev-06', 'Barrier tự động đọc thẻ RFID & Biển số AI LPR', 'Barrier', 'Cổng kiểm soát xe Hầm B1 / B2', 91, '2026-11-01', '2026-08-12', 'Hoạt động tốt'),
  ('dev-07', 'Hệ thống quạt hút khói & tạo áp cầu thang thoát hiểm', 'Thông gió & Hút khói', 'Buồng thang bộ thoát hiểm & Hầm B1/B2', 88, '2026-10-18', '2026-07-20', 'Hoạt động tốt')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  location = EXCLUDED.location,
  health_score = EXCLUDED.health_score,
  status = EXCLUDED.status;

INSERT INTO public.security_alerts (id, alert_type, title, location, camera_id, snapshot_url, confidence, status)
VALUES
  ('alt-01', 'Fire', 'Phát hiện nhiệt độ bất thường tại khu vực kỹ thuật Block BS-07', 'Tầng Hầm B1 - Trạm Biến Áp BS-07', 'CAM-B1-04', '/masterplan/the-tropical-masterplan.png', 0.96, 'Resolved'),
  ('alt-02', 'Intrusion', 'Cảnh báo cửa kỹ thuật sân thượng mở quá 5 phút', 'Tầng 25 - Cửa Kỹ Thuật Sky Pool BS-07', 'CAM-T25-02', '/masterplan/the-tropical-masterplan.png', 0.91, 'Resolved')
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title,
  location = EXCLUDED.location,
  snapshot_url = EXCLUDED.snapshot_url;

-- 5. Chuẩn hóa thuật ngữ 'Ban Quản Lý Skyline' trong blocks & RPC transition_ekyc_and_face_tx
ALTER TABLE public.blocks ALTER COLUMN manager_name SET DEFAULT 'Ban Quản Lý Skyline';
UPDATE public.blocks SET manager_name = 'Ban Quản Lý Skyline' WHERE manager_name = 'VinHomes Manager';

CREATE OR REPLACE FUNCTION public.transition_ekyc_and_face_tx(
  p_action TEXT,
  p_ekyc_id TEXT DEFAULT NULL,
  p_target_user TEXT DEFAULT NULL,
  p_actor_apt TEXT DEFAULT NULL,
  p_approver_name TEXT DEFAULT 'Ban Quản Lý Skyline',
  p_reason TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ekyc public.ekyc_submissions%ROWTYPE;
  v_new_ekyc_status TEXT;
  v_new_face_status TEXT;
BEGIN
  IF p_ekyc_id IS NOT NULL AND TRIM(p_ekyc_id) <> '' THEN
    SELECT * INTO v_ekyc
    FROM public.ekyc_submissions
    WHERE id = TRIM(p_ekyc_id)
    FOR UPDATE;
  ELSIF p_target_user IS NOT NULL AND TRIM(p_target_user) <> '' THEN
    SELECT * INTO v_ekyc
    FROM public.ekyc_submissions
    WHERE user_id = TRIM(p_target_user) OR phone = TRIM(p_target_user)
    ORDER BY submitted_at DESC NULLS LAST
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'EKYC_NOT_FOUND: Không tìm thấy hồ sơ e-KYC';
  END IF;

  IF p_action = 'CONFIRM_BY_OWNER' THEN
    IF p_actor_apt IS NOT NULL AND UPPER(TRIM(v_ekyc.apartment_code)) <> UPPER(TRIM(p_actor_apt)) THEN
      RAISE EXCEPTION 'FORBIDDEN_APARTMENT: Chủ hộ chỉ được xác nhận thành viên thuộc căn hộ của mình';
    END IF;
    IF v_ekyc.status <> 'PENDING_OWNER' THEN
      RAISE EXCEPTION 'INVALID_EKYC_STATE: Hồ sơ không ở trạng thái PENDING_OWNER (hiện tại: %)', v_ekyc.status;
    END IF;
    v_new_ekyc_status := 'PENDING';
    v_new_face_status := 'PENDING';

    UPDATE public.ekyc_submissions
    SET status = v_new_ekyc_status
    WHERE id = v_ekyc.id
    RETURNING * INTO v_ekyc;
  ELSIF p_action = 'APPROVE' THEN
    v_new_ekyc_status := 'APPROVED';
    v_new_face_status := 'APPROVED';

    UPDATE public.ekyc_submissions
    SET
      status = v_new_ekyc_status,
      reviewed_at = NOW(),
      reviewed_by = COALESCE(NULLIF(TRIM(p_approver_name), ''), 'Ban Quản Lý Skyline'),
      rejection_reason = NULL
    WHERE id = v_ekyc.id
    RETURNING * INTO v_ekyc;
  ELSIF p_action = 'REJECT' THEN
    v_new_ekyc_status := 'REJECTED';
    v_new_face_status := 'REVOKED';

    UPDATE public.ekyc_submissions
    SET
      status = v_new_ekyc_status,
      reviewed_at = NOW(),
      reviewed_by = COALESCE(NULLIF(TRIM(p_approver_name), ''), 'Ban Quản Lý Skyline'),
      rejection_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Ảnh chụp CCCD hoặc khuôn mặt không đạt tiêu chuẩn.')
    WHERE id = v_ekyc.id
    RETURNING * INTO v_ekyc;
  ELSIF p_action = 'REVOKE' THEN
    v_new_ekyc_status := 'REVOKED';
    v_new_face_status := 'REVOKED';

    UPDATE public.ekyc_submissions
    SET
      status = v_new_ekyc_status,
      reviewed_at = NOW(),
      reviewed_by = COALESCE(NULLIF(TRIM(p_approver_name), ''), 'Ban Quản Lý Skyline'),
      rejection_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Ban Quản Lý đã thu hồi quyền FaceID.')
    WHERE id = v_ekyc.id
    RETURNING * INTO v_ekyc;
  ELSE
    RAISE EXCEPTION 'INVALID_EKYC_ACTION: Hành động % không hợp lệ', p_action;
  END IF;

  UPDATE public.face_enrollments
  SET status = v_new_face_status
  WHERE (
    user_id = v_ekyc.user_id
    OR (v_ekyc.phone IS NOT NULL AND phone = v_ekyc.phone)
  )
  AND (
    apartment_code IS NULL
    OR UPPER(TRIM(apartment_code)) = UPPER(TRIM(v_ekyc.apartment_code))
  );

  RETURN to_jsonb(v_ekyc);
END;
$$;

REVOKE ALL ON FUNCTION public.transition_ekyc_and_face_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_ekyc_and_face_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;
