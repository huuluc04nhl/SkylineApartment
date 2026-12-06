-- ============================================================================
-- MIGRATION 20261206010000: SUPABASE STORAGE MEDIA URLS & RESIDENT SERVICES CATALOG
-- 1. Thêm cột image_url & floor_plan_url cho public.apartments và đồng bộ ảnh Supabase Storage
-- 2. Mở rộng CHECK category của public.facilities, cấp quyền đọc public cho Landing Page & đồng bộ đủ 15 tiện ích
-- 3. Tạo bảng danh mục public.resident_services lưu trữ 7 dịch vụ cư dân cùng ảnh Supabase Storage
-- 4. Cập nhật bills.payment_qr_url từ qrserver cũ sang chuẩn VietQR Napas247 (BIDV 970418)
-- ============================================================================

-- 1. APARTMENTS: thêm image_url & floor_plan_url và đồng bộ ảnh theo loại căn hộ
ALTER TABLE public.apartments
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS floor_plan_url TEXT;

UPDATE public.apartments
SET
  image_url = CASE apt_type
    WHEN 'STUDIO' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-studio.jpg'
    WHEN '1PN' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-1pn.jpg'
    WHEN '2PN' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-2pn.jpg'
    WHEN '3PN' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-3pn.jpg'
    WHEN 'DUPLEX_PENTHOUSE' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-duplex.jpg'
    ELSE 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/apartments/apt-1pn.jpg'
  END,
  floor_plan_url = CASE apt_type
    WHEN '2PN' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/floorplans/2pn-3d.jpg'
    WHEN '3PN' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/floorplans/3pn-3d.jpg'
    WHEN 'DUPLEX_PENTHOUSE' THEN 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/floorplans/duplex-3d.jpg'
    ELSE 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/floorplans/1pn-3d.jpg'
  END;

-- 2. FACILITIES: mở rộng category, cấp quyền đọc danh mục công khai cho Landing Page và đồng bộ 15 tiện ích
ALTER TABLE public.facilities
  DROP CONSTRAINT IF EXISTS facilities_category_check;

ALTER TABLE public.facilities
  ADD CONSTRAINT facilities_category_check
  CHECK (category IN ('Hồ bơi', 'Gym', 'Xông hơi', 'Khu trẻ em', 'BBQ', 'Thể thao', 'Nghỉ dưỡng', 'Yoga', 'Sân cỏ', 'Công viên'));

GRANT SELECT ON public.facilities TO anon, authenticated;

