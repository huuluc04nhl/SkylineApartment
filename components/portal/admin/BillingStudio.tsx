'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Bill, BillDetail } from '@/lib/dataStore';
import {
  Receipt,
  AlertTriangle,
  CheckCircle2,
  Send,
  Download,
  Sparkles,
  Filter,
  Check,
  X,
  CreditCard,
  Building,
  Printer,
  Search,
  PieChart,
  Droplets,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
  Camera
} from 'lucide-react';
import MeterOcrModal from './MeterOcrModal';
import BillingAiReportModal from './BillingAiReportModal';
import DebtReminderModal from './DebtReminderModal';
import TowerCollectionSummaryCard from './TowerCollectionSummaryCard';
import {
  getBills,
  confirmPaidByAdmin,
  calculateBillFundAllocation,
  calculateCondoBudgetPlan,
  SKYLINE_CASHFLOW_ACCOUNTS,
  SKYLINE_BANK_INFO,
  ExtendedBill
} from '@/lib/billingStore';
import { useLanguage } from '@/lib/languageContext';
import { detectBillingAnomalies, BillingAnomaly } from '@/lib/billingAnomalyEngine';
import { sortAdminBills } from '@/lib/adminBillingView';
import { notifyBillingRefresh } from '@/lib/billingRealtime';

