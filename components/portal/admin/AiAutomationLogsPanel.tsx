'use client';

import React, { useMemo, useState } from 'react';
import { Bot, CheckCircle2, RefreshCw, Sparkles, Clock } from 'lucide-react';
import { useLanguage } from '@/lib/languageContext';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';

interface AiLogEntry {
  id: string;
  feature: string;
  entity_type: string;
  entity_id: string;
  input_summary: string;
  output: Record<string, unknown>;
  confidence: number | null;
  applied: boolean;
  fallback: boolean;
  created_at: string;
}

const FEATURE_LABELS: Record<string, { vi: string; en: string }> = {
  ticket_triage: { vi: 'Điều Phối Sự Cố AI', en: 'AI Issue Dispatch' },
  bill_anomaly_scan: { vi: 'Rà Soát Hóa Đơn Định Kỳ', en: 'Scheduled Bill Check' },
  debt_reminder: { vi: 'Soạn Nhắc Phí AI', en: 'AI Payment Reminder' },
  debt_reminder_sent: { vi: 'Đã Gửi Nhắc Phí', en: 'Payment Reminder Sent' },
  vietqr_reconcile: { vi: 'Đối Soát Chuyển Khoản AI', en: 'AI Transfer Verification' },
  sepay_webhook: { vi: 'Tự Động Xác Nhận Thanh Toán', en: 'Auto Payment Settlement' },
  visitor_anomaly_scan: { vi: 'Quét Bất Thường Khách Thăm AI', en: 'AI Visitor Security Scan' },
  visitor_overstay_reminder_sent: { vi: 'Đã Gửi Nhắc Khách Quá Giờ AI', en: 'AI Overstay Reminder Sent' },
};

function formatOutputSummary(output: Record<string, unknown> | null | undefined, isEn = false): string {
  if (!output || typeof output !== 'object') return '—';
  if (typeof output.reason === 'string' && output.reason.trim()) return output.reason;
  if (typeof output.explanation === 'string' && output.explanation.trim()) return output.explanation;
  if (typeof output.category === 'string') {
    const urg = output.urgency ? ` · ${String(output.urgency)}` : '';
    const tech = output.technicianId ? ` → ${String(output.technicianId)}` : '';
    return `${output.category}${urg}${tech}`;
  }
  if (typeof output.transactionRef === 'string') {
    return `${String(output.gateway || (isEn ? 'Bank Transfer' : 'Chuyển khoản'))} · ${output.transactionRef}`;
  }
  if (typeof output.apt_code === 'string' && typeof output.amount === 'number') {
    return isEn
      ? `Unit ${output.apt_code} · ${output.amount.toLocaleString('en-US')} VND`
      : `Căn ${output.apt_code} · ${output.amount.toLocaleString('vi-VN')} đ`;
  }
  return isEn ? 'Automated task completed' : 'Đã hoàn tất xử lý tự động';
}

export default function AiAutomationLogsPanel() {
  const { t, isEn } = useLanguage();
  const [featureFilter, setFeatureFilter] = useState<string>('ALL');

  const { data, loading, error, retry } = useAsyncResource<{
    logs: AiLogEntry[];
    stats: { total: number; appliedCount: number; fallbackCount: number };
  }>(async () => {
    const res = await fetch('/api/ai/logs?limit=30', { credentials: 'include' });
    if (!res.ok) throw new Error('Không thể tải nhật ký tự động hóa AI');
    return res.json();
  }, []);

  const logs = useMemo(() => {
    const list = data?.logs || [];
    if (featureFilter === 'ALL') return list;
    return list.filter((l) => l.feature === featureFilter);
  }, [data, featureFilter]);

  const stats = data?.stats || { total: 0, appliedCount: 0, fallbackCount: 0 };

  return (
    <div className="bg-[#121820] border border-[#222B35] p-4 space-y-3 rounded-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#C5A880]">
            <Bot className="w-4 h-4" />
            <span>{t('Nhật Ký Tự Động Hóa AI', 'AI Automation Activity Log')}</span>
          </div>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {t(
              'Ghi nhận toàn bộ tác vụ tự động: điều phối kỹ thuật, rà soát hóa đơn, nhắc phí & xác nhận thanh toán.',
              'Tracks all automated operations: technical dispatch, bill checks, reminders & payment confirmations.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-2.5 py-1 bg-[#0E131B] border border-[#222B35] text-[11px] font-mono text-gray-300">
            {t('Tổng:', 'Total:')} <strong className="text-white">{stats.total}</strong> ·{' '}
            <span className="text-emerald-400">
              {t('Tự động áp dụng:', 'Applied:')} <strong>{stats.appliedCount}</strong>
            </span>
          </div>

          <select
            value={featureFilter}
            onChange={(e) => setFeatureFilter(e.target.value)}
            className="px-2.5 py-1 bg-[#0E131B] border border-[#222B35] focus:border-[#C5A880] text-xs text-white outline-none rounded-none"
          >
            <option value="ALL">{t('Tất cả tác vụ AI', 'All AI Features')}</option>
            {Object.entries(FEATURE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {isEn ? label.en : label.vi}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={retry}
            className="p-1.5 bg-[#0E131B] hover:bg-[#161E29] border border-[#222B35] hover:border-[#C5A880] text-gray-300 hover:text-white transition-colors rounded-none cursor-pointer"
            title={t('Làm mới', 'Refresh')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error ? (
        <div className="py-6 text-center text-xs text-rose-300">{error}</div>
      ) : logs.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-500">
          {loading
            ? t('Đang tải nhật ký AI...', 'Loading AI audit logs...')
            : t('Chưa có nhật ký AI nào được ghi nhận.', 'No AI automation logs recorded yet.')}
        </div>
      ) : (
        <div className="divide-y divide-[#1E2633] max-h-72 overflow-y-auto pr-1">
          {logs.slice(0, 12).map((log) => {
            const labelObj = FEATURE_LABELS[log.feature];
            const featureText = labelObj
              ? isEn
                ? labelObj.en
                : labelObj.vi
              : log.feature;

            return (
              <div
                key={log.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 bg-[#C5A880]/15 border border-[#C5A880]/40 text-[#E2C9A5] text-[10px] font-bold uppercase rounded-none">
                      <Sparkles className="w-3 h-3" />
                      {featureText}
                    </span>
                    <span className="font-mono text-[11px] text-white font-semibold">
                      {(log.entity_type === 'bill' ? t('Hóa đơn', 'Bill') : log.entity_type === 'ticket' ? t('Phiếu', 'Ticket') : log.entity_type.toUpperCase())} #{log.entity_id}
                    </span>
                    {log.applied && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-0.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono rounded-none">
                        <CheckCircle2 className="w-3 h-3" />
                        {t('Đã áp dụng', 'Applied')}
                      </span>
                    )}
                    {log.fallback && (
                      <span className="inline-flex items-center whitespace-nowrap px-1.5 py-0.5 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono rounded-none">
                        {t('Dự phòng', 'Backup')}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-gray-300 truncate">
                    {formatOutputSummary(log.output, isEn)}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-[10px] font-mono text-gray-400 shrink-0">
                  {typeof log.confidence === 'number' && (
                    <span className="text-[#C5A880]">
                      {Math.round(log.confidence * 100)}% {t('tin cậy', 'conf')}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(log.created_at).toLocaleString(isEn ? 'en-US' : 'vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
