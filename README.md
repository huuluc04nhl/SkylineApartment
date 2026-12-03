# SKYLINE Smart Residence

Nền tảng quản lý vận hành chung cư thông minh & cổng cư dân 24/7 cho phân khu **The Tropical (BS-07, BS-08, BS-09, BS-10)** — Beverly Solari.

---

## 1. Kiến trúc hệ thống

- **Frontend & API Routes:** Next.js 14 (App Router, React 18, TypeScript, TailwindCSS).
- **Database & Authentication:** Supabase (PostgreSQL + Supabase Auth).
  - Xác thực người dùng bằng Supabase Auth (`supabase.auth.getUser()`), phân quyền theo `public.profiles` (`ADMIN`, `TECHNICIAN`, `OWNER`, `TENANT`, `RECEPTIONIST`) qua `requireAuth` (`lib/auth/guard.ts`) kết hợp Row Level Security (RLS) trên toàn bộ schema `public`.
  - Các thao tác nghiệp vụ nhạy cảm (thanh toán VNPay IPN, chuyển trạng thái ticket theo máy trạng thái, OCR đồng hồ điện/nước) thực hiện phía server qua `SUPABASE_SERVICE_ROLE_KEY` và Postgres RPC transaction.
- **Tích hợp AI & Thanh toán:** Google Gemini (`GEMINI_API_KEY` server-only) và VNPay Sandbox/IPN (`VNP_TMN_CODE`, `VNP_HASH_SECRET`).
- **Đa ngôn ngữ (i18n):** Từ điển JSON tách theo ngôn ngữ (`lib/locales/en.json`, `lib/locales/vi.json`), tải theo nhu cầu qua `LanguageProvider`.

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

## 4. Giới hạn đã biết

- **FaceID chưa có liveness detection thực sự:** Hiện tại đăng ký/đăng nhập FaceID mới kiểm tra kích thước ảnh, 4 góc ảnh và độ tương đồng vector (cosine similarity), chưa có kiểm tra chuyển động/nháy mắt/anti-spoofing 3D chuyên sâu.
- **SMS OTP:** Đăng nhập OTP qua SĐT trên production phụ thuộc vào việc cấu hình SMS Provider trong Supabase Auth; ở môi trường không cấu hình SMS provider, tính năng gửi OTP thật sẽ trả lỗi từ Supabase.
- **Lưu trữ dữ liệu trên Supabase Postgres & cache hiển thị phía client:** Các module nghiệp vụ chính (`profiles`/`users`, `apartments`, `apartment_members`, `ekyc_submissions`, `face_enrollments`, `visitor_passes`, `visitor_gate_logs`, `bills`, `service_tickets`, `facility_bookings`, `resident_service_bookings`, `voting_topics`/`voting_records`, `community_posts`, `parking_slots`, `building_devices`, `security_alerts`, `smart_*`) đều đọc/ghi qua API Routes + Supabase Postgres (không dùng cache bộ nhớ làm nguồn dữ liệu ở server). Một số store phía client vẫn giữ bản sao tạm thời trong phiên để hỗ trợ render đồng bộ và làm mới từ API.

---

## 5. Luồng Thanh Toán VNPay & VietQR

```mermaid
flowchart LR
  A["1. Cư dân bấm Thanh toán<br/>POST /api/billing/vnpay-create"] --> B["2. Tạo payment_transactions (PENDING)<br/>& chuyển tới Cổng VNPay"]
  B --> C["3. Return URL (/api/billing/vnpay-return)<br/>Redirect về Portal (CHỈ hiển thị & polling)"]
  B --> D["4. IPN Webhook (Server-to-Server)<br/>GET/POST /api/billing/vnpay-ipn"]
  D --> E["5. Kiểm tra chữ ký, TmnCode, số tiền<br/>Gạch nợ bills=Paid & payment_transactions=SUCCESS"]
  C -. "Poll GET /api/billing mỗi 3s (tối đa 60s)" .-> E
```

- **Đăng ký URL IPN trên VNPay Merchant Portal:** Trong trang quản trị Merchant của VNPay, khai báo địa chỉ IPN là `https://<domain>/api/billing/vnpay-ipn` (cần HTTPS công khai trên production; dùng cùng `VNP_TMN_CODE` và `VNP_HASH_SECRET` trong biến môi trường). Ở môi trường non-production, `/api/billing/vnpay-sign` (trả `403` trên production) gọi nội bộ `handleVnpayIpn` để mô phỏng gạch nợ giống thực tế.
- **Lưu ý đối soát VietQR:** Khi cư dân bấm **"Tôi Đã Chuyển Khoản"** qua VietQR (`POST /api/billing/transfer-claim`), hệ thống chỉ ghi nhận `payment_status = 'PENDING_VERIFICATION'` và **không tự gạch nợ**. Ban Quản Lý cần kiểm tra sao kê ngân hàng và bấm duyệt (`CONFIRM_PAID` trên `BillingStudio`), hoặc tích hợp webhook ngân hàng (Casso/SePay) nếu triển khai tự động về sau.
- **OCR đồng hồ điện/nước:** Cần `GEMINI_API_KEY` hợp lệ ở server; khi API lỗi hoặc thiếu key, hệ thống trả `503` yêu cầu nhập chỉ số thủ công thay vì tự sinh số giả.
