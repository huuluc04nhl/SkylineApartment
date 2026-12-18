import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { buildVnpayPaymentUrl } from '@/lib/vnpay';

const mockRequireAuth = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/auth/guard', () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock('@/lib/server/rateLimit', () => ({
  getClientIp: () => '127.0.0.1',
}));

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock('@/lib/server/aiBillingReconcile', () => ({
  reconcileSingleBillWithRealAi: vi.fn().mockResolvedValue({
    approved: false,
    usedGemini: false,
    reason: 'Chờ BQL đối soát sao kê',
  }),
}));

function signParams(params: Record<string, string>) {
  const sorted = Object.keys(params)
    .sort()
    .reduce<Record<string, string>>((a, k) => ((a[k] = params[k]), a), {});
  const data = Object.entries(sorted)
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%20/g, '+')}`)
    .join('&');
  const hmac = crypto
    .createHmac('sha512', process.env.VNP_HASH_SECRET!)
    .update(Buffer.from(data, 'utf-8'))
    .digest('hex');
  return `${data}&vnp_SecureHash=${hmac}`;
}

describe('VNPay Hardening & Admin Billing Guard', () => {
  let billState: Record<string, any>;
  let paymentTxs: Map<string, Record<string, any>>;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_BASE_URL = 'https://skyline.example.com';

    billState = {
      id: 'BILL_2026_11',
      apartment_code: 'CH-06',
      owner_name: 'Cư dân Test',
      billing_month: '2026-11',
      total_amount: 1500000,
      due_date: '2026-11-30',
      status: 'Unpaid',
      transaction_ref: null,
      bill_items: [],
    };
    paymentTxs = new Map();

    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: {
        authUserId: 'u-owner',
        role: 'OWNER',
        apartment_code: 'CH-06',
        email: 'owner@skyline.example.com',
        profile: { full_name: 'Cư dân Test' },
      },
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bills') {
        return {
          select: () => ({
            eq: (_col: string, id: string) => ({
              maybeSingle: async () => ({
                data: id === billState.id ? billState : null,
                error: null,
              }),
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: (_col: string, id: string) => {
              const applyFilter = (allowedCheck: () => boolean) => ({
                select: () => ({
                  maybeSingle: async () => {
                    if (id === billState.id && allowedCheck()) {
                      Object.assign(billState, patch);
                      return {
                        data: { id: billState.id, payment_status: billState.payment_status },
                        error: null,
                      };
                    }
                    return { data: null, error: null };
                  },
                }),
              });
              return {
                in: (_sCol: string, allowed: string[]) =>
                  applyFilter(() => allowed.includes(billState.status)),
                eq: (col2: string, val2: string) => ({
                  neq: (col3: string, val3: string) =>
                    applyFilter(() => billState[col2] === val2 && billState[col3] !== val3),
                }),
                neq: (_sCol: string, forbidden: string) => {
                  const execUpdate = async () => {
                    if (id === billState.id && billState.status !== forbidden) {
                      Object.assign(billState, patch);
                      return { data: { id: billState.id }, error: null };
                    }
                    return { data: null, error: null };
                  };
                  return {
                    select: () => ({
                      maybeSingle: execUpdate,
                    }),
                    then: (resolve: (v: any) => void) => execUpdate().then(resolve),
                  };
                },
              };
            },
          }),
        };
      }

      if (table === 'bill_details') {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        };
      }

      if (table === 'payment_transactions') {
        return {
          insert: async (payload: Record<string, any>) => {
            paymentTxs.set(payload.txn_ref, { ...payload });
            return { error: null };
          },
          upsert: async (payload: Record<string, any>) => {
            paymentTxs.set(payload.txn_ref, { ...(paymentTxs.get(payload.txn_ref) || {}), ...payload });
            return { error: null };
          },
          select: () => ({
            eq: (_col: string, txnRef: string) => ({
              maybeSingle: async () => ({
                data: paymentTxs.get(txnRef) || null,
                error: null,
              }),
            }),
          }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });
  });

  it('bao gồm vnp_ExpireDate (+15 phút múi giờ VN) trong URL thanh toán', () => {
    const urlStr = buildVnpayPaymentUrl({
      billId: 'BILL-EXP-01',
      amount: 1000000,
      returnUrl: 'https://skyline.example.com/api/billing/vnpay-return',
    });
    const parsed = new URL(urlStr);
    const createDate = parsed.searchParams.get('vnp_CreateDate');
    const expireDate = parsed.searchParams.get('vnp_ExpireDate');
    expect(createDate).toMatch(/^\d{14}$/);
    expect(expireDate).toMatch(/^\d{14}$/);
    expect(Number(expireDate)).toBeGreaterThan(Number(createDate));
  });

  it('vnpay-create từ chối hóa đơn Draft (400) và không cho client đổi returnUrl/origin', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    const { POST } = await import('@/app/api/billing/vnpay-create/route');

    // 1. Draft -> 400
    billState.status = 'Draft';
    const resDraft = await POST(
      new Request('http://localhost/api/billing/vnpay-create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.attacker.test' },
        body: JSON.stringify({ billId: billState.id, returnUrl: 'https://evil.attacker.test/steal' }),
      })
    );
    expect(resDraft.status).toBe(400);
    expect((await resDraft.json()).message).toContain('chưa phát hành');

    // 2. Unpaid -> 200, returnUrl phải là NEXT_PUBLIC_BASE_URL, lưu PENDING vào payment_transactions
    billState.status = 'Unpaid';
    const resOk = await POST(
      new Request('http://localhost/api/billing/vnpay-create', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.attacker.test' },
        body: JSON.stringify({ billId: billState.id, returnUrl: 'https://evil.attacker.test/steal' }),
      })
    );
    expect(resOk.status).toBe(200);
    const jsonOk = await resOk.json();
    const payUrl = new URL(jsonOk.paymentUrl);
    expect(payUrl.searchParams.get('vnp_ReturnUrl')).toBe(
      'https://skyline.example.com/api/billing/vnpay-return'
    );
    expect(payUrl.searchParams.get('vnp_ExpireDate')).toMatch(/^\d{14}$/);
    expect(paymentTxs.get(jsonOk.txnRef)?.status).toBe('PENDING');
  });

  it('IPN thất bại ghi FAILED vào payment_transactions và vẫn trả RspCode 00', async () => {
    const { GET } = await import('@/app/api/billing/vnpay-ipn/route');
    const txnRef = `${billState.id}_1700000001`;
    paymentTxs.set(txnRef, { bill_id: billState.id, txn_ref: txnRef, amount: 1500000, status: 'PENDING' });

    const q = signParams({
      vnp_TmnCode: process.env.VNP_TMN_CODE!,
      vnp_TxnRef: txnRef,
      vnp_Amount: '150000000',
      vnp_ResponseCode: '24',
      vnp_TransactionStatus: '02',
      vnp_BankCode: 'NCB',
    });
    const res = await (await GET(new Request(`http://localhost/api/billing/vnpay-ipn?${q}`))).json();
    expect(res.RspCode).toBe('00');
    expect(paymentTxs.get(txnRef)?.status).toBe('FAILED');
    expect(billState.status).toBe('Unpaid');
  });

  it('IPN thiếu vnp_TransactionNo khi thành công -> trả RspCode 99', async () => {
    const { GET } = await import('@/app/api/billing/vnpay-ipn/route');
    const q = signParams({
      vnp_TmnCode: process.env.VNP_TMN_CODE!,
      vnp_TxnRef: `${billState.id}_1700000002`,
      vnp_Amount: '150000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
    });
    const res = await (await GET(new Request(`http://localhost/api/billing/vnpay-ipn?${q}`))).json();
    expect(res.RspCode).toBe('99');
    expect(billState.status).toBe('Unpaid');
  });

  it('IPN thành công hai lần với 2 txn khác nhau -> lần 1 SUCCESS (00), lần 2 DUPLICATE_SUCCESS (02)', async () => {
    const { GET } = await import('@/app/api/billing/vnpay-ipn/route');
    const txn1 = `${billState.id}_1700000003`;
    const txn2 = `${billState.id}_1700000004`;
    paymentTxs.set(txn1, { bill_id: billState.id, txn_ref: txn1, amount: 1500000, status: 'PENDING' });
    paymentTxs.set(txn2, { bill_id: billState.id, txn_ref: txn2, amount: 1500000, status: 'PENDING' });

    const q1 = signParams({
      vnp_TmnCode: process.env.VNP_TMN_CODE!,
      vnp_TxnRef: txn1,
      vnp_Amount: '150000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: 'VNP111',
      vnp_BankCode: 'NCB',
    });
    const r1 = await (await GET(new Request(`http://localhost/api/billing/vnpay-ipn?${q1}`))).json();
    expect(r1.RspCode).toBe('00');
    expect(paymentTxs.get(txn1)?.status).toBe('SUCCESS');
    expect(billState.status).toBe('Paid');

    const q2 = signParams({
      vnp_TmnCode: process.env.VNP_TMN_CODE!,
      vnp_TxnRef: txn2,
      vnp_Amount: '150000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: 'VNP222',
      vnp_BankCode: 'NCB',
    });
    const r2 = await (await GET(new Request(`http://localhost/api/billing/vnpay-ipn?${q2}`))).json();
    expect(r2.RspCode).toBe('02');
    expect(paymentTxs.get(txn2)?.status).toBe('DUPLICATE_SUCCESS');
  });

  it('confirmBillPaidByAdminDb yêu cầu notes bắt buộc và trả 409 khi hóa đơn đã Paid', async () => {
    const { confirmBillPaidByAdminDb } = await import('@/lib/server/billingDb');

    await expect(confirmBillPaidByAdminDb(billState.id, 'admin@skyline.example.com', '   ')).rejects.toMatchObject({
      status: 400,
    });

    billState.status = 'Paid';
    await expect(
      confirmBillPaidByAdminDb(billState.id, 'admin@skyline.example.com', 'Thu tiền mặt tại quầy')
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  it('POST /api/billing/transfer-claim yêu cầu chứng từ (400), ghi PENDING_VERIFICATION mà không tự gạch nợ và chặn căn hộ khác (403)', async () => {
    const { POST } = await import('@/app/api/billing/transfer-claim/route');

    // Thiếu mã giao dịch & ảnh biên lai -> 400
    const resMissing = await POST(
      new Request('http://localhost/api/billing/transfer-claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ billId: billState.id }),
      })
    );
    expect(resMissing.status).toBe(400);

    const resOk = await POST(
      new Request('http://localhost/api/billing/transfer-claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ billId: billState.id, transferRef: 'FT263380001' }),
      })
    );
    expect(resOk.status).toBe(200);
    const jsonOk = await resOk.json();
    expect(jsonOk.payment_status).toBe('PENDING_VERIFICATION');
    expect(jsonOk.autoApproved).toBe(false);
    expect(billState.status).toBe('Unpaid');
    expect(billState.payment_status).toBe('PENDING_VERIFICATION');

    // Căn hộ khác bị chặn 403
    mockRequireAuth.mockResolvedValueOnce({
      ok: true,
      session: { authUserId: 'u-other', role: 'OWNER', apartment_code: 'BS-08-0808', profile: {} },
    });
    const resForbidden = await POST(
      new Request('http://localhost/api/billing/transfer-claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ billId: billState.id, transferRef: 'FT263380001' }),
      })
    );
    expect(resForbidden.status).toBe(403);
  });

  it('POST /api/billing REJECT_CLAIM: từ chối thành công, thiếu notes -> 400, đã Paid -> 409', async () => {
    mockRequireAuth.mockResolvedValue({
      ok: true,
      session: { authUserId: 'u-admin', role: 'ADMIN', email: 'admin@skyline.example.com', profile: {} },
    });
    const { POST } = await import('@/app/api/billing/route');

    // 1. Thiếu ghi chú -> 400
    billState.payment_status = 'PENDING_VERIFICATION';
    const res400 = await POST(
      new Request('http://localhost/api/billing', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'REJECT_CLAIM', billId: billState.id, notes: '   ' }),
      })
    );
    expect(res400.status).toBe(400);

    // 2. Từ chối thành công -> payment_status=null và lưu notes vào last_payment_error
    const resOk = await POST(
      new Request('http://localhost/api/billing', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'REJECT_CLAIM',
          billId: billState.id,
          notes: 'Chưa nhận được tiền trên sao kê BIDV',
        }),
      })
    );
    expect(resOk.status).toBe(200);
    expect(billState.payment_status).toBeNull();
    expect(billState.last_payment_error).toContain('Chưa nhận được tiền trên sao kê BIDV');

    // 3. Hóa đơn đã Paid -> 409
    billState.status = 'Paid';
    const res409 = await POST(
      new Request('http://localhost/api/billing', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'REJECT_CLAIM',
          billId: billState.id,
          notes: 'Thử từ chối lại',
        }),
      })
    );
    expect(res409.status).toBe(409);
  });

  it('IPN thành công đến sau khi giao dịch EXPIRED vẫn được xử lý bình thường (00 -> SUCCESS)', async () => {
    const { GET } = await import('@/app/api/billing/vnpay-ipn/route');
    const txnRef = `${billState.id}_1700000099`;
    paymentTxs.set(txnRef, {
      bill_id: billState.id,
      txn_ref: txnRef,
      amount: 1500000,
      status: 'EXPIRED',
    });

    const q = signParams({
      vnp_TmnCode: process.env.VNP_TMN_CODE!,
      vnp_TxnRef: txnRef,
      vnp_Amount: '150000000',
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: 'VNP999',
      vnp_BankCode: 'NCB',
    });
    const res = await (await GET(new Request(`http://localhost/api/billing/vnpay-ipn?${q}`))).json();
    expect(res.RspCode).toBe('00');
    expect(paymentTxs.get(txnRef)?.status).toBe('SUCCESS');
    expect(billState.status).toBe('Paid');
  });

  it('cho phép gateway mô phỏng trên Vercel khi PAYMENT_GATEWAY_MODE=simulated', async () => {
    const previousGatewayMode = process.env.PAYMENT_GATEWAY_MODE;
    vi.stubEnv('NODE_ENV', 'production');
    process.env.PAYMENT_GATEWAY_MODE = 'simulated';

    try {
      const { POST } = await import('@/app/api/billing/vnpay-sign/route');
      const fixedTxnRef = `${billState.id}_SIMULATED_TXN`;
      paymentTxs.set(fixedTxnRef, {
        bill_id: billState.id,
        txn_ref: fixedTxnRef,
        amount: 1500000,
        status: 'PENDING',
      });

      const res = await POST(
        new Request('http://localhost/api/billing/vnpay-sign', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ billId: billState.id, amount: 1500000, txnRef: fixedTxnRef, otp: '123456' }),
        })
      );

      expect(res.status).toBe(200);
      expect((await res.json()).ipnResult?.RspCode).toBe('00');
    } finally {
      vi.unstubAllEnvs();
      process.env.PAYMENT_GATEWAY_MODE = previousGatewayMode;
    }
  });

  it('từ chối gateway mô phỏng nếu thiếu hoặc sai OTP', async () => {
    const { POST } = await import('@/app/api/billing/vnpay-sign/route');
    process.env.PAYMENT_GATEWAY_MODE = 'simulated';

    const request = (otp?: string) => POST(
      new Request('http://localhost/api/billing/vnpay-sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          billId: billState.id,
          amount: 1500000,
          txnRef: `${billState.id}_OTP_TEST_${otp || 'missing'}`,
          otp,
        }),
      })
    );

    expect((await request()).status).toBe(400);
    expect((await request('000000')).status).toBe(400);
  });

  it('vnpay-sign dùng lại txnRef được truyền vào thay vì tự sinh mới', async () => {
    const { POST } = await import('@/app/api/billing/vnpay-sign/route');
    const fixedTxnRef = `${billState.id}_FIXED_TXN_123`;
    paymentTxs.set(fixedTxnRef, {
      bill_id: billState.id,
      txn_ref: fixedTxnRef,
      amount: 1500000,
      status: 'PENDING',
    });

    const res = await POST(
      new Request('http://localhost/api/billing/vnpay-sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          billId: billState.id,
          amount: 1500000,
          bankCode: 'NCB',
          txnRef: fixedTxnRef,
          otp: '123456',
        }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.redirectUrl).toContain(`vnp_TxnRef=${encodeURIComponent(fixedTxnRef)}`);
    expect(json.ipnResult?.RspCode).toBe('00');
    expect(paymentTxs.get(fixedTxnRef)?.status).toBe('SUCCESS');
  });

  it('tự động dùng host https://skyline-apartment-two.vercel.app trên Vercel và gạch nợ chuẩn khi vnpay-return nhận callback hợp lệ', async () => {
    const prevBase = process.env.NEXT_PUBLIC_BASE_URL;
    const prevVercel = process.env.VERCEL;
    process.env.NEXT_PUBLIC_BASE_URL = 'http://localhost:3000';
    process.env.VERCEL = '1';

    try {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
      const { POST: createPost } = await import('@/app/api/billing/vnpay-create/route');
      const resCreate = await createPost(
        new Request('https://skyline-apartment-two.vercel.app/api/billing/vnpay-create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ billId: billState.id }),
        })
      );
      expect(resCreate.status).toBe(200);
      const createJson = await resCreate.json();
      expect(createJson.returnUrl).toBe('https://skyline-apartment-two.vercel.app/api/billing/vnpay-return');
      expect(createJson.ipnUrl).toBe('https://skyline-apartment-two.vercel.app/api/billing/vnpay-ipn');

      // Khi người dùng hoàn tất trên VNPAY và được redirect về /api/billing/vnpay-return (dù IPN chưa tới)
      const { GET: returnGet } = await import('@/app/api/billing/vnpay-return/route');
      const signedReturn = signParams({
        vnp_TmnCode: process.env.VNP_TMN_CODE!,
        vnp_TxnRef: createJson.txnRef,
        vnp_Amount: '150000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: 'VNP888999',
        vnp_BankCode: 'NCB',
      });

      const resReturn = await returnGet(
        new Request(`https://skyline-apartment-two.vercel.app/api/billing/vnpay-return?${signedReturn}`)
      );
      expect(resReturn.status).toBe(307);
      const redirectLoc = resReturn.headers.get('location') || '';
      expect(redirectLoc).toContain('https://skyline-apartment-two.vercel.app/portal?tab=resident-finance&vnp_status=success');
      expect(billState.status).toBe('Paid');
      expect(billState.payment_method).toBe('VNPAY');
      expect(paymentTxs.get(createJson.txnRef)?.status).toBe('SUCCESS');

      // Nếu sau đó IPN từ VNPAY gọi tiếp -> idempotent trả RspCode '02'
      const { GET: ipnGet } = await import('@/app/api/billing/vnpay-ipn/route');
      const ipnRes = await (
        await ipnGet(new Request(`https://skyline-apartment-two.vercel.app/api/billing/vnpay-ipn?${signedReturn}`))
      ).json();
      expect(ipnRes.RspCode).toBe('02');
    } finally {
      if (prevBase !== undefined) process.env.NEXT_PUBLIC_BASE_URL = prevBase;
      else delete process.env.NEXT_PUBLIC_BASE_URL;
      if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
      else delete process.env.VERCEL;
    }
  });
});
