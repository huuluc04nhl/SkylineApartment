-- ============================================================================
-- MIGRATION 20261206000000: SECURITY, RLS, RPC & SCHEMA HARDENING
-- 1. [DB-01] Khóa quyền EXECUTE 8 hàm SECURITY DEFINER RPC chỉ cho service_role
-- 2. [DB-03] Bật security_invoker = true và khóa quyền đọc 3 Analytic Views
-- 3. [DB-02] Siết RLS tối thiểu đặc quyền (ekyc, users, parking, voting, members, logs, bookings)
-- 4. [DB-04] Sửa CHECK constraint bills.payment_method, facilities.category & seed đủ 6 tiện ích
-- 5. [DB-06] & [DB-07] Dọn bảng mồ côi, bật Realtime facility_bookings, FK, Index & Trigger updated_at
-- ============================================================================

-- 1. [DB-01] Thu hồi EXECUTE khỏi PUBLIC/anon/authenticated trên 8 hàm SECURITY DEFINER
REVOKE ALL ON FUNCTION public.transition_ekyc_and_face_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_ekyc_and_face_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.check_face_login_rate_limit(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_face_login_rate_limit(TEXT, INT, INT) TO service_role;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INT, INT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INT, INT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.reset_rate_limit(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_rate_limit(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.assign_ticket_tx(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_ticket_tx(TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.start_ticket_work_tx(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_ticket_work_tx(TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.resolve_ticket_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_ticket_tx(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.reject_ticket_resolution_tx(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reject_ticket_resolution_tx(TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

-- 2. [DB-03] Bảo vệ 3 Analytic Views bằng security_invoker = true và chỉ cấp quyền cho service_role
ALTER VIEW public.v_technician_payroll_report SET (security_invoker = true);
ALTER VIEW public.v_ticket_classification_analytics SET (security_invoker = true);
ALTER VIEW public.v_apartment_billing_overview SET (security_invoker = true);

REVOKE ALL ON public.v_technician_payroll_report FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_ticket_classification_analytics FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.v_apartment_billing_overview FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.v_technician_payroll_report TO service_role;
GRANT SELECT ON public.v_ticket_classification_analytics TO service_role;
GRANT SELECT ON public.v_apartment_billing_overview TO service_role;

-- 3. [DB-02] & [DB-06] Siết chính sách RLS theo nguyên tắc tối thiểu đặc quyền
-- 3.1. Bảng users: cư dân chỉ đọc đúng dòng của chính mình; ẩn cột password_hash & face_vector khỏi PostgREST client
DROP POLICY IF EXISTS "Resident read own user row" ON public.users;
CREATE POLICY "Resident read own user row" ON public.users
  FOR SELECT TO authenticated
  USING (id = (SELECT legacy_user_id FROM public.profiles WHERE id = auth.uid()));

REVOKE SELECT (password_hash, face_vector) ON public.users FROM anon, authenticated;

-- 3.2. Bảng face_enrollments: ẩn cột descriptor và samples khỏi PostgREST client (chỉ đọc metadata trạng thái)
REVOKE SELECT (descriptor, samples) ON public.face_enrollments FROM anon, authenticated;

-- 3.3. Bảng ekyc_submissions: cấm client tự UPDATE/DELETE phê duyệt; OWNER xem trạng thái căn mình, TENANT chỉ xem hồ sơ của mình
DROP POLICY IF EXISTS "Resident own ekyc_submissions" ON public.ekyc_submissions;
DROP POLICY IF EXISTS "Resident read ekyc_submissions" ON public.ekyc_submissions;
DROP POLICY IF EXISTS "Resident insert pending ekyc_submissions" ON public.ekyc_submissions;

CREATE POLICY "Resident read ekyc_submissions" ON public.ekyc_submissions
  FOR SELECT TO authenticated
  USING (
    (public.current_role() = 'OWNER' AND apartment_code = public.current_apartment())
    OR (
      public.current_role() = 'TENANT'
      AND apartment_code = public.current_apartment()
      AND user_id = (SELECT legacy_user_id FROM public.profiles WHERE id = auth.uid())
    )
  );

CREATE POLICY "Resident insert pending ekyc_submissions" ON public.ekyc_submissions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_role() IN ('OWNER', 'TENANT')
    AND apartment_code = public.current_apartment()
    AND status IN ('PENDING', 'PENDING_OWNER')
  );

-- 3.4. Bảng parking_slots: cư dân chỉ SELECT, không được sửa monthly_fee / trạng thái
DROP POLICY IF EXISTS "Resident own parking_slots" ON public.parking_slots;
DROP POLICY IF EXISTS "Resident read own parking_slots" ON public.parking_slots;

CREATE POLICY "Resident read own parking_slots" ON public.parking_slots
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

-- 3.5. Bảng apartment_members: OWNER & TENANT đọc cùng căn hộ; chỉ OWNER (và ADMIN) được ghi
DROP POLICY IF EXISTS "Resident own apartment_members" ON public.apartment_members;
DROP POLICY IF EXISTS "Resident read apartment_members" ON public.apartment_members;
DROP POLICY IF EXISTS "Owner manage apartment_members" ON public.apartment_members;

CREATE POLICY "Resident read apartment_members" ON public.apartment_members
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

CREATE POLICY "Owner manage apartment_members" ON public.apartment_members
  FOR ALL TO authenticated
  USING (public.current_role() = 'OWNER' AND apartment_code = public.current_apartment())
  WITH CHECK (public.current_role() = 'OWNER' AND apartment_code = public.current_apartment());

-- 3.6. Bảng voting_records: đọc cùng căn hộ; bỏ phiếu tuân thủ voting_topics.is_owner_only; cấm UPDATE/DELETE
DROP POLICY IF EXISTS "Resident own voting_records" ON public.voting_records;
DROP POLICY IF EXISTS "Resident read apartment voting_records" ON public.voting_records;
DROP POLICY IF EXISTS "Resident cast voting_records" ON public.voting_records;

CREATE POLICY "Resident read apartment voting_records" ON public.voting_records
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

CREATE POLICY "Resident cast voting_records" ON public.voting_records
  FOR INSERT TO authenticated
  WITH CHECK (
    apartment_code = public.current_apartment()
    AND EXISTS (
      SELECT 1 FROM public.voting_topics vt
      WHERE vt.id = voting_records.topic_id
        AND vt.status = 'OPEN'
        AND (
          public.current_role() = 'OWNER'
          OR (public.current_role() = 'TENANT' AND COALESCE(vt.is_owner_only, TRUE) = FALSE)
        )
    )
  );

-- 3.7. Các bảng đặt chỗ & dịch vụ: cư dân chỉ SELECT trực tiếp, mọi ghi/hủy đi qua API kiểm tra giá và sức chứa
DROP POLICY IF EXISTS "Resident own facility_bookings" ON public.facility_bookings;
DROP POLICY IF EXISTS "Resident read facility_bookings" ON public.facility_bookings;
CREATE POLICY "Resident read facility_bookings" ON public.facility_bookings
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

DROP POLICY IF EXISTS "Resident own resident_service_bookings" ON public.resident_service_bookings;
DROP POLICY IF EXISTS "Resident read resident_service_bookings" ON public.resident_service_bookings;
CREATE POLICY "Resident read resident_service_bookings" ON public.resident_service_bookings
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apt_code = public.current_apartment());

-- 3.8. Các bảng nhật ký an ninh (append-only qua API, cấm client xóa/sửa lịch sử)
DROP POLICY IF EXISTS "Resident own visitor_gate_logs" ON public.visitor_gate_logs;
DROP POLICY IF EXISTS "Resident read visitor_gate_logs" ON public.visitor_gate_logs;
CREATE POLICY "Resident read visitor_gate_logs" ON public.visitor_gate_logs
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

DROP POLICY IF EXISTS "Receptionist visitor_gate_logs" ON public.visitor_gate_logs;
DROP POLICY IF EXISTS "Receptionist read visitor_gate_logs" ON public.visitor_gate_logs;
DROP POLICY IF EXISTS "Receptionist insert visitor_gate_logs" ON public.visitor_gate_logs;
CREATE POLICY "Receptionist read visitor_gate_logs" ON public.visitor_gate_logs
  FOR SELECT TO authenticated
  USING (public.current_role() = 'RECEPTIONIST');
CREATE POLICY "Receptionist insert visitor_gate_logs" ON public.visitor_gate_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.current_role() = 'RECEPTIONIST');

DROP POLICY IF EXISTS "Resident own smart_door_access_logs" ON public.smart_door_access_logs;
DROP POLICY IF EXISTS "Resident read smart_door_access_logs" ON public.smart_door_access_logs;
CREATE POLICY "Resident read smart_door_access_logs" ON public.smart_door_access_logs
  FOR SELECT TO authenticated
  USING (public.current_role() IN ('OWNER', 'TENANT') AND apartment_code = public.current_apartment());

DROP POLICY IF EXISTS "Staff facility_access_logs" ON public.facility_access_logs;
DROP POLICY IF EXISTS "Admin all facility_access_logs" ON public.facility_access_logs;
DROP POLICY IF EXISTS "Receptionist read facility_access_logs" ON public.facility_access_logs;
DROP POLICY IF EXISTS "Receptionist insert facility_access_logs" ON public.facility_access_logs;
CREATE POLICY "Admin all facility_access_logs" ON public.facility_access_logs
  FOR ALL TO authenticated
  USING (public.current_role() = 'ADMIN')
  WITH CHECK (public.current_role() = 'ADMIN');
CREATE POLICY "Receptionist read facility_access_logs" ON public.facility_access_logs
  FOR SELECT TO authenticated
  USING (public.current_role() = 'RECEPTIONIST');
CREATE POLICY "Receptionist insert facility_access_logs" ON public.facility_access_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.current_role() = 'RECEPTIONIST');

-- 4. [DB-04] Sửa ràng buộc SQL làm gãy CONFIRM_PAID và mở đủ 6 tiện ích đặt lịch
ALTER TABLE public.bills
  DROP CONSTRAINT IF EXISTS bills_payment_method_check;

ALTER TABLE public.bills
  ADD CONSTRAINT bills_payment_method_check
  CHECK (payment_method IN ('VNPAY', 'MOMO', 'VIETQR', 'BANK_TRANSFER', 'CASH_OFFICE'));

ALTER TABLE public.facilities
  DROP CONSTRAINT IF EXISTS facilities_category_check;

ALTER TABLE public.facilities
  ADD CONSTRAINT facilities_category_check
  CHECK (category IN ('Hồ bơi', 'Gym', 'Xông hơi', 'Khu trẻ em', 'BBQ', 'Thể thao', 'Nghỉ dưỡng', 'Yoga', 'Sân cỏ'));

ALTER TABLE public.facility_bookings
  ADD COLUMN IF NOT EXISTS booker_auth_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Đồng bộ đủ 6 tiện ích trên giao diện nếu bảng floors đã được khởi tạo dữ liệu
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.floors WHERE floor_number IN (1, 3, 25)) THEN
    INSERT INTO public.facilities (
      id, name, category, floor_number, location_detail, operating_hours, pricing, max_quota_per_month, rating_score, current_occupancy, max_capacity, hero_image_url
    ) VALUES
      ('fac-sauna', 'Phòng Xông Hơi Đá Muối VIP', 'Xông hơi', 3, 'Tầng 3 (Khu Chăm Sóc Sức Khỏe Riêng Tư)', '08:00 - 22:00', '500.000 đ / giờ', 10, 5.0, 1, 6, 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=800'),
      ('fac-bbq', 'Vườn Tiệc Nướng BBQ Sân Thượng', 'BBQ', 25, 'Tầng 25 (Sân Thượng Khu Vườn Nhật Bản)', '17:00 - 23:00', '600.000 đ / ca', 6, 4.9, 2, 20, 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800'),
      ('fac-sports-malibu', 'Sân Thể Thao Malibu (Tennis & Bóng Rổ)', 'Thể thao', 1, 'Khu Thể Thao Ngoài Trời Malibu (Tầng 1)', '06:00 - 22:00', '150.000 đ / giờ (Phí giữ chỗ)', 15, 4.9, 2, 12, 'https://images.unsplash.com/photo-1622279457486-62dcc4a431d6?w=800'),
      ('fac-cabana', 'Chòi Nghỉ Cabana Ven Hồ Bơi Resort', 'Nghỉ dưỡng', 25, 'Tầng 25 (Ven Hồ Bơi Vô Cực)', '07:00 - 21:00', 'Miễn phí theo Thẻ cư dân', 12, 4.9, 1, 8, 'https://images.unsplash.com/photo-1582719508461-905c673771fd?w=800'),
      ('fac-yoga', 'Sân Yoga Ngoài Trời & Thiền Tĩnh', 'Yoga', 3, 'Tầng 3 (Vườn Thiền Nhiệt Đới)', '05:30 - 20:00', 'Miễn phí theo Thẻ cư dân', 20, 5.0, 2, 6, 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=800'),
      ('fac-multipurpose-lawn', 'Sân Cỏ Đa Năng Y-01 Malibu', 'Sân cỏ', 1, 'Khuôn Viên Nội Khu The Tropical (Tầng 1)', '06:00 - 22:00', '200.000 đ / giờ (Phí giữ chỗ)', 10, 4.8, 0, 20, 'https://images.unsplash.com/photo-1529900748604-07564a03e7a6?w=800')
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      category = EXCLUDED.category,
      pricing = EXCLUDED.pricing,
      max_capacity = EXCLUDED.max_capacity;
  END IF;
END $$;

-- 5. [DB-06] & [DB-07] Dọn bảng mồ côi, Realtime publication, Khóa ngoại, Unique/B-tree Index & Trigger updated_at
DROP TABLE IF EXISTS public.survey_votes CASCADE;
DROP TABLE IF EXISTS public.surveys CASCADE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'facility_bookings'
     )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.facility_bookings;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payment_transactions_bill_id_fkey'
  ) THEN
    DELETE FROM public.payment_transactions pt
    WHERE NOT EXISTS (SELECT 1 FROM public.bills b WHERE b.id = pt.bill_id);

    ALTER TABLE public.payment_transactions
      ADD CONSTRAINT payment_transactions_bill_id_fkey
      FOREIGN KEY (bill_id) REFERENCES public.bills(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bills_apt_month
  ON public.bills (apartment_code, billing_month);

CREATE INDEX IF NOT EXISTS idx_visitor_passes_pin_code
  ON public.visitor_passes (pin_code);

CREATE INDEX IF NOT EXISTS idx_service_tickets_status_created
  ON public.service_tickets (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_tx_status_created
  ON public.payment_transactions (status, created_at);

CREATE INDEX IF NOT EXISTS idx_facility_bookings_slot
  ON public.facility_bookings (facility_id, booking_date, status);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_service_tickets_updated_at ON public.service_tickets;
CREATE TRIGGER trg_service_tickets_updated_at
  BEFORE UPDATE ON public.service_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payment_transactions_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
