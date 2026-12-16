'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { Bill, BillDetail, User } from '@/lib/dataStore';
import { 
  CreditCard, 
  AlertTriangle, 
  Download, 
  CheckCircle2, 
  QrCode, 
  Shield, 
  Sparkles, 
  X, 
  Copy, 
  Check, 
  Smartphone, 
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Building,
  Lock,
  Calendar,
  Receipt,
  ArrowRight,
  ShieldAlert,
  Clock,
  Zap,
  Droplets,
  Car,
  Shirt,
  Dumbbell,
  Tag,
  Wifi,
  Globe,
  BarChart3,
  PieChart,
  TrendingUp,
  TrendingDown,
  Coins,
  Activity,
  CalendarDays,
  FileSpreadsheet,
  CheckCheck,
  Upload,
  ArrowUpRight,
  ArrowDownRight,
  HelpCircle,
  Percent,
  Layers,
  Info
} from 'lucide-react';
import { 
  getBills, 
  ExtendedBill,
  calculateBillFundAllocation,
  BillFundAllocation,
  generateVietQrUrl,
  SKYLINE_BANK_INFO,
  SKYLINE_MOMO_INFO
} from '@/lib/billingStore';
import { BILLING_REFRESH_INTERVAL_MS, BILLING_UPDATE_EVENT } from '@/lib/billingRealtime';
import { exportInvoicePdf } from '@/lib/pdfExport';
import { useLanguage } from '@/lib/languageContext';
import { toast } from '@/components/ui/Toast';
import QrImage from '@/components/ui/QrImage';
import { ResourceSkeleton, ResourceError, ResourceEmpty } from '@/components/ui/ResourceState';
import BillingAiAssistantDrawer from './BillingAiAssistantDrawer';
import InvoiceExplanationModal, { InvoiceExplanationData } from './InvoiceExplanationModal';
import CostForecastCard from './CostForecastCard';
import SmartPaymentReminderBanner from './SmartPaymentReminderBanner';

export const VNPAY_NCB_TEST_CARD = {
  bank: 'NCB',
  cardNumber: '9704198526191432198',
  cardHolder: 'NGUYEN VAN A',
  issueDate: '07/15',
  otp: '123456',
};

import FinanceBillingTabView from './FinanceBillingTabView';
import FinanceAnalyticsTabView from './FinanceAnalyticsTabView';
import type { FinanceCategoryStat, FinanceContext, FinanceQuarterSummary } from './financeBillingTypes';
interface FinanceBillingProps {
  currentUser?: User;
}

