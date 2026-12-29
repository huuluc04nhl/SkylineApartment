'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Send,
  RefreshCw,
  Receipt,
  Wrench,
  ShieldAlert,
  Activity,
  ArrowRight,
  TrendingUp,
  Car,
  AlertTriangle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '@/lib/languageContext';
import AiMessageFormatter from '@/components/portal/shared/AiMessageFormatter';
import type { AdminOperationalSnapshot } from '@/app/api/ai/admin-analytics/route';

interface AdminAiAnalyticsProps {
  onNavigate?: (moduleId: string) => void;
}

interface AnalyticsEntry {
  id: string;
  question: string;
  topicLabel: string;
  answer: string;
  table?: {
    headers: string[];
    rows: (string | number)[][];
  };
  timestamp: string;
}

export default function AdminAiAnalytics({ onNavigate }: AdminAiAnalyticsProps) {
  const { t, isEn } = useLanguage();
  const [snapshot, setSnapshot] = useState<AdminOperationalSnapshot | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(true);
  const [question, setQuestion] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [entries, setEntries] = useState<AnalyticsEntry[]>([]);

  const loadSnapshot = useCallback(async () => {
    setLoadingSnapshot(true);
    try {
      const res = await fetch('/api/ai/admin-analytics', { credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data.snapshot) {
        setSnapshot(data.snapshot);
      }
    } catch (err) {
      console.warn('Load admin AI snapshot error:', err);
    } finally {
      setLoadingSnapshot(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const quickTopics = isEn
    ? [
        {
          label: 'Daily Operations & Risk Brief',
          question: 'Summarize today building operations across BS-07 to BS-10 and highlight top risks needing Management action.',
        },
        {
          label: 'Tower Receivables & Overdue Units',
          question: 'Analyze billing collection rates across BS-07 to BS-10 and list top overdue apartments to follow up first.',
        },
        {
          label: 'Maintenance Backlog & Technician Load',
          question: 'Evaluate current maintenance ticket backlog, urgent categories, and technician workload distribution.',
        },
        {
          label: 'Security, Parking & Equipment Health',
          question: 'Audit lobby visitor overstays, pending resident verifications, parking occupancy, and building equipment alerts.',
        },
      ]
    : [
        {
          label: 'Tổng Hợp Vận Hành & Rủi Ro Hôm Nay',
          question: 'Tổng hợp tình hình vận hành 4 tòa BS-07 đến BS-10 hôm nay và chỉ ra các điểm rủi ro Ban Quản Lý cần xử lý trước.',
        },
        {
          label: 'Công Nợ 4 Tòa & Căn Cần Nhắc Phí',
          question: 'Phân tích tỷ lệ thu phí các tòa BS-07 đến BS-10 và liệt kê top căn hộ quá hạn cần ưu tiên nhắc phí.',
        },
        {
          label: 'Tồn Đọng Kỹ Thuật & Tải KTV',
          question: 'Đánh giá lượng phiếu sửa chữa đang tồn đọng, nhóm sự cố nổi bật và phân bổ tải công việc kỹ thuật viên.',
        },
        {
          label: 'An Ninh Khách, Bãi Xe & Thiết Bị',
          question: 'Kiểm tra tình hình khách thăm quá giờ, hồ sơ định danh chờ duyệt, tỷ lệ bãi đỗ xe và cảnh báo thiết bị tòa nhà.',
        },
      ];

  const handleAnalyze = async (customQuestion?: string) => {
    const q = (customQuestion ?? question).trim();
    if (!q || isAnalyzing) return;

    if (!customQuestion) setQuestion('');
    setIsAnalyzing(true);
    setErrorMsg(null);

    const history = entries.slice(-3).flatMap((item) => [
      { role: 'user' as const, text: item.question },
      { role: 'assistant' as const, text: item.answer },
    ]);

    try {
      const res = await fetch('/api/ai/admin-analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          question: q,
          lang: isEn ? 'en' : 'vi',
          history,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.message ||
            (isEn ? 'Unable to complete AI analysis right now.' : 'Không thể hoàn tất phân tích AI lúc này.')
        );
      }
      if (data.snapshot) setSnapshot(data.snapshot);

      const newEntry: AnalyticsEntry = {
        id: `bql-ai-${Date.now()}`,
        question: q,
        topicLabel: data.topicLabel || (isEn ? 'Management AI Analysis' : 'Phân Tích Vận Hành BQL'),
        answer: data.answer,
        table: data.table,
        timestamp: new Date().toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setEntries((prev) => [newEntry, ...prev]);
    } catch (err: unknown) {
      setErrorMsg(
        (err instanceof Error ? err.message : String(err)) ||
          (isEn ? 'Connection error during analysis.' : 'Lỗi kết nối khi phân tích dữ liệu.')
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const fmtMoney = (n: number) =>
    isEn ? `${Math.round(n).toLocaleString('en-US')} VND` : `${Math.round(n).toLocaleString('vi-VN')} đ`;

  const activeTicketCount = snapshot
    ? snapshot.maintenance.openCount + snapshot.maintenance.assignedCount + snapshot.maintenance.inProgressCount
    : 0;

  return (
    <div className="space-y-6 animate-fadeIn select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold font-mono flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            {t('TRUNG TÂM PHÂN TÍCH ĐIỀU HÀNH • BAN QUẢN LÝ SKYLINE', 'OPERATIONS INTELLIGENCE • SKYLINE MANAGEMENT')}
          </div>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-1">
            {t('Phân Tích AI Ban Quản Lý', 'Management AI Analytics')}
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {t(
              'Phân tích chuyên sâu tài chính, tồn đọng kỹ thuật, an ninh sảnh, bãi đỗ xe và thiết bị toàn khu The Tropical (BS-07 đến BS-10).',
              'Dedicated management insights across billing receivables, maintenance workload, lobby security, parking, and equipment health.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={loadSnapshot}
          disabled={loadingSnapshot}
          className="px-3.5 py-2 bg-[#141B24] hover:bg-[#1C2533] border border-[#C5A880]/50 text-[#C5A880] hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors self-start sm:self-auto cursor-pointer rounded-none"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingSnapshot ? 'animate-spin' : ''}`} />
          <span>{t('Cập Nhật Số Liệu', 'Refresh Figures')}</span>
        </button>
      </div>

      {/* 4 Executive Snapshot Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate?.('admin-billing')}
          className="p-4 bg-[#0E131B] border border-[#222B35] hover:border-[#C5A880]/70 text-left space-y-2 transition-colors cursor-pointer rounded-none group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1.5 font-semibold text-[#C5A880]">
              <Receipt className="w-4 h-4" />
              {t('Công Nợ Cần Thu', 'Outstanding Receivables')}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
          </div>
          <div className="text-xl font-serif font-bold text-white">
            {snapshot ? fmtMoney(snapshot.finance.totalOutstanding) : '—'}
          </div>
          <div className="text-[11px] text-gray-400 font-mono">
            {snapshot
              ? t(
                  `Tỷ lệ thu ${snapshot.finance.collectionRatePct}% • ${snapshot.finance.unpaidBillsCount} hóa đơn chưa thu`,
                  `${snapshot.finance.collectionRatePct}% collected • ${snapshot.finance.unpaidBillsCount} unpaid`
                )
              : t('Đang đồng bộ...', 'Loading...')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('admin-kanban')}
          className="p-4 bg-[#0E131B] border border-[#222B35] hover:border-[#C5A880]/70 text-left space-y-2 transition-colors cursor-pointer rounded-none group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1.5 font-semibold text-amber-400">
              <Wrench className="w-4 h-4" />
              {t('Phiếu Kỹ Thuật Đang Mở', 'Active Maintenance')}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
          </div>
          <div className="text-xl font-serif font-bold text-white">
            {snapshot ? `${activeTicketCount} ${t('phiếu', 'tickets')}` : '—'}
          </div>
          <div className="text-[11px] text-gray-400 font-mono">
            {snapshot
              ? t(
                  `${snapshot.maintenance.techniciansAvailable}/${snapshot.maintenance.techniciansTotal} KTV sẵn sàng • ${snapshot.maintenance.urgentOpenCount} ưu tiên cao`,
                  `${snapshot.maintenance.techniciansAvailable}/${snapshot.maintenance.techniciansTotal} techs free • ${snapshot.maintenance.urgentOpenCount} urgent`
                )
              : t('Đang đồng bộ...', 'Loading...')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('admin-visitors')}
          className="p-4 bg-[#0E131B] border border-[#222B35] hover:border-[#C5A880]/70 text-left space-y-2 transition-colors cursor-pointer rounded-none group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1.5 font-semibold text-emerald-400">
              <ShieldAlert className="w-4 h-4" />
              {t('An Ninh & Hồ Sơ Duyệt', 'Security & Reviews')}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
          </div>
          <div className="text-xl font-serif font-bold text-white">
            {snapshot
              ? `${snapshot.occupancyAndSecurity.visitorsInsideCount} ${t('khách trong tòa', 'guests inside')}`
              : '—'}
          </div>
          <div className="text-[11px] text-gray-400 font-mono">
            {snapshot
              ? t(
                  `${snapshot.occupancyAndSecurity.visitorsOverstayCount} quá giờ • ${snapshot.occupancyAndSecurity.pendingEkycCount} hồ sơ chờ duyệt`,
                  `${snapshot.occupancyAndSecurity.visitorsOverstayCount} overstay • ${snapshot.occupancyAndSecurity.pendingEkycCount} pending IDs`
                )
              : t('Đang đồng bộ...', 'Loading...')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate?.('admin-devices')}
          className="p-4 bg-[#0E131B] border border-[#222B35] hover:border-[#C5A880]/70 text-left space-y-2 transition-colors cursor-pointer rounded-none group"
        >
          <div className="flex items-center justify-between text-xs text-gray-400">
            <span className="flex items-center gap-1.5 font-semibold text-cyan-400">
              <Activity className="w-4 h-4" />
              {t('Thiết Bị & Bãi Đỗ Xe', 'Equipment & Parking')}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880]" />
          </div>
          <div className="text-xl font-serif font-bold text-white">
            {snapshot ? `${snapshot.infrastructure.parkingOccupancyPct}% ${t('bãi xe', 'parking')}` : '—'}
          </div>
          <div className="text-[11px] text-gray-400 font-mono">
            {snapshot
              ? t(
                  `Còn ${snapshot.infrastructure.parkingAvailable} chỗ • ${snapshot.infrastructure.devicesWarningOrError} thiết bị cảnh báo`,
                  `${snapshot.infrastructure.parkingAvailable} bays free • ${snapshot.infrastructure.devicesWarningOrError} device alerts`
                )
              : t('Đang đồng bộ...', 'Loading...')}
          </div>
        </button>
      </div>

      {/* Main BQL AI Analyst Workspace */}
      <div className="bg-[#0E131B] border border-[#C5A880]/40 p-5 sm:p-6 space-y-5 min-h-[460px] flex flex-col rounded-none">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222B35] pb-3.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#C5A880]" />
            <h3 className="font-serif text-base sm:text-lg font-bold text-white">
              {t('Hỏi Đáp & Phân Tích Chuyên Sâu Cho Ban Quản Lý', 'Ask Management AI Analyst')}
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[10.5px] font-mono text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('Dữ liệu thời gian thực toàn 4 tòa', 'Live 4-tower operational data')}
            </span>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={() => setEntries([])}
                className="px-2.5 py-1 bg-[#141B24] hover:bg-[#1C2533] border border-[#2A3441] hover:border-rose-400/60 text-[10.5px] text-gray-300 hover:text-rose-300 flex items-center gap-1 transition-colors cursor-pointer rounded-none"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('Xóa kết quả', 'Clear')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick BQL Topics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {quickTopics.map((item, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isAnalyzing}
              onClick={() => handleAnalyze(item.question)}
              className="p-3 bg-[#141B24] hover:bg-[#1B2431] border border-[#222B35] hover:border-[#C5A880]/70 text-left transition-all cursor-pointer rounded-none disabled:opacity-50"
            >
              <div className="text-xs font-bold text-[#C5A880] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-1 line-clamp-2">{item.question}</div>
            </button>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAnalyze();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              isEn
                ? 'Ask about tower receivables, technician bottlenecks, overstay visitors, parking capacity...'
                : 'Nhập câu hỏi điều hành (VD: Tòa nào thu phí chậm nhất? Kỹ thuật viên nào đang quá tải? Có khách quá giờ không?)'
            }
            className="flex-1 bg-[#141B24] border border-[#2A3441] focus:border-[#C5A880] px-4 py-2.5 text-xs text-white placeholder-gray-500 outline-none rounded-none"
          />
          <button
            type="submit"
            disabled={isAnalyzing || !question.trim()}
            className="px-5 py-2.5 bg-[#C5A880] hover:bg-white text-[#0A0E14] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer rounded-none shrink-0"
          >
            {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{isAnalyzing ? t('Đang Phân Tích...', 'Analyzing...') : t('Phân Tích AI', 'Run Analysis')}</span>
          </button>
        </form>

        {errorMsg && (
          <div className="p-3 bg-rose-950/50 border border-rose-500/70 text-rose-200 text-xs flex items-center gap-2 rounded-none">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Analysis Results Feed */}
        {entries.length > 0 ? (
          <div className="space-y-4 pt-2">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="p-4 bg-[#141B24] border border-[#253042] space-y-3 rounded-none"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222B35] pb-2">
                  <div className="text-xs font-bold text-white">{entry.question}</div>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="px-2 py-0.5 bg-[#C5A880]/15 border border-[#C5A880]/40 text-[#C5A880]">
                      {entry.topicLabel}
                    </span>
                    <span className="text-gray-400">{entry.timestamp}</span>
                  </div>
                </div>

                <div className="text-xs sm:text-[13px] text-gray-200 leading-relaxed">
                  <AiMessageFormatter content={entry.answer} isUser={false} />
                </div>

                {entry.table && entry.table.rows.length > 0 && (
                  <div className="overflow-x-auto border border-[#222B35]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0A0E14] text-[#C5A880] uppercase font-mono text-[10px] border-b border-[#222B35]">
                        <tr>
                          {entry.table.headers.map((h, i) => (
                            <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1F2937] font-mono">
                        {entry.table.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-[#1A2330] transition-colors">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 text-gray-200 whitespace-nowrap">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 sm:p-12 bg-[#121820] border border-dashed border-[#2A3441] text-center space-y-2 rounded-none">
            <Car className="w-6 h-6 text-[#C5A880]/70 mx-auto" />
            <div className="text-sm font-semibold text-gray-200">
              {t('Chọn 1 chuyên đề phía trên hoặc đặt câu hỏi vận hành bất kỳ', 'Pick a topic above or ask any operational question')}
            </div>
            <p className="text-xs text-gray-400 max-w-xl mx-auto">
              {t(
                'Khu vực này tách biệt hoàn toàn với Trợ lý Cư dân — chỉ phân tích dữ liệu quản trị toàn khu dành riêng cho Ban Quản Lý.',
                'Completely separate from the Resident Concierge — built exclusively for building-wide Management analytics.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
