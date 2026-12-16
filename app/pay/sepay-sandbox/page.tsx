'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Building,
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';

interface SandboxBill {
  id: string;
  apartment_code: string;
  owner_name: string;
  billing_month: string;
  total_amount: number;
  status: string;
  transaction_ref: string | null;
}

const DEMO_BANKS = ['BIDV', 'Vietcombank', 'Techcombank', 'MBBank', 'ACB'];

function SePaySandboxContent() {
  const searchParams = useSearchParams();
  const billId = searchParams.get('billId') || '';
  const exp = searchParams.get('exp') || '';
  const token = searchParams.get('token') || '';

  const [bill, setBill] = useState<SandboxBill | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBank, setSelectedBank] = useState('BIDV');
  const [submitting, setSubmitting] = useState(false);
  const [settledRef, setSettledRef] = useState<string | null>(null);

  useEffect(() => {
    if (!billId || !exp || !token) {
      setError('Thiếu thông tin xác thực phiên thanh toán SePay Sandbox.');
      setLoading(false);
      return;
    }

    fetch(
      `/api/billing/sepay-simulate?billId=${encodeURIComponent(billId)}&exp=${encodeURIComponent(exp)}&token=${encodeURIComponent(token)}`
    )
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success || !json.bill) {
          throw new Error(json.message || 'Không thể tải thông tin hóa đơn.');
        }
        setBill(json.bill);
        if (json.bill.status === 'Paid') {
          setSettledRef(json.bill.transaction_ref || 'PAID');
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.');
      })
      .finally(() => setLoading(false));
  }, [billId, exp, token]);

  const handleConfirmTransfer = async () => {
    if (!bill || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/billing/sepay-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId: bill.id,
          exp: Number(exp),
          token,
          gateway: selectedBank,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Không thể hoàn tất chuyển khoản giả lập.');
      }
      setSettledRef(json.transactionRef || 'SEPAY-SIM');
      setBill((prev) => (prev ? { ...prev, status: 'Paid' } : prev));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Lỗi xác nhận giao dịch.');
    } finally {
      setSubmitting(false);
    }
  };

  const transferNote = bill
    ? `SKYLINE ${bill.apartment_code.replace(/[^A-Za-z0-9]/g, '')} ${bill.billing_month.replace(/[^A-Za-z0-9]/g, '')}`
    : '';

  return (
    <div className="min-h-dvh bg-[#0A0E14] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#121820] border border-[#C5A880]/50 rounded-none overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="px-5 py-4 bg-[#0E131B] border-b border-[#222B35] flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#C5A880]">
              NAPAS 24/7 · SEPAY SANDBOX
            </div>
            <h1 className="text-base font-bold text-white mt-0.5">
              Ngân Hàng Giả Lập (0đ)
            </h1>
          </div>
          <span className="px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono uppercase rounded-none">
            DEMO SAFE
          </span>
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-gray-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#C5A880]" />
              <span>Đang tải thông tin giao dịch...</span>
            </div>
          ) : error ? (
            <div className="p-4 bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5 rounded-none">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : bill && settledRef ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
              <div className="text-base font-bold text-white">
                Chuyển Khoản Giả Lập Thành Công!
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                Hệ thống đã bắn Webhook SePay về máy chủ. Màn hình hóa đơn trên máy tính của bạn sẽ tự động gạch nợ sang{' '}
                <strong className="text-emerald-400">Đã Thanh Toán ✓</strong> trong giây lát.
              </p>
              <div className="p-3 bg-[#0E131B] border border-[#222B35] text-xs font-mono space-y-1 text-left">
                <div className="flex justify-between">
                  <span className="text-gray-400">Mã GD:</span>
                  <span className="text-[#C5A880] font-bold">{settledRef}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Căn hộ:</span>
                  <span className="text-white">{bill.apartment_code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Số tiền:</span>
                  <span className="text-emerald-400 font-bold">
                    {bill.total_amount.toLocaleString('vi-VN')} đ
                  </span>
                </div>
              </div>
            </div>
          ) : bill ? (
            <>
              <div className="p-3.5 bg-[#0E131B] border border-[#222B35] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-gray-400 flex items-center gap-1.5">
                    <Building className="w-3.5 h-3.5 text-[#C5A880]" />
                    Thụ hưởng
                  </span>
                  <span className="font-bold text-white text-right">
                    BQL CHUNG CU SKYLINE
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Ngân hàng nhận</span>
                  <span className="font-mono text-[#C5A880] font-bold">
                    BIDV · 124000088899
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Căn hộ / Kỳ</span>
                  <span className="text-white font-semibold">
                    {bill.apartment_code} ({bill.billing_month})
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[#222B35] pt-2">
                  <span className="text-gray-400">Số tiền</span>
                  <span className="text-lg font-mono font-bold text-[#E2C9A5]">
                    {bill.total_amount.toLocaleString('vi-VN')} đ
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Nội dung CK</span>
                  <span className="font-mono text-amber-300 font-bold">
                    {transferNote}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                  Chọn ngân hàng nguồn (Giả lập)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {DEMO_BANKS.map((bank) => (
                    <button
                      key={bank}
                      type="button"
                      onClick={() => setSelectedBank(bank)}
                      className={`py-2 px-2 text-[11px] font-bold border transition-colors rounded-none cursor-pointer ${
                        selectedBank === bank
                          ? 'bg-[#C5A880] text-[#0A0E14] border-[#C5A880]'
                          : 'bg-[#0E131B] text-gray-300 border-[#222B35] hover:border-[#C5A880]/60'
                      }`}
                    >
                      {bank}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmTransfer}
                className="w-full py-3 bg-[#C5A880] hover:bg-[#E2C9A5] disabled:opacity-50 text-[#0A0E14] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors rounded-none cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang gửi Webhook SePay...</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    <span>Xác Nhận Chuyển Khoản (0đ)</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 text-[11px] text-gray-400 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Không trừ tiền thật. Giao dịch được ký HMAC-SHA256 và đối soát tự động trên Supabase.
                </span>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default function SePaySandboxPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#0A0E14] text-gray-400 flex items-center justify-center text-xs">
          Đang khởi tạo cổng SePay Sandbox...
        </div>
      }
    >
      <SePaySandboxContent />
    </Suspense>
  );
}