export default function FinanceBilling({ currentUser }: FinanceBillingProps) {
  const { t, isEn, language } = useLanguage();
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const residentName = currentUser?.full_name || (currentUser as any)?.fullname || 'Cư Dân';
  const residentPhone = currentUser?.phone || '';

  const [bills, setBills] = useState<ExtendedBill[]>([]);
  const [isLoadingBills, setIsLoadingBills] = useState<boolean>(true);
  const [billsLoadError, setBillsLoadError] = useState<string | null>(null);
  const [selectedBillId, setSelectedBillId] = useState<string>('');
  const [cycleMode, setCycleMode] = useState<'MONTH' | 'QUARTER'>('MONTH');
  const [selectedQuarterId, setSelectedQuarterId] = useState<string>('Q4_2026');
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [showVietQrModal, setShowVietQrModal] = useState(false);
  const [vietQrMode, setVietQrMode] = useState<'SANDBOX' | 'REAL'>('SANDBOX');
  const [sepaySession, setSepaySession] = useState<{
    sandboxUrl: string;
    exp: number;
    token: string;
    demoAmount: number;
    sepayConfigured: boolean;
  } | null>(null);
  const [isSimulatingSepay, setIsSimulatingSepay] = useState(false);
  const [showManualProof, setShowManualProof] = useState(false);
  const [vietQrRef, setVietQrRef] = useState('');
  const [vietQrAmount, setVietQrAmount] = useState('');
  const [vietQrProofName, setVietQrProofName] = useState('');
  const [vietQrProofData, setVietQrProofData] = useState('');
  const [isSubmittingVietQr, setIsSubmittingVietQr] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [showExplainModal, setShowExplainModal] = useState(false);
  const [explainData, setExplainData] = useState<InvoiceExplanationData | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  
  // VNPAY Sandbox Real API states
  const [isRedirectingVnpay, setIsRedirectingVnpay] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [redirectBanner, setRedirectBanner] = useState<{
    type: 'success' | 'pending' | 'failed' | 'invalid_checksum';
    message: string;
  } | null>(null);

  // Toast thông báo thanh toán thành công
  const [paymentSuccessToast, setPaymentSuccessToast] = useState<{
    show: boolean;
    transId: string;
    amount: number;
    gateway: string;
    paidAt: string;
    message?: string;
  } | null>(null);

  const [isExportingInvoicePdf, setIsExportingInvoicePdf] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const triggerPaymentSuccessToast = useCallback((transId: string, amount: number, gateway = 'VNPAY', message?: string) => {
    setPaymentSuccessToast({
      show: true,
      transId,
      amount,
      gateway,
      paidAt: new Date().toLocaleString('vi-VN'),
      message,
    });
    setTimeout(() => {
      setPaymentSuccessToast(null);
    }, 7000);
  }, []);

  const handleExportInvoicePdf = async (billToExport?: ExtendedBill) => {
    const target = billToExport || currentBill;
    if (!target) return;
    setIsExportingInvoicePdf(true);
    await exportInvoicePdf({
      bill: target,
      residentName,
      aptCode,
    });
    setIsExportingInvoicePdf(false);
  };

  const handleExplainBill = async (billId?: string) => {
    const targetId = billId || currentBill?.id;
    if (!targetId) return;
    setShowExplainModal(true);
    setIsExplaining(true);
    setExplainData(null);
    try {
      const res = await fetch('/api/billing/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ billId: targetId }),
      });
      const json = await res.json();
      if (json.success && json.explanation) {
        setExplainData(json.explanation);
      }
    } catch (err) {
      console.error('Explain bill error:', err);
    } finally {
      setIsExplaining(false);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2500);
    }
  };

  const fetchServerBills = useCallback(async (): Promise<ExtendedBill[]> => {
    setIsLoadingBills(true);
    setBillsLoadError(null);
    try {
      const res = await fetch('/api/billing', { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.bills)) {
          const serverBills = json.bills as ExtendedBill[];
          setBills(serverBills);
          setIsLoadingBills(false);
          return serverBills;
        }
      } else {
        setBillsLoadError(`Không thể tải hóa đơn tài chính (HTTP ${res.status})`);
      }
    } catch {
      setBillsLoadError('Không thể kết nối máy chủ hóa đơn.');
    }
    const localList = getBills(aptCode, residentName);
    setBills(localList);
    setIsLoadingBills(false);
    return localList;
  }, [aptCode, residentName]);

  const refreshBills = useCallback(() => {
    void fetchServerBills();
  }, [fetchServerBills]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    void fetchServerBills();
    const handleUpdate = () => refreshBills();
    const handleStorageUpdate = (event: StorageEvent) => {
      if (event.key === 'skyline_billing_updated_at') handleUpdate();
    };
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(BILLING_UPDATE_EVENT) : null;
    window.addEventListener(BILLING_UPDATE_EVENT, handleUpdate);
    window.addEventListener('storage', handleStorageUpdate);
    channel?.addEventListener('message', handleUpdate);
    const refreshTimer = window.setInterval(handleUpdate, BILLING_REFRESH_INTERVAL_MS);

    // Kiểm tra kết quả phản hồi khi được VNPAY redirect về
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const vnpStatus = urlParams.get('vnp_status');
      if (vnpStatus) {
        const billIdParam = urlParams.get('billId');
        const code = urlParams.get('code') || '';

        if (vnpStatus === 'success') {
          if (billIdParam) {
            setSelectedBillId(billIdParam);
          }
          setRedirectBanner({
            type: 'pending',
            message: 'Đang xác nhận thanh toán…',
          });

          const startedAt = Date.now();
          const checkPaidStatus = async () => {
            if (cancelled) return true;
            const list = await fetchServerBills();
            if (cancelled) return true;
            const targetBill = billIdParam
              ? list.find((b) => b.id === billIdParam)
              : list.find((b) => b.status === 'Paid');

            if (targetBill && targetBill.status === 'Paid') {
              const transRef = targetBill.transaction_ref || targetBill.id;
              const gateway = targetBill.payment_method || 'VNPAY';
              const paidAmount = Number(targetBill.total_amount) || 0;
              setRedirectBanner({
                type: 'success',
                message: `Thanh toán thành công hóa đơn #${targetBill.id} (${gateway}) • Số tiền: ${paidAmount.toLocaleString('vi-VN')} VNĐ.`,
              });
              triggerPaymentSuccessToast(
                transRef,
                paidAmount,
                gateway,
                `Hóa đơn căn ${aptCode} kỳ ${targetBill.billing_month || ''} đã được xác nhận thanh toán.`
              );
              return true;
            }

            if (Date.now() - startedAt >= 60000) {
              setRedirectBanner({
                type: 'failed',
                message: 'Chưa nhận được xác nhận từ VNPay, vui lòng kiểm tra lại sau',
              });
              return true;
            }
            return false;
          };

          void checkPaidStatus().then((done) => {
            if (!done && !cancelled) {
              pollTimer = setInterval(() => {
                void checkPaidStatus().then((finished) => {
                  if (finished && pollTimer) {
                    clearInterval(pollTimer);
                    pollTimer = null;
                  }
                });
              }, 3000);
            }
          });
        } else if (vnpStatus === 'failed') {
          if (billIdParam) setSelectedBillId(billIdParam);
          const getVnpayErrMsg = (c: string) => {
            switch (c) {
              case '24': return 'Khách hàng đã hủy giao dịch trên cổng VNPAY.';
              case '09': return 'Thẻ/Tài khoản của quý khách chưa đăng ký dịch vụ InternetBanking.';
              case '10': return 'Quý khách đã xác thực thông tin thẻ/tài khoản không đúng quá 3 lần.';
              case '11': return 'Đã hết thời gian chờ thanh toán (Timeout).';
              case '12': return 'Thẻ/Tài khoản của quý khách đang bị khóa.';
              case '51': return 'Số dư tài khoản không đủ để thực hiện thanh toán.';
              case '65': return 'Tài khoản đã vượt quá hạn mức giao dịch trong ngày.';
              case '75': return 'Ngân hàng thanh toán đang trong quá trình bảo trì.';
              case '79': return 'Nhập sai mật khẩu xác thực quá số lần quy định.';
              default: return `Giao dịch thanh toán VNPAY không hoàn tất (Mã lỗi: ${c || 'Không xác định'}).`;
            }
          };
          setRedirectBanner({
            type: 'failed',
            message: getVnpayErrMsg(code),
          });
        } else if (vnpStatus === 'invalid_checksum') {
          setRedirectBanner({
            type: 'failed',
            message: 'Chữ ký số bảo mật VNPAY (Checksum) không hợp lệ. Giao dịch đã bị từ chối để đảm bảo an toàn.',
          });
        } else if (vnpStatus === 'error') {
          setRedirectBanner({
            type: 'failed',
            message: 'Đã xảy ra lỗi trong quá trình tiếp nhận dữ liệu phản hồi từ VNPAY.',
          });
        }

        // Dọn dẹp query param VNPAY nhưng giữ nguyên tab resident-finance
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('vnp_status');
        newUrl.searchParams.delete('transId');
        newUrl.searchParams.delete('amount');
        newUrl.searchParams.delete('bank');
        newUrl.searchParams.delete('billId');
        newUrl.searchParams.delete('code');
        if (!newUrl.searchParams.get('tab')) {
          newUrl.searchParams.set('tab', 'resident-finance');
        }
        window.history.replaceState({}, document.title, newUrl.toString());
      }
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      window.clearInterval(refreshTimer);
      window.removeEventListener(BILLING_UPDATE_EVENT, handleUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
      channel?.removeEventListener('message', handleUpdate);
      channel?.close();
    };
  }, [aptCode, fetchServerBills, refreshBills, triggerPaymentSuccessToast]);

  // Hóa đơn hiện tại đang xem (ưu tiên hóa đơn chưa hoàn tất thanh toán: Overdue -> Unpaid -> Partial)
  const currentBill = bills.find(b => b.id === selectedBillId) 
    || bills.find(b => b.status === 'Overdue' || b.status === 'Unpaid' || b.status === 'Partial') 
    || bills[0];

  const billAmountFormatted = currentBill ? currentBill.total_amount.toLocaleString('vi-VN') : '0';

  // Khởi tạo phiên SePay (Sandbox + Real) & tự động polling trạng thái gạch nợ mỗi 2.5s
  useEffect(() => {
    if (!showVietQrModal || !currentBill || currentBill.status === 'Paid') return;
    let active = true;

    fetch(`/api/billing/sepay-session?billId=${encodeURIComponent(currentBill.id)}`, {
      credentials: 'include',
    })
      .then((res) => res.json())
      .then((json) => {
        if (active && json?.success && json.sandboxUrl) {
          setSepaySession({
            sandboxUrl: json.sandboxUrl,
            exp: Number(json.exp || 0),
            token: String(json.token || ''),
            demoAmount: Number(json.demoAmount || 0),
            sepayConfigured: Boolean(json.sepayConfigured),
          });
        }
      })
      .catch(() => {});

    const pollTimer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/billing/sepay-status?billId=${encodeURIComponent(currentBill.id)}`,
          { credentials: 'include' }
        );
        const json = await res.json().catch(() => ({}));
        if (active && res.ok && json?.status === 'Paid') {
          clearInterval(pollTimer);
          setShowVietQrModal(false);
          const msg = `Thanh toán SePay/VietQR thành công (${json.transaction_ref || 'PAID'})`;
          setRedirectBanner({ type: 'success', message: msg });
          triggerPaymentSuccessToast(
            json.transaction_ref || 'SEPAY-PAID',
            currentBill.total_amount,
            'SEPAY',
            msg
          );
          await fetchServerBills();
        }
      } catch {
        // ignore transient polling error
      }
    }, 2500);

    return () => {
      active = false;
      clearInterval(pollTimer);
    };
  }, [showVietQrModal, currentBill, fetchServerBills, triggerPaymentSuccessToast]);

  const handleSimulateSepayTransfer = async () => {
    if (!currentBill || isSimulatingSepay) return;
    setIsSimulatingSepay(true);
    try {
      const res = await fetch('/api/billing/sepay-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          billId: currentBill.id,
          exp: sepaySession?.exp,
          token: sepaySession?.token,
          gateway: 'BIDV',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setShowVietQrModal(false);
        const msg = json.message || 'Đã nhận tín hiệu SePay & gạch nợ tự động!';
        setRedirectBanner({ type: 'success', message: msg });
        triggerPaymentSuccessToast(
          json.transactionRef || 'SEPAY-SIM',
          currentBill.total_amount,
          'SEPAY',
          msg
        );
        await fetchServerBills();
      } else {
        toast.error(json.message || 'Không thể mô phỏng giao dịch SePay.');
      }
    } catch {
      toast.error('Lỗi kết nối khi mô phỏng SePay.');
    } finally {
      setIsSimulatingSepay(false);
    }
  };

  // Gửi chứng từ chuyển khoản VietQR 24/7 để hệ thống AI đối soát (không cho bấm suông)
  const handleConfirmVietQrPaid = async () => {
    if (!currentBill) return;
    const cleanRef = vietQrRef.trim().toUpperCase();
    if (cleanRef.length < 6 && !vietQrProofData) {
      toast.error(t('Vui lòng nhập mã giao dịch ngân hàng (tối thiểu 6 ký tự) hoặc đính kèm ảnh biên lai.', 'Please enter bank transaction ref (min 6 chars) or attach receipt.'));
      return;
    }
    const parsedAmount = Number(vietQrAmount || currentBill.total_amount);
    setIsSubmittingVietQr(true);
    try {
      const res = await fetch('/api/billing/transfer-claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId: currentBill.id,
          transferRef: cleanRef,
          transferredAmount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : currentBill.total_amount,
          proofImage: vietQrProofData || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setShowVietQrModal(false);
        setVietQrRef('');
        setVietQrAmount('');
        setVietQrProofName('');
        setVietQrProofData('');
        const msg = json.message || 'Đã gửi chứng từ, chờ AI đối soát';
        if (json.autoApproved) {
          setRedirectBanner({ type: 'success', message: msg });
          toast.success(msg);
        } else {
          setRedirectBanner({ type: 'pending', message: msg });
          toast.info(msg);
        }
        await fetchServerBills();
      } else {
        toast.error(json.message || 'Không thể gửi yêu cầu đối soát.');
      }
    } catch {
      toast.error('Lỗi kết nối khi gửi yêu cầu đối soát.');
    } finally {
      setIsSubmittingVietQr(false);
    }
  };

  // Mở Cổng thanh toán VNPAY Sandbox chính thức theo cấu hình Merchant (hỗ trợ truyền billId cụ thể)
  const handleOpenVnpaySandbox = async (bankCode?: string, overrideBillId?: string) => {
    const targetId = overrideBillId || currentBill?.id;
    if (!targetId) return;
    try {
      setIsRedirectingVnpay(true);
      const res = await fetch('/api/billing/vnpay-create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billId: targetId,
          bankCode: bankCode || undefined,
        }),
      });
      const data = await res.json();
      if (data.success && data.paymentUrl) {
        window.location.href = data.paymentUrl;
      } else {
        toast.error(data.message || 'Không thể tạo liên kết thanh toán VNPAY');
        setIsRedirectingVnpay(false);
      }
    } catch (err: any) {
      toast.error('Lỗi kết nối cổng thanh toán VNPAY: ' + (err?.message || ''));
      setIsRedirectingVnpay(false);
    }
  };

  // Tab view: Hóa đơn & Thanh toán vs Thống kê chi tiêu
  const [activeTab, setActiveTab] = useState<'BILLING' | 'ANALYTICS'>('BILLING');
  const [analyticsCategory, setAnalyticsCategory] = useState<string>('ALL');

  // Hàm lấy biểu tượng dịch vụ chuẩn
  const getItemIcon = (type: string) => {
    switch (type) {
      case 'Electricity': return <Zap className="w-3.5 h-3.5 text-amber-400" />;
      case 'Water': return <Droplets className="w-3.5 h-3.5 text-cyan-400" />;
      case 'Management_Fee': return <Building className="w-3.5 h-3.5 text-emerald-400" />;
      case 'Parking': return <Car className="w-3.5 h-3.5 text-blue-400" />;
      case 'Internet': return <Wifi className="w-3.5 h-3.5 text-teal-400" />;
      case 'Facility': return <Sparkles className="w-3.5 h-3.5 text-rose-400" />;
      case 'Laundry': return <Shirt className="w-3.5 h-3.5 text-indigo-400" />;
      case 'Housekeeping': return <Sparkles className="w-3.5 h-3.5 text-purple-400" />;
      case 'Personal_Trainer': return <Dumbbell className="w-3.5 h-3.5 text-orange-400" />;
      case 'Car_Care': return <Car className="w-3.5 h-3.5 text-teal-400" />;
      default: return <Tag className="w-3.5 h-3.5 text-[#C5A880]" />;
    }
  };

  // Hàm lấy tên dịch vụ chuẩn
  const getItemName = (item: BillDetail) => {
    if (item.service_name) return t(item.service_name);
    switch (item.service_type) {
      case 'Electricity': return t('Tiền Điện Sinh Hoạt');
      case 'Water': return t('Tiền Nước Sinh Hoạt');
      case 'Management_Fee': return t('Phí Quản Lý Vận Hành');
      case 'Parking': return t('Phí Gửi Xe Căn Hộ');
      case 'Internet': return t('Cáp Quang Internet VNPT Fiber 300Mbps');
      case 'Facility': return t('Phí Sử Dụng Tiện Ích Đặt Trước');
      case 'Laundry': return t('Giặt Ủi & Giặt Hấp Cao Cấp');
      case 'Housekeeping': return t('Giúp Việc & Dọn Dẹp Căn Hộ');
      case 'Personal_Trainer': return t('Thuê Huấn Luyện Viên PT Bơi/Gym');
      case 'Car_Care': return t('Chăm Sóc & Rửa Xe Hầm B2');
      default: return t('Phí Dịch Vụ Cư Dân');
    }
  };

  // Sắp xếp các kỳ hóa đơn theo thứ tự thời gian
  const sortedBills = [...bills].sort((a, b) => {
    return new Date(a.created_at || a.due_date || '').getTime() - new Date(b.created_at || b.due_date || '').getTime();
  });

  // Hóa đơn sắp xếp mới nhất lên trước
  const newestBillsFirst = [...bills].sort((a, b) => {
    return new Date(b.created_at || b.due_date || '').getTime() - new Date(a.created_at || a.due_date || '').getTime();
  });

  // Dựng lịch sử & tổng hợp theo quý trực tiếp từ danh sách hóa đơn thật của căn hộ
  const quarters: FinanceQuarterSummary[] = (() => {
    const grouped = new Map<string, ExtendedBill[]>();
    for (const bill of newestBillsFirst) {
      const mMatch = bill.billing_month.match(/(\d{1,2})\/(\d{4})|(\d{4})-(\d{1,2})/);
      const monthNum = mMatch ? Number(mMatch[1] || mMatch[4]) : new Date(bill.created_at || bill.due_date || Date.now()).getMonth() + 1;
      const yearNum = mMatch ? Number(mMatch[2] || mMatch[3]) : new Date(bill.created_at || bill.due_date || Date.now()).getFullYear();
      const qNum = Math.min(4, Math.max(1, Math.ceil(monthNum / 3)));
      const qId = `Q${qNum}_${yearNum}`;
      const existing = grouped.get(qId) || [];
      existing.push(bill);
      grouped.set(qId, existing);
    }

    if (grouped.size === 0) {
      return [
        {
          id: 'EMPTY',
          name: 'Lịch sử thanh toán',
          periodText: 'Chưa có giao dịch',
          status: 'Settled',
          months: [],
          totalEstimate: 0,
          paidAmount: 0,
          remainingAmount: 0,
          discountPrepay: 0,
          prepayTotal: 0,
        },
      ];
    }

    return Array.from(grouped.entries()).map(([qId, qBills]) => {
      const [qLabel, yearLabel] = qId.split('_');
      const totalEstimate = qBills.reduce((s, b) => s + (b.total_amount || 0), 0);
      const paidAmount = qBills.filter((b) => b.status === 'Paid').reduce((s, b) => s + (b.total_amount || 0), 0);
      const remainingAmount = Math.max(0, totalEstimate - paidAmount);
      const unpaidMgmtTotal = qBills
        .filter((b) => b.status !== 'Paid')
        .flatMap((b) => b.details || [])
        .filter((d) => d.service_type === 'Management_Fee')
        .reduce((s, d) => s + (d.total_line_amount || 0), 0);
      const discountPrepay = Math.round(unpaidMgmtTotal * 0.05);
      const prepayTotal = Math.max(0, remainingAmount - discountPrepay);
      return {
        id: qId,
        name: `Quý ${qLabel.replace('Q', '')}/${yearLabel}`,
        periodText: `${qBills.length} kỳ hóa đơn`,
        status: remainingAmount > 0 ? 'Active' : 'Settled',
        months: qBills.map((b) => ({
          name: b.billing_month,
          bill: b,
          status: b.status === 'Draft' ? 'Estimated' : b.status,
          paymentStatus: b.payment_status || null,
          amount: b.total_amount,
          paidDate: b.status === 'Paid' && b.paid_at ? new Date(b.paid_at).toLocaleDateString('vi-VN') : undefined,
          method: b.status === 'Paid' ? (b.payment_method || null) : null,
          dueDate: b.status !== 'Paid' ? b.due_date : undefined,
          note: b.transaction_ref ? `Mã GD: ${b.transaction_ref}` : undefined,
        })),
        totalEstimate,
        paidAmount,
        remainingAmount,
        discountPrepay,
        prepayTotal,
      };
    });
  })();

  const currentQuarter = quarters.find(q => q.id === selectedQuarterId) || quarters[0];

  // Tổng hợp dữ liệu thống kê chi tiêu
  const totalSpendAll = bills.reduce((sum, b) => sum + (b.total_amount || 0), 0);
  const avgMonthlySpend = bills.length > 0 ? Math.round(totalSpendAll / bills.length) : 0;
  const paidCount = bills.filter(b => b.status === 'Paid').length;
  const onTimeRate = bills.length > 0 ? Math.round((paidCount / bills.length) * 100) : 100;

  // Thu thập toàn bộ chi tiết dòng hóa đơn
  const allDetails = bills.flatMap(b => b.details || []);

  const electricityDetails = allDetails.filter(d => d.service_type === 'Electricity');
  const waterDetails = allDetails.filter(d => d.service_type === 'Water');
  const mgmtDetails = allDetails.filter(d => d.service_type === 'Management_Fee');
  const parkingDetails = allDetails.filter(d => d.service_type === 'Parking');
  const internetDetails = allDetails.filter(d => d.service_type === 'Internet');
  const serviceDetails = allDetails.filter(d => !['Electricity', 'Water', 'Management_Fee', 'Parking', 'Internet', 'Facility'].includes(d.service_type));
  const facilityDetails = allDetails.filter(d => d.service_type === 'Facility');

  const sumCategory = (items: BillDetail[]) => items.reduce((s, it) => s + (it.total_line_amount || 0), 0);
  const totalElec = sumCategory(electricityDetails);
  const totalWater = sumCategory(waterDetails);
  const totalMgmt = sumCategory(mgmtDetails);
  const totalParking = sumCategory(parkingDetails);
  const totalInternet = sumCategory(internetDetails);
  const totalLivingServices = sumCategory(serviceDetails);
  const totalFacility = sumCategory(facilityDetails);

  const totalKwh = electricityDetails.reduce((s, it) => s + (it.usage || 0), 0);
  const totalM3 = waterDetails.reduce((s, it) => s + (it.usage || 0), 0);

  // Danh mục thống kê chi tiết theo tỷ trọng
  const categoryStats: FinanceCategoryStat[] = [
    {
      id: 'Electricity',
      name: 'Điện Sinh Hoạt',
      subtext: `Tổng ${totalKwh.toLocaleString('vi-VN')} kWh (TB ${bills.length ? Math.round(totalKwh / bills.length) : 0} kWh/tháng)`,
      amount: totalElec,
      percent: totalSpendAll > 0 ? (totalElec / totalSpendAll) * 100 : 0,
      icon: Zap,
      color: '#F59E0B',
      textColor: 'text-amber-400',
      bgColor: 'bg-amber-400',
      bgMuted: 'bg-amber-950/40 border-amber-500/50',
      unitName: 'kWh',
      rate: '3.200 đ/kWh',
      trend: '+15.2%',
      trendDirection: 'up' as const,
      note: 'Định mức bậc thang giá điện sinh hoạt EVN'
    },
    {
      id: 'Water',
      name: 'Nước Sinh Hoạt',
      subtext: `Tổng ${totalM3.toLocaleString('vi-VN')} m³ (TB ${bills.length ? (Math.round((totalM3 / bills.length) * 10) / 10) : 0} m³/tháng)`,
      amount: totalWater,
      percent: totalSpendAll > 0 ? (totalWater / totalSpendAll) * 100 : 0,
      icon: Droplets,
      color: '#06B6D4',
      textColor: 'text-cyan-400',
      bgColor: 'bg-cyan-400',
      bgMuted: 'bg-cyan-950/40 border-cyan-500/50',
      unitName: 'm³',
      rate: '18.000 đ/m³',
      trend: '+55.5%',
      trendDirection: 'up' as const,
      note: 'AI cảnh báo rò rỉ đêm kỳ T08/2026'
    },
    {
      id: 'Management_Fee',
      name: 'Phí Quản Lý Vận Hành',
      subtext: mgmtDetails[0]?.usage
        ? `Diện tích tính phí ${mgmtDetails[0].usage} m² x ${(mgmtDetails[0].unit_price || 10000).toLocaleString('vi-VN')} đ/m²`
        : 'Theo diện tích thông thủy căn hộ',
      amount: totalMgmt,
      percent: totalSpendAll > 0 ? (totalMgmt / totalSpendAll) * 100 : 0,
      icon: Building,
      color: '#10B981',
      textColor: 'text-emerald-400',
      bgColor: 'bg-emerald-400',
      bgMuted: 'bg-emerald-950/40 border-emerald-500/50',
      unitName: 'm²',
      rate: '10.000 đ/m²',
      trend: '0.0%',
      trendDirection: 'stable' as const,
      note: 'Bao gồm an ninh 24/7, vệ sinh sảnh, hồ bơi & thang máy'
    },
    {
      id: 'Parking',
      name: 'Phí Gửi Xe Căn Hộ',
      subtext: `Xe máy / ô tô đăng ký tầng hầm B1/B2`,
      amount: totalParking,
      percent: totalSpendAll > 0 ? (totalParking / totalSpendAll) * 100 : 0,
      icon: Car,
      color: '#3B82F6',
      textColor: 'text-blue-400',
      bgColor: 'bg-blue-400',
      bgMuted: 'bg-blue-950/40 border-blue-500/50',
      unitName: 'xe/tháng',
      rate: '141.000 - 198.000 đ/xe',
      trend: 'Ổn định',
      trendDirection: 'stable' as const,
      note: 'Thẻ từ tích hợp nhận diện biển số thông minh LPR'
    },
    {
      id: 'Internet',
      name: 'Cáp Quang Internet VNPT',
      subtext: `Gói Fiber 300Mbps chuyên biệt Smart Home`,
      amount: totalInternet,
      percent: totalSpendAll > 0 ? (totalInternet / totalSpendAll) * 100 : 0,
      icon: Wifi,
      color: '#14B8A6',
      textColor: 'text-teal-400',
      bgColor: 'bg-teal-400',
      bgMuted: 'bg-teal-950/40 border-teal-500/50',
      unitName: 'tháng',
      rate: '220.000 đ/tháng',
      trend: 'Cố định',
      trendDirection: 'stable' as const,
      note: 'Băng thông ưu tiên cho hạ tầng nhà thông minh Skyline'
    },
    {
      id: 'Living_Services',
      name: 'Dịch Vụ Cư Dân & Đời Sống',
      subtext: `Giặt ủi, Giúp việc theo giờ, PT Gym/Bơi, Rửa xe`,
      amount: totalLivingServices,
      percent: totalSpendAll > 0 ? (totalLivingServices / totalSpendAll) * 100 : 0,
      icon: Sparkles,
      color: '#A855F7',
      textColor: 'text-purple-400',
      bgColor: 'bg-purple-400',
      bgMuted: 'bg-purple-950/40 border-purple-500/50',
      unitName: 'dịch vụ',
      rate: 'Biểu giá cư dân Skyline',
      trend: serviceDetails.length > 0 ? `${serviceDetails.length} đơn` : 'Chưa đặt',
      trendDirection: 'stable' as const,
      note: 'Đặt trực tiếp trên Portal và cộng gộp vào kỳ hóa đơn'
    },
    {
      id: 'Facility',
      name: 'Tiện Ích & Phòng Sự Kiện',
      subtext: `Khu nướng BBQ ngoài trời, Phòng tiệc VIP`,
      amount: totalFacility,
      percent: totalSpendAll > 0 ? (totalFacility / totalSpendAll) * 100 : 0,
      icon: Tag,
      color: '#F43F5E',
      textColor: 'text-rose-400',
      bgColor: 'bg-rose-400',
      bgMuted: 'bg-rose-950/40 border-rose-500/50',
      unitName: 'lượt',
      rate: 'Phí vận hành & vệ sinh',
      trend: facilityDetails.length > 0 ? `${facilityDetails.length} lượt` : '0 lượt',
      trendDirection: 'stable' as const,
      note: 'Miễn phí hồ bơi, gym cư dân; tính phí khi đặt riêng sự kiện'
    },
  ];

  // Hạng mục chi phí lớn nhất
  const highestCategory = [...categoryStats].sort((a, b) => b.amount - a.amount)[0];

  // Giá trị hóa đơn cao nhất để chuẩn hóa độ cao thanh biểu đồ (tối thiểu 1 để tránh chia cho 0)
  const maxBillAmount = Math.max(...bills.map(b => b.total_amount), 3000000);

  // Xuất file CSV báo cáo tài chính
  const handleExportExpenseCsv = () => {
    const headers = [
      'Mã Hóa Đơn',
      'Kỳ Thanh Toán',
      'Hạng Mục Dịch Vụ',
      'Phân Loại',
      'Chỉ Số / Số Lượng',
      'Đơn Vị Tính',
      'Đơn Giá (VNĐ)',
      'Thành Tiền (VNĐ)',
      'Trạng Thái',
      'Ngày Lập'
    ];

    const rows: string[][] = [];

    sortedBills.forEach(bill => {
      bill.details.forEach(item => {
        const catName = getItemName(item);
        const isUtility = ['Electricity', 'Water', 'Management_Fee', 'Parking', 'Internet'].includes(item.service_type);
        const typeLabel = isUtility ? 'Cố định / Định kỳ' : 'Dịch vụ đời sống phát sinh';
        
        rows.push([
          bill.id,
          bill.billing_month,
          catName,
          typeLabel,
          String(item.usage || 1),
          item.unit || '',
          String(item.unit_price || item.total_line_amount),
          String(item.total_line_amount),
          bill.status === 'Paid' ? 'Đã Thanh Toán' : 'Chờ Thanh Toán',
          bill.created_at ? new Date(bill.created_at).toLocaleDateString('vi-VN') : ''
        ]);
      });
    });

    const csvContent = "\uFEFF" + [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `BaoCao_ThongKe_ChiTieu_Can_${aptCode}_Skyline.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const billingResource = {
    data: bills,
    loading: isLoadingBills,
    error: billsLoadError,
    retry: refreshBills,
  };

  const financeCtx: FinanceContext = { t, isEn, currentUser, aptCode, SKYLINE_BANK_INFO, generateVietQrUrl, bills, setBills, selectedBillId, setSelectedBillId, cycleMode, setCycleMode, selectedQuarterId, setSelectedQuarterId, currentTime, showVietQrModal, setShowVietQrModal, showAiAssistant, setShowAiAssistant, showExplainModal, setShowExplainModal, explainData, setExplainData, isExplaining, setIsExplaining, isRedirectingVnpay, setIsRedirectingVnpay, copiedField, setCopiedField, redirectBanner, setRedirectBanner, paymentSuccessToast, setPaymentSuccessToast, isExportingInvoicePdf, setIsExportingInvoicePdf, activeTab, setActiveTab, analyticsCategory, setAnalyticsCategory, residentName, residentPhone, triggerPaymentSuccessToast, handleExportInvoicePdf, handleExplainBill, copyToClipboard, refreshBills, currentBill, billAmountFormatted, handleConfirmVietQrPaid, handleOpenVnpaySandbox, getItemIcon, getItemName, sortedBills, newestBillsFirst, quarters: quarters as FinanceQuarterSummary[], currentQuarter, totalSpendAll, avgMonthlySpend, paidCount, onTimeRate, allDetails, electricityDetails, waterDetails, mgmtDetails, parkingDetails, internetDetails, serviceDetails, facilityDetails, sumCategory, totalElec, totalWater, totalMgmt, totalParking, totalInternet, totalLivingServices, totalFacility, totalKwh, totalM3, categoryStats, highestCategory, maxBillAmount, handleExportExpenseCsv, billingResource };
  if (missingApartment) return <MissingApartmentNotice />;
  if (isLoadingBills && bills.length === 0) {
    return <ResourceSkeleton label="Đang tải dữ liệu hóa đơn..." />;
  }
  if (billsLoadError && bills.length === 0) {
    return <ResourceError message={billsLoadError} onRetry={refreshBills} />;
  }
  if (bills.length === 0) {
    return <ResourceEmpty message="Căn hộ hiện chưa có hóa đơn phí dịch vụ nào được phát hành." />;
  }
  return (
    <div className="space-y-6 w-full animate-fadeIn relative">
      {/* Toast Báo Kết Quả Thanh Toán Thành Công */}
      {paymentSuccessToast && (
        <div className="fixed top-6 right-6 z-[9999] max-w-md w-full bg-[#121820] border-2 border-[#10B981] p-4 shadow-2xl animate-fadeIn text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 bg-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0 border border-emerald-500/50">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xs uppercase tracking-wider text-emerald-400 font-sans">
                    {t('THANH TOÁN THÀNH CÔNG', 'PAYMENT SUCCESSFUL')}
                  </span>
                  <span className="px-1.5 py-0.5 bg-[#005BAA]/40 border border-[#005BAA] text-[10px] font-mono text-[#4CC9F0] inline-flex items-center whitespace-nowrap">
                    {paymentSuccessToast.gateway}
                  </span>
                </div>
                <div className="text-xs text-gray-200">
                  {paymentSuccessToast.message || `${t('Hóa đơn căn')} ${aptCode} ${t('đã được gạch nợ thành công.')}`}
                </div>
                <div className="text-[11px] font-mono text-gray-300 pt-1 space-y-0.5">
                  <div>{t('Mã GD:', 'Trans ID:')} <strong className="text-[#C5A880]">#{paymentSuccessToast.transId}</strong></div>
                  <div>{t('Số tiền:', 'Amount:')} <strong className="text-white">{paymentSuccessToast.amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {t('đ', 'VND')}</strong></div>
                  <div className="text-[10px] text-gray-400">{t('Thời gian:', 'Time:')} {paymentSuccessToast.paidAt}</div>
                </div>
              </div>
            </div>

            <button 
              onClick={() => setPaymentSuccessToast(null)}
              className="text-gray-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#222B35] flex items-center justify-between">
            <button
              onClick={() => handleExportInvoicePdf(currentBill)}
              disabled={isExportingInvoicePdf}
              className="px-3 py-1 bg-[#161B22] border border-[#C5A880] hover:bg-[#C5A880] hover:text-[#0D1117] text-[#C5A880] text-[11px] font-bold uppercase tracking-wider transition-all flex items-center gap-1.5"
            >
              {isExportingInvoicePdf ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              <span>{t('Tải Hóa Đơn PDF', 'Download Invoice PDF')}</span>
            </button>
            <span className="text-[10px] text-gray-400 italic">{t('Tự động đóng sau 7s', 'Auto closes in 7s')}</span>
          </div>
        </div>
      )}

      {/* Thông báo kết quả giao dịch sau khi quay lại từ cổng VNPAY */}
      {redirectBanner && (
        <div className={`p-4 border flex items-start justify-between gap-3 animate-fadeIn ${
          redirectBanner.type === 'success' 
            ? 'bg-emerald-950/90 border-emerald-500 text-emerald-300 shadow-xl' 
            : redirectBanner.type === 'pending'
              ? 'bg-amber-950/90 border-[#C5A880] text-[#C5A880] shadow-xl'
              : 'bg-red-950/90 border-red-500 text-red-300 shadow-xl'
        }`}>
          <div className="flex items-start gap-2.5 text-xs">
            {redirectBanner.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
            ) : redirectBanner.type === 'pending' ? (
              <Clock className="w-5 h-5 text-[#C5A880] flex-shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold uppercase tracking-wide">
                {redirectBanner.type === 'success'
                  ? t('Thanh Toán VNPAY Thành Công', 'VNPAY Payment Successful')
                  : redirectBanner.type === 'pending'
                    ? t('Đang Xác Nhận Thanh Toán', 'Verifying Payment')
                    : t('Thông Báo Giao Dịch VNPAY', 'VNPAY Transaction Notice')}
              </div>
              <p className="text-gray-200 leading-relaxed">{redirectBanner.message}</p>
            </div>
          </div>
          <button 
            onClick={() => setRedirectBanner(null)}
            className="text-gray-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" /> {t('Tài Chính • Căn', 'Finance • Unit')} {aptCode}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-1">
            {activeTab === 'BILLING' 
              ? t('Hóa Đơn & Thanh Toán', 'Invoices & Payments') 
              : t('Thống Kê Chi Tiêu & Dịch Vụ', 'Spending & Services Analytics')}
          </h2>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {activeTab === 'BILLING' ? (
            <>
              {currentBill && (
                <button
                  onClick={() => handleExportInvoicePdf(currentBill)}
                  disabled={isExportingInvoicePdf}
                  className="px-2.5 sm:px-3.5 py-2 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
                  title={isEn ? 'Export statement to standard A4 PDF' : 'Xuất Hóa Đơn Ra File PDF Chuẩn A4'}
                >
                  {isExportingInvoicePdf ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-[#C5A880] shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 text-[#C5A880] shrink-0" />
                  )}
                  <span className="hidden sm:inline">{isExportingInvoicePdf ? t('Đang Xuất PDF...') : t('Xuất Hóa Đơn PDF')}</span>
                  <span className="sm:hidden">{isExportingInvoicePdf ? t('Đang xuất...') : t('Xuất PDF')}</span>
                </button>
              )}

              {currentBill && currentBill.status === 'Paid' && (
                <button
                  onClick={() => window.print()}
                  className="px-3 sm:px-4 py-2 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
                >
                  <Receipt className="w-4 h-4 text-[#C5A880] shrink-0" />
                  <span className="hidden sm:inline">{t('In Hóa Đơn')}</span>
                  <span className="sm:hidden">{t('In')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleExplainBill()}
                className="px-3 sm:px-4 py-2 bg-[#1C2533] border border-[#C5A880]/80 hover:border-[#C5A880] text-[#C5A880] hover:text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 shadow"
                title={t('Xem AI giải thích và so sánh 3 kỳ', 'Explain Bill with AI')}
              >
                <Sparkles className="w-4 h-4 text-[#C5A880] shrink-0" />
                <span className="hidden sm:inline">{t('Giải Thích Hóa Đơn', 'Explain Bill')}</span>
                <span className="sm:hidden">{t('Giải Thích', 'Explain')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAiAssistant(true)}
                className="px-3 sm:px-4 py-2 bg-[#1A222C] border border-[#C5A880]/80 hover:border-[#C5A880] text-[#C5A880] hover:text-white text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 shadow"
                title={t('Mở Trợ Lý Hóa Đơn AI thông minh', 'Open AI Billing Assistant')}
              >
                <Sparkles className="w-4 h-4 text-[#C5A880] shrink-0" />
                <span className="hidden sm:inline">{t('Hỏi Trợ Lý AI', 'AI Assistant')}</span>
                <span className="sm:hidden">{t('AI', 'AI')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                onClick={handleExportExpenseCsv}
                className="px-2.5 sm:px-3.5 py-2 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
                title={isEn ? 'Download CSV spreadsheet with itemized cost details' : 'Tải bảng tính CSV chi tiết từng hạng mục chi phí'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="hidden sm:inline">{t('Xuất CSV')}</span>
                <span className="sm:hidden">CSV</span>
              </button>
              <button
                onClick={() => window.print()}
                className="px-2.5 sm:px-3.5 py-2 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                <span className="hidden sm:inline">{t('In Báo Cáo')}</span>
                <span className="sm:hidden">{t('In')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-tab Navigation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222B35] pb-3">
        <div className="flex items-center gap-1.5 bg-[#0D1117] p-1 border border-[#222B35]">
          <button
            onClick={() => setActiveTab('BILLING')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all ${
              activeTab === 'BILLING'
                ? 'bg-[#C5A880] text-[#0D1117] shadow-sm'
                : 'text-gray-400 hover:text-white hover:bg-[#161B22]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 shrink-0" />
            <span>{t('Hóa Đơn')}</span>
            {bills.some(b => b.status !== 'Paid' && b.status !== 'Draft') && (
              <span className={`px-1.5 py-0.2 text-[9px] font-mono font-bold rounded-none ${
                activeTab === 'BILLING' ? 'bg-[#0D1117] text-[#C5A880]' : 'bg-amber-500 text-[#0A0E14]'
              }`}>
                {bills.filter(b => b.status !== 'Paid' && b.status !== 'Draft').length} {t('chưa nộp')}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('ANALYTICS')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all ${
              activeTab === 'ANALYTICS'
                ? 'bg-[#C5A880] text-[#0D1117] shadow-sm'
                : 'text-gray-400 hover:text-white hover:bg-[#161B22]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{t('Thống Kê Chi Tiêu')}</span>
            <span className="sm:hidden">{t('Thống Kê')}</span>
          </button>
        </div>

        <div className="text-xs text-gray-400 flex items-center gap-2 font-mono">
          <span>{t('Căn:')} <strong className="text-white">{aptCode}</strong></span>
          <span>•</span>
          <span>{t('Chủ hộ:')} <strong className="text-[#C5A880]">{residentName}</strong></span>
        </div>
      </div>

      {/* SUB-VIEW SWITCHER: chỉ mount đúng tab đang mở, tránh trùng lặp component */}
      {activeTab === 'BILLING' ? (
        <FinanceBillingTabView ctx={financeCtx} />
      ) : (
        <FinanceAnalyticsTabView ctx={financeCtx} />
      )}
      {/* ========================================================================= */}
      {/* MODAL QUÉT MÃ VIETQR NAPAS 24/7 (CHUYỂN KHOẢN TẤT CẢ NGÂN HÀNG)          */}
      {/* ========================================================================= */}
      {showVietQrModal && currentBill && (
        <div className="fixed inset-0 bg-[#0A0E14]/85 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#121820] border border-[#C5A880] max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl animate-fadeIn text-white rounded-none">
            <div className="flex items-center justify-between border-b border-[#222B35] px-5 py-3.5 shrink-0">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#C5A880]" />
                <h3 className="font-serif text-base font-bold text-white">
                  {t('Quét Mã VietQR Napas 24/7', 'Scan VietQR Napas 24/7')}
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setShowVietQrModal(false)}
                className="text-gray-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
            {/* Chuyển chế độ SePay Sandbox (0đ) vs VietQR Thực */}
            <div className="grid grid-cols-2 border border-[#222B35] bg-[#0E131B] text-xs font-bold">
              <button
                type="button"
                onClick={() => setVietQrMode('SANDBOX')}
                className={`py-2 px-2 text-center transition-colors cursor-pointer ${
                  vietQrMode === 'SANDBOX'
                    ? 'bg-[#C5A880] text-[#0A0E14]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {t('SePay Sandbox (0đ)', 'SePay Sandbox (Free)')}
              </button>
              <button
                type="button"
                onClick={() => setVietQrMode('REAL')}
                className={`py-2 px-2 text-center transition-colors cursor-pointer ${
                  vietQrMode === 'REAL'
                    ? 'bg-[#C5A880] text-[#0A0E14]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {t('VietQR Thực (Napas 24/7)', 'Real VietQR (Napas)')}
              </button>
            </div>

            {(() => {
              const realQrAmount =
                sepaySession && sepaySession.demoAmount > 0
                  ? Math.min(sepaySession.demoAmount, currentBill.total_amount)
                  : currentBill.total_amount;
              const transferNote = `SKYLINE ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${currentBill.billing_month.replace(/[^A-Za-z0-9]/g, '')}`;

              return (
                <>
                  {/* Khối hiển thị mã QR */}
                  <div className="p-3 bg-white rounded-none flex flex-col items-center justify-center text-center shadow-inner">
                    {vietQrMode === 'SANDBOX' ? (
                      <QrImage
                        value={
                          sepaySession?.sandboxUrl ||
                          `VIETQR|${SKYLINE_BANK_INFO.bankShortName}|${SKYLINE_BANK_INFO.accountNumber}|${currentBill.total_amount}|${transferNote}`
                        }
                        size={176}
                        alt="SePay Sandbox QR"
                        className="w-40 h-40 sm:w-44 sm:h-44 object-contain"
                      />
                    ) : (
                      <QrImage
                        externalImageUrl={generateVietQrUrl({
                          amount: realQrAmount,
                          transferNote,
                        })}
                        value={`VIETQR|${SKYLINE_BANK_INFO.bankShortName}|${SKYLINE_BANK_INFO.accountNumber}|${realQrAmount}|${transferNote}`}
                        size={176}
                        alt="VietQR Napas 24/7"
                        className="w-40 h-40 sm:w-44 sm:h-44 object-contain"
                      />
                    )}
                    <div className="mt-1.5 text-[11px] text-gray-800 font-semibold">
                      {vietQrMode === 'SANDBOX'
                        ? t('Dùng camera ĐT quét để mở Ngân Hàng Giả Lập (0đ)', 'Scan with phone camera to open 0-VND Bank Simulator')
                        : sepaySession && sepaySession.demoAmount > 0
                          ? t(`Chế độ Demo SePay Thực: QR chỉ thu ${realQrAmount.toLocaleString('vi-VN')}đ`, `SePay Real Demo: QR set to ${realQrAmount.toLocaleString('en-US')} VND`)
                          : t('Sử dụng ứng dụng ngân hàng để quét mã thanh toán', 'Scan with any Vietnamese banking app')}
                    </div>
                  </div>

                  {/* Trạng thái lắng nghe Webhook tự động */}
                  <div className="px-3 py-2 bg-emerald-950/30 border border-emerald-500/35 flex items-center justify-between gap-2 text-[11px]">
                    <span className="flex items-center gap-2 text-emerald-300 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                      {t('Đang chờ tín hiệu Webhook SePay tự động gạch nợ...', 'Listening for SePay webhook auto-settlement...')}
                    </span>
                    <span className="font-mono text-[10px] text-emerald-400 shrink-0">LIVE</span>
                  </div>

                  {vietQrMode === 'SANDBOX' && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={isSimulatingSepay}
                        onClick={handleSimulateSepayTransfer}
                        className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>
                          {isSimulatingSepay
                            ? t('Đang gửi Webhook...', 'Sending Webhook...')
                            : t('Mô Phỏng Thanh Toán Thành Công', 'Simulate Instant Payment')}
                        </span>
                      </button>
                      {sepaySession?.sandboxUrl && (
                        <a
                          href={sepaySession.sandboxUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="py-2.5 px-3 border border-[#C5A880]/60 text-[#E2C9A5] hover:bg-[#C5A880] hover:text-[#0A0E14] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t('Mở Trang Ngân Hàng', 'Open Bank App')}</span>
                        </a>
                      )}
                    </div>
                  )}
                </>
              );
            })()}

            {/* Chi tiết tài khoản thụ hưởng có nút sao chép */}
            <div className="p-3 bg-[#161B22] border border-[#222B35] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('Ngân hàng')}:</span>
                <span className="font-bold text-white text-right">{SKYLINE_BANK_INFO.bankShortName} ({SKYLINE_BANK_INFO.branch})</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('Số tài khoản')}:</span>
                <div className="flex items-center gap-1.5 font-mono">
                  <span className="font-bold text-[#C5A880]">{SKYLINE_BANK_INFO.accountNumber}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(SKYLINE_BANK_INFO.accountNumber, 'acc')}
                    className="p-1 hover:text-[#C5A880] text-gray-400 cursor-pointer"
                    title={t('Sao chép số tài khoản')}
                  >
                    {copiedField === 'acc' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('Người thụ hưởng')}:</span>
                <span className="font-bold text-white text-right text-[11px]">{SKYLINE_BANK_INFO.accountHolder}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400">{t('Số tiền')}:</span>
                <div className="flex items-center gap-1.5 font-mono">
                  <span className="font-bold text-white">{currentBill.total_amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(currentBill.total_amount.toString(), 'amount')}
                    className="p-1 hover:text-[#C5A880] text-gray-400 cursor-pointer"
                    title={t('Sao chép số tiền')}
                  >
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[#222B35] pt-2">
                <span className="text-gray-400">{t('Nội dung CK')}:</span>
                <div className="flex items-center gap-1.5 font-mono">
                  <span className="font-bold text-amber-400">{`SKYLINE ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${currentBill.billing_month.replace(/[^A-Za-z0-9]/g, '')}`}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(`SKYLINE ${aptCode.replace(/[^A-Za-z0-9]/g, '')} ${currentBill.billing_month.replace(/[^A-Za-z0-9]/g, '')}`, 'note')}
                    className="p-1 hover:text-[#C5A880] text-gray-400 cursor-pointer"
                    title={t('Sao chép nội dung')}
                  >
                    {copiedField === 'note' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Tùy chọn dự phòng: Gửi chứng từ thủ công nếu Webhook chậm */}
            <div className="border border-[#222B35] bg-[#0E131B]">
              <button
                type="button"
                onClick={() => setShowManualProof((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-semibold text-gray-400 hover:text-[#C5A880] cursor-pointer"
              >
                <span>{t('Đã chuyển khoản thật nhưng chưa thấy gạch nợ? Gửi chứng từ thủ công', 'Already transferred manually? Submit receipt for AI check')}</span>
                <span>{showManualProof ? '▲' : '▼'}</span>
              </button>
              {showManualProof && (
                <div className="p-3 pt-1 border-t border-[#222B35] space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-1">
                        {t('Mã giao dịch (FT... / Ref) *', 'Transaction Ref *')}
                      </label>
                      <input
                        type="text"
                        value={vietQrRef}
                        onChange={(e) => setVietQrRef(e.target.value)}
                        placeholder="VD: FT2633800123"
                        className="w-full px-2.5 py-1.5 bg-[#121820] border border-[#2D3748] focus:border-[#C5A880] text-xs font-mono text-white outline-none rounded-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-1">
                        {t('Số tiền đã chuyển (đ)', 'Transferred Amount')}
                      </label>
                      <input
                        type="number"
                        value={vietQrAmount || currentBill.total_amount}
                        onChange={(e) => setVietQrAmount(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-[#121820] border border-[#2D3748] focus:border-[#C5A880] text-xs font-mono text-white outline-none rounded-none"
                      />
                    </div>
                  </div>
                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#121820] border border-dashed border-[#2D3748] hover:border-[#C5A880] cursor-pointer text-[11px] text-gray-300">
                    <span className="flex items-center gap-1.5 truncate">
                      <Upload className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
                      {vietQrProofName
                        ? `${t('Đã chọn:', 'Selected:')} ${vietQrProofName}`
                        : t('Hoặc đính kèm ảnh biên lai chuyển khoản', 'Or attach transfer receipt image')}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setVietQrProofName(file.name);
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            setVietQrProofData(reader.result);
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isSubmittingVietQr || (vietQrRef.trim().length < 6 && !vietQrProofName)}
                    onClick={handleConfirmVietQrPaid}
                    className="w-full py-2 bg-[#C5A880] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSubmittingVietQr ? t('Đang gửi...', 'Submitting...') : t('Gửi Chứng Từ Cho AI Đối Soát', 'Submit Proof to AI')}</span>
                  </button>
                </div>
              )}
            </div>
            </div>

            {/* Footer */}
            <div className="flex gap-2 px-5 py-3 border-t border-[#222B35] bg-[#0E131B] shrink-0">
              <button
                type="button"
                onClick={() => setShowVietQrModal(false)}
                className="w-full py-2 border border-[#2D3748] hover:border-gray-500 text-xs font-semibold text-gray-300 hover:text-white transition-colors cursor-pointer"
              >
                {t('Đóng Lại', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A1: Trợ Lý Hóa Đơn AI Streaming Drawer */}
      <BillingAiAssistantDrawer
        isOpen={showAiAssistant}
        onClose={() => setShowAiAssistant(false)}
        aptCode={aptCode}
        residentName={residentName}
      />

      {/* A2: Modal Giải Thích Hóa Đơn AI (So sánh 3 kỳ) */}
      <InvoiceExplanationModal
        isOpen={showExplainModal}
        onClose={() => setShowExplainModal(false)}
        data={explainData}
        isLoading={isExplaining}
      />
    </div>
  );
}
