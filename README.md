# SKYLINE Smart Residence

Nền tảng quản lý vận hành chung cư thông minh & cổng cư dân 24/7 cho phân khu **The Tropical (BS-07, BS-08, BS-09, BS-10)** — Beverly Solari.

---

## 1. Kiến trúc hệ thống

- **Frontend & API Routes:** Next.js 14 (App Router, React 18, TypeScript, TailwindCSS).
- **Database & Authentication:** Supabase (PostgreSQL + Supabase Auth).
  - Xác thực người dùng bằng Supabase Auth (`supabase.auth.getUser()`), phân quyền theo `public.profiles` (`ADMIN`, `TECHNICIAN`, `OWNER`, `TENANT`, `RECEPTIONIST`) qua `requireAuth` (`lib/auth/guard.ts`) kết hợp Row Level Security (RLS) trên toàn bộ schema `public`.
  - Các thao tác nghiệp vụ nhạy cảm (thanh toán VNPay IPN, chuyển trạng thái ticket theo máy trạng thái, OCR đồng hồ điện/nước) thực hiện phía server qua `SUPABASE_SERVICE_ROLE_KEY` và Postgres RPC transaction.
- **Tích hợp AI, Sinh trắc học, SMS & Thanh toán:**
  - **Google Gemini AI (`GEMINI_API_KEY` server-only):** AI Concierge hỗ trợ tra cứu dữ liệu thời gian thực và đặt hộ tiện ích/dịch vụ; AI Triage tự động phân loại & phân công kỹ thuật viên theo ngưỡng tin cậy kèm nhật ký kiểm toán `ai_action_logs`; AI OCR đọc ảnh CCCD 2 mặt và chỉ số công tơ điện/nước; AI giải thích hóa đơn song ngữ VI/EN.
  - **FaceID sinh trắc học (`@vladmandic/face-api`):** Vector đặc trưng 128-D (SSD MobileNetV1 + FaceRecognitionNet), thử thách liveness xoay đầu dùng nonce một lần chống replay (`/api/user/face-challenge`), kiểm tra chống trùng khuôn mặt giữa nhiều tài khoản và ngưỡng chống mơ hồ 1:N.
  - **SMS OTP tự chủ phía server:** Quản lý mã xác thực trên bảng `login_otps` (băm HMAC-SHA256 với `OTP_SECRET`, giới hạn tần suất 60s/lần & 5 lần/giờ/SĐT, khóa sau 5 lần nhập sai) và gửi tin nhắn qua cổng **eSMS CSKH (`SmsType=2`)**.
  - **Thanh toán đa kênh:** VNPay Sandbox/IPN (`VNP_TMN_CODE`, `VNP_HASH_SECRET`) và VietQR Napas247 tự động gạch nợ qua **SePay Webhook** (`SEPAY_API_KEY`).
- **Đa ngôn ngữ (i18n) & Giao diện Sáng/Tối:** Từ điển JSON tách theo ngôn ngữ (`lib/locales/en.json`, `lib/locales/vi.json`) kết hợp động cơ dịch mẫu câu động trong `LanguageProvider`, đồng bộ Light/Dark mode xuyên suốt landing và toàn bộ portal theo vai trò.

---

## 2. Hướng dẫn chạy từ máy sạch (Local)

### Bước 1: Cài đặt dependencies
```bash
npm install
```

