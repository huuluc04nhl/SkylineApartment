'use client';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';

import React from 'react';
import { 
  Sparkles, 
  X, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  Droplets, 
  Zap, 
  Building, 
  ShieldCheck, 
  Calendar, 
  ArrowRight, 
  Info,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { useLanguage } from '@/lib/languageContext';

export interface InvoiceExplanationData {
  summary: string;
  comparison3Periods: Array<{
    id?: string;
    period: string;
    totalAmount: number;
    status: string;
    electricUsage?: number;
    waterUsage?: number;
    managementFee?: number;
  }>;
  highlights: Array<{
    category: string;
    changePercent: number;
    reason: string;
    suggestion?: string;
  }>;
  advice: string;
  disclaimer: string;
}

interface InvoiceExplanationModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: InvoiceExplanationData | null;
  isLoading: boolean;
  onOpenAiAssistant?: () => void;
}

export default function InvoiceExplanationModal({
  isOpen,
  onClose,
  data,
  isLoading,
  onOpenAiAssistant,
}: InvoiceExplanationModalProps) {
  useEscapeKey(isOpen, onClose);
  const { t, isEn } = useLanguage();

  if (!isOpen) return null;

  const periods = data?.comparison3Periods || [];
  const latestPeriod = periods[0];
  const prevPeriod = periods[1];
  const totalDelta = latestPeriod && prevPeriod ? latestPeriod.totalAmount - prevPeriod.totalAmount : null;
  const totalDeltaPct =
    latestPeriod && prevPeriod && prevPeriod.totalAmount > 0
      ? Math.round(((latestPeriod.totalAmount - prevPeriod.totalAmount) / prevPeriod.totalAmount) * 100)
      : null;

  const getChangeBadge = (pct: number) => {
    if (pct >= 20) {
      return {
        label: isEn ? `Up ${pct}% • Check` : `Tăng ${pct}% • Cần lưu ý`,
        cls: 'bg-rose-950/70 text-rose-300 border-rose-500/50',
        icon: TrendingUp,
      };
    }
    if (pct > 3) {
      return {
        label: isEn ? `Up ${pct}%` : `Tăng nhẹ +${pct}%`,
        cls: 'bg-amber-950/70 text-amber-300 border-amber-500/50',
        icon: TrendingUp,
      };
    }
    if (pct < -3) {
      return {
        label: isEn ? `Down ${Math.abs(pct)}%` : `Giảm ${Math.abs(pct)}%`,
        cls: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/50',
        icon: TrendingDown,
      };
    }
    return {
      label: isEn ? 'Stable' : 'Ổn định',
      cls: 'bg-[#1A2332] text-gray-300 border-[#2D3748]',
      icon: Minus,
    };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0E14]/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-2xl bg-[#0D1117] border border-[#C5A880]/60 shadow-[0_20px_50px_rgba(0,0,0,0.9)] max-h-[90vh] flex flex-col rounded-none overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-[#222B35] bg-[#121820] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#C5A880]/20 border border-[#C5A880] flex items-center justify-center text-[#C5A880] rounded-none">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <span>{isEn ? 'AI Bill Breakdown' : 'AI Giải Thích Hóa Đơn'}</span>
                {periods.length > 0 && (
                  <span className="px-2 py-0.5 bg-[#C5A880]/20 text-[#C5A880] border border-[#C5A880]/50 text-[10px] font-mono inline-flex items-center whitespace-nowrap">
                    {latestPeriod?.period ? t(latestPeriod.period) : (isEn ? `${periods.length} MONTHS` : `${periods.length} KỲ`)}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-gray-400">
                {isEn
                  ? 'Clear breakdown of what changed and how to save'
                  : 'Tóm tắt dễ hiểu từng khoản tiền và so sánh các tháng gần đây'}
              </p>
            </div>
          </div>

          <button aria-label={isEn ? 'Close' : 'Đóng'}
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-[#1C2533] transition-colors rounded-none"
            title={t('Đóng', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs">
          {isLoading ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-[#C5A880] border-t-transparent animate-spin mx-auto" />
              <p className="text-gray-400 text-xs">
                {isEn ? 'Reviewing your recent bills...' : 'AI đang xem lại các kỳ hóa đơn gần đây...'}
              </p>
            </div>
          ) : data ? (
            <>
              {/* Quick-Glance Strip */}
              {latestPeriod && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-3 bg-[#121820] border border-[#222B35]">
                    <div className="text-[10px] text-gray-400 uppercase font-mono">
                      {isEn ? 'This Month Total' : 'Tổng Tiền Kỳ Này'}
                    </div>
                    <div className="text-base font-serif font-bold text-[#C5A880] mt-0.5">
                      {latestPeriod.totalAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                    </div>
                  </div>

                  <div className="p-3 bg-[#121820] border border-[#222B35]">
                    <div className="text-[10px] text-gray-400 uppercase font-mono">
                      {isEn ? 'Vs. Last Month' : 'So Với Tháng Trước'}
                    </div>
                    <div className={`text-sm font-mono font-bold mt-1 ${
                      totalDelta === null || Math.abs(totalDeltaPct ?? 0) <= 2
                        ? 'text-gray-200'
                        : totalDelta > 0
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}>
                      {totalDelta === null
                        ? (isEn ? 'First bill' : 'Kỳ đầu tiên')
                        : Math.abs(totalDeltaPct ?? 0) <= 2
                        ? (isEn ? 'About the same' : 'Gần như không đổi')
                        : `${totalDelta > 0 ? '+' : '-'}${Math.abs(totalDelta).toLocaleString(isEn ? 'en-US' : 'vi-VN')} ${isEn ? 'VND' : 'đ'} (${totalDelta > 0 ? '+' : ''}${totalDeltaPct}%)`}
                    </div>
                  </div>

                  <div className="p-3 bg-[#121820] border border-[#222B35]">
                    <div className="text-[10px] text-gray-400 uppercase font-mono">
                      {isEn ? 'Payment Status' : 'Trạng Thái'}
                    </div>
                    <div className="mt-1">
                      <span className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase border inline-flex items-center ${
                        latestPeriod.status === 'Paid'
                          ? 'bg-emerald-950 text-emerald-400 border-emerald-500/50'
                          : 'bg-amber-950 text-amber-300 border-amber-500/50'
                      }`}>
                        {latestPeriod.status === 'Paid'
                          ? (isEn ? 'Paid' : 'Đã thanh toán')
                          : (isEn ? 'Pending' : 'Chưa thanh toán')}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Summary Box */}
              <div className="p-4 bg-[#141B24] border border-[#C5A880]/30 space-y-1.5">
                <div className="text-[10px] uppercase font-mono tracking-wider text-[#C5A880] font-bold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Quick Summary' : 'Tóm Tắt Nhanh'}</span>
                </div>
                <p className="text-gray-100 text-xs sm:text-sm leading-relaxed">
                  {data.summary}
                </p>
              </div>

              {/* So Sánh Các Tháng Gần Đây */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs uppercase font-bold tracking-wider text-white flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#C5A880]" />
                    <span>{isEn ? 'Recent Months Comparison' : 'So Sánh Các Tháng Gần Đây'}</span>
                  </h4>
                  {periods.length > 0 && (
                    <span className="text-[10px] text-gray-400 font-mono truncate">
                      {periods.map(p => t(p.period)).join(' · ')}
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto border border-[#222B35]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#121820] text-gray-400 font-mono text-[10px] uppercase border-b border-[#222B35]">
                      <tr>
                        <th className="p-2.5">{isEn ? 'Month' : 'Tháng'}</th>
                        <th className="p-2.5 text-right">{isEn ? 'Electric' : 'Điện'}</th>
                        <th className="p-2.5 text-right">{isEn ? 'Water' : 'Nước'}</th>
                        <th className="p-2.5 text-right">{isEn ? 'Total' : 'Tổng Tiền'}</th>
                        <th className="p-2.5 text-center">{isEn ? 'Status' : 'Trạng Thái'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222B35]">
                      {periods.map((p, idx) => (
                        <tr
                          key={idx}
                          className={`hover:bg-[#161B22] transition-colors ${
                            idx === 0 ? 'bg-[#C5A880]/10 font-medium' : ''
                          }`}
                        >
                          <td className="p-2.5 font-mono text-white flex items-center gap-1.5">
                            {idx === 0 && <span className="w-1.5 h-1.5 bg-[#C5A880] rounded-none inline-block" />}
                            <span>{t(p.period)}</span>
                          </td>
                          <td className="p-2.5 text-right font-mono text-amber-400">
                            {p.electricUsage ? `${p.electricUsage} kWh` : '-'}
                          </td>
                          <td className="p-2.5 text-right font-mono text-cyan-400">
                            {p.waterUsage ? `${p.waterUsage} m³` : '-'}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-white">
                            {p.totalAmount.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
                          </td>
                          <td className="p-2.5 text-center">
                            <span
                              className={`px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase ${
                                p.status === 'Paid'
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/50'
                                  : 'bg-amber-950 text-amber-400 border border-amber-500/50'
                              } inline-flex items-center whitespace-nowrap`}
                            >
                              {p.status === 'Paid' ? (isEn ? 'Paid' : 'Đã nộp ✓') : (isEn ? 'Pending' : 'Chưa nộp')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Chi Tiết Từng Khoản */}
              <div className="space-y-2">
                <h4 className="text-xs uppercase font-bold tracking-wider text-white">
                  {isEn ? 'Breakdown by Item' : 'Chi Tiết Từng Khoản Tiền'}
                </h4>

                <div className="space-y-2.5">
                  {data.highlights.map((h, i) => {
                    const badge = getChangeBadge(h.changePercent);
                    const BadgeIcon = badge.icon;
                    return (
                      <div
                        key={i}
                        className="p-3.5 bg-[#121820] border border-[#222B35] space-y-2 rounded-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-white flex items-center gap-1.5 text-xs sm:text-sm">
                            {h.category.includes('Điện') || h.category.toLowerCase().includes('electric') ? (
                              <Zap className="w-3.5 h-3.5 text-amber-400" />
                            ) : h.category.includes('Nước') || h.category.toLowerCase().includes('water') ? (
                              <Droplets className="w-3.5 h-3.5 text-cyan-400" />
                            ) : (
                              <Building className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <span>{h.category}</span>
                          </div>

                          <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border inline-flex items-center gap-1 whitespace-nowrap ${badge.cls}`}>
                            <BadgeIcon className="w-3 h-3" />
                            <span>{badge.label}</span>
                          </span>
                        </div>

                        <p className="text-gray-200 text-xs leading-relaxed">
                          {h.reason}
                        </p>

                        {h.suggestion && (
                          <div className="text-[11px] text-[#C5A880] pt-1.5 flex items-start gap-1.5 border-t border-[#222B35]">
                            <span className="shrink-0 font-bold">{isEn ? 'Tip:' : 'Gợi ý:'}</span>
                            <span className="text-gray-300">{h.suggestion}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Advice Box */}
              <div className="p-3 bg-emerald-950/30 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{data.advice}</span>
              </div>
            </>
          ) : (
            <div className="py-8 text-center text-gray-500 italic">
              {isEn ? 'No explanation available for this bill.' : 'Chưa có dữ liệu giải thích cho hóa đơn này.'}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#222B35] bg-[#121820] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[10px] text-gray-400">
            {data?.disclaimer || (isEn ? 'AI-generated summary — please verify against your official bill.' : 'Phân tích tự động — vui lòng đối chiếu bảng kê gốc khi cần.')}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenAiAssistant && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiAssistant();
                }}
                className="px-3 py-1.5 bg-[#1C2533] border border-[#C5A880] text-[#C5A880] hover:bg-[#C5A880] hover:text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-colors"
              >
                {isEn ? 'Ask AI Assistant' : 'Hỏi Thêm Trợ Lý AI'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 bg-[#C5A880] text-[#0D1117] hover:bg-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              {isEn ? 'Got It' : 'Đã Hiểu'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

