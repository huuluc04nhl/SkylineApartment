'use client';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';

import React, { useState, useEffect } from 'react';
import { Send, AlertTriangle, ShieldAlert, CheckCircle2, X, RefreshCw, Edit3, ShieldCheck } from 'lucide-react';
import { Bill } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';

interface DebtReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  unpaidBills: Bill[];
  selectedBillId?: string | null;
  onSentSuccess?: (billId: string) => void;
}

export default function DebtReminderModal({
  isOpen,
  onClose,
  unpaidBills,
  selectedBillId,
  onSentSuccess
}: DebtReminderModalProps) {
  const { isEn } = useLanguage();
  useEscapeKey(isOpen, onClose);
  const [activeBillId, setActiveBillId] = useState<string>('');
  const [toneOverride, setToneOverride] = useState<'LEVEL_1_GENTLE' | 'LEVEL_2_STANDARD' | 'LEVEL_3_STRICT' | ''>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [detectedLevel, setDetectedLevel] = useState<string>('LEVEL_1_GENTLE');
  const [levelName, setLevelName] = useState<string>('');
  const [overdueDays, setOverdueDays] = useState<number>(0);
  const [statusMsg, setStatusMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (selectedBillId) {
      setActiveBillId(selectedBillId);
    } else if (unpaidBills.length > 0) {
      setActiveBillId((prev) => prev || unpaidBills[0].id);
    }
  }, [selectedBillId, unpaidBills]);

  useEffect(() => {
    if (activeBillId && isOpen) {
      loadDraft(activeBillId, toneOverride || undefined);
    }
  }, [activeBillId, toneOverride, isOpen]);

  if (!isOpen) return null;

  const loadDraft = async (billId: string, tone?: 'LEVEL_1_GENTLE' | 'LEVEL_2_STANDARD' | 'LEVEL_3_STRICT') => {
    setIsLoading(true);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/billing/debt-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bill_id: billId,
          tone_override: tone,
          ai_draft: true,
          lang: isEn ? 'en' : 'vi',
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Không thể tạo bản nháp');
      }

      setSubject(data.data.draft_subject);
      setBodyText(data.data.draft_body);
      setDetectedLevel(data.data.detected_level);
      setLevelName(data.data.level_name);
      setOverdueDays(data.data.overdue_days);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi kết nối' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendReminder = async () => {
    if (!bodyText.trim() || !activeBillId) return;

    setIsSending(true);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/billing/debt-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          bill_id: activeBillId,
          final_content: `${subject}\n\n${bodyText}`,
          tone_level: detectedLevel
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Không thể gửi thông báo');
      }

      setStatusMsg({ type: 'success', text: data.message || 'Đã gửi thông báo thành công!' });
      if (onSentSuccess) onSentSuccess(activeBillId);

      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Lỗi khi gửi thông báo' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0E14]/80 backdrop-blur-md">
      <div className="bg-[#0E131B] border border-[#C5A880]/60 max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 text-gray-200 space-y-5">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222B35] pb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#C5A880]/10 border border-[#C5A880]/40 text-[#C5A880]">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-serif uppercase tracking-wide">
                {isEn ? 'Personalized Debt Reminder (3 Tone Levels)' : 'Soạn Nhắc Nợ Cá Nhân Hóa (3 Mức Giọng Điệu)'}
              </h2>
              <p className="text-xs text-gray-400">
                {isEn
                  ? 'AI tailors by overdue days • Management must review & edit before sending (NEVER auto-sent)'
                  : 'AI cá nhân hóa theo số ngày quá hạn • BQL bắt buộc duyệt & sửa trước khi gửi (KHÔNG tự động gửi)'}
              </p>
            </div>
          </div>
          <button aria-label={isEn ? 'Close' : 'Đóng'}
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-[#1E2530] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form selection: Căn hộ nợ & Cấp độ giọng điệu */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-mono uppercase text-gray-400 mb-1">
              {isEn ? 'Select Unpaid Apartment' : 'Chọn Căn Hộ Còn Nợ'}
            </label>
            <select
              value={activeBillId}
              onChange={(e) => {
                setActiveBillId(e.target.value);
                setToneOverride('');
              }}
              className="w-full bg-[#161D26] border border-[#2A3441] px-3 py-2 text-xs text-white focus:outline-none focus:border-[#C5A880]"
            >
              {unpaidBills.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.apt_code} - {b.owner_name} ({b.total_amount.toLocaleString('vi-VN')} đ)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-mono uppercase text-gray-400 mb-1">
              {isEn ? 'Tone Level' : 'Cấp Độ Giọng Điệu (Tone)'}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setToneOverride('LEVEL_1_GENTLE')}
                className={`py-1.5 px-2 text-[10px] font-bold border text-center transition-all ${
                  detectedLevel === 'LEVEL_1_GENTLE'
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-500'
                    : 'bg-[#161D26] border-[#2A3441] text-gray-400 hover:text-white'
                }`}
              >
                {isEn ? 'Level 1 (1-5d)' : 'Mức 1 (1-5 ngày)'}
              </button>
              <button
                type="button"
                onClick={() => setToneOverride('LEVEL_2_STANDARD')}
                className={`py-1.5 px-2 text-[10px] font-bold border text-center transition-all ${
                  detectedLevel === 'LEVEL_2_STANDARD'
                    ? 'bg-amber-950 text-amber-300 border-amber-500'
                    : 'bg-[#161D26] border-[#2A3441] text-gray-400 hover:text-white'
                }`}
              >
                {isEn ? 'Level 2 (6-15d)' : 'Mức 2 (6-15 ngày)'}
              </button>
              <button
                type="button"
                onClick={() => setToneOverride('LEVEL_3_STRICT')}
                className={`py-1.5 px-2 text-[10px] font-bold border text-center transition-all ${
                  detectedLevel === 'LEVEL_3_STRICT'
                    ? 'bg-red-950 text-red-300 border-red-500'
                    : 'bg-[#161D26] border-[#2A3441] text-gray-400 hover:text-white'
                }`}
              >
                {isEn ? 'Level 3 (>15d)' : 'Mức 3 (>15 ngày)'}
              </button>
            </div>
          </div>
        </div>

        {/* Current Tone Badge Info */}
        <div className="flex items-center justify-between p-2.5 bg-[#141B24] border border-[#253042] text-xs">
          <div className="flex items-center gap-2">
            <span className="font-mono text-gray-400">{isEn ? 'Status:' : 'Trạng Thái:'}</span>
            <span className={`px-2 py-0.5 text-[10px] font-mono font-bold ${
              detectedLevel === 'LEVEL_3_STRICT'
                ? 'bg-red-950 text-red-400 border border-red-500'
                : detectedLevel === 'LEVEL_2_STANDARD'
                ? 'bg-amber-950 text-amber-400 border border-amber-500'
                : 'bg-emerald-950 text-emerald-400 border border-emerald-500'
            } inline-flex items-center whitespace-nowrap`}>
              {levelName || detectedLevel}
            </span>
          </div>
          <div className="text-gray-400 font-mono text-[11px]">
            {isEn ? 'Actual overdue:' : 'Quá hạn thực tế:'}{' '}
            <strong className="text-white">{overdueDays} {isEn ? 'days' : 'ngày'}</strong>
          </div>
        </div>

        {/* Editor Area */}
        {isLoading ? (
          <div className="p-10 text-center bg-[#131922] border border-[#222B35]">
            <RefreshCw className="w-6 h-6 animate-spin text-[#C5A880] mx-auto mb-2" />
            <p className="text-xs text-gray-400">
              {isEn ? 'AI is analyzing lease terms & drafting notice...' : 'AI đang phân tích hợp đồng & soạn thảo nội dung văn bản...'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-mono uppercase text-gray-400 mb-1">
                {isEn ? 'Notice Subject:' : 'Tiêu Đề Thông Báo:'}
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-[#141B24] border border-[#2A3441] px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-[#C5A880]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-mono uppercase text-gray-400 mb-1">
                {isEn ? 'Draft Content (Editable by Management):' : 'Nội Dung Soạn Thảo (Ban Quản Lý có thể sửa trực tiếp):'}
              </label>
              <textarea
                rows={9}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="w-full bg-[#141B24] border border-[#2A3441] p-3 text-xs text-gray-200 leading-relaxed font-sans focus:outline-none focus:border-[#C5A880] resize-y"
              />
            </div>
          </div>
        )}

        {/* Compliance Guard Alert */}
        <div className="p-3 bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed text-amber-300/90">
            {isEn ? (
              <>
                <strong>Resident Protection Policy:</strong> AI never sends debt reminders automatically. Management has full authority to review, edit wording, and approve before publishing.
              </>
            ) : (
              <>
                <strong>Nguyên tắc bảo vệ cư dân:</strong> Hệ thống AI không bao giờ tự động gửi thông báo nhắc nợ. Ban Quản Lý có toàn quyền duyệt, tinh chỉnh từ ngữ và chịu trách nhiệm trước khi nhấn nút phát hành văn bản.
              </>
            )}
          </div>
        </div>

        {/* Status Msg */}
        {statusMsg && (
          <div className={`p-3 text-xs flex items-center gap-2 ${
            statusMsg.type === 'error'
              ? 'bg-red-950/60 border border-red-500 text-red-300'
              : 'bg-emerald-950/60 border border-emerald-500 text-emerald-300'
          }`}>
            {statusMsg.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        {/* Actions Footer */}
        <div className="pt-3 border-t border-[#222B35] flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-[#2D3A4D] hover:border-gray-500 text-gray-300 text-xs font-semibold"
          >
            {isEn ? 'Cancel' : 'Hủy Bỏ'}
          </button>

          <button
            type="button"
            onClick={handleSendReminder}
            disabled={isSending || isLoading || !bodyText.trim()}
            className="px-6 py-2 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSending ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{isEn ? 'Sending...' : 'Đang Gửi...'}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{isEn ? 'Approve & Send Reminder' : 'Duyệt & Gửi Nhắc Nợ'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

