'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { 
  CreditCard, 
  ShieldCheck, 
  ArrowLeft, 
  Clock, 
  CheckCircle2, 
  Lock, 
  RefreshCw, 
  QrCode, 
  Smartphone,
  Check,
  AlertCircle,
  Building,
  ArrowRight
} from 'lucide-react';
import { generateVietQrUrl, SKYLINE_BANK_INFO } from '@/lib/billingStore';
import QrImage from '@/components/ui/QrImage';
import { useLanguage } from '@/lib/languageContext';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { toast } from '@/components/ui/Toast';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

const POPULAR_BANKS = [
  { code: 'NCB', nameKey: 'Ngân hàng NCB (Test)', fallback: 'NCB Bank (Test)', color: 'bg-blue-900/30 border-blue-500 text-blue-400' },
  { code: 'VCB', nameKey: 'Vietcombank', fallback: 'Vietcombank', color: 'bg-emerald-950/40 border-emerald-500/50 text-emerald-400' },
  { code: 'BIDV', nameKey: 'BIDV', fallback: 'BIDV', color: 'bg-teal-950/40 border-teal-500/50 text-teal-400' },
  { code: 'TCB', nameKey: 'Techcombank', fallback: 'Techcombank', color: 'bg-red-950/40 border-red-500/50 text-red-400' },
  { code: 'MB', nameKey: 'MB Bank', fallback: 'MB Bank', color: 'bg-indigo-950/40 border-indigo-500/50 text-indigo-400' },
  { code: 'VPB', nameKey: 'VPBank', fallback: 'VPBank', color: 'bg-green-950/40 border-green-500/50 text-green-400' },
  { code: 'ACB', nameKey: 'ACB', fallback: 'ACB', color: 'bg-blue-950/40 border-blue-400/50 text-blue-300' },
  { code: 'TPB', nameKey: 'TPBank', fallback: 'TPBank', color: 'bg-purple-950/40 border-purple-500/50 text-purple-400' },
];