### Bước 2: Cấu hình biến môi trường
Sao chép `.env.example` thành `.env.local` và điền các giá trị Supabase/Gemini/VNPay của bạn:
```bash
cp .env.example .env.local
```
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: khóa public của project Supabase.
- `SUPABASE_SERVICE_ROLE_KEY`: khóa service role (**chỉ dùng ở server**, không gắn `NEXT_PUBLIC_`).
- `RESIDENT_CARD_SECRET`: khóa bí mật ký HMAC thẻ cư dân động (**chỉ dùng ở server**, bắt buộc tối thiểu 32 ký tự; tạo khóa thật bằng `openssl rand -base64 48`).
- `GEMINI_API_KEY`: API key Google Gemini (server-only).
- `CRON_SECRET`: khóa bí mật xác thực Vercel Cron cho route `/api/cron/billing-scan` (tạo bằng `openssl rand -hex 32` và khai báo trong Environment Variables trên Vercel; Vercel sẽ tự gửi header `Authorization: Bearer <CRON_SECRET>` khi kích hoạt cron hằng ngày theo `vercel.json`).
- `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`: cấu hình VNPay.
- `SEPAY_API_KEY`, `SEPAY_BANK_SHORT_NAME`, `SEPAY_BANK_BIN`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_HOLDER`: cấu hình VietQR & Webhook gạch nợ tự động SePay.
- `SMS_PROVIDER` (`console` | `esms`), `OTP_SECRET`, `ESMS_API_KEY`, `ESMS_SECRET_KEY`, `ESMS_BRANDNAME`, `ESMS_TEMPLATE`, `ESMS_SANDBOX`: cấu hình đăng nhập SĐT OTP qua eSMS.
- `AI_AUTOMATION_ENABLED`: bật/tắt cơ chế AI tự động phân công kỹ thuật viên phía server.
- `NEXT_PUBLIC_BASE_URL`: `http://localhost:3000`.
- `NEXT_PUBLIC_DEMO_MODE`: mặc định `false` (chỉ bật `true` ở local nếu muốn hiện các nút mô phỏng UI).

### Bước 3: Khởi động Supabase local, chạy migration & seed local
```bash
npx supabase start
npx supabase db reset   # CHỈ chạy trên local để áp dụng migrations + supabase/seed.sql
```
> **Cảnh báo:** `supabase/seed.sql` **CHỈ DÙNG CHO MÔI TRƯỜNG LOCAL**. Tuyệt đối không chạy `seed.sql` hay `supabase db reset` lên database production.

Nếu làm việc với project Supabase remote đã link:
```bash
npx supabase db push --remote
```

### Bước 4: Chạy ứng dụng & kiểm tra
```bash
npm run dev          # Chạy server phát triển tại http://localhost:3000
npx tsc --noEmit     # Kiểm tra TypeScript
npm test             # Chạy bộ test Vitest (unit + integration + RLS)
npm run test:e2e     # Chạy Playwright E2E với Supabase local (cần Docker/Podman)
npm run build        # Build production
```

---

## 3. Tài khoản demo (Local / Seed)

Các hồ sơ mẫu trong `supabase/seed.sql` / `public.profiles` được đồng bộ lên Supabase Auth bằng lệnh:
```bash
npx tsx scripts/migrate-auth-users.ts
```
> **Mật khẩu:** Mật khẩu không lưu plaintext trong repo; mật khẩu do script migrate sinh ngẫu nhiên và in ra console khi chạy lần đầu.

| Vai trò | Email | SĐT (có thể dùng thay Email) | Căn hộ |
| :--- | :--- | :--- | :--- |
| `ADMIN` | `admin.demo@skyline.example.com` | `0900000001` | — |
| `TECHNICIAN` | `tech01.demo@skyline.example.com` | `0900000002` | — |
| `OWNER` | `owner.ch06@skyline.example.com` | `0900000007` | `CH-06` |
| `TENANT` | `nguyenhuunhut1309@gmail.com` | `0917795211` | `CH-06` |
| `RECEPTIONIST` | `reception.skyline@gmail.com` | `0901234567` | — |

---

## 4. Giới hạn đã biết & Phạm vi triển khai

