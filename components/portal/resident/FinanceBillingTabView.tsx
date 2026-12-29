'use client';

import React, { useState, useEffect } from 'react';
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
  SKYLINE_CASHFLOW_ACCOUNTS,
  generateVietQrUrl,
  SKYLINE_BANK_INFO,
  SKYLINE_MOMO_INFO
} from '@/lib/billingStore';
import { exportInvoicePdf } from '@/lib/pdfExport';
import { useLanguage } from '@/lib/languageContext';
import { toast } from '@/components/ui/Toast';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError, ResourceEmpty } from '@/components/ui/ResourceState';
import BillingAiAssistantDrawer from './BillingAiAssistantDrawer';
import InvoiceExplanationModal, { InvoiceExplanationData } from './InvoiceExplanationModal';
import CostForecastCard from './CostForecastCard';
import SmartPaymentReminderBanner from './SmartPaymentReminderBanner';
import type { FinanceContext } from './financeBillingTypes';

export const VNPAY_NCB_TEST_CARD = {
  bank: 'NCB',
  cardNumber: '9704198526191432198',
  cardHolder: 'NGUYEN VAN A',
  issueDate: '07/15',
  otp: '123456',
};


export default function FinanceBillingTabView({ ctx }: { ctx: FinanceContext }) {
  const { t, isEn, currentUser, aptCode, SKYLINE_BANK_INFO, generateVietQrUrl, bills, setBills, billScopeView, archiveCount, archivedBills, isLoadingArchive, recentMonthLabels, handleSwitchBillScope, selectedBillId, setSelectedBillId, cycleMode, setCycleMode, selectedQuarterId, setSelectedQuarterId, currentTime, showVietQrModal, setShowVietQrModal, showAiAssistant, setShowAiAssistant, showExplainModal, setShowExplainModal, explainData, setExplainData, isExplaining, setIsExplaining, isRedirectingVnpay, setIsRedirectingVnpay, copiedField, setCopiedField, redirectBanner, setRedirectBanner, paymentSuccessToast, setPaymentSuccessToast, isExportingInvoicePdf, setIsExportingInvoicePdf, activeTab, setActiveTab, analyticsCategory, setAnalyticsCategory, residentName, residentPhone, triggerPaymentSuccessToast, handleExportInvoicePdf, handleExplainBill, copyToClipboard, refreshBills, currentBill, billAmountFormatted, handleConfirmVietQrPaid, handleOpenVnpaySandbox, getItemIcon, getItemName, sortedBills, newestBillsFirst, quarters, currentQuarter, totalSpendAll, avgMonthlySpend, paidCount, onTimeRate, allDetails, electricityDetails, waterDetails, mgmtDetails, parkingDetails, internetDetails, serviceDetails, facilityDetails, sumCategory, totalElec, totalWater, totalMgmt, totalParking, totalInternet, totalLivingServices, totalFacility, totalKwh, totalM3, categoryStats, highestCategory, maxBillAmount, handleExportExpenseCsv, billingResource } = ctx;
  return (
    <>
      {activeTab === 'BILLING' && (
        <div className="space-y-6 animate-fadeIn">

          {/* A4: Nhắc Hạn Thanh Toán Thông Minh Trong Giao Diện */}
          <SmartPaymentReminderBanner
            bill={currentBill ?? null}
            onPayVnpay={handleOpenVnpaySandbox}
            onPayVietQr={() => setShowVietQrModal(true)}
          />

          {/* Cảnh báo tiêu thụ bất thường đọc trực tiếp từ dữ liệu dòng hóa đơn */}
          {currentBill?.has_ai_anomaly && (() => {
            const anomalies = (currentBill.details || []).filter((d) => d.ai_anomaly);
            if (anomalies.length === 0) return null;
            return (
              <div className="p-3.5 bg-amber-950/40 border border-amber-500/70 rounded-none flex items-start gap-3 animate-fadeIn">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-gray-200">
                  <div className="text-amber-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t('Cảnh Báo Biến Động Tiêu Thụ Bất Thường', 'Unusual Consumption Alert')}</span>
                  </div>
                  {anomalies.map((item) => (
                    <p key={item.id} className="text-gray-300 leading-relaxed">
                      <strong className="text-white">{getItemName(item)}:</strong>{' '}
                      {item.anomaly_reason || t('Mức sử dụng tăng đột biến so với chu kỳ trước. Vui lòng kiểm tra thiết bị trong căn hộ.')}
                    </p>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Segmented Scope Selector: 3 Tháng Gần Nhất vs Kho Hóa Đơn Cũ */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center bg-[#0D1117] p-1 border border-[#222B35]">
                <button
                  type="button"
                  onClick={() => {
                    setCycleMode('MONTH');
                    void handleSwitchBillScope('RECENT');
                  }}
                  className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    billScopeView === 'RECENT'
                      ? 'bg-[#C5A880] text-[#0D1117] shadow-sm'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Last 3 Months' : '3 Tháng Gần Nhất'}</span>
                </button>

                {(archiveCount > 0 || archivedBills.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCycleMode('MONTH');
                      void handleSwitchBillScope('ARCHIVE');
                    }}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${
                      billScopeView === 'ARCHIVE'
                        ? 'bg-[#C5A880] text-[#0D1117] shadow-sm'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {isEn ? 'Old Invoice Archive' : 'Kho Hóa Đơn Cũ'} ({archiveCount || archivedBills.length})
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Dynamic Pills based on selected scope */}
            {cycleMode === 'MONTH' ? (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                {billScopeView === 'ARCHIVE' && isLoadingArchive ? (
                  <span className="text-xs font-mono text-[#C5A880] flex items-center gap-1.5 px-2 py-1">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {isEn ? 'Loading archive...' : 'Đang tải kho hóa đơn cũ...'}
                  </span>
                ) : (
                  newestBillsFirst.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setSelectedBillId(b.id)}
                      className={`px-3 py-1.5 text-xs font-mono transition-all flex items-center gap-1.5 shrink-0 ${(currentBill?.id === b.id)
                        ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow'
                        : 'bg-[#161B22] border border-[#2D3748] text-gray-300 hover:text-white'
                        }`}
                    >
                      <span>{t(b.billing_month)}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 border ${b.status === 'Paid'
                        ? (currentBill?.id === b.id ? 'border-[#0D1117] text-[#0D1117]' : 'border-emerald-500/50 text-emerald-400 bg-emerald-950/40')
                        : b.payment_status === 'PENDING_VERIFICATION'
                          ? (currentBill?.id === b.id ? 'border-[#0D1117] bg-[#0D1117] text-[#C5A880] font-bold' : 'border-[#C5A880]/60 text-[#C5A880] bg-[#1C2533]')
                          : b.status === 'Overdue'
                            ? (currentBill?.id === b.id ? 'border-[#0D1117] bg-[#0D1117] text-rose-300 font-bold' : 'border-rose-500/60 text-rose-300 bg-rose-950/50')
                            : (currentBill?.id === b.id ? 'border-[#0D1117] bg-[#0D1117] text-amber-300 font-bold' : 'border-amber-500/50 text-amber-300 bg-amber-950/40')
                        } inline-flex items-center whitespace-nowrap`}>
                        {b.status === 'Paid'
                          ? t('Đã nộp ✓')
                          : b.payment_status === 'PENDING_VERIFICATION'
                            ? t('Chờ đối soát', 'Verifying')
                            : b.status === 'Overdue'
                              ? t('Quá hạn', 'Overdue')
                              : b.status === 'Draft'
                                ? t('Dự thảo', 'Draft')
                                : t('Chờ nộp')}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>

          {billScopeView === 'ARCHIVE' && (
            <div className="px-3.5 py-2.5 bg-[#0E131B] border border-[#C5A880]/30 text-xs text-gray-300 flex flex-wrap items-center justify-between gap-2 rounded-none">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C5A880] shrink-0" />
                <span>
                  {isEn
                    ? 'Viewing Old Invoice Archive (periods older than the last 3 months). Loaded on demand for faster performance.'
                    : 'Đang xem Kho Hóa Đơn Cũ (các kỳ trước 3 tháng gần nhất). Dữ liệu được tải riêng theo nhu cầu để trang chính luôn nhanh mượt.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleSwitchBillScope('RECENT')}
                className="text-[11px] font-bold uppercase tracking-wider text-[#C5A880] hover:text-white underline whitespace-nowrap"
              >
                {isEn ? '← Back to Last 3 Months' : '← Về 3 Tháng Gần Nhất'}
              </button>
            </div>
          )}

          {cycleMode === 'QUARTER' ? (
            <div className="p-6 bg-[#121820] border border-[#222B35] space-y-6 shadow-xl animate-fadeIn">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
                <div>
                  <div className="text-xs text-gray-400">{t('Quyết toán theo quý:')} <strong className="text-white">{currentQuarter.name} ({currentQuarter.periodText})</strong></div>
                  <div className="text-xs text-gray-400 mt-0.5">
                    {t('Phân kỳ quản lý:')}{' '}
                    <strong className="text-emerald-400">
                      {currentQuarter.status === 'Active'
                        ? `${t('Đang mở thu phí')} (${currentQuarter.months.filter((m) => m.status !== 'Paid').length} ${t('kỳ chờ nộp')})`
                        : t('Đã Quyết Toán Đầy Đủ 100%')}
                    </strong>
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    {t('Chính sách ưu đãi:')} <strong className="text-gray-200">{t('Chiết khấu 5% Phí Quản Lý Vận Hành khi thanh toán trước theo quý')}</strong>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs uppercase tracking-wider text-gray-400">{t('Tổng Chi Phí Cả Quý')}</div>
                  <div className="font-serif text-3xl font-bold text-[#C5A880]">
                    {currentQuarter.totalEstimate.toLocaleString('vi-VN')} đ
                  </div>
                  <div className="mt-1 flex items-center justify-start sm:justify-end gap-2">
                    <span className={`px-2.5 py-0.5 text-[10px] uppercase font-bold font-mono ${currentQuarter.status === 'Active'
                      ? 'bg-amber-950 text-amber-300 border border-amber-600'
                      : 'bg-emerald-950 text-emerald-300 border border-emerald-500'
                      } inline-flex items-center whitespace-nowrap`}>
                      {currentQuarter.status === 'Active' ? t('Đang Mở Thu Phí') : t('✓ Đã Quyết Toán')}
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 Metric Cards for the Quarter */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 bg-[#0D1117] border border-[#222B35]">
                  <div className="text-[11px] text-gray-400 uppercase tracking-wider">{t('Tổng Nghĩa Vụ Quý')}</div>
                  <div className="font-mono text-lg font-bold text-white mt-1">
                    {currentQuarter.totalEstimate.toLocaleString('vi-VN')} đ
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">{currentQuarter.months.length} {t('kỳ hàng tháng')}</div>
                </div>

                <div className="p-3.5 bg-[#0D1117] border border-emerald-500/30">
                  <div className="text-[11px] text-emerald-400 uppercase tracking-wider">{t('Đã Quyết Toán')}</div>
                  <div className="font-mono text-lg font-bold text-emerald-400 mt-1">
                    {currentQuarter.paidAmount.toLocaleString('vi-VN')} đ
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    {currentQuarter.totalEstimate > 0 ? Math.round((currentQuarter.paidAmount / currentQuarter.totalEstimate) * 100) : 0}% {t('tiến độ quý')}
                  </div>
                </div>

                <div className="p-3.5 bg-[#0D1117] border border-amber-500/30">
                  <div className="text-[11px] text-amber-400 uppercase tracking-wider">{t('Còn Phải Nộp')}</div>
                  <div className="font-mono text-lg font-bold text-amber-400 mt-1">
                    {currentQuarter.remainingAmount.toLocaleString('vi-VN')} đ
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    {currentQuarter.remainingAmount > 0
                      ? `${currentQuarter.months.filter((m) => m.status !== 'Paid').map((m) => m.name).join(', ')}`
                      : t('Không có dư nợ')}
                  </div>
                </div>
              </div>

              {/* Bảng Kê Các Tháng Trong Quý */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
                  <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[#C5A880]" />
                    <span>{t('Tiến Độ Các Kỳ Tháng Trong Quý')}</span>
                  </h3>
                  <span className="text-[11px] text-gray-400 font-mono">
                    {currentQuarter.periodText}
                  </span>
                </div>

                <div className="overflow-x-auto border border-[#222B35] bg-[#161B22]/60">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#222B35] bg-[#121820] text-[11px] uppercase tracking-wider text-gray-400 font-semibold">
                        <th className="py-3 px-4">{t('Kỳ Tháng')}</th>
                        <th className="py-3 px-4">{t('Trạng Thái')}</th>
                        <th className="py-3 px-4">{t('Ngày Ghi Nhận / Hạn Nộp')}</th>
                        <th className="py-3 px-4 text-right">{t('Số Tiền')}</th>
                        <th className="py-3 px-4 text-right">{t('Thao Tác')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222B35]">
                      {currentQuarter.months.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 px-4 text-center text-gray-400">
                            {t('Chưa có giao dịch', 'No transactions yet')}
                          </td>
                        </tr>
                      ) : currentQuarter.months.map((m, idx: number) => (
                        <tr key={idx} className="hover:bg-[#1A222D] transition-colors">
                          <td className="py-3.5 px-4 font-bold text-white flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-[#C5A880]" />
                            <span>{t(m.name)}</span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`px-2 py-0.5 text-[10px] uppercase font-bold font-mono border ${m.status === 'Paid'
                              ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50'
                              : m.paymentStatus === 'PENDING_VERIFICATION'
                                ? 'bg-[#1C2533] text-[#C5A880] border-[#C5A880]/60'
                                : m.status === 'Overdue'
                                  ? 'bg-rose-950/70 text-rose-300 border-rose-500/60'
                                  : m.status === 'Unpaid' || m.status === 'Partial'
                                    ? 'bg-amber-950/70 text-amber-300 border-amber-500/50'
                                    : 'bg-gray-800 text-gray-400 border-gray-700'
                              } inline-flex items-center whitespace-nowrap`}>
                              {m.status === 'Paid'
                                ? t('Đã Nộp ✓')
                                : m.paymentStatus === 'PENDING_VERIFICATION'
                                  ? t('Chờ Đối Soát', 'Pending Review')
                                  : m.status === 'Overdue'
                                    ? t('Quá Hạn', 'Overdue')
                                    : m.status === 'Unpaid' || m.status === 'Partial'
                                      ? t('Chờ Thanh Toán')
                                      : t('Dự Thảo', 'Draft')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-gray-300 font-mono text-[11px]">
                            {m.paidDate ? `${t('Đã nộp:')} ${m.paidDate} (${m.method})` : m.dueDate ? `${t('Hạn nộp:')} ${new Date(m.dueDate).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}` : m.note || '-'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-white">
                            {m.amount.toLocaleString('vi-VN')} đ
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {(m.status === 'Unpaid' || m.status === 'Overdue' || m.status === 'Partial') && m.bill && (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBillId(m.bill!.id);
                                    setCycleMode('MONTH');
                                  }}
                                  className="px-2.5 py-1 bg-[#C5A880] text-[#0D1117] hover:bg-white text-[10px] font-bold uppercase tracking-wider"
                                >
                                  {t('Xem & Thanh Toán')}
                                </button>
                              </div>
                            )}
                            {m.status === 'Paid' && m.bill && (
                              <button
                                type="button"
                                onClick={() => handleExportInvoicePdf(m.bill!)}
                                className="px-2.5 py-1 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-[#C5A880] text-[10px] font-mono flex items-center gap-1 ml-auto"
                              >
                                <Download className="w-3 h-3" />
                                <span>PDF</span>
                              </button>
                            )}
                            {m.status === 'Estimated' && (
                              <span className="text-[10px] text-gray-400 italic">{t('Kỳ tiếp theo')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Platinum Resident Incentive Banner for Active Quarter */}
              {currentQuarter.status === 'Active' && currentQuarter.remainingAmount > 0 && (
                <div className="p-4 bg-gradient-to-r from-[#121820] to-[#1C2533] border border-[#C5A880] space-y-3 rounded-none">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-amber-500/20 text-[#C5A880] border border-[#C5A880]/50 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#C5A880]">
                          {`${t('Ưu Đãi Thanh Toán Trọn Gói')} ${currentQuarter.name}`}
                        </div>
                        <p className="text-[11px] text-gray-300 mt-0.5">
                          {t('Chiết khấu 5% Phí Quản Lý Vận Hành khi tất toán quý. Tiết kiệm:')}{' '}
                          <strong className="text-emerald-400 font-mono">{currentQuarter.discountPrepay.toLocaleString('vi-VN')} đ</strong>.{' '}
                          {t('Số tiền sau ưu đãi:')}{' '}
                          <strong className="text-[#C5A880] font-mono">{currentQuarter.prepayTotal.toLocaleString('vi-VN')} đ</strong>.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {(() => {
                        const targetUnpaid = currentQuarter.months.find(
                          (m) => (m.status === 'Overdue' || m.status === 'Unpaid' || m.status === 'Partial') && m.bill
                        )?.bill;
                        if (!targetUnpaid) return null;
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBillId(targetUnpaid.id);
                                void handleOpenVnpaySandbox(undefined, targetUnpaid.id);
                              }}
                              className="px-3.5 py-2 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 shadow cursor-pointer rounded-none"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>{t('Thanh Toán Kỳ Chưa Nộp (VNPAY)', 'Pay Next Due Bill (VNPAY)')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBillId(targetUnpaid.id);
                                setShowVietQrModal(true);
                              }}
                              className="px-3.5 py-2 bg-[#161B22] border border-[#C5A880] hover:bg-[#C5A880] hover:text-[#0D1117] text-[#C5A880] text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer rounded-none"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>{t('Quét Mã VietQR')}</span>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : currentBill ? (
            <div className="p-6 bg-[#121820] border border-[#222B35] space-y-6 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
                <div>
                  <div className="text-xs text-gray-400">{t('Kỳ thu phí:')} <strong className="text-white">{t(currentBill.billing_month)}</strong></div>
                  <div className="text-xs text-gray-400 mt-0.5">
                    {t('Hạn chót thanh toán:')} <strong className="text-amber-400 font-mono">
                      {new Date(currentBill.due_date).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                    </strong>
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5">
                    {isEn ? 'Updated:' : 'Cập nhật lúc:'} {currentTime.toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    {t('Đơn vị quản lý thu:')} <strong className="text-gray-200">{t('Ban Quản Lý Chung Cư Skyline Smart Residence')}</strong>
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <div className="text-xs uppercase tracking-wider text-gray-400">{t('Tổng Số Tiền Cần Thanh Toán')}</div>
                  <div className="font-serif text-3xl font-bold text-[#C5A880]">
                    {billAmountFormatted} {isEn ? 'VND' : 'đ'}
                  </div>
                  <div className="mt-1 flex items-center justify-start sm:justify-end gap-2 flex-wrap">
                    <span className={`px-2.5 py-0.5 text-[10px] uppercase font-bold font-mono ${currentBill.status === 'Paid'
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-500'
                      : currentBill.payment_status === 'PENDING_VERIFICATION'
                        ? 'bg-[#1C2533] text-[#C5A880] border border-[#C5A880]'
                        : currentBill.status === 'Overdue'
                          ? 'bg-rose-950 text-rose-300 border border-rose-500'
                          : currentBill.status === 'Draft'
                            ? 'bg-gray-800 text-gray-300 border border-gray-600'
                            : 'bg-amber-950 text-amber-300 border border-amber-600'
                      } inline-flex items-center whitespace-nowrap`}>
                      {currentBill.status === 'Paid'
                        ? t('✓ Đã Thanh Toán Hoàn Tất')
                        : currentBill.payment_status === 'PENDING_VERIFICATION'
                          ? t('⏳ Chờ Kế Toán BQL Đối Soát', '⏳ Pending Accounting Verification')
                          : currentBill.status === 'Overdue'
                            ? t('⚠️ Quá Hạn Thanh Toán', '⚠️ Overdue')
                            : currentBill.status === 'Draft'
                              ? t('Dự Thảo Chưa Phát Hành', 'Draft Not Issued')
                              : t('Chờ Thanh Toán')}
                    </span>

                    {currentBill.payment_method && (
                      <span className={`px-2 py-0.5 text-[10px] font-bold uppercase font-mono ${currentBill.payment_method === 'VNPAY'
                        ? 'bg-[#005BAA]/20 text-sky-300 border border-[#005BAA]/50'
                        : currentBill.payment_method === 'VIETQR' || currentBill.payment_method === 'BANK_TRANSFER'
                          ? 'bg-teal-950/70 text-teal-300 border border-teal-500/50'
                          : 'bg-gray-800 text-gray-300 border border-gray-600'
                        } inline-flex items-center whitespace-nowrap`}>
                        {currentBill.payment_method === 'CASH_OFFICE'
                          ? t('Thu Tại Quầy BQL', 'BQL Desk Cash')
                          : currentBill.payment_method === 'VIETQR'
                            ? 'VietQR BIDV'
                            : currentBill.payment_method === 'BANK_TRANSFER'
                              ? t('Chuyển Khoản NH', 'Bank Transfer')
                              : `${t('Qua')} ${currentBill.payment_method}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* BẢNG KÊ CHI TIẾT PHÍ SINH HOẠT TRONG KỲ */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#222B35] pb-2">
                  <h3 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-[#C5A880]" />
                    <span>{t('Bảng Kê Chi Tiết Phí Sinh Hoạt', 'Detailed Statement of Living Expenses')}</span>
                  </h3>
                  <span className="text-[11px] text-gray-400 font-mono">
                    {currentBill.details?.length || 0} {t('khoản mục trong kỳ', 'items in period')}
                  </span>
                </div>

                {/* Bảng kê chi phí thanh lịch, thân thiện cư dân */}
                <div className="overflow-x-auto border border-[#222B35] bg-[#161B22]/60">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#222B35] bg-[#121820] text-[11px] uppercase tracking-wider text-gray-400 font-semibold">
                        <th className="py-3 px-4">{t('Khoản Mục & Diễn Giải', 'Item & Description')}</th>
                        <th className="py-3 px-4 text-center">{t('Chỉ Số / Khối Lượng', 'Usage / Quantity')}</th>
                        <th className="py-3 px-4 text-right">{t('Đơn Giá', 'Unit Price')}</th>
                        <th className="py-3 px-4 text-right">{t('Thành Tiền', 'Amount')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222B35]">
                      {currentBill.details.map((item) => {
                        const isService = !['Electricity', 'Water', 'Management_Fee', 'Parking', 'Internet'].includes(item.service_type);
                        return (
                          <tr key={item.id} className="hover:bg-[#1A222D] transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="p-1.5 bg-[#0D1117] border border-[#2D3748] text-gray-300 shrink-0">
                                  {getItemIcon(item.service_type)}
                                </div>
                                <div>
                                  <div className="font-bold text-white flex items-center gap-2">
                                    <span>{getItemName(item)}</span>
                                    {isService && (
                                      <span className="px-1.5 py-0.5 text-[10px] bg-purple-950/70 border border-purple-500/50 text-purple-300 font-normal inline-flex items-center whitespace-nowrap">
                                        {t('Dịch vụ yêu cầu', 'Requested')}
                                      </span>
                                    )}
                                  </div>
                                  {item.order_date && (
                                    <div className="text-[11px] text-gray-400 mt-0.5">
                                      {t('Ngày sử dụng')}: {item.order_date} {item.booking_ref && `• #${item.booking_ref}`}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center text-gray-300 font-mono">
                              <span className="font-bold text-white">{item.usage}</span>{' '}
                              <span className="text-[11px] text-gray-400">
                                {item.unit || (item.service_type === 'Electricity' ? 'kWh' : item.service_type === 'Water' ? 'm³' : item.service_type === 'Management_Fee' ? 'm²' : t('xe'))}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right text-gray-300 font-mono">
                              {item.unit_price ? `${item.unit_price.toLocaleString('vi-VN')} đ` : '-'}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-sm text-white">
                              {item.total_line_amount.toLocaleString('vi-VN')} đ
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-[#222B35] bg-[#0E131B]">
                        <td colSpan={3} className="py-3 px-4 text-xs text-gray-300">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{t('Tổng cộng bảng kê kỳ này (đã bao gồm thuế GTGT & quỹ vận hành)')}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-base text-[#C5A880]">
                          {currentBill.total_amount.toLocaleString('vi-VN')} đ
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* MINH BẠCH DÒNG TIỀN: TIỀN VỀ ĐÂU & PHÂN BỔ KHOẢN THU - CHI TÒA NHÀ */}
              {(() => {
                const alloc = calculateBillFundAllocation(currentBill);
                const opsAcc = SKYLINE_CASHFLOW_ACCOUNTS.operatingCollectionAccount;
                const amenityAcc = SKYLINE_CASHFLOW_ACCOUNTS.amenityServiceReserveAccount;
                const maintAcc = SKYLINE_CASHFLOW_ACCOUNTS.maintenanceReserveAccount;
                return (
                  <div className="p-4 sm:p-5 bg-[#0E131B] border border-[#C5A880]/40 space-y-4 rounded-none">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#1E293B] pb-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#C5A880] flex items-center gap-2">
                          <PieChart className="w-4 h-4" />
                          <span>{t('Tiền Phí Của Bạn Được Dùng Như Thế Nào?', 'How Your Payment Is Used')}</span>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {t(
                            `Mọi khoản thanh toán qua VNPAY hoặc VietQR đều về tài khoản chung cư tại ${opsAcc.bankShortName} (${opsAcc.accountNumber}) và được chia rõ ràng vào 3 phần:`,
                            `Every VNPAY or VietQR payment settles into Skyline's ${opsAcc.bankShortName} account (${opsAcc.accountNumber}) and is clearly divided into 3 parts:`
                          )}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 shrink-0 self-start sm:self-center inline-flex items-center whitespace-nowrap">
                        {t('✓ Minh bạch từng khoản thu chi', '✓ Clear & Transparent Breakdown')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      {/* Khoản 1: Thu hộ - Chi hộ Nhà nước & Viễn thông */}
                      <div className="p-3.5 bg-[#141B24] border border-cyan-500/35 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase text-cyan-300 flex items-center gap-1.5">
                            <Droplets className="w-3.5 h-3.5" />
                            {t('1. Tiền Điện, Nước & Mạng', '1. Electricity, Water & Internet')}
                          </span>
                          <span className="font-mono text-[10.5px] font-bold text-cyan-400">
                            {alloc.stateUtilitiesPercent + alloc.taxesAndTelecomPercent}%
                          </span>
                        </div>
                        <div className="text-base font-bold font-mono text-white">
                          {(alloc.stateUtilitiesAmount + alloc.taxesAndTelecomAmount).toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                        </div>
                        <div className="text-[11px] text-gray-300 leading-relaxed">
                          {t(
                            'Trả đủ 100% cho Điện lực (EVN), Cấp nước (SAWACO) và nhà mạng (VNPT) đúng theo số đồng hồ bạn đã dùng.',
                            'Paid 100% directly to EVN Power, SAWACO Water, and VNPT Internet based on your actual meter usage.'
                          )}
                        </div>
                      </div>

                      {/* Khoản 2: Quỹ vận hành thường xuyên */}
                      <div className="p-3.5 bg-[#141B24] border border-emerald-500/35 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase text-emerald-300 flex items-center gap-1.5">
                            <Building className="w-3.5 h-3.5" />
                            {t('2. Chăm Sóc & Vận Hành Tòa Nhà', '2. Daily Building Care')}
                          </span>
                          <span className="font-mono text-[10.5px] font-bold text-emerald-400">
                            {alloc.operationsPercent}%
                          </span>
                        </div>
                        <div className="text-base font-bold font-mono text-emerald-400">
                          {alloc.operationsAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                        </div>
                        <div className="text-[11px] text-gray-300 leading-relaxed">
                          {t(
                            `Giữ tại ${opsAcc.bankShortName} #${opsAcc.accountNumber} để trả lương bảo vệ 24/7 (35%), vệ sinh & cây xanh (28%), điện thang máy & hành lang (22%), lễ tân hỗ trợ cư dân (15%).`,
                            `Held in ${opsAcc.bankShortName} #${opsAcc.accountNumber} for 24/7 security (35%), cleaning & gardens (28%), lift & hallway power (22%), and resident front desk (15%).`
                          )}
                        </div>
                      </div>

                      {/* Khoản 3: Quỹ duy trì tiện ích, dịch vụ & bảo trì chung cư */}
                      <div className="p-3.5 bg-[#141B24] border border-[#C5A880]/40 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase text-[#E2C9A5] flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {t('3. Quỹ Duy Trì Tiện Ích & Bảo Trì', '3. Amenities & Upkeep Fund')}
                          </span>
                          <span className="font-mono text-[10.5px] font-bold text-[#C5A880]">
                            {alloc.maintenancePercent}%
                          </span>
                        </div>
                        <div className="text-base font-bold font-mono text-[#E2C9A5]">
                          {alloc.maintenanceAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                        </div>
                        <div className="text-[11px] text-gray-300 leading-relaxed">
                          {t(
                            `Toàn bộ tiền bạn dùng tiện ích/dịch vụ (${alloc.amenityServiceAmount.toLocaleString('vi-VN')} đ) được giữ riêng tại ${amenityAcc.bankShortName} #${amenityAcc.accountNumber}, cùng 12% trích từ phí quản lý (#${maintAcc.accountNumber}) để chăm sóc hồ bơi, BBQ, gym và bảo trì thang máy.`,
                            `100% of your amenity & service fees (${alloc.amenityServiceAmount.toLocaleString('en-US')} VND) stay in ${amenityAcc.bankShortName} #${amenityAcc.accountNumber}, plus 12% from management fees (#${maintAcc.accountNumber}) to keep pools, BBQ, gym, and elevators in top shape.`
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* KHỐI HÀNH ĐỘNG THANH TOÁN CHUẨN NGHIỆP VỤ THEO TỪNG TRẠNG THÁI HÓA ĐƠN */}
              {(() => {
                const rejectedNotice =
                  currentBill.last_payment_error && currentBill.last_payment_error.startsWith('Admin rejected claim:')
                    ? currentBill.last_payment_error.replace('Admin rejected claim:', '').trim()
                    : null;

                if (currentBill.status === 'Paid') {
                  return (
                    <div className="p-5 bg-[#121820] border border-emerald-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <h4 className="font-serif font-bold text-white text-sm">
                            {t('Hóa Đơn Đã Được Thanh Toán & Ghi Sổ Thu Hoàn Tất', 'Invoice Settled & Recorded in Building Ledger')}
                          </h4>
                          <p className="text-[11px] text-emerald-300">
                            {currentBill.payment_method ? `${t('Kênh thu:')} ${currentBill.payment_method}` : ''}
                            {currentBill.paid_at ? ` • ${t('Thời điểm gạch nợ:')} ${new Date(currentBill.paid_at).toLocaleString('vi-VN')}` : ''}
                            {currentBill.transaction_ref ? ` • ${t('Mã chứng từ:')} #${currentBill.transaction_ref}` : ''}
                          </p>
                          <p className="text-[11px] text-gray-400">
                            {isEn
                              ? `Beneficiary Account: ${SKYLINE_BANK_INFO.accountHolder} (${SKYLINE_BANK_INFO.bankShortName} ${SKYLINE_BANK_INFO.accountNumber})`
                              : `Đơn vị nhận tiền: ${SKYLINE_BANK_INFO.accountHolder} (${SKYLINE_BANK_INFO.bankShortName} - STK ${SKYLINE_BANK_INFO.accountNumber})`}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleExportInvoicePdf(currentBill)}
                        disabled={isExportingInvoicePdf}
                        className="px-4 py-2.5 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-200 text-xs font-semibold uppercase tracking-wider transition-all flex items-center gap-2 self-start sm:self-auto"
                      >
                        {isExportingInvoicePdf ? (
                          <RefreshCw className="w-4 h-4 animate-spin text-[#C5A880]" />
                        ) : (
                          <Download className="w-4 h-4 text-[#C5A880]" />
                        )}
                        <span>{t('Tải Phiếu Thu PDF')}</span>
                      </button>
                    </div>
                  );
                }

                if (currentBill.status === 'Draft') {
                  return (
                    <div className="p-4 bg-[#141B24] border border-[#2D3748] text-xs text-gray-300 flex items-center gap-3">
                      <Clock className="w-4 h-4 text-gray-400 shrink-0" />
                      <span>
                        {t(
                          'Bảng kê này đang ở trạng thái Dự thảo chờ Kế toán Ban Quản Lý chốt chỉ số và phát hành chính thức. Bạn chưa cần thanh toán lúc này.',
                          'This statement is currently in Draft pending final meter verification by Management. Payment is not open yet.'
                        )}
                      </span>
                    </div>
                  );
                }

                return (
                  <div className="p-5 bg-gradient-to-r from-[#121820] to-[#161B22] border border-[#C5A880]/60 space-y-4 shadow-xl">
                    {/* Thông báo nếu đang chờ Kế toán BQL đối soát chuyển khoản VietQR */}
                    {currentBill.payment_status === 'PENDING_VERIFICATION' && (
                      <div className="p-3.5 bg-[#1C2533] border border-[#C5A880] text-xs text-gray-200 flex items-start gap-2.5">
                        <Clock className="w-4 h-4 text-[#C5A880] shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="font-bold text-[#E2C9A5]">
                            {t('Đang chờ Kế toán Ban Quản Lý đối soát sao kê chuyển khoản VietQR', 'Awaiting Accounting Verification for VietQR Transfer')}
                          </div>
                          <p className="text-[11px] text-gray-300">
                            {isEn
                              ? `You reported a bank transfer to ${SKYLINE_BANK_INFO.bankShortName} ${SKYLINE_BANK_INFO.accountNumber}. Once Accounting matches the statement, this bill will switch to Paid. If you have not transferred yet, you can still pay instantly via VNPAY below.`
                              : `Hệ thống đã ghi nhận thông báo chuyển khoản về TK ${SKYLINE_BANK_INFO.bankShortName} ${SKYLINE_BANK_INFO.accountNumber}. Ngay khi Kế toán đối chiếu sao kê khớp số tiền, hóa đơn sẽ tự chuyển sang Đã thanh toán. (Nếu chưa chuyển khoản, bạn vẫn có thể thanh toán gạch nợ tức thời qua VNPAY bên dưới).`}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Thông báo nếu yêu cầu chuyển khoản trước đó bị Kế toán từ chối */}
                    {rejectedNotice && currentBill.payment_status !== 'PENDING_VERIFICATION' && (
                      <div className="p-3.5 bg-rose-950/50 border border-rose-500/70 text-xs text-rose-200 flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold text-rose-300">
                            {t('Phản hồi đối soát từ Kế toán Ban Quản Lý:', 'Accounting Verification Notice:')}
                          </div>
                          <p className="text-[11px] mt-0.5">{rejectedNotice}</p>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-3">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[#C5A880] flex items-center gap-2">
                          <CreditCard className="w-4 h-4" />
                          <span>{t('Chọn Kênh Thanh Toán Phí Căn Hộ', 'Select Payment Channel')}</span>
                        </div>
                        <p className="text-[11px] text-gray-300 mt-0.5">
                          {isEn
                            ? `Beneficiary: ${SKYLINE_BANK_INFO.accountHolder} (${SKYLINE_BANK_INFO.bankShortName} • Acc: ${SKYLINE_BANK_INFO.accountNumber})`
                            : `Tài khoản thụ hưởng BQL: ${SKYLINE_BANK_INFO.accountHolder} (${SKYLINE_BANK_INFO.bankShortName} • STK: ${SKYLINE_BANK_INFO.accountNumber})`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-emerald-400 bg-emerald-950/80 border border-emerald-500/40 px-2 py-0.5 font-mono inline-flex items-center whitespace-nowrap">
                          ✓ {t('VNPAY Gạch Nợ Tự Động • VietQR Đối Soát Sao Kê', 'VNPAY Instant • VietQR Verified')}
                        </span>
                      </div>
                    </div>

                    {/* Các nút bấm thanh toán chính */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {/* Kênh 1: Chuyển tiếp cổng VNPAY */}
                      <button
                        type="button"
                        onClick={() => handleOpenVnpaySandbox()}
                        disabled={isRedirectingVnpay}
                        className="p-4 bg-[#C5A880] hover:bg-[#D4BC96] text-[#0D1117] transition-all flex items-center justify-between shadow-lg group text-left cursor-pointer disabled:opacity-75"
                      >
                        <div className="space-y-1">
                          <div className="font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                            {isRedirectingVnpay ? (
                              <RefreshCw className="w-4 h-4 animate-spin text-[#0D1117]" />
                            ) : (
                              <CreditCard className="w-4 h-4 text-[#0D1117]" />
                            )}
                            <span>{isRedirectingVnpay ? t('Đang kết nối cổng VNPAY...') : t('Thanh Toán Qua Cổng VNPAY (Gạch Nợ Ngay)')}</span>
                          </div>
                          <div className="text-[11px] text-[#222B35] font-medium">
                            {t('Thẻ ATM nội địa, VNPAY-QR, Thẻ Quốc tế • Gạch nợ tự động ngay sau khi xác thực')}
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 shrink-0 text-[#0D1117] group-hover:translate-x-0.5 transition-transform" />
                      </button>

                      {/* Kênh 2: Quét mã VietQR 24/7 */}
                      <button
                        type="button"
                        onClick={() => setShowVietQrModal(true)}
                        className="p-4 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-white transition-all flex items-center justify-between shadow text-left cursor-pointer group"
                      >
                        <div className="space-y-1">
                          <div className="font-bold text-xs uppercase tracking-wider text-[#C5A880] flex items-center gap-2">
                            <QrCode className="w-4 h-4" />
                            <span>
                              {currentBill.payment_status === 'PENDING_VERIFICATION'
                                ? t('Xem Lại Mã Chuyển Khoản VietQR BIDV')
                                : t('Chuyển Khoản VietQR Napas 24/7')}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-300">
                            {t('Chuyển thẳng vào TK chuyên thu BIDV của BQL • Kế toán đối soát sao kê & cấp phiếu thu')}
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0 text-gray-400 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : null}
        </div>
      )}

    </>
  );
}