function VnpayGatewayInner() {
  const { t, isEn, language } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();

  const [activeChannel] = useState<'ATM' | 'QR' | 'INTL'>('ATM');
  const [paymentStep, setPaymentStep] = useState<'BANK' | 'CARD' | 'OTP' | 'SUCCESS'>('BANK');
  const [selectedBank, setSelectedBank] = useState<string>('NCB');
  const [cardNumber, setCardNumber] = useState<string>('');
  const [cardHolder, setCardHolder] = useState<string>('');
  const [issueDate, setIssueDate] = useState<string>('');
  const [otpInput, setOtpInput] = useState<string>('');
  const [isOtpStep, setIsOtpStep] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(900); // 15 phut
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const simulatedGatewayEnabled =
    process.env.NEXT_PUBLIC_PAYMENT_GATEWAY_MODE === 'simulated';

  if (process.env.NODE_ENV === 'production' && !simulatedGatewayEnabled) {
    return (
      <div className="min-h-screen bg-[#0A0E14] text-gray-200 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0E131B] border border-[#C5A880]/30 p-6 rounded-none space-y-4 text-center">
          <AlertCircle className="w-8 h-8 text-[#F59E0B] mx-auto" />
          <h1 className="text-lg font-semibold text-white">
            {t('Cổng mô phỏng đã tắt trên Production', 'Simulated Gateway Disabled in Production')}
          </h1>
          <p className="text-sm text-gray-400">
            {t(
              'Trang cổng thanh toán mô phỏng chỉ hoạt động ở môi trường phát triển (non-production).',
              'This simulated payment gateway is only available in non-production environments.'
            )}
          </p>
          <button
            onClick={() => router.push('/portal?tab=resident-finance')}
            className="px-4 py-2 bg-[#C5A880] text-[#0A0E14] font-semibold text-sm rounded-none hover:bg-[#E2C9A5]"
          >
            {t('Quay lại cổng cư dân', 'Back to Resident Portal')}
          </button>
        </div>
      </div>
    );
  }

  const billId = searchParams.get('billId') || '';
  const amountStr = searchParams.get('amount') || '0';
  const amount = parseFloat(amountStr) || 0;
  const aptCode = (searchParams.get('apt') || '').trim();
  const month = searchParams.get('month') || '';
  const txnRef = searchParams.get('txnRef') || '';
  const returnUrl = searchParams.get('returnUrl') || '';

  if (!aptCode || !billId) {
    return (
      <div className="min-h-screen bg-[#0A0E14] text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#0E131B] border border-rose-500/40 p-6 text-center space-y-4 rounded-none">
          <h2 className="font-serif text-lg font-bold text-rose-400">
            {t('Thiếu thông tin hóa đơn hoặc mã căn hộ', 'Missing Bill or Apartment Code')}
          </h2>
          <p className="text-xs text-gray-400">
            {t('Vui lòng chọn hóa đơn từ Cổng Tài Chính Cư Dân để tiến hành thanh toán.', 'Please select a bill from the Resident Finance Portal to proceed.')}
          </p>
          <button
            type="button"
            onClick={() => router.push('/portal?tab=resident-finance')}
            className="px-4 py-2 bg-[#C5A880] text-[#0A0E14] font-semibold text-xs rounded-none hover:bg-[#E2C9A5]"
          >
            {t('Quay lại cổng cư dân', 'Back to Resident Portal')}
          </button>
        </div>
      </div>
    );
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleProceedToOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 20 || !cardHolder.trim() || !/^\d{2}\/\d{2}$/.test(issueDate)) {
      toast.error(t('Vui lòng nhập đúng ngân hàng, số tài khoản/thẻ, tên chủ thẻ và ngày phát hành.', 'Enter a valid bank, account/card number, cardholder name, and issue date.'));
      return;
    }
    setPaymentStep('OTP');
    setIsOtpStep(true);
    setOtpInput('');
  };

  const handleQrContinue = () => setPaymentStep('BANK');

  const handleConfirmPayment = async () => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/billing/vnpay-sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId,
          amount,
          bankCode: selectedBank,
          txnRef: txnRef || undefined,
          returnUrl: returnUrl || undefined,
          otp: otpInput,
        }),
      });
      const data = await res.json();
      if (data.success && data.redirectUrl) {
        setPaymentStep('SUCCESS');
        window.setTimeout(() => router.push(`/portal?tab=resident-finance&vnp_status=success&billId=${encodeURIComponent(billId)}`), 1800);
      } else {
        toast.error(data.message || t('Lỗi xử lý xác nhận thanh toán VNPAY', 'Error processing VNPAY payment confirmation'));
        setIsSubmitting(false);
      }
    } catch (err: any) {
      toast.error(t('Lỗi kết nối cổng thanh toán:', 'Payment gateway connection error:') + ' ' + (err?.message || ''));
      setIsSubmitting(false);
    }
  };

  const handleCancelPayment = () => {
    setShowCancelConfirm(true);
  };

  return (
    <div className="min-h-screen bg-[#0A0E14] text-gray-200 flex flex-col font-sans selection:bg-[#005BAA] selection:text-white">
      {/* VNPAY Official Header Bar */}
      <header className="bg-[#0D1117] border-b border-[#222B35] sticky top-0 z-40 px-4 py-3 shadow-md">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* VNPAY Official Logo Icon */}
            <div className="flex items-center gap-1.5 font-black text-xl tracking-tighter">
              <span className="text-[#005BAA]">VN</span>
              <span className="text-[#ED1C24]">PAY</span>
              <span className="text-[10px] text-[#F59E0B] font-mono font-semibold ml-1.5 px-1.5 py-0.5 bg-[#161B22] border border-[#F59E0B]/40 rounded-none">
                SIMULATED SANDBOX GATEWAY
              </span>
            </div>
            <div className="hidden sm:block h-4 w-[1px] bg-gray-700" />
            <span className="hidden sm:inline text-xs text-gray-400 font-medium">
              {t('Cổng Thanh Toán Quốc Gia Chuẩn PCI-DSS', 'National Payment Gateway • PCI-DSS Certified')}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <LanguageSwitcher variant="inline" />
            <div className="flex items-center gap-1.5 text-xs text-gray-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span className="hidden md:inline text-emerald-400 font-mono">{t('Bảo mật SSL 256-bit', '256-bit SSL Security')}</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Order Summary */}
        <div className="lg:col-span-5 bg-[#121820] border border-[#222B35] p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
            <div className="flex items-center gap-2 text-white font-serif font-bold text-sm">
              <Building className="w-4 h-4 text-[#C5A880]" />
              <span>{t('Thông Tin Đơn Hàng', 'Order Details')}</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-mono text-amber-400 bg-amber-950/50 px-2 py-0.5 border border-amber-600/40">
              <Clock className="w-3 h-3" />
              <span>{formatTime(timeLeft)}</span>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <span className="text-gray-400">{t('Đơn vị thụ hưởng:', 'Beneficiary:')}</span>
              <div className="font-semibold text-white mt-0.5">
                {t('BAN QUẢN LÝ CHUNG CƯ SKYLINE SMART RESIDENCE', 'SKYLINE SMART RESIDENCE MANAGEMENT BOARD')}
              </div>

              <div className="border-t border-[#222B35] pt-4 text-center">
                <div className="mb-3 text-left text-xs font-semibold text-[#C5A880]">Mã QR thanh toán</div>
                <div className="mx-auto w-fit bg-white p-3">
                  <QrImage
                    externalImageUrl={generateVietQrUrl({
                      amount,
                      transferNote: `VNPAY ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${billId}`,
                    })}
                    value={`SKYLINE_VNPAY|${SKYLINE_BANK_INFO.bankShortName}|${SKYLINE_BANK_INFO.accountNumber}|${amount}|VNPAY ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${billId}`}
                    size={180}
                    alt="Mã QR thanh toán"
                    className="h-44 w-44 object-contain"
                  />
                </div>
                <p className="mt-2 text-[11px] text-gray-400">Quét mã bằng ứng dụng ngân hàng hoặc ví VNPAY</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#222B35]">
              <div>
                <span className="text-gray-400">{t('Mã hóa đơn:', 'Bill ID:')}</span>
                <div className="font-mono font-bold text-white mt-0.5">{billId}</div>
              </div>
              <div>
                <span className="text-gray-400">{t('Căn hộ:', 'Apartment:')}</span>
                <div className="font-mono font-bold text-[#C5A880] mt-0.5">{t('Căn', 'Unit')} {aptCode}</div>
              </div>
            </div>

            <div className="pt-2 border-t border-[#222B35]">
              <span className="text-gray-400">{t('Kỳ thanh toán phí:', 'Billing Cycle:')}</span>
              <div className="font-semibold text-gray-200 mt-0.5">{month}</div>
            </div>

            <div className="p-4 bg-[#0D1117] border border-[#005BAA]/40 rounded-none mt-2 space-y-1">
              <span className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold">
                {t('Tổng số tiền thanh toán:', 'Total Amount Due:')}
              </span>
              <div className="font-serif text-2xl font-bold text-white font-mono">
                {amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} <span className="text-sm font-sans text-[#005BAA]">{t('VNĐ', 'VND')}</span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleCancelPayment}
              className="w-full py-2.5 bg-[#161B22] border border-[#2D3748] hover:border-red-500 text-gray-400 hover:text-red-400 text-xs font-semibold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('Hủy Giao Dịch & Quay Lại', 'Cancel Transaction & Return')}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Payment Channels */}
        <div className="lg:col-span-7 bg-[#121820] border border-[#222B35] p-5 space-y-5 shadow-xl">
          <div className="grid grid-cols-3 gap-2 border-b border-[#222B35] pb-4 text-[11px] font-semibold">
            {(['BANK', 'CARD', 'OTP'] as const).map((step, index) => (
              <div key={step} className={`flex items-center gap-2 ${paymentStep === step ? 'text-[#C5A880]' : 'text-gray-500'}`}>
                <span className={`flex h-6 w-6 items-center justify-center border ${paymentStep === step ? 'border-[#C5A880] bg-[#C5A880] text-[#0A0E14]' : 'border-[#334155]'}`}>{index + 1}</span>
                <span>{step === 'BANK' ? 'Chọn ngân hàng' : step === 'CARD' ? 'Thông tin thẻ' : 'Mã OTP'}</span>
              </div>
            ))}
          </div>

          {/* TAB 1: THẺ ATM NỘI ĐỊA */}
          {activeChannel === 'ATM' && (
            <div className="space-y-4">
              {paymentStep === 'BANK' ? (
                <form onSubmit={handleProceedToOtp} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-300 mb-2">Chọn ngân hàng thanh toán</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {POPULAR_BANKS.map(bank => (
                        <button
                          key={bank.code}
                          type="button"
                          onClick={() => setSelectedBank(bank.code)}
                          className={`p-2.5 text-xs font-bold border text-left transition-all cursor-pointer ${
                            selectedBank === bank.code
                              ? 'border-[#005BAA] bg-[#005BAA]/20 text-white ring-1 ring-[#005BAA]'
                              : 'border-[#222B35] bg-[#161B22] text-gray-300 hover:border-gray-600'
                          }`}
                        >
                          <img src={`https://api.vietqr.io/img/${bank.code}.png`} alt="" className="h-7 w-12 object-contain bg-white p-1 mb-1" />
                          <div className="font-mono text-sm">{bank.code}</div>
                          <div className="text-[10px] text-gray-400 truncate">{t(bank.nameKey, bank.fallback)}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2">
                    <p className="text-xs text-gray-400">Sau khi chọn ngân hàng, bạn sẽ nhập thông tin thẻ ở bước tiếp theo.</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPaymentStep('CARD')}
                    className="w-full py-3 bg-[#005BAA] hover:bg-[#004785] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Tiếp tục nhập thông tin thẻ</span><ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : paymentStep === 'CARD' ? (
                <form onSubmit={handleProceedToOtp} className="space-y-4">
                  <div className="space-y-3 pt-2 border-t border-[#222B35]">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">
                        {t('Số thẻ ngân hàng:', 'Bank Card Number:')}
                      </label>
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="9704 xxxx xxxx xxxx"
                        required
                        className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">
                          {t('Tên in trên thẻ (không dấu):', 'Cardholder Name (Unaccented):')}
                        </label>
                        <input
                          type="text"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value.toUpperCase())}
                          placeholder="NGUYEN VAN A"
                          required
                          className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-400 mb-1">
                          {t('Ngày phát hành (MM/YY):', 'Issue Date (MM/YY):')}
                        </label>
                        <input
                          type="text"
                          value={issueDate}
                          onChange={(e) => setIssueDate(e.target.value)}
                          placeholder="07/15"
                          required
                          className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                  <button type="button" onClick={() => setPaymentStep('BANK')} className="w-1/3 py-3 border border-gray-700 text-gray-300 text-xs font-semibold">Quay lại</button>
                  <button
                    type="submit"
                    className="w-2/3 py-3 bg-[#005BAA] hover:bg-[#004785] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center justify-center gap-2 cursor-pointer mt-4"
                  >
                    <Lock className="w-4 h-4" /><span>Tiếp tục nhập OTP</span>
                  </button>
                  </div>
                </form>
              ) : paymentStep === 'OTP' ? (
                /* OTP STEP */
                <div className="space-y-4 p-4 bg-[#161B22] border border-[#005BAA]/50 animate-fadeIn">
                  <div className="text-center space-y-1">
                    <div className="w-10 h-10 bg-[#005BAA]/20 border border-[#005BAA]/40 flex items-center justify-center mx-auto text-[#005BAA]"><Lock className="w-5 h-5" /></div>
                    <h4 className="font-serif font-bold text-white text-sm">Nhập mã OTP xác nhận</h4>
                    <p className="text-[11px] text-gray-400">Mã OTP mô phỏng được gửi đến số điện thoại đã đăng ký với ngân hàng {selectedBank}.</p>
                  </div>
                  <input type="text" value={otpInput} onChange={(e) => setOtpInput(e.target.value)} placeholder="Nhập 6 chữ số" maxLength={6} className="w-full bg-[#0D1117] border-2 border-[#005BAA] p-2.5 text-center text-lg text-white font-mono tracking-widest focus:outline-none" />
                  <div className="flex gap-2 justify-center pt-2">
                    <button type="button" onClick={() => setPaymentStep('CARD')} className="px-4 py-2 border border-gray-700 text-xs text-gray-400 hover:text-white cursor-pointer font-semibold">Quay lại</button>
                    <button type="button" onClick={handleConfirmPayment} disabled={isSubmitting} className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center gap-1.5 cursor-pointer disabled:opacity-75">
                      {isSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}<span>{isSubmitting ? 'Đang xử lý...' : 'Xác nhận thanh toán'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-3">
                  <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                  <h3 className="text-lg font-semibold text-white">Thanh toán thành công</h3>
                  <p className="text-xs text-gray-400">Đang chuyển về hóa đơn đã thanh toán trong cổng cư dân...</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: VNPAY-QR */}
          {activeChannel === 'QR' && (
            <div className="space-y-4 text-center py-2">
              <div className="p-4 bg-white rounded-none max-w-xs mx-auto flex flex-col items-center justify-center shadow-inner">
                <QrImage
                  externalImageUrl={generateVietQrUrl({
                    amount,
                    transferNote: `VNPAY ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${billId}`,
                  })}
                  value={`SKYLINE_VNPAY|${SKYLINE_BANK_INFO.bankShortName}|${SKYLINE_BANK_INFO.accountNumber}|${amount}|VNPAY ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${billId}`}
                  size={224}
                  alt="VNPAY-QR"
                  className="w-56 h-56 object-contain"
                />
                <div className="mt-2 text-[11px] text-gray-700 font-medium">
                  {t('Quét mã qua ứng dụng Ngân hàng hoặc Ví VNPAY', 'Scan QR code via Banking Apps or VNPAY Wallet')}
                </div>
              </div>

              <div className="text-xs text-gray-400 max-w-md mx-auto leading-relaxed">
                {t('Mở ứng dụng Mobile Banking của bạn, chọn tính năng QR Pay / Quét Mã và hướng camera vào mã QR ở trên để hoàn tất thanh toán.', 'Open your Mobile Banking app, select QR Pay / Scan QR and point camera at the QR code above to complete payment.')}
              </div>

              <div className="max-w-md mx-auto p-3 border border-[#C5A880]/30 bg-[#0D1117] text-left text-xs space-y-1">
                <div className="text-[#C5A880] font-semibold">{t('Thông tin đơn hàng', 'Order information')}</div>
                <div>{t('Mã hóa đơn', 'Bill ID')}: <span className="font-mono text-white">{billId}</span></div>
                <div>{t('Số tiền', 'Amount')}: <span className="font-mono text-white">{amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} VND</span></div>
                <div>{t('Nội dung', 'Description')}: <span className="font-mono text-white">VNPAY {aptCode} {billId}</span></div>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleQrContinue();
                }}
                className="w-full max-w-md mx-auto py-3 bg-[#005BAA] hover:bg-[#004785] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{t('Đã quét mã, tiếp tục xác thực ngân hàng', 'QR scanned, continue bank verification')}</span>
              </button>
            </div>
          )}

          {/* TAB 3: THẺ QUỐC TẾ */}
          {activeChannel === 'INTL' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-xs text-gray-400 border-b border-[#222B35] pb-2">
                <span>{t('Chấp nhận các loại thẻ:', 'Accepted Cards:')}</span>
                <span className="font-bold text-white font-mono">VISA • MasterCard • JCB</span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">{t('Số thẻ quốc tế:', 'International Card Number:')}</label>
                  <input
                    type="text"
                    placeholder="Nhập 6–20 chữ số"
                    className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">{t('Hạn sử dụng (MM/YY):', 'Expiration Date (MM/YY):')}</label>
                    <input
                      type="text"
                      placeholder="MM/YY"
                      className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">{t('Mã bảo mật (CVV/CVC):', 'Security Code (CVV/CVC):')}</label>
                    <input
                      type="password"
                      placeholder="CVV/CVC"
                      maxLength={4}
                      className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#005BAA] p-2.5 text-sm text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={isSubmitting}
                className="w-full py-3 bg-[#005BAA] hover:bg-[#004785] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center justify-center gap-2 cursor-pointer mt-4 disabled:opacity-75"
              >
                {isSubmitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>{isSubmitting ? t('Đang Xử Lý...', 'Processing...') : `${t('Thanh Toán Quốc Tế', 'International Payment')} (${amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} ${t('đ', 'VND')})`}</span>
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-[#0D1117] border-t border-[#222B35] py-4 text-center text-xs text-gray-500">
        <p>{t('Cổng thanh toán điện tử VNPAY • Hợp tác cùng Skyline Smart Residence • Hotline 1900 55 55 77', 'VNPAY Payment Gateway • In partnership with Skyline Smart Residence • Hotline 1900 55 55 77')}</p>
      </footer>

      <ConfirmDialog
        isOpen={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => router.push('/portal?tab=resident-finance&vnp_status=failed&code=24')}
        title={t('Xác nhận hủy giao dịch', 'Confirm Cancel Transaction')}
        message={t('Quý khách có chắc chắn muốn hủy phiên giao dịch này không?', 'Are you sure you want to cancel this payment transaction?')}
        confirmText={t('Hủy giao dịch', 'Cancel Payment')}
        cancelText={t('Tiếp tục thanh toán', 'Continue Payment')}
        isDanger
      />
    </div>
  );
}

function VnpayLoadingFallback() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-[#0A0E14] text-white flex items-center justify-center">
      <div className="flex items-center gap-2 text-xs font-mono">
        <RefreshCw className="w-4 h-4 animate-spin text-[#005BAA]" />
        <span>{t('Đang kết nối cổng thanh toán VNPAY...', 'Connecting to VNPAY Payment Gateway...')}</span>
      </div>
    </div>
  );
}

export default function VnpayGatewayPage() {
  return (
    <Suspense fallback={<VnpayLoadingFallback />}>
      <VnpayGatewayInner />
    </Suspense>
  );
}