- **FaceID trên camera 2D (WebRTC):** Hệ thống đã triển khai vector đặc trưng 128-D (`@vladmandic/face-api`), thử thách liveness xoay đầu theo nonce chống replay, kiểm tra chống trùng khuôn mặt và ngưỡng an toàn 1:N. Do chạy trên webcam 2D thông thường của trình duyệt, hệ thống chưa sử dụng cảm biến chiều sâu 3D hồng ngoại/LiDAR chuyên dụng (như thiết bị phần cứng chuyên biệt).
- **SMS OTP qua eSMS:** Khi triển khai ở mức học thuật/demo chưa có giấy phép doanh nghiệp đăng ký Brandname riêng, hệ thống sử dụng Brandname mẫu của eSMS (`Baotrixemay`, `SmsType=2`) với mẫu tin nhắn đã duyệt sẵn; chuyển sang Brandname thương hiệu riêng (`SKYLINE`) chỉ cần cập nhật biến `ESMS_BRANDNAME` và `ESMS_TEMPLATE` mà không cần sửa mã nguồn.
- **Nhà thông minh (SmartHome Digital Twin):** Điều khiển công tắc đèn, điều hòa, rèm cửa, khóa cửa thông minh và các ràng buộc an toàn (chặn khóa khi cửa mở hé, chốt riêng tư ban đêm, cooldown chống spam relay, mã PIN tạm thời) được đồng bộ qua API & Postgres ở tầng ứng dụng Digital Twin, sẵn sàng kết nối gateway IoT vật lý (MQTT/Matter) khi triển khai thực tế tại tòa nhà.
- **Lưu trữ dữ liệu trên Supabase Postgres & cache hiển thị phía client:** Các module nghiệp vụ chính (`profiles`/`users`, `apartments`, `apartment_members`, `ekyc_submissions`, `face_enrollments`, `visitor_passes`, `visitor_gate_logs`, `bills`, `service_tickets`, `facility_bookings`, `resident_service_bookings`, `voting_topics`/`voting_records`, `community_posts`, `parking_slots`, `building_devices`, `security_alerts`, `smart_*`, `ai_action_logs`, `payment_transactions`, `login_otps`) đều đọc/ghi qua API Routes + Supabase Postgres. Một số store phía client giữ bản sao tạm thời trong phiên để hỗ trợ render mượt và luôn đồng bộ lại từ API.

---

## 5. Luồng Thanh Toán VNPay & VietQR (SePay Webhook)

```mermaid
flowchart LR
  A["1. Cư dân bấm Thanh toán<br/>POST /api/billing/vnpay-create"] --> B["2. Tạo payment_transactions (PENDING)<br/>& chuyển tới Cổng VNPay"]
  B --> C["3. Return URL (/api/billing/vnpay-return)<br/>Redirect về Portal (CHỈ hiển thị & polling)"]
  B --> D["4. IPN Webhook (Server-to-Server)<br/>GET/POST /api/billing/vnpay-ipn"]
  D --> E["5. Kiểm tra chữ ký, TmnCode, số tiền<br/>Gạch nợ bills=Paid & payment_transactions=SUCCESS"]
  C -. "Poll GET /api/billing mỗi 3s (tối đa 60s)" .-> E
```

- **Đăng ký URL IPN trên VNPay Merchant Portal:** Khai báo địa chỉ IPN là `https://<domain>/api/billing/vnpay-ipn` (dùng cùng `VNP_TMN_CODE` và `VNP_HASH_SECRET` trong biến môi trường). Ở môi trường non-production, `/api/billing/vnpay-sign` (trả `403` trên production) gọi nội bộ `handleVnpayIpn` để mô phỏng gạch nợ giống thực tế.
- **Tự động gạch nợ VietQR qua SePay Webhook:**
  - Cư dân mở mã VietQR Napas247 (sinh từ `/api/billing/sepay-session` kèm nội dung chuyển khoản định danh theo hóa đơn).
  - Khi giao dịch ghi có vào tài khoản ngân hàng, **SePay** gọi webhook `POST /api/billing/sepay-webhook` (xác thực `SEPAY_API_KEY` theo `timingSafeEqual`), hệ thống tự khớp hóa đơn, kiểm tra số tiền và cập nhật đồng thời `bills.status = 'Paid'` & `payment_transactions.status = 'SUCCESS'`; giao diện cư dân tự nhận trạng thái qua `/api/billing/sepay-status`.
  - Trường hợp chuyển khoản thủ công không qua webhook (`POST /api/billing/transfer-claim`), hệ thống chỉ ghi nhận `PENDING_VERIFICATION` và chờ Ban Quản Lý đối soát xác nhận (`CONFIRM_PAID` trên `BillingStudio`).
- **OCR đồng hồ điện/nước:** Cần `GEMINI_API_KEY` hợp lệ ở server; khi API lỗi hoặc thiếu key, hệ thống trả `503` yêu cầu nhập chỉ số thủ công thay vì tự sinh số giả.
