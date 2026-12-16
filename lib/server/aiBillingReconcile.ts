import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { confirmBillPaidByAdminDb } from '@/lib/server/billingDb';
import { GEMINI_API_KEY } from '@/lib/geminiClient';

export interface ReconcileBillRow {
  id: string;
  apartment_code: string;
  billing_month: string;
  total_amount: number;
  status: string | null;
  payment_status: string | null;
  transaction_ref: string | null;
  last_payment_error: string | null;
}

export interface ReconcileOutcome {
  billId: string;
  apartment_code: string;
  billing_month: string;
  expectedAmount: number;
  approved: boolean;
  reason: string;
  ref?: string | null;
  usedGemini: boolean;
}

interface ClaimMeta {
  ref?: string | null;
  amount?: number;
  expectedAmount?: number;
  hasProof?: boolean;
  claimedAt?: string;
}

function parseClaimMeta(
  raw: string | null,
  fallbackRef: string | null,
  fallbackAmount: number
): ClaimMeta {
  if (raw && raw.startsWith('VIETQR_CLAIM:')) {
    try {
      const parsed = JSON.parse(raw.slice('VIETQR_CLAIM:'.length));
      if (parsed && typeof parsed === 'object') {
        return {
          ref: parsed.ref ?? fallbackRef,
          amount: Number(parsed.amount ?? fallbackAmount),
          expectedAmount: Number(parsed.expectedAmount ?? fallbackAmount),
          hasProof: Boolean(parsed.hasProof),
          claimedAt: parsed.claimedAt,
        };
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return {
    ref: fallbackRef,
    amount: 0,
    expectedAmount: fallbackAmount,
    hasProof: false,
  };
}

function parseDataUrl(dataUrl?: string | null): { mimeType: string; data: string } | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const mimeType = header.split(';')[0] || 'image/jpeg';
  const data = dataUrl.slice(commaIdx + 1).trim();
  if (!data) return null;
  return { mimeType, data };
}

async function evaluateWithGemini(
  bill: ReconcileBillRow,
  claim: ClaimMeta,
  proofImageBase64?: string | null
): Promise<{ approved: boolean; reason: string; detectedRef?: string | null } | null> {
  if (!GEMINI_API_KEY) return null;

  const expectedAmount = Number(bill.total_amount || 0);
  const cleanRef = (claim.ref || bill.transaction_ref || '').trim();
  const claimedAmount = Number(claim.amount ?? 0);

  const prompt =
    `Bạn là hệ thống AI Kế toán tự động của Ban Quản Lý chung cư Skyline.\n` +
    `Hãy đối soát giao dịch VietQR dựa trên dữ liệu hóa đơn từ Supabase:\n` +
    `- Mã hóa đơn: ${bill.id}\n` +
    `- Căn hộ: ${bill.apartment_code}\n` +
    `- Kỳ: ${bill.billing_month}\n` +
    `- Số tiền cần thu: ${expectedAmount} VNĐ\n` +
    `- Mã giao dịch cư dân khai báo: ${cleanRef || '(không có)'}\n` +
    `- Số tiền cư dân khai báo: ${claimedAmount} VNĐ\n` +
    `${proofImageBase64 ? '- Có đính kèm ảnh biên lai chuyển khoản để kiểm tra bằng Vision.\n' : ''}` +
    `Quy tắc duyệt tự động:\n` +
    `1. Nếu có ảnh biên lai: kiểm tra số tiền trên ảnh >= ${expectedAmount} và nội dung/mã GD hợp lệ.\n` +
    `2. Nếu không có ảnh biên lai: chỉ duyệt khi số tiền khai báo >= ${expectedAmount} và mã giao dịch hợp lệ (>= 6 ký tự chữ/số, không phải ký tự rác như 123456 hoặc AAAAAA).\n` +
    `Trả về đúng JSON: {"approved": boolean, "detectedRef": string | null, "reason": "giải thích ngắn bằng tiếng Việt tối đa 30 từ"}`;

  const parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> = [
    { text: prompt },
  ];
  const parsedImg = parseDataUrl(proofImageBase64);
  if (parsedImg) {
    parts.push({
      inline_data: {
        mime_type: parsedImg.mimeType,
        data: parsedImg.data,
      },
    });
  }

  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': GEMINI_API_KEY,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 200,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string' || !rawText.trim()) return null;
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.approved === 'boolean') {
      return {
        approved: parsed.approved,
        detectedRef: typeof parsed.detectedRef === 'string' ? parsed.detectedRef : null,
        reason:
          typeof parsed.reason === 'string' && parsed.reason.trim()
            ? parsed.reason.trim()
            : parsed.approved
              ? `AI Gemini xác nhận nhận đủ ${expectedAmount.toLocaleString('vi-VN')}đ.`
              : 'AI Gemini đánh dấu cần kiểm tra lại chứng từ.',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function reconcileSingleBillWithRealAi(
  bill: ReconcileBillRow,
  proofImageBase64?: string | null
): Promise<ReconcileOutcome> {
  const expectedAmount = Number(bill.total_amount || 0);
  const claim = parseClaimMeta(bill.last_payment_error, bill.transaction_ref, expectedAmount);
  const cleanRef = (claim.ref || bill.transaction_ref || '').trim();
  const paidAmount = Number(claim.amount ?? 0);
  const hasFullAmount = expectedAmount > 0 && paidAmount >= expectedAmount;
  const hasValidRef =
    cleanRef.length >= 6 &&
    /^[A-Za-z0-9._-]+$/.test(cleanRef) &&
    !/^(.)\1+$/.test(cleanRef);

  const geminiResult = await evaluateWithGemini(bill, claim, proofImageBase64);
  const usedGemini = Boolean(geminiResult);

  const approved = geminiResult
    ? geminiResult.approved && hasFullAmount
    : hasFullAmount && (hasValidRef || Boolean(proofImageBase64) || Boolean(claim.hasProof));

  const finalRef = geminiResult?.detectedRef || cleanRef || null;
  const reason = approved
    ? geminiResult?.reason ||
      `AI đối soát tự động: Nhận đủ ${paidAmount.toLocaleString('vi-VN')}đ${finalRef ? ` (Mã GD: ${finalRef})` : ''}.`
    : geminiResult?.reason ||
      (!hasFullAmount
        ? `Số tiền (${paidAmount.toLocaleString('vi-VN')}đ) chưa đủ ${expectedAmount.toLocaleString('vi-VN')}đ.`
        : 'Mã giao dịch hoặc ảnh biên lai chưa đủ điều kiện duyệt tự động.');

  if (approved) {
    await confirmBillPaidByAdminDb(
      bill.id,
      usedGemini ? 'AI Auto-Reconcile (Gemini)' : 'AI Auto-Reconcile (VietQR)',
      reason
    );
  }

  try {
    await supabaseAdmin.from('ai_action_logs').insert({
      feature: 'vietqr_reconcile',
      entity_type: 'bill',
      entity_id: bill.id,
      input_summary: `${bill.apartment_code} (${bill.billing_month}) · ${expectedAmount.toLocaleString('vi-VN')}đ`,
      output: {
        approved,
        reason,
        ref: finalRef,
        usedGemini,
      },
      confidence: usedGemini ? 0.95 : 0.85,
      applied: approved,
      fallback: !usedGemini,
    });
  } catch {
    // non-fatal audit logging
  }

  return {
    billId: bill.id,
    apartment_code: bill.apartment_code,
    billing_month: bill.billing_month,
    expectedAmount,
    approved,
    reason,
    ref: finalRef,
    usedGemini,
  };
}

export async function reconcileAllPendingBillsWithRealAi(): Promise<ReconcileOutcome[]> {
  const { data: pendingBills, error } = await supabaseAdmin
    .from('bills')
    .select(
      'id, apartment_code, billing_month, total_amount, status, payment_status, transaction_ref, last_payment_error'
    )
    .eq('payment_status', 'PENDING_VERIFICATION')
    .in('status', ['Unpaid', 'Overdue', 'Partial']);

  if (error || !pendingBills || pendingBills.length === 0) {
    return [];
  }

  const outcomes: ReconcileOutcome[] = [];
  for (const bill of pendingBills) {
    outcomes.push(await reconcileSingleBillWithRealAi(bill));
  }
  return outcomes;
}
