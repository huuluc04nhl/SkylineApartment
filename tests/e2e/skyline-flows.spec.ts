import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');

const ACCOUNTS = {
  OWNER: {
    email: process.env.E2E_OWNER_EMAIL || 'owner.ch06@skyline.example.com',
    password: process.env.E2E_OWNER_PASSWORD || process.env.E2E_DEFAULT_PASSWORD || '',
  },
  ADMIN: {
    email: process.env.E2E_ADMIN_EMAIL || 'admin.demo@skyline.example.com',
    password: process.env.E2E_ADMIN_PASSWORD || process.env.E2E_DEFAULT_PASSWORD || '',
  },
  TECHNICIAN: {
    email: process.env.E2E_TECH_EMAIL || 'tech01.demo@skyline.example.com',
    password: process.env.E2E_TECH_PASSWORD || process.env.E2E_DEFAULT_PASSWORD || '',
  },
  RECEPTIONIST: {
    email: process.env.E2E_RECEPTION_EMAIL || 'reception01.demo@skyline.example.com',
    password: process.env.E2E_RECEPTION_PASSWORD || process.env.E2E_DEFAULT_PASSWORD || '',
  },
};

function requireLocalSupabaseGuard() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const isLocal =
    supabaseUrl.includes('127.0.0.1') ||
    supabaseUrl.includes('localhost') ||
    process.env.E2E_ALLOW_REMOTE === 'true';
  test.skip(!isLocal, 'E2E chỉ chạy với Supabase local (127.0.0.1/localhost).');
}

async function loginViaUi(page: Page, email: string, password: string) {
  expect(password, `Thiếu mật khẩu E2E cho ${email}`).toBeTruthy();
  await page.goto('/');
  const openLoginBtn = page.getByRole('button', { name: /Đăng nhập|Portal/i }).first();
  await openLoginBtn.click();

  await page.getByPlaceholder(/Nhập email tài khoản/i).fill(email);
  await page.getByPlaceholder(/Nhập mật khẩu/i).fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL(/\/portal/, { timeout: 20_000 });
}