DROP POLICY IF EXISTS "Public read facilities" ON public.facilities;
CREATE POLICY "Public read facilities" ON public.facilities
  FOR SELECT TO anon, authenticated
  USING (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.floors WHERE floor_number IN (1, 3, 25)) THEN
    INSERT INTO public.facilities (
      id, name, category, floor_number, location_detail, operating_hours, pricing, max_quota_per_month, rating_score, current_occupancy, max_capacity, hero_image_url
    ) VALUES
      ('fac-1', 'Hồ Bơi Vô Cực Chân Mây (Skyline Horizon Pool)', 'Hồ bơi', 25, 'Tầng 25 (Sân Thượng Chung Cư)', '06:00 - 22:00', 'Miễn phí theo Thẻ cư dân (20 lượt/tháng)', 20, 4.9, 14, 40, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-infinity-pool.jpg'),
      ('fac-pool-resort', 'Bể Bơi Nhiệt Đới Resort', 'Hồ bơi', 1, 'Trung Tâm Phân Khu (Giữa BS-08/BS-09)', '06:00 - 22:00', 'Miễn phí theo Thẻ Cư Dân', 30, 5.0, 12, 45, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-pool-resort.jpg'),
      ('fac-pool-malibu', 'Bể Bơi Malibu California', 'Hồ bơi', 1, 'Cụm Phía Tây (Cạnh Sân Thể Thao BS-10)', '06:00 - 21:30', 'Miễn phí theo Thẻ Cư Dân', 30, 4.9, 9, 40, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-pool-malibu.jpg'),
      ('fac-3', 'Trung Tâm Thể Hình Technogym (Fitness & Yoga)', 'Gym', 3, 'Tầng 3 (Khu Thể Thao Đa Năng)', 'Mở cửa 24/7', 'Miễn phí theo Thẻ cư dân', 30, 5.0, 8, 35, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-gym.jpg'),
      ('fac-gym', 'Phòng Gym Technogym', 'Gym', 3, 'Tầng 3 (Khu Thể Thao)', 'Mở cửa 24/7', 'Miễn phí theo Thẻ Cư Dân', 30, 5.0, 8, 35, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-gym.jpg'),
      ('fac-gym-outdoor', 'Sân Gym Ngoài Trời', 'Gym', 1, 'Cạnh BS-09 (Phía Đông Hồ Bơi)', '06:00 - 21:30', 'Hoàn toàn miễn phí', 30, 4.8, 5, 25, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-gym-outdoor.jpg'),
      ('fac-sports-malibu', 'Sân Thể Thao Malibu (Tennis & Bóng Rổ)', 'Thể thao', 1, 'Khu Thể Thao Ngoài Trời Malibu (Tầng 1)', '06:00 - 22:00', '150.000 đ / giờ (Phí giữ chỗ)', 15, 4.9, 2, 12, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-sports-malibu.jpg'),
      ('fac-yoga', 'Sân Yoga Ngoài Trời & Thiền Tĩnh', 'Yoga', 3, 'Tầng 3 (Vườn Thiền Nhiệt Đới)', '05:30 - 20:00', 'Miễn phí theo Thẻ cư dân', 20, 5.0, 2, 10, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-yoga.jpg'),
      ('fac-sauna', 'Phòng Xông Hơi Đá Muối VIP', 'Xông hơi', 3, 'Tầng 3 (Khu Chăm Sóc Sức Khỏe Riêng Tư)', '08:00 - 22:00', '500.000 đ / giờ', 10, 5.0, 1, 6, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-sauna.jpg'),
      ('fac-kids', 'Khu Vui Chơi Trẻ Em Sky Kids Zone', 'Khu trẻ em', 1, 'Tầng 1 (Sảnh Thương Mại Tòa Chung Cư)', '07:00 - 21:00', 'Miễn phí theo Thẻ cư dân (Có người lớn đi kèm)', 30, 4.9, 6, 25, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-kids.jpg'),
      ('fac-rodeo-street', 'Phố Cọ Rodeo & Dạo Bộ', 'Công viên', 1, 'Liền Kề BS-07 (Trục Phía Tây)', '00:00 - 24:00', 'Tự do ra vào cả ngày', 30, 4.9, 10, 80, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-rodeo-street.jpg'),
      ('fac-california-garden', 'Vườn California & Dạo Bộ', 'Công viên', 1, 'Giữa BS-07 & BS-08 (Trung Tâm)', '06:00 - 22:00', 'Tự do ra vào cả ngày', 30, 4.9, 7, 60, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-california-garden.jpg'),
      ('fac-stream-waterfall', 'Suối Bậc Thang & Thác Cảnh Quan', 'Công viên', 1, 'Trung Tâm Phân Khu (Ven Hồ Bơi)', '06:00 - 23:00', 'Tự do ngắm cảnh & chụp ảnh', 30, 5.0, 4, 50, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-stream-waterfall.jpg'),
      ('fac-cabana', 'Chòi Nghỉ Cabana Ven Hồ Bơi Resort', 'Nghỉ dưỡng', 25, 'Tầng 25 (Ven Hồ Bơi Vô Cực)', '07:00 - 21:00', 'Miễn phí theo Thẻ cư dân', 12, 4.9, 1, 8, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-cabana.jpg'),
      ('fac-bbq', 'Vườn Tiệc Nướng BBQ Sân Thượng', 'BBQ', 25, 'Tầng 25 (Sân Thượng Khu Vườn Nhật Bản)', '17:00 - 23:00', '600.000 đ / ca', 6, 4.9, 2, 20, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-bbq.jpg'),
      ('fac-multipurpose-lawn', 'Sân Cỏ Đa Năng Y-01 Malibu', 'Sân cỏ', 1, 'Khuôn Viên Nội Khu The Tropical (Tầng 1)', '06:00 - 22:00', '200.000 đ / giờ (Phí giữ chỗ)', 10, 4.8, 0, 20, 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-multipurpose-lawn.jpg')
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      category = EXCLUDED.category,
      location_detail = EXCLUDED.location_detail,
      operating_hours = EXCLUDED.operating_hours,
      pricing = EXCLUDED.pricing,
      hero_image_url = EXCLUDED.hero_image_url;

    UPDATE public.facilities
    SET hero_image_url = 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/facilities/fac-pool-malibu.jpg'
    WHERE id = 'fac-2';
  END IF;
END $$;

-- 3. RESIDENT_SERVICES: bảng danh mục dịch vụ đời sống cư dân lưu trên Supabase
CREATE TABLE IF NOT EXISTS public.resident_services (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  category VARCHAR(50) NOT NULL CHECK (category IN ('LAUNDRY', 'HOUSEKEEPING', 'PERSONAL_TRAINER', 'CAR_CARE', 'SPA_WELLNESS', 'RESTAURANT', 'TRANSPORT')),
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 4.90,
  review_count INT NOT NULL DEFAULT 100,
  location VARCHAR(150) NOT NULL,
  image_url TEXT NOT NULL,
  badge VARCHAR(100),
  operating_hours VARCHAR(100) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.resident_services ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.resident_services TO anon, authenticated;
GRANT ALL ON public.resident_services TO service_role;

DROP POLICY IF EXISTS "Public read resident_services" ON public.resident_services;
CREATE POLICY "Public read resident_services" ON public.resident_services
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admin all resident_services" ON public.resident_services;
CREATE POLICY "Admin all resident_services" ON public.resident_services
  FOR ALL TO authenticated
  USING (public.current_role() = 'ADMIN')
  WITH CHECK (public.current_role() = 'ADMIN');

INSERT INTO public.resident_services (
  id, name, category, tagline, description, rating, review_count, location, image_url, badge, operating_hours, sort_order
) VALUES
  ('srv-laundry', 'Giặt Ủi & Giặt Hấp Cao Cấp', 'LAUNDRY', 'Nhận & giao đồ tận cửa căn hộ trong 24h', 'Quy trình giặt sấy công nghệ Nhật Bản, bảo vệ sợi vải, dung môi giặt hấp hữu cơ sinh học cao cấp không mùi hóa chất.', 4.90, 142, 'Sảnh Đón & Tầng B1', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-laundry.jpg', 'Giao Nhận Tận Cửa', '07:30 - 21:30 Hàng Ngày', 1),
  ('srv-cleaning', 'Cho Thuê Giúp Việc & Dọn Dẹp Nhà', 'HOUSEKEEPING', 'Nhân viên kiểm định lý lịch e-KYC, tay nghề 5 sao', 'Dịch vụ buồng phòng tiêu chuẩn khách sạn 5 sao. Nhân viên mang đầy đủ hóa chất sinh học tẩy rửa, máy hút bụi chuyên dụng.', 5.00, 218, 'Đội Buồng Phòng Skyline', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-housekeeping.jpg', 'Được Đặt Nhiều Nhất', '08:00 - 20:00 Hàng Ngày', 2),
  ('srv-pt-sports', 'Thuê Huấn Luyện Viên Cá Nhân (PT)', 'PERSONAL_TRAINER', 'Kèm riêng 1-1 tại Hồ bơi Tầng 25 & Gym Tầng 3', 'Đội ngũ HLV có chứng chỉ quốc tế ACE / NASM / Cử nhân TDTT. Lộ trình cá nhân hóa cho trẻ em, người lớn, chỉnh dáng bơi & tăng cơ giảm mỡ.', 4.95, 96, 'Hồ Bơi Tầng 25 & Gym Tầng 3', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-pt.jpg', 'Chuyên Gia 1-Kèm-1', '06:00 - 21:00 Hàng Ngày', 3),
  ('srv-car-detailing', 'Chăm Sóc & Rửa Xe Thông Minh', 'CAR_CARE', 'Rửa bọt tuyết & hút bụi nội thất tại Hầm B2', 'Khu vực dịch vụ chăm sóc xe thông minh tại Hầm B2. Tiện lợi nhận và trả xe ngay vị trí đỗ của cư dân.', 4.88, 84, 'Khu Vực Kỹ Thuật Hầm B2', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-carcare.jpg', 'Tiện Lợi Dưới Hầm', '07:00 - 19:30 Hàng Ngày', 4),
  ('srv-spa-wellness', 'Spa & Wellness Cao Cấp', 'SPA_WELLNESS', 'Massage thư giãn & xông hơi muối đá tầng 3', 'Trải nghiệm thư giãn 5 sao ngay trong khuôn viên Skyline. Đội ngũ chuyên viên spa sử dụng tinh dầu hữu cơ thiên nhiên và đá nóng Himalaya.', 4.97, 163, 'Tầng 3 (Khu Wellness & Spa)', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-spa.jpg', 'Được Yêu Thích Nhất', '09:00 - 21:00 Hàng Ngày', 5),
  ('srv-restaurant', 'Nhà Hàng & Giao Suất Ăn Tận Cửa', 'RESTAURANT', 'Đặt bàn nhà hàng Skyline & giao cơm bếp Việt tận căn hộ', 'Nhà hàng Skyline Kitchen & Café phục vụ ẩm thực Á-Âu tinh tế ngay tầng 1. Giao suất ăn đóng gói tươi nóng tận cửa căn hộ.', 4.88, 211, 'Tầng 1 (Skyline Kitchen & Café)', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-restaurant.jpg', 'Giao Trong 30 Phút', '06:30 - 22:00 Hàng Ngày', 6),
  ('srv-transport', 'Di Chuyển Thông Minh Nội Khu', 'TRANSPORT', 'VinBus điện, xe buggey nội khu & đưa đón sân bay Tân Sơn Nhất', 'Dịch vụ di chuyển xanh – thông minh trong và ngoài Vinhomes Grand Park. Từ xe buggey điện kết nối nội khu đến đưa đón sân bay VIP.', 4.82, 129, 'Sảnh Đón Tầng 1 / Trạm VinBus Nội Khu', 'https://jwmkauabwzubpaktldww.supabase.co/storage/v1/object/public/skyline-assets/services/srv-transport.jpg', 'Di Chuyển Xanh', '05:30 - 23:30 Hàng Ngày', 7)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  tagline = EXCLUDED.tagline,
  description = EXCLUDED.description,
  image_url = EXCLUDED.image_url,
  badge = EXCLUDED.badge,
  operating_hours = EXCLUDED.operating_hours,
  sort_order = EXCLUDED.sort_order;

-- 4. BILLS: chuẩn hóa payment_qr_url từ api.qrserver.com sang VietQR Napas247 (BIDV 970418)
UPDATE public.bills
SET payment_qr_url = 'https://img.vietqr.io/image/970418-124000088899-compact2.png?amount='
  || ROUND(COALESCE(total_amount, 0))::BIGINT::TEXT
  || '&addInfo='
  || regexp_replace('SKYLINE%20' || COALESCE(apartment_code, '') || '%20' || COALESCE(billing_month, ''), '[^A-Za-z0-9%]', '', 'g')
  || '&accountName=BAN%20QUAN%20LY%20TOA%20NHA%20SKYLINE%20APARTMENT'
WHERE payment_qr_url IS NULL
   OR payment_qr_url LIKE '%qrserver.com%'
   OR payment_qr_url LIKE '%BIDV-124000088899%';