export default function BillingStudio() {
  const { t, isEn, language } = useLanguage();
  const [recentBills, setRecentBills] = useState<ExtendedBill[]>([]);
  const [archiveBills, setArchiveBills] = useState<ExtendedBill[]>([]);
  const [archiveCount, setArchiveCount] = useState<number>(0);
  const [archiveLoaded, setArchiveLoaded] = useState<boolean>(false);
  const [isLoadingArchive, setIsLoadingArchive] = useState<boolean>(false);
  const [ledgerScope, setLedgerScope] = useState<'RECENT' | 'ARCHIVE'>('RECENT');
  const bills = ledgerScope === 'ARCHIVE' ? archiveBills : recentBills;
  const [filterType, setFilterType] = useState<'ALL' | 'UNPAID' | 'PENDING_VERIFICATION' | 'PAID' | 'ANOMALY'>('ALL');
  const [searchApt, setSearchApt] = useState('');
  const [isPublishedAll, setIsPublishedAll] = useState(false);
  const [reminderSent, setReminderSent] = useState(false);
  const [selectedDetailBill, setSelectedDetailBill] = useState<ExtendedBill | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [showAnomalyDetails, setShowAnomalyDetails] = useState(false);
  const [showMeterOcrModal, setShowMeterOcrModal] = useState(false);
  const [showAiReportModal, setShowAiReportModal] = useState(false);
  const [showDebtReminderModal, setShowDebtReminderModal] = useState(false);
  const [selectedReminderBillId, setSelectedReminderBillId] = useState<string | null>(null);
  const [pendingReviewModal, setPendingReviewModal] = useState<{
    action: 'CONFIRM_PAID' | 'REJECT_CLAIM';
    billId: string;
    aptCode: string;
  } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [billingLoadError, setBillingLoadError] = useState<string | null>(null);
  const [budgetCycle, setBudgetCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');

  const refreshBills = async () => {
    try {
      const res = await fetch('/api/billing?scope=recent&months=3', { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.bills)) {
          setRecentBills(sortAdminBills(json.bills));
          setArchiveCount(Number(json.archiveCount || 0));
          setBillingLoadError(null);
          return;
        }
        setBillingLoadError('Dữ liệu hóa đơn từ máy chủ không hợp lệ.');
      } else {
        setBillingLoadError(`Không thể tải dữ liệu hóa đơn (HTTP ${res.status}).`);
      }
    } catch {
      setBillingLoadError('Không thể kết nối máy chủ để tải dữ liệu hóa đơn.');
    }
    setRecentBills(sortAdminBills(getBills()));
  };

  const handleSwitchLedgerScope = async (scope: 'RECENT' | 'ARCHIVE') => {
    setLedgerScope(scope);
    setFilterType('ALL');
    if (scope === 'ARCHIVE' && !archiveLoaded) {
      setIsLoadingArchive(true);
      try {
        const res = await fetch('/api/billing?scope=archive&months=3', { credentials: 'include' });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.bills)) {
            const sorted = sortAdminBills(json.bills as ExtendedBill[]);
            setArchiveBills(sorted);
            setArchiveCount(sorted.length);
            setArchiveLoaded(true);
          }
        }
      } catch {
        setBillingLoadError('Không thể tải kho hóa đơn cũ.');
      } finally {
        setIsLoadingArchive(false);
      }
    }
  };

  useEffect(() => {
    void refreshBills();
    const handleUpdate = () => void refreshBills();
    window.addEventListener('skyline_billing_updated', handleUpdate);
    return () => window.removeEventListener('skyline_billing_updated', handleUpdate);
  }, []);

  const anomalies: BillingAnomaly[] = useMemo(() => {
    return detectBillingAnomalies(bills as any, bills as any);
  }, [bills]);

  const getAptCode = (b: ExtendedBill) => String(b.apt_code || (b as any).apartment_code || '').trim();
  const isUnpaidOpen = (b: ExtendedBill) => b.status === 'Unpaid' || b.status === 'Overdue' || b.status === 'Partial';

  const displayedBills = bills.filter(b => {
    const apt = getAptCode(b).toLowerCase();
    const owner = String(b.owner_name || '').toLowerCase();
    const search = searchApt.trim().toLowerCase();
    if (search && !apt.includes(search) && !owner.includes(search)) {
      return false;
    }
    if (filterType === 'UNPAID') return isUnpaidOpen(b);
    if (filterType === 'PENDING_VERIFICATION') return b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid';
    if (filterType === 'PAID') return b.status === 'Paid';
    if (filterType === 'ANOMALY') {
      return b.has_ai_anomaly || anomalies.some(a => a.billId === b.id);
    }
    return true;
  });

  const handlePublishAll = async () => {
    try {
      const res = await fetch('/api/billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'PUBLISH_ALL' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setActionSuccessMsg(json?.message || 'Không thể phát hành hóa đơn.');
        return;
      }
      await refreshBills();
      notifyBillingRefresh();
      setIsPublishedAll(true);
      setActionSuccessMsg(json?.message || 'Đã phát hành hóa đơn cho toàn bộ căn hộ.');
    } catch {
      setActionSuccessMsg('Không thể kết nối máy chủ để phát hành hóa đơn.');
    }
    setTimeout(() => {
      setIsPublishedAll(false);
      setActionSuccessMsg(null);
    }, 3500);
  };

  const handleSendReminders = () => {
    setSelectedReminderBillId(null);
    setShowDebtReminderModal(true);
  };

  const openReviewModal = (
    action: 'CONFIRM_PAID' | 'REJECT_CLAIM',
    billId: string,
    aptCode: string
  ) => {
    setPendingReviewModal({ action, billId, aptCode });
    setReviewNotes('');
    setReviewError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingReviewModal) return;
    const trimmed = reviewNotes.trim();
    if (!trimmed) {
      setReviewError(
        pendingReviewModal.action === 'CONFIRM_PAID'
          ? 'Vui lòng nhập mã giao dịch ngân hàng hoặc ghi chú xác nhận.'
          : 'Vui lòng nhập lý do từ chối yêu cầu chuyển khoản.'
      );
      return;
    }

    setIsSubmittingReview(true);
    setReviewError(null);
    try {
      const res = await fetch('/api/billing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: pendingReviewModal.action,
          billId: pendingReviewModal.billId,
          notes: trimmed,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        await refreshBills();
        setActionSuccessMsg(
          pendingReviewModal.action === 'CONFIRM_PAID'
            ? `Đã duyệt gạch nợ Căn ${pendingReviewModal.aptCode}.`
            : `Đã từ chối yêu cầu chuyển khoản Căn ${pendingReviewModal.aptCode}.`
        );
        setTimeout(() => setActionSuccessMsg(null), 3500);
        setPendingReviewModal(null);
        setReviewNotes('');
      } else {
        setReviewError(json.message || 'Không thể xử lý yêu cầu.');
      }
    } catch {
      setReviewError('Lỗi kết nối máy chủ.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const publishedBills = bills.filter(b => b.status !== 'Draft');
  const draftCount = bills.filter(b => b.status === 'Draft').length;
  const totalRevenue = publishedBills.filter(b => b.status === 'Paid').reduce((sum, b) => sum + b.total_amount, 0);
  const totalUnpaid = publishedBills.filter(isUnpaidOpen).reduce((sum, b) => sum + b.total_amount, 0);

  const paidBills = publishedBills.filter(b => b.status === 'Paid');
  const paidAllocations = paidBills.map(b => calculateBillFundAllocation(b));
  const totalOperationsCollected = paidAllocations.reduce((sum, a) => sum + a.operationsAmount, 0);
  const totalUtilitiesCollected = paidAllocations.reduce((sum, a) => sum + a.stateUtilitiesAmount + a.taxesAndTelecomAmount, 0);
  const totalMaintenanceCollected = paidAllocations.reduce((sum, a) => sum + a.maintenanceAmount, 0);
  const totalVnpayCollected = paidBills.filter(b => b.payment_method === 'VNPAY').reduce((s, b) => s + b.total_amount, 0);
  const totalTransferCashCollected = Math.max(0, totalRevenue - totalVnpayCollected);
  const latestPeriodLabel = bills[0]?.billing_month || 'Chưa có kỳ';

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5" /> {t('Tài Chính • Kế Toán', 'Finance • Accounting')}
          </div>
          {billingLoadError && (
            <div className="border border-amber-500/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200 mt-1" role="alert">
              {billingLoadError} Dữ liệu dự phòng đang được hiển thị; hãy thử tải lại trang.
            </div>
          )}
          <h2 className="font-serif text-2xl text-white font-bold mt-1 sm:whitespace-nowrap">
            {t('Sổ Cái Thu Phí Dịch Vụ', 'Service Fee Ledger')}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
          <button
            onClick={() => setShowAiReportModal(true)}
            className="h-9 px-4 bg-[#1C2533] border border-cyan-500/60 hover:border-cyan-400 text-cyan-300 text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none shadow cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>{t('Hỏi Báo Cáo AI', 'Ask AI Report')}</span>
          </button>

          <button
            onClick={() => setShowMeterOcrModal(true)}
            className="h-9 px-4 bg-[#1C2533] border border-[#C5A880]/60 hover:border-[#C5A880] text-[#C5A880] text-xs font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none shadow cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
            <span>{t('Nhập Số Bằng Ảnh (AI)', 'OCR Meter Reading')}</span>
          </button>

          <button
            onClick={handlePublishAll}
            className="h-9 px-4 bg-[#C5A880] text-[#0D1117] text-xs font-bold uppercase tracking-wider hover:bg-white transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none shadow cursor-pointer"
          >
            {isPublishedAll ? t('Đã Phát Hành Xong ✓', 'Issued Successfully ✓') : t('Phát Hành Hóa Đơn', 'Issue Invoices')}
          </button>

          <button
            onClick={handleSendReminders}
            className="h-9 px-4 bg-[#1C2533] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap rounded-none cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-[#C5A880] shrink-0" />
            <span>{reminderSent ? t('Đã Gửi Nhắc Phí ✓', 'Reminders Sent ✓') : t('Gửi Nhắc Phí', 'Send Reminders')}</span>
          </button>
        </div>
      </div>

      {actionSuccessMsg && (
        <div className="p-3.5 bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-xs flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-[#121820] border border-[#222B35] space-y-1">
          <div className="text-xs text-gray-400">{t('Tổng Hóa Đơn Phát Hành', 'Issued Invoices')}</div>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {publishedBills.length} <span className="text-xs text-gray-400 font-normal">{t('hóa đơn', 'bills')}</span>
          </div>
          <div className="text-[11px] text-gray-400">
            {t('Kỳ gần nhất:', 'Latest period:')} {latestPeriodLabel}
            {draftCount > 0 ? ` • ${draftCount} ${t('dự thảo chờ phát hành', 'drafts')}` : ''}
          </div>
        </div>

        <div className="p-4 bg-[#121820] border border-emerald-500/30 space-y-1">
          <div className="text-xs text-gray-400">{t('Đã Thu Thực Tế (Về TK Chuyên Thu)', 'Actual Collected Revenue')}</div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
            {totalRevenue.toLocaleString(isEn ? 'en-US' : 'vi-VN')} <span className="text-xs text-gray-400 font-normal">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] text-emerald-300 font-mono">
            VNPAY: {totalVnpayCollected.toLocaleString('vi-VN')}đ • CK/Quầy: {totalTransferCashCollected.toLocaleString('vi-VN')}đ
          </div>
        </div>

        <div className="p-4 bg-[#121820] border border-amber-500/30 space-y-1">
          <div className="text-xs text-gray-400">{t('Công Nợ Phải Thu', 'Accounts Receivable')}</div>
          <div className="text-2xl font-bold font-mono text-amber-400 mt-1">
            {totalUnpaid.toLocaleString(isEn ? 'en-US' : 'vi-VN')} <span className="text-xs text-gray-400 font-normal">{isEn ? 'VND' : 'đ'}</span>
          </div>
          <div className="text-[11px] text-amber-400 font-mono">
            {publishedBills.filter(isUnpaidOpen).length} {t('hóa đơn chưa nộp', 'unpaid bills')}
          </div>
        </div>
      </div>

      {/* Sổ Cái Dòng Tiền Về Đâu & Phân Bổ Khoản Thu - Chi Của Ban Quản Lý */}
      <div className="p-4 bg-[#121820] border border-[#C5A880]/50 space-y-3 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222B35] pb-2">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-[#C5A880]" />
            <h3 className="text-xs uppercase font-bold tracking-wider text-white">
              {t('Sổ Cái Dòng Tiền Đã Thu • Tiền Về Đâu & Khoản Chi Tương Ứng', 'Collected Cashflow Routing & Disbursement Ledger')}
            </h3>
          </div>
          <span className="text-[11px] text-emerald-400 font-mono">
            TK chuyên thu: {SKYLINE_BANK_INFO.bankShortName} {SKYLINE_BANK_INFO.accountNumber} ({SKYLINE_BANK_INFO.accountHolder})
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-[#161B22] border border-cyan-500/30 space-y-1">
            <div className="text-[10px] text-cyan-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5" /> {t('1. Khoản Thu Hộ - Chi Trả Đối Tác')}
            </div>
            <div className="text-lg font-bold font-mono text-white">
              {totalUtilitiesCollected.toLocaleString('vi-VN')} đ
            </div>
            <p className="text-[10px] text-gray-400 leading-relaxed">
              {t(
                'Trả đủ 100% cho Điện lực EVN HCMC, Cấp nước SAWACO và Viễn thông VNPT theo chỉ số đồng hồ.',
                '100% remitted directly to EVN Power, SAWACO Water, and VNPT Internet providers.'
              )}
            </p>
          </div>

          <div className="p-3 bg-[#161B22] border border-emerald-500/30 space-y-1">
            <div className="text-[10px] text-emerald-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <Building className="w-3.5 h-3.5" /> {t('2. Quỹ Vận Hành Tòa Nhà Hàng Ngày', '2. Daily Building Operations Fund')}
            </div>
            <div className="text-lg font-bold font-mono text-emerald-400">
              {totalOperationsCollected.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
            </div>
            <p className="text-[10px] text-gray-400 leading-relaxed">
              {t(
                `Giữ tại ${SKYLINE_BANK_INFO.bankShortName} #${SKYLINE_BANK_INFO.accountNumber}: chi bảo vệ & hầm xe (35%), vệ sinh & cây xanh (28%), điện công cộng (22%), lễ tân & BQL (15%).`,
                `Held in ${SKYLINE_BANK_INFO.bankShortName} #${SKYLINE_BANK_INFO.accountNumber}: security & parking (35%), cleaning & gardens (28%), common power (22%), front desk & ops (15%).`
              )}
            </p>
          </div>

          <div className="p-3 bg-[#161B22] border border-[#C5A880]/30 space-y-1">
            <div className="text-[10px] text-[#C5A880] uppercase font-bold tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> {t('3. Quỹ Duy Trì Tiện Ích & Bảo Trì', '3. Amenities & Maintenance Fund')}
            </div>
            <div className="text-lg font-bold font-mono text-[#C5A880]">
              {totalMaintenanceCollected.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
            </div>
            <p className="text-[10px] text-gray-400 leading-relaxed">
              {t(
                `Giữ 100% tiền tiện ích & dịch vụ cư dân dùng tại ${SKYLINE_CASHFLOW_ACCOUNTS.amenityServiceReserveAccount.bankShortName} #${SKYLINE_CASHFLOW_ACCOUNTS.amenityServiceReserveAccount.accountNumber} + 12% trích bảo trì (#${SKYLINE_CASHFLOW_ACCOUNTS.maintenanceReserveAccount.accountNumber}) để chủ động chăm sóc, bảo dưỡng chung cư.`,
                `Retains 100% of resident amenity & service fees in ${SKYLINE_CASHFLOW_ACCOUNTS.amenityServiceReserveAccount.bankShortName} #${SKYLINE_CASHFLOW_ACCOUNTS.amenityServiceReserveAccount.accountNumber} + 12% maintenance reserve (#${SKYLINE_CASHFLOW_ACCOUNTS.maintenanceReserveAccount.accountNumber}).`
              )}
            </p>
          </div>
        </div>

        {/* Bài toán cân đối Thu - Chi duy trì chung cư (Tháng / Năm) */}
        {(() => {
          const plan = calculateCondoBudgetPlan(bills, budgetCycle);
          return (
            <div className="mt-3 pt-3 border-t border-[#222B35] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-white flex flex-wrap items-center gap-2">
                    <span>{t('Kế Hoạch Thu – Chi Duy Trì Chung Cư', 'Monthly & Annual Condo Upkeep Budget')}</span>
                    <span className={`px-2 py-0.5 text-[10px] font-mono border rounded-none inline-flex items-center whitespace-nowrap ${plan.isHealthy
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      }`}>
                      {t('Mức đáp ứng:', 'Budget Coverage:')} {plan.coveragePercent}%
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {t('Tổng nguồn thu giữ lại để vận hành & chăm sóc tòa nhà:', 'Total funds retained for building care & amenities:')}{' '}
                    <strong className="text-[#E2C9A5] font-mono">
                      {plan.totalCondoFund.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                    </strong>
                    {' · '}
                    <span className={plan.reserveSurplus >= 0 ? 'text-emerald-400' : 'text-amber-300'}>
                      {plan.reserveSurplus >= 0
                        ? `${t('Dự phòng tích lũy thêm:', 'Extra reserve saved:')} +${plan.reserveSurplus.toLocaleString(isEn ? 'en-US' : 'vi-VN')} ${isEn ? 'VND' : 'đ'}`
                        : `${t('Cần thu thêm từ hóa đơn chưa đóng:', 'Remaining from unpaid bills:')} ${Math.abs(plan.reserveSurplus).toLocaleString(isEn ? 'en-US' : 'vi-VN')} ${isEn ? 'VND' : 'đ'}`}
                    </span>
                  </p>
                </div>

                <div className="inline-flex border border-[#2D3748] bg-[#0D1117] shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => setBudgetCycle('MONTHLY')}
                    className={`px-3 py-1 text-[11px] font-bold uppercase cursor-pointer transition-colors ${budgetCycle === 'MONTHLY'
                      ? 'bg-[#C5A880] text-[#0A0E14]'
                      : 'text-gray-400 hover:text-white'
                      }`}
                  >
                    {t('Theo Tháng', 'Monthly')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBudgetCycle('ANNUAL')}
                    className={`px-3 py-1 text-[11px] font-bold uppercase cursor-pointer transition-colors ${budgetCycle === 'ANNUAL'
                      ? 'bg-[#C5A880] text-[#0A0E14]'
                      : 'text-gray-400 hover:text-white'
                      }`}
                  >
                    {t('Dự Toán Năm (×12)', 'Annual (×12)')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-[#121820] border border-emerald-500/25 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400 uppercase">
                    <span>{t('Chi Vận Hành Hàng Ngày', 'Daily Operations Spending')}</span>
                    <span className="font-mono">{plan.opsFund.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</span>
                  </div>
                  <div className="space-y-1.5">
                    {plan.opsAllocations.map((item) => (
                      <div key={item.label} className="space-y-0.5">
                        <div className="flex justify-between text-[11px] text-gray-300">
                          <span className="truncate pr-2">{isEn ? item.labelEn : item.label} ({item.percent}%)</span>
                          <span className="font-mono text-white shrink-0">{item.amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} đ</span>
                        </div>
                        <div className="h-1 bg-[#0A0E14] w-full">
                          <div className="h-full bg-emerald-500/70" style={{ width: `${item.percent}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3 bg-[#121820] border border-[#C5A880]/30 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#C5A880] uppercase">
                    <span>{t('Chi Duy Trì Tiện Ích & Bảo Trì', 'Amenities & Maintenance Spending')}</span>
                    <span className="font-mono">{plan.upkeepFund.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</span>
                  </div>
                  <div className="space-y-1.5">
                    {plan.upkeepAllocations.map((item) => (
                      <div key={item.label} className="space-y-0.5">
                        <div className="flex justify-between text-[11px] text-gray-300">
                          <span className="truncate pr-2">{isEn ? item.labelEn : item.label} ({item.percent}%)</span>
                          <span className="font-mono text-[#E2C9A5] shrink-0">{item.amount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} đ</span>
                        </div>
                        <div className="h-1 bg-[#0A0E14] w-full">
                          <div className="h-full bg-[#C5A880]/80" style={{ width: `${item.percent}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* B1: Hệ Thống Phát Hiện Bất Thường Thống Kê & Quy Tắc Lập Hóa Đơn */}
      {anomalies.length > 0 && (
        <div className="p-4 bg-[#140E14] border border-red-500/50 space-y-3 shadow-xl animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-red-900/50 pb-2.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <div className="text-xs font-bold uppercase tracking-wider text-red-300">
                {t('Phát Hiện Bất Thường Khi Lập Hóa Đơn', 'Billing Anomalies Detected')} ({anomalies.length} {t('cảnh báo', 'alerts')})
              </div>
            </div>

            <div className="flex items-center gap-2 text-[10px] font-mono">
              <span className="px-2 py-0.5 bg-red-950 text-red-300 border border-red-500 font-bold inline-flex items-center whitespace-nowrap">
                {anomalies.filter(a => a.severity === 'HIGH').length} {t('Mức Cao', 'High')}
              </span>
              <span className="px-2 py-0.5 bg-amber-950 text-amber-300 border border-amber-500 font-bold inline-flex items-center whitespace-nowrap">
                {anomalies.filter(a => a.severity === 'MEDIUM').length} {t('Trung Bình', 'Medium')}
              </span>
              {anomalies.filter(a => a.severity === 'LOW').length > 0 && (
                <span className="px-2 py-0.5 bg-blue-950 text-blue-300 border border-blue-500 inline-flex items-center whitespace-nowrap">
                  {anomalies.filter(a => a.severity === 'LOW').length} {t('Thấp', 'Low')}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowAnomalyDetails(!showAnomalyDetails)}
                className="ml-2 text-xs text-gray-300 hover:text-white underline cursor-pointer"
              >
                {showAnomalyDetails ? t('Thu gọn', 'Hide') : t('Xem chi tiết', 'View details')}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-gray-300 leading-relaxed">
            {t(
              'Hệ thống kiểm tra tự động phát hiện các trường hợp chỉ số giảm, tăng vọt, sai đơn giá hoặc trùng hóa đơn. Vui lòng kiểm tra và xử lý trước khi bấm phát hành.',
              'Automated billing checks flagged consumption drops, surges, unit price mismatches, or duplicate bills. Review before publishing.'
            )}
          </p>

          {/* Detailed Anomaly Cards List */}
          {showAnomalyDetails && (
            <div className="space-y-2 pt-2 border-t border-red-900/40 text-xs max-h-64 overflow-y-auto pr-1">
              {anomalies.map((anom) => (
                <div
                  key={anom.id}
                  className={`p-3 border rounded-none flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${anom.severity === 'HIGH'
                    ? 'bg-red-950/40 border-red-500/80'
                    : anom.severity === 'MEDIUM'
                      ? 'bg-amber-950/30 border-amber-500/70'
                      : 'bg-[#161B22] border-blue-500/50'
                    }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`px-1.5 py-0.2 text-[9px] font-bold font-mono uppercase ${anom.severity === 'HIGH' ? 'bg-red-900 text-white' : anom.severity === 'MEDIUM' ? 'bg-amber-900 text-amber-200' : 'bg-blue-900 text-blue-200'
                        }`}>
                        {anom.severity === 'HIGH' ? t('MỨC ĐỘ CAO', 'HIGH') : anom.severity === 'MEDIUM' ? t('TRUNG BÌNH', 'MEDIUM') : t('THẤP', 'LOW')}
                      </span>
                      <strong className="text-white font-mono">Căn {anom.apartmentCode}</strong>
                      <span className="text-gray-400 font-mono text-[11px]">({anom.billingMonth})</span>
                    </div>
                    <div className="text-gray-200 text-xs leading-snug">{anom.reason}</div>
                    <div className="text-[11px] text-[#C5A880] flex items-center gap-1 font-medium pt-0.5">
                      <Info className="w-3 h-3 text-[#C5A880] shrink-0" />
                      <span><strong>{t('Gợi ý xử lý:', 'Action:')}</strong> {anom.suggestedAction}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setFilterType('ANOMALY');
                      setSearchApt(anom.apartmentCode);
                    }}
                    className="px-2.5 py-1 bg-[#1A222C] border border-[#2D3748] hover:border-[#C5A880] text-[#C5A880] hover:text-white text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors"
                  >
                    {t('Xem Hóa Đơn', 'Filter')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* B5: Tóm Tắt Kỳ Thu Theo Từng Tòa BS-07...BS-10 */}
      <TowerCollectionSummaryCard
        bills={bills}
        onSelectTower={(towerCode) => {
          setFilterType('ALL');
          setSearchApt(towerCode);
        }}
      />

      {/* Tổng Hợp Hóa Đơn & Trạng Thái Đối Soát Tự Động (Supabase + AI) */}
      {(() => {
        const aiApprovedBills = bills.filter(
          (b) => b.status === 'Paid' && (b.confirmed_by || '').includes('AI Auto-Reconcile')
        );
        const vnpayPaidBills = bills.filter(
          (b) => b.status === 'Paid' && b.payment_method === 'VNPAY'
        );
        const pendingBills = bills.filter(
          (b) => b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid'
        );
        const autoCollectedTotal = [...aiApprovedBills, ...vnpayPaidBills].reduce(
          (acc, b) => acc + Number(b.total_amount || 0),
          0
        );
        return (
          <div className="bg-[#121820] border border-[#222B35] p-4 rounded-none flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C5A880]">
                <Sparkles className="w-4 h-4" />
                <span>
                  {t(
                    'Tổng Hợp Thu Tự Động (VNPAY & AI Đối Soát VietQR)',
                    'Automated Settlement Summary (VNPAY & AI VietQR)'
                  )}
                </span>
              </div>
              <p className="text-xs text-gray-300">
                {t('Đã tự động gạch nợ', 'Auto-settled')}{' '}
                <strong className="text-emerald-400">{vnpayPaidBills.length}</strong>{' '}
                {t('hóa đơn VNPAY và', 'VNPAY &')}{' '}
                <strong className="text-[#E2C9A5]">{aiApprovedBills.length}</strong>{' '}
                {t('hóa đơn VietQR do AI tự động duyệt (tổng thu tự động:', 'AI-approved VietQR bills (total:')}{' '}
                <strong className="text-white font-mono">
                  {autoCollectedTotal.toLocaleString(isEn ? 'en-US' : 'vi-VN')}{' '}
                  {isEn ? 'VND' : 'đ'}
                </strong>
                ).
                {pendingBills.length > 0 && (
                  <span className="text-amber-300 ml-1">
                    {t(
                      `Hiện còn ${pendingBills.length} hóa đơn chưa đủ tiền hoặc thiếu chứng từ để AI giữ lại kiểm tra.`,
                      `${pendingBills.length} bills held for insufficient amount/proof.`
                    )}
                  </span>
                )}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono rounded-none shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {t('Tự động hóa 24/7', '24/7 Auto-Reconcile')}
            </span>
          </div>
        );
      })()}

      {/* Scope Switcher: 3 Tháng Gần Nhất vs Kho Hóa Đơn Cũ */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0E131B] border border-[#222B35] px-3 py-2 rounded-none">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleSwitchLedgerScope('RECENT')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap rounded-none cursor-pointer ${ledgerScope === 'RECENT'
              ? 'bg-[#C5A880] text-[#0D1117]'
              : 'bg-[#161B22] border border-[#2D3748] text-gray-300 hover:text-white'
              }`}
          >
            {t('3 Tháng Gần Nhất', 'Last 3 Months')} ({recentBills.length})
          </button>

          <button
            type="button"
            onClick={() => void handleSwitchLedgerScope('ARCHIVE')}
            className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap rounded-none cursor-pointer ${ledgerScope === 'ARCHIVE'
              ? 'bg-[#C5A880] text-[#0D1117]'
              : 'bg-[#161B22] border border-[#2D3748] text-gray-300 hover:text-white'
              }`}
          >
            {t('Kho Hóa Đơn Cũ', 'Old Invoice Archive')} ({archiveCount})
          </button>
        </div>

        <span className="text-[11px] font-mono text-gray-400">
          {ledgerScope === 'ARCHIVE'
            ? (isLoadingArchive
              ? t('Đang tải kho hóa đơn cũ...', 'Loading archived invoices...')
              : t('Các kỳ hóa đơn cũ hơn 3 tháng gần nhất (chỉ đọc & tra cứu)', 'Invoices older than the last 3 months (archive lookup)'))
            : t('Tối ưu tải nhanh: chỉ nạp 3 kỳ gần nhất tính từ tháng hiện tại', 'Fast load: scoped to the 3 most recent billing months')}
        </span>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar whitespace-nowrap pb-1">

          <button
            onClick={() => setFilterType('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold border transition-all shrink-0 active:scale-95 ${filterType === 'ALL'
              ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880]'
              : 'bg-[#161B22] border-[#2D3748] text-gray-300 hover:text-white'
              }`}
          >
            {t('Tất Cả', 'All')} ({bills.length})
          </button>

          <button
            onClick={() => setFilterType('UNPAID')}
            className={`px-3 py-1.5 text-xs font-semibold border transition-all shrink-0 active:scale-95 ${filterType === 'UNPAID'
              ? 'bg-amber-500 text-[#0D1117] border-amber-500 font-bold'
              : 'bg-[#161B22] border-[#2D3748] text-amber-400 hover:border-amber-400'
              }`}
          >
            {t('Chờ Thanh Toán', 'Unpaid')} ({bills.filter(isUnpaidOpen).length})
          </button>

          <button
            onClick={() => setFilterType('PENDING_VERIFICATION')}
            className={`px-3 py-1.5 text-xs font-semibold border transition-all shrink-0 active:scale-95 ${filterType === 'PENDING_VERIFICATION'
              ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] font-bold'
              : 'bg-[#161B22] border-[#2D3748] text-[#C5A880] hover:border-[#C5A880]'
              }`}
          >
            {t('Chờ Đối Soát', 'Pending Verification')} ({bills.filter(b => b.payment_status === 'PENDING_VERIFICATION' && b.status !== 'Paid').length})
          </button>

          <button
            onClick={() => setFilterType('PAID')}
            className={`px-3 py-1.5 text-xs font-semibold border transition-all shrink-0 active:scale-95 ${filterType === 'PAID'
              ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
              : 'bg-[#161B22] border-[#2D3748] text-emerald-400 hover:border-emerald-400'
              }`}
          >
            {t('Đã Thanh Toán', 'Paid')} ({bills.filter(b => b.status === 'Paid').length})
          </button>

          <button
            onClick={() => setFilterType('ANOMALY')}
            className={`px-3 py-1.5 text-xs font-semibold border transition-all shrink-0 active:scale-95 ${filterType === 'ANOMALY'
              ? 'bg-red-900 border-red-500 text-white font-bold'
              : 'bg-[#161B22] border-[#2D3748] text-red-400 hover:border-red-400'
              }`}
          >
            {t('Biến Động Bất Thường', 'Anomalies')} ({bills.filter(b => b.has_ai_anomaly).length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <input
            type="text"
            placeholder={t('Tìm theo mã căn, tên chủ hộ...', 'Search by unit code, owner name...')}
            value={searchApt}
            onChange={(e) => setSearchApt(e.target.value)}
            className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white px-3 py-1.5 pr-8 focus:outline-none focus:border-[#C5A880]"
          />
          <Search className="w-3.5 h-3.5 text-gray-400 absolute right-2.5 top-2.5 pointer-events-none" />
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-[#121820] border border-[#222B35] overflow-x-auto shadow-xl">
        <table className="w-full text-left text-xs text-gray-300">
          <thead className="bg-[#161B22] text-[#C5A880] uppercase tracking-wider font-semibold border-b border-[#222B35] text-[11px]">
            <tr>
              <th className="p-3.5">{t('Mã Căn', 'Unit')}</th>
              <th className="p-3.5">{t('Chủ Hộ', 'Owner')}</th>
              <th className="p-3.5">{t('Kỳ Thu', 'Period')}</th>
              <th className="p-3.5 text-right">{t('Tiền Điện', 'Electricity')}</th>
              <th className="p-3.5 text-right">{t('Tiền Nước', 'Water')}</th>
              <th className="p-3.5 text-right">{t('Phí Quản Lý', 'Mgmt Fee')}</th>
              <th className="p-3.5 text-right">{t('Phí Dịch Vụ', 'Service Fee')}</th>
              <th className="p-3.5 text-right">{t('Tổng Tiền (VNĐ)', 'Total (VND)')}</th>
              <th className="p-3.5 text-center whitespace-nowrap">{t('Trạng Thái', 'Status')}</th>
              <th className="p-3.5 text-center">{t('Ghi Chú', 'Notes')}</th>
              <th className="p-3.5 text-right whitespace-nowrap">{t('Thao Tác', 'Action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222B35]">
            {displayedBills.length === 0 ? (
              <tr>
                <td colSpan={11} className="p-8 text-center text-gray-500 italic">
                  Không tìm thấy hóa đơn nào phù hợp.
                </td>
              </tr>
            ) : (
              displayedBills.map((bill) => {
                const unitCode = getAptCode(bill);
                const elecDetail = bill.details.find(d => d.service_type === 'Electricity');
                const waterDetail = bill.details.find(d => d.service_type === 'Water');
                const mgmtDetail = bill.details.find(d => d.service_type === 'Management_Fee');
                const serviceTotal = bill.details
                  .filter(d => !['Electricity', 'Water', 'Management_Fee', 'Parking'].includes(d.service_type))
                  .reduce((sum, d) => sum + (d.total_line_amount || 0), 0);
                const hasAnomaly = bill.has_ai_anomaly;
                const isPaid = bill.status === 'Paid';
                const isDraft = bill.status === 'Draft';

                return (
                  <tr
                    key={bill.id}
                    className={`hover:bg-[#1A222C] transition-colors ${hasAnomaly ? 'bg-red-950/20' : ''
                      }`}
                  >
                    <td className="p-3.5 font-mono font-bold text-white">
                      {unitCode}
                    </td>
                    <td className="p-3.5 text-gray-200 font-medium">
                      {bill.owner_name}
                    </td>
                    <td className="p-3.5 text-gray-400 font-mono">
                      {bill.billing_month}
                    </td>
                    <td className={`p-3.5 text-right font-mono ${elecDetail?.ai_anomaly ? 'text-red-400 font-bold bg-red-950/40' : ''}`}>
                      {elecDetail?.total_line_amount.toLocaleString('vi-VN')} đ
                    </td>
                    <td className={`p-3.5 text-right font-mono ${waterDetail?.ai_anomaly ? 'text-red-400 font-bold bg-red-950/40' : ''}`}>
                      {waterDetail?.total_line_amount.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="p-3.5 text-right font-mono text-gray-300">
                      {mgmtDetail?.total_line_amount.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="p-3.5 text-right font-mono">
                      {serviceTotal > 0 ? (
                        <span className="text-purple-300 font-semibold" title={isEn ? 'Incidental service charges (Laundry, Housekeeping, Personal Trainer, Car care...)' : 'Phí dịch vụ phát sinh (Giặt ủi, Giúp việc, PT, Chăm sóc xe...)'}>
                          {serviceTotal.toLocaleString('vi-VN')} đ
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right font-mono font-bold text-[#C5A880] text-sm">
                      {bill.total_amount.toLocaleString('vi-VN')} đ
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        <span className={`inline-flex items-center justify-center min-w-[125px] h-6 px-3 text-[10px] font-bold uppercase tracking-wider rounded-none whitespace-nowrap ${isPaid
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-500'
                          : isDraft
                            ? 'bg-gray-800 text-gray-300 border border-gray-600'
                            : bill.payment_status === 'PENDING_VERIFICATION'
                              ? 'bg-[#C5A880]/20 text-[#C5A880] border border-[#C5A880]'
                              : bill.status === 'Overdue'
                                ? 'bg-rose-950 text-rose-300 border border-rose-500'
                                : 'bg-amber-950 text-amber-300 border border-amber-500'
                          }`}>
                          {isPaid
                            ? t('Đã Thanh Toán ✓', 'Paid ✓')
                            : isDraft
                              ? t('Dự Thảo', 'Draft')
                              : bill.payment_status === 'PENDING_VERIFICATION'
                                ? t('Chờ Đối Soát', 'Pending Verification')
                                : bill.status === 'Overdue'
                                  ? t('Quá Hạn', 'Overdue')
                                  : t('Chờ Thu', 'Pending')}
                        </span>
                        {isPaid && bill.payment_method && (
                          <div className="flex items-center gap-1 mt-0.5">
                            {bill.payment_method === 'VNPAY' && (
                              <span className="px-1.5 py-0.5 bg-blue-950 text-blue-300 border border-blue-500/60 rounded-none text-[9px] font-bold font-mono inline-flex items-center whitespace-nowrap">
                                VNPAY
                              </span>
                            )}
                            {(bill.payment_method === 'VIETQR' || bill.payment_method === 'BANK_TRANSFER') && (
                              <span className="px-1.5 py-0.5 bg-teal-950 text-teal-300 border border-teal-500/60 rounded-none text-[9px] font-bold font-mono inline-flex items-center whitespace-nowrap">
                                {bill.payment_method === 'VIETQR' ? 'VietQR BIDV' : t('CK Ngân Hàng', 'Bank Transfer')}
                              </span>
                            )}
                            {bill.payment_method === 'CASH_OFFICE' && (
                              <span className="px-1.5 py-0.5 bg-slate-800 text-gray-200 border border-gray-500/60 rounded-none text-[9px] font-bold font-mono inline-flex items-center whitespace-nowrap">
                                {t('Thu Tại Quầy', 'Cash Desk')}
                              </span>
                            )}
                            {bill.transaction_ref && (
                              <span className="text-[10px] text-gray-400 font-mono" title={bill.transaction_ref}>
                                #{bill.transaction_ref.slice(-6)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      {hasAnomaly ? (
                        <span className="px-2 py-0.5 bg-red-900/60 border border-red-500 text-red-300 font-semibold text-[10px] uppercase inline-flex items-center whitespace-nowrap">
                          {t('Tiêu Thụ Tăng Vọt', 'Surge Alert')}
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-500 whitespace-nowrap">
                          {t('Bình thường', 'Normal')}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setSelectedDetailBill(bill)}
                          className="h-7 px-2.5 bg-[#1C2533] border border-gray-600 hover:border-[#C5A880] text-[11px] text-gray-200 transition-colors whitespace-nowrap shadow-sm flex items-center justify-center rounded-none"
                        >
                          {t('Chi Tiết', 'Details')}
                        </button>

                        {!isPaid && !isDraft && (
                          <button
                            onClick={() => {
                              setSelectedReminderBillId(bill.id);
                              setShowDebtReminderModal(true);
                            }}
                            className="h-7 px-2 bg-[#1C2533] border border-amber-500/50 hover:border-amber-400 text-amber-300 text-[11px] font-semibold transition-colors shadow whitespace-nowrap flex items-center justify-center rounded-none cursor-pointer"
                            title={t('Soạn nhắc nợ cá nhân hóa (3 mức)', 'Draft personalized debt reminder (3 levels)')}
                          >
                            <Send className="w-3 h-3 mr-1" />
                            {t('Nhắc Nợ', 'Remind')}
                          </button>
                        )}

                        {!isPaid && !isDraft ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openReviewModal('CONFIRM_PAID', bill.id, unitCode)}
                              className="h-7 px-2.5 bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold transition-colors shadow whitespace-nowrap flex items-center justify-center rounded-none"
                            >
                              {bill.payment_status === 'PENDING_VERIFICATION'
                                ? t('Duyệt CK', 'Approve Transfer')
                                : t('Thu Tại Quầy', 'Collect Cash')}
                            </button>
                            {bill.payment_status === 'PENDING_VERIFICATION' && (
                              <button
                                type="button"
                                onClick={() => openReviewModal('REJECT_CLAIM', bill.id, unitCode)}
                                className="h-7 px-2.5 bg-rose-950 hover:bg-rose-900 border border-rose-500/60 text-rose-200 text-[11px] font-bold transition-colors shadow whitespace-nowrap flex items-center justify-center rounded-none"
                              >
                                {t('Từ chối', 'Reject')}
                              </button>
                            )}
                          </>
                        ) : isDraft ? (
                          <span className="h-7 px-2 text-gray-400 text-[11px] font-mono inline-flex items-center justify-center bg-[#161B22] border border-[#2D3748] rounded-none whitespace-nowrap">
                            {t('Chờ Phát Hành', 'Draft')}
                          </span>
                        ) : (
                          <span className="h-7 px-2 text-emerald-400 text-[11px] font-mono font-medium inline-flex items-center justify-center bg-emerald-950/60 border border-emerald-500/40 rounded-none whitespace-nowrap">
                            {t('Đã Ghi Thu ✓', 'Recorded ✓')}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ========================================================================= */}
      {/* MODAL XEM CHI TIẾT HÓA ĐƠN VÀ BIỂU PHÍ                                   */}
      {/* ========================================================================= */}
      {selectedDetailBill && (
        <div className="fixed inset-0 bg-[#0A0E14]/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#121820] border border-[#C5A880] max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 space-y-4 shadow-2xl animate-fadeIn text-white">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <div>
                <span className="text-[10px] text-[#C5A880] font-mono uppercase font-bold tracking-wider">{isEn ? 'PROPERTY MANAGEMENT BOARD' : 'BAN QUẢN LÝ CHUNG CƯ'}</span>
                <h3 className="font-serif text-lg font-bold text-white">
                  Chi Tiết Hóa Đơn - Căn {getAptCode(selectedDetailBill)}
                </h3>
              </div>
              <button
                onClick={() => setSelectedDetailBill(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#161B22] border border-[#222B35] text-xs space-y-1">
              <div>{isEn ? 'Owner:' : 'Chủ hộ:'} <strong className="text-white">{selectedDetailBill.owner_name}</strong></div>
              <div>{isEn ? 'Billing period:' : 'Kỳ thanh toán:'} <span className="font-mono text-white">{selectedDetailBill.billing_month}</span></div>
              <div>{isEn ? 'Due date:' : 'Hạn nộp:'} <span className="font-mono text-amber-400">{new Date(selectedDetailBill.due_date).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}</span></div>
              <div>{isEn ? 'Status:' : 'Trạng thái:'} <strong className={selectedDetailBill.status === 'Paid' ? 'text-emerald-400' : 'text-amber-400'}>
                {selectedDetailBill.status === 'Paid' ? 'Đã Thanh Toán ✓' : 'Chưa Thanh Toán'}
              </strong></div>
              {selectedDetailBill.status === 'Paid' && (
                <div className="pt-2 mt-2 border-t border-[#222B35] space-y-1 bg-[#0D1117] p-2.5 rounded border border-[#2D3748]">
                  <div className="text-[10px] text-[#C5A880] uppercase tracking-wider font-bold">
                    Thông Tin Đối Soát Giao Dịch
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-gray-400">{isEn ? 'Payment channel:' : 'Kênh thanh toán:'}</span>
                    <span className="font-bold text-white">
                      {selectedDetailBill.payment_method === 'VNPAY' ? 'Cổng VNPAY (Đối soát T+1 về BIDV BQL)' :
                        selectedDetailBill.payment_method === 'VIETQR' || selectedDetailBill.payment_method === 'BANK_TRANSFER' ? `Chuyển khoản VietQR (${SKYLINE_BANK_INFO.bankShortName} ${SKYLINE_BANK_INFO.accountNumber})` :
                          selectedDetailBill.payment_method === 'CASH_OFFICE' ? 'Thu tiền mặt tại quầy Kế toán BQL' : 'Kế toán ghi thu'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-gray-400">{isEn ? 'Beneficiary account:' : 'Tài khoản thụ hưởng:'}</span>
                    <span className="font-mono text-[#C5A880]">
                      {SKYLINE_BANK_INFO.bankShortName} • {SKYLINE_BANK_INFO.accountNumber}
                    </span>
                  </div>
                  {selectedDetailBill.transaction_ref && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">{isEn ? 'Approval / Transaction code:' : 'Mã chuẩn chi / Giao dịch:'}</span>
                      <span className="font-mono font-bold text-emerald-400">{selectedDetailBill.transaction_ref}</span>
                    </div>
                  )}
                  {selectedDetailBill.paid_at && (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">{isEn ? 'Recorded time:' : 'Thời gian ghi nhận:'}</span>
                      <span className="font-mono text-gray-300">{new Date(selectedDetailBill.paid_at).toLocaleString('vi-VN')}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Phân bổ nguồn tiền của hóa đơn căn hộ này */}
            {(() => {
              const alloc = calculateBillFundAllocation(selectedDetailBill);
              return (
                <div className="p-3 bg-[#0D1117] border border-[#2D3748] space-y-1.5 text-xs">
                  <div className="text-[10px] uppercase font-bold text-[#C5A880] tracking-wider flex items-center gap-1.5">
                    <PieChart className="w-3.5 h-3.5" /> {t('Phân Bổ Nguồn Tiền Hóa Đơn Này:', 'Fund Allocation for this Bill:')}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
                    <div className="p-1.5 bg-[#121820] border border-cyan-500/30">
                      <div className="text-cyan-400 font-bold">{alloc.stateUtilitiesPercent}%</div>
                      <div className="text-white font-mono">{alloc.stateUtilitiesAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</div>
                      <div className="text-gray-400 text-[9px] truncate">{isEn ? 'State Utilities Collection' : 'Thu hộ Điện Nước'}</div>
                    </div>
                    <div className="p-1.5 bg-[#121820] border border-emerald-500/30">
                      <div className="text-emerald-400 font-bold">{alloc.operationsPercent}%</div>
                      <div className="text-white font-mono">{alloc.operationsAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</div>
                      <div className="text-gray-400 text-[9px] truncate">{isEn ? 'Operations Fund' : 'Quỹ Vận Hành BQL'}</div>
                    </div>
                    <div className="p-1.5 bg-[#121820] border border-[#C5A880]/30">
                      <div className="text-[#C5A880] font-bold">{alloc.maintenancePercent + alloc.taxesAndTelecomPercent}%</div>
                      <div className="text-white font-mono">{(alloc.maintenanceAmount + alloc.taxesAndTelecomAmount).toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}</div>
                      <div className="text-gray-400 text-[9px] truncate">{isEn ? 'Upkeep, Amenities & Fiber' : 'Quỹ Duy Trì & Mạng'}</div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2 text-xs">
              <div className="font-bold text-gray-300">{isEn ? 'Itemized Breakdown:' : 'Bảng Kê Chi Tiết:'}</div>
              <div className="divide-y divide-[#222B35] border border-[#222B35]">
                {selectedDetailBill.details.map((d) => {
                  const isService = !['Electricity', 'Water', 'Management_Fee', 'Parking', 'Internet'].includes(d.service_type);
                  const name = d.service_name || (
                    d.service_type === 'Electricity' ? 'Tiền Điện Sinh Hoạt' :
                      d.service_type === 'Water' ? 'Tiền Nước Sinh Hoạt' :
                        d.service_type === 'Management_Fee' ? 'Phí Quản Lý Vận Hành' :
                          d.service_type === 'Parking' ? 'Phí Gửi Xe Căn Hộ' :
                            d.service_type === 'Internet' ? 'Cáp Quang Internet Tốc Độ Cao' :
                              d.service_type === 'Facility' ? 'Phí Sử Dụng Tiện Ích Đặt Trước' :
                                d.service_type === 'Laundry' ? 'Giặt Ủi & Giặt Hấp Cao Cấp' :
                                  d.service_type === 'Housekeeping' ? 'Giúp Việc & Dọn Dẹp Căn Hộ' :
                                    d.service_type === 'Personal_Trainer' ? 'Thuê Huấn Luyện Viên PT Bơi/Gym' :
                                      d.service_type === 'Car_Care' ? 'Chăm Sóc & Rửa Xe Hầm B2' : 'Phí Dịch Vụ'
                  );

                  return (
                    <div key={d.id} className="p-2.5 flex items-center justify-between">
                      <div>
                        <div className="text-white font-medium flex items-center gap-1.5">
                          <span>{name}</span>
                          {isService && (
                            <span className="px-1.5 py-0.5 bg-purple-950/80 border border-purple-500/60 text-purple-300 text-[9px] font-mono font-bold inline-flex items-center whitespace-nowrap">
                              Dịch Vụ Cư Dân
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400 mt-0.5">
                          {d.usage} {d.unit || (d.service_type === 'Electricity' ? 'kWh' : d.service_type === 'Water' ? 'm³' : d.service_type === 'Management_Fee' ? 'm²' : 'lần')} × {d.unit_price?.toLocaleString('vi-VN')} đ
                          {d.booking_ref && <span className="ml-1 text-[#C5A880] font-mono">• #{d.booking_ref}</span>}
                          {d.order_date && <span className="ml-1 text-gray-400 font-mono">• {d.order_date}</span>}
                        </div>
                      </div>
                      <div className={`font-mono font-bold ${isService ? 'text-[#C5A880]' : 'text-white'}`}>
                        {d.total_line_amount.toLocaleString('vi-VN')} đ
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#222B35] text-sm">
                <span className="font-bold text-white">{isEn ? 'TOTAL AMOUNT:' : 'TỔNG CỘNG:'}</span>
                <span className="font-bold font-mono text-base text-[#C5A880]">
                  {selectedDetailBill.total_amount.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-[#222B35]">
              <button
                onClick={() => window.print()}
                className="px-3 py-1.5 bg-[#161B22] border border-[#2D3748] text-gray-300 hover:text-white text-xs flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> In Hóa Đơn
              </button>

              <div className="flex items-center gap-2">
                {isUnpaidOpen(selectedDetailBill) && (
                  <button
                    onClick={() => {
                      openReviewModal('CONFIRM_PAID', selectedDetailBill.id, getAptCode(selectedDetailBill));
                      setSelectedDetailBill(null);
                    }}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow"
                  >
                    Duyệt Gạch Nợ Ngay
                  </button>
                )}
                <button
                  onClick={() => setSelectedDetailBill(null)}
                  className="px-4 py-1.5 border border-gray-700 text-gray-300 text-xs"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* B2: Modal Nhập Chỉ Số Bằng AI Vision */}
      <MeterOcrModal
        isOpen={showMeterOcrModal}
        onClose={() => setShowMeterOcrModal(false)}
        onSuccess={() => {
          setActionSuccessMsg('Đã ghi nhận chỉ số công tơ vào hệ thống thành công.');
          setTimeout(() => setActionSuccessMsg(null), 4000);
        }}
      />

      {/* B4: Modal Báo Cáo Ngôn Ngữ Tự Nhiên & Tool Calling */}
      <BillingAiReportModal
        isOpen={showAiReportModal}
        onClose={() => setShowAiReportModal(false)}
      />

      {/* B3: Modal Soạn Nhắc Nợ Cá Nhân Hóa (3 Mức Giọng Điệu) */}
      <DebtReminderModal
        isOpen={showDebtReminderModal}
        onClose={() => setShowDebtReminderModal(false)}
        unpaidBills={bills.filter(isUnpaidOpen)}
        selectedBillId={selectedReminderBillId}
        onSentSuccess={(bId) => {
          setActionSuccessMsg(`Đã duyệt & gửi thông báo nhắc nợ thành công.`);
          setTimeout(() => setActionSuccessMsg(null), 4000);
        }}
      />

      {pendingReviewModal && (
        <div className="fixed inset-0 bg-[#0A0E14]/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitReview}
            className="bg-[#0E131B] border border-[#C5A880]/60 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 space-y-4 shadow-2xl rounded-none text-white"
          >
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <h3 className="font-serif text-sm font-bold text-[#C5A880] uppercase tracking-wider">
                {pendingReviewModal.action === 'CONFIRM_PAID'
                  ? `Xác nhận thu tiền — Căn ${pendingReviewModal.aptCode}`
                  : `Từ chối yêu cầu chuyển khoản — Căn ${pendingReviewModal.aptCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setPendingReviewModal(null)}
                className="text-gray-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-gray-300 font-semibold">
                {pendingReviewModal.action === 'CONFIRM_PAID'
                  ? 'Ghi chú / Mã giao dịch ngân hàng (bắt buộc):'
                  : 'Lý do từ chối (bắt buộc):'}
              </label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder={
                  pendingReviewModal.action === 'CONFIRM_PAID'
                    ? 'VD: Đã nhận CK VietQR BIDV mã FT2633800123'
                    : 'VD: Chưa thấy tiền về tài khoản BQL, vui lòng kiểm tra lại'
                }
                className="w-full bg-[#141B24] border border-[#2D3748] text-xs text-white p-2.5 focus:outline-none focus:border-[#C5A880] rounded-none"
                required
              />
              {reviewError && <p className="text-xs text-rose-400">{reviewError}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingReviewModal(null)}
                className="px-3 py-1.5 border border-[#2D3748] text-xs text-gray-300 hover:text-white rounded-none"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmittingReview}
                className={`px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded-none ${pendingReviewModal.action === 'CONFIRM_PAID'
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-rose-700 hover:bg-rose-600 text-white'
                  } disabled:opacity-50`}
              >
                {isSubmittingReview
                  ? 'Đang xử lý...'
                  : pendingReviewModal.action === 'CONFIRM_PAID'
                    ? 'Xác nhận gạch nợ'
                    : 'Xác nhận từ chối'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