test.describe('SKYLINE Smart Residence E2E (Supabase Local)', () => {
  test.beforeEach(() => {
    requireLocalSupabaseGuard();
  });

  test('1. Đăng nhập OWNER và truy cập cổng cư dân', async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    await expect(page).toHaveURL(/\/portal/);
    await expect(page.locator('main')).toContainText(/CH-06|Beverly Solari|The Tropical|Skyline/i, { timeout: 20_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '01-owner-login.png'),
      fullPage: true,
    });
  });

  test('2. Tạo phiếu sự cố (OWNER) -> ADMIN gán KTV -> KTV xử lý', async ({ page, browser }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    const createRes = await page.request.post('/api/tickets', {
      data: {
        content: `Báo hỏng vòi nước rò rỉ phòng tắm (E2E ${Date.now()}), cần thợ sửa chữa gấp.`,
        service: 'Nước',
      },
    });
    expect(createRes.ok(), await createRes.text()).toBeTruthy();
    const createdJson = await createRes.json();
    const ticketId = createdJson.ticket?.id;
    expect(ticketId).toBeTruthy();

    // ADMIN gán KTV-01 nếu phiếu đang ở trạng thái Open
    if (createdJson.ticket?.status === 'Open') {
      const adminCtx = await browser.newContext();
      const adminPage = await adminCtx.newPage();
      await loginViaUi(adminPage, ACCOUNTS.ADMIN.email, ACCOUNTS.ADMIN.password);
      const assignRes = await adminPage.request.post('/api/tickets', {
        data: {
          action: 'ASSIGN',
          ticketId,
          technicianId: 'KTV-01',
        },
      });
      expect(assignRes.ok(), await assignRes.text()).toBeTruthy();
      await adminCtx.close();
    }

    // KTV tiếp nhận & xử lý hoàn tất
    const techCtx = await browser.newContext();
    const techPage = await techCtx.newPage();
    await loginViaUi(techPage, ACCOUNTS.TECHNICIAN.email, ACCOUNTS.TECHNICIAN.password);
    const startRes = await techPage.request.post('/api/tickets', {
      data: {
        action: 'START_WORK',
        ticketId,
      },
    });
    expect(startRes.ok(), await startRes.text()).toBeTruthy();
    const resolveRes = await techPage.request.post('/api/tickets', {
      data: {
        action: 'RESOLVE',
        ticketId,
        afterImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        resolutionNotes: 'Đã kiểm tra và vệ sinh dàn lạnh hoàn tất.',
      },
    });
    expect(resolveRes.ok(), await resolveRes.text()).toBeTruthy();
    await techPage.goto('/portal?tab=admin-kanban');
    await techPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '02-ticket-lifecycle.png'),
      fullPage: true,
    });
    await techCtx.close();
  });

  test('3. Xem hóa đơn và thanh toán qua cổng VNPay sandbox', async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    await page.goto('/portal?tab=resident-finance');
    const billsRes = await page.request.get('/api/billing');
    expect(billsRes.ok()).toBeTruthy();
    const billsJson = await billsRes.json();
    const unpaid = (billsJson.bills || []).find((b: { status: string }) =>
      /^(Unpaid|Overdue|Partial)$/i.test(b.status)
    );

    if (unpaid) {
      const vnpayRes = await page.request.post('/api/billing/vnpay-create', {
        data: { billId: unpaid.id },
      });
      expect(vnpayRes.ok()).toBeTruthy();
      const vnpayJson = await vnpayRes.json();
      if (vnpayJson.paymentUrl) {
        await page.goto(vnpayJson.paymentUrl);
      }

      // Mô phỏng thanh toán trên cổng VNPay (non-prod): gọi vnpay-sign (gọi nội bộ handleVnpayIpn)
      const signRes = await page.request.post('/api/billing/vnpay-sign', {
        data: {
          billId: unpaid.id,
          amount: unpaid.total_amount,
          bankCode: 'NCB',
          txnRef: vnpayJson.txnRef,
          otp: '123456',
        },
      });
      expect(signRes.ok(), await signRes.text()).toBeTruthy();

      // Kiểm tra hóa đơn đã chuyển Paid trên server qua GET /api/billing
      const verifyRes = await page.request.get('/api/billing');
      expect(verifyRes.ok()).toBeTruthy();
      const verifyJson = await verifyRes.json();
      const updatedBill = (verifyJson.bills || []).find((b: { id: string }) => b.id === unpaid.id);
      expect(updatedBill?.status).toBe('Paid');
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-billing-vnpay-sandbox.png'),
      fullPage: true,
    });
  });

  test('4. Tạo thẻ khách (OWNER) rồi Lễ tân check-in', async ({ page, browser }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    const createPassRes = await page.request.post('/api/visitor', {
      data: {
        action: 'CREATE',
        visitorName: 'Khách Kiểm Thử Tự Động',
        phoneNumber: '0900000099',
        entryType: 'MULTI',
        note: 'Kiểm thử luồng check-in',
      },
    });
    expect(createPassRes.ok()).toBeTruthy();
    const passJson = await createPassRes.json();
    const passId = passJson.pass?.id;
    expect(passId).toBeTruthy();

    const receptionCtx = await browser.newContext();
    const receptionPage = await receptionCtx.newPage();
    await loginViaUi(receptionPage, ACCOUNTS.RECEPTIONIST.email, ACCOUNTS.RECEPTIONIST.password);
    const checkInRes = await receptionPage.request.post('/api/visitor', {
      data: { action: 'CHECK_IN', passId },
    });
    expect(checkInRes.ok()).toBeTruthy();
    await receptionPage.goto('/portal?tab=admin-visitors');
    await expect(
      receptionPage.getByText(/Kiểm Soát Khách|Visitor|Quét|QR/i).first()
    ).toBeVisible();
    await receptionPage.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-visitor-checkin.png'),
      fullPage: true,
    });
    await receptionCtx.close();
  });

  test('5. Bỏ phiếu một lần và lần hai bị chặn', async ({ page, browser }) => {
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    await loginViaUi(adminPage, ACCOUNTS.ADMIN.email, ACCOUNTS.ADMIN.password);
    const createTopicRes = await adminPage.request.post('/api/voting', {
      data: {
        title: `E2E Biểu quyết ${Date.now()}`,
        description: 'Kiểm thử bỏ phiếu một lần trên mỗi căn hộ.',
        options: ['Đồng ý', 'Không đồng ý'],
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    expect(createTopicRes.ok(), await createTopicRes.text()).toBeTruthy();
    const createdTopicJson = await createTopicRes.json();
    const topic = createdTopicJson.topic;
    expect(topic?.id).toBeTruthy();
    expect(topic?.options?.length).toBeGreaterThan(0);
    await adminCtx.close();

    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    const optionId = topic.options[0].id;
    const firstVote = await page.request.post('/api/voting', {
      data: { action: 'VOTE', topicId: topic.id, optionId },
    });
    expect(firstVote.ok()).toBeTruthy();

    const secondVote = await page.request.post('/api/voting', {
      data: { action: 'VOTE', topicId: topic.id, optionId },
    });
    expect(secondVote.ok()).toBeFalsy();
    expect([400, 409]).toContain(secondVote.status());

    await page.goto('/portal?tab=resident-surveys');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-voting-double-block.png'),
      fullPage: true,
    });
  });

  test('6. Hồ sơ cá nhân & e-KYC cư dân (OWNER)', async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    await page.goto('/portal?tab=resident-profile');
    await expect(page.getByText(/Thông Tin Cá Nhân & Định Danh|Personal Information/i).first()).toBeVisible();

    const ekycTabBtn = page.getByRole('button', { name: /e-KYC/i }).first();
    if (await ekycTabBtn.isVisible()) {
      await ekycTabBtn.click();
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-profile-ekyc.png'),
      fullPage: true,
    });
  });

  test('7. Quản lý bãi xe thông minh SmartParking (ADMIN)', async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.ADMIN.email, ACCOUNTS.ADMIN.password);
    await page.goto('/portal?tab=admin-parking');
    await expect(page.getByText(/Bãi Xe Thông Minh|Smart Parking|HỆ THỐNG PHÂN KHU/i).first()).toBeVisible();

    const registryTab = page.getByRole('button', { name: /Danh Sách Phương Tiện|Vehicle Registry/i }).first();
    if (await registryTab.isVisible()) {
      await registryTab.click();
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '07-smart-parking.png'),
      fullPage: true,
    });
  });

  test('8. Đổi ngôn ngữ giao diện VI <-> EN (OWNER)', async ({ page }) => {
    await page.goto('/');

    const enBtn = page.locator('button[aria-label="English"]:visible, button[aria-label="Switch to English"]:visible').first();
    await expect(enBtn).toBeVisible();
    await enBtn.click();
    await expect(page.getByText(/Resident Portal|Sign In|Beverly Solari/i).first()).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '08-language-switch.png'),
      fullPage: true,
    });

    const viBtn = page.locator('button[aria-label="Vietnamese"]:visible, button[aria-label="Tiếng Việt"]:visible, button[aria-label="Switch to Vietnamese"]:visible, button[aria-label="Chuyển sang Tiếng Việt"]:visible').first();
    if (await viBtn.isVisible()) {
      await viBtn.click();
    }
  });

  test('9. AI kiểm tra ảnh nghiệm thu trên Kanban (ADMIN)', async ({ page, browser }) => {
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/after-repair-sample.png');
    const fixtureDataUrl = `data:image/png;base64,${fs.readFileSync(fixturePath).toString('base64')}`;

    // 1. OWNER tạo phiếu
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    const createRes = await page.request.post('/api/tickets', {
      data: {
        action: 'CREATE',
        apt_code: 'CH-06',
        content: '[E2E AI Verify] Kiểm tra thay van khóa nước phòng tắm',
        ai_category: 'Nước',
        ticket_type: 'REPAIR',
      },
    });
    expect(createRes.ok(), await createRes.text()).toBeTruthy();
    const { ticket } = await createRes.json();
    const ticketId: string = ticket.id;

    // 2. ADMIN gán KTV-01 & KTV bắt đầu xử lý (In_Progress)
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    await loginViaUi(adminPage, ACCOUNTS.ADMIN.email, ACCOUNTS.ADMIN.password);

    if (ticket.status === 'Open') {
      const assignRes = await adminPage.request.post('/api/tickets', {
        data: { action: 'ASSIGN', ticketId, technicianId: 'KTV-01' },
      });
      expect(assignRes.ok(), await assignRes.text()).toBeTruthy();
    }

    const techCtx = await browser.newContext();
    const techPage = await techCtx.newPage();
    await loginViaUi(techPage, ACCOUNTS.TECHNICIAN.email, ACCOUNTS.TECHNICIAN.password);
    const startRes = await techPage.request.post('/api/tickets', {
      data: { action: 'START_WORK', ticketId },
    });
    expect(startRes.ok(), await startRes.text()).toBeTruthy();
    await techCtx.close();

    // 3. Gắn ảnh nghiệm thu từ tests/fixtures và mock kết quả VERIFY_RESOLUTION_IMAGE
    await adminPage.route('**/api/tickets', async (route) => {
      if (route.request().method() === 'GET') {
        try {
          const response = await route.fetch();
          const json = await response.json();
          const tickets = Array.isArray(json.tickets)
            ? json.tickets.map((t: Record<string, unknown>) =>
                t.id === ticketId ? { ...t, after_image: fixtureDataUrl } : t
              )
            : [];
          await route.fulfill({ response, json: { ...json, tickets } });
        } catch {
          // Ignore disposed context/response when adminPage closes mid-refresh
        }
        return;
      }
      try {
        await route.continue();
      } catch {
        // Ignore if page is closing
      }
    });

    await adminPage.route('**/api/ai/ticket-assistant', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'VERIFY_RESOLUTION_IMAGE') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            status: 'VERIFIED',
            confidence_score: 96,
            verification_title: 'Ảnh nghiệm thu đạt chuẩn kỹ thuật',
            verification_detail: 'Van khóa nước đã được lắp đặt kín khít, không còn rò rỉ.',
            is_genuine: true,
          }),
        });
        return;
      }
      await route.continue();
    });

    await adminPage.goto('/portal?tab=admin-kanban');
    const aiVerifyBtn = adminPage.getByRole('button', { name: /AI kiểm tra ảnh nghiệm thu|AI Verify Photo/i }).first();
    await expect(aiVerifyBtn).toBeVisible();
    await aiVerifyBtn.click();

    await expect(adminPage.getByText(/Ảnh Đạt Chuẩn|AI Verified/i).first()).toBeVisible();
    await adminPage.locator('textarea').last().fill('Đã kiểm tra ảnh nghiệm thu đạt chuẩn, xác nhận hoàn tất.');
    await adminPage.getByRole('button', { name: /Xác Nhận Nghiệm Thu/i }).click();
    await adminPage.waitForLoadState('networkidle').catch(() => {});
    await adminPage.unrouteAll({ behavior: 'ignoreErrors' });

    await adminCtx.close();
  });

  test('10. URL giả ?vnp_status=success&billId=X khi hóa đơn X chưa Paid trên server -> không có toast thành công', async ({ page }) => {
    await loginViaUi(page, ACCOUNTS.OWNER.email, ACCOUNTS.OWNER.password);
    const billsRes = await page.request.get('/api/billing');
    expect(billsRes.ok()).toBeTruthy();
    const billsJson = await billsRes.json();
    const unpaid = (billsJson.bills || []).find((b: { status: string }) => b.status !== 'Paid');
    test.skip(!unpaid, 'Không có hóa đơn chưa Paid để kiểm tra URL giả mạo');

    await page.goto(`/portal?tab=resident-finance&vnp_status=success&billId=${encodeURIComponent(unpaid.id)}&amount=1&transId=FAKE999`);
    await expect(page.getByText(/Đang xác nhận thanh toán/i).first()).toBeVisible();
    await expect(page.getByText(/THANH TOÁN THÀNH CÔNG/i)).toHaveCount(0);
  });
});
