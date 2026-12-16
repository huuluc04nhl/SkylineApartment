'use client';

import React from 'react';
import { Clock, AlertTriangle } from 'lucide-react';
import { Bill } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';

interface SmartPaymentReminderBannerProps {
  bill: Bill | null;
  onPayVnpay?: () => void;
  onPayVietQr?: () => void;
}

export default function SmartPaymentReminderBanner({
  bill,
}: SmartPaymentReminderBannerProps) {
  const { isEn } = useLanguage();

  if (!bill || bill.status === 'Paid') return null;

  const dueDate = new Date(bill.due_date);
  const now = new Date();
  const diffTime = dueDate.getTime() - now.getTime();
  const daysDiff = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  // Chỉ hiển thị dải nhắc gọn khi hóa đơn quá hạn hoặc còn tối đa 3 ngày tới hạn (tránh lặp thông tin trên thẻ hóa đơn)
  if (daysDiff > 3) return null;

  const isOverdue = daysDiff < 0;
  const overDays = Math.abs(daysDiff);

  const badgeText = isOverdue
    ? isEn
      ? `Overdue by ${overDays} day(s)`
      : `Quá hạn ${overDays} ngày`
    : daysDiff === 0
      ? isEn
        ? 'Due Today'
        : 'Hạn chót hôm nay'
      : isEn
        ? `${daysDiff} day(s) left`
        : `Còn ${daysDiff} ngày`;

  const message = isOverdue
    ? isEn
      ? `Bill ${bill.billing_month} passed its due date (${dueDate.toLocaleDateString('en-US')}). Please settle below to avoid amenity access interruption.`
      : `Kỳ ${bill.billing_month} đã quá hạn nộp (${dueDate.toLocaleDateString('vi-VN')}). Quý cư dân vui lòng chọn phương thức thanh toán bên dưới.`
    : isEn
      ? `Bill ${bill.billing_month} is due on ${dueDate.toLocaleDateString('en-US')}. Skyline never auto-debits your account.`
      : `Kỳ ${bill.billing_month} đến hạn ngày ${dueDate.toLocaleDateString('vi-VN')}. Hệ thống không tự động trừ tiền — cư dân chủ động thanh toán bên dưới.`;

  return (
    <div
      className={`px-4 py-3 border rounded-none flex items-center gap-3 animate-fadeIn ${
        isOverdue
          ? 'bg-[#180F12] border-rose-500/60 text-rose-200'
          : 'bg-[#1A150E] border-amber-500/60 text-amber-200'
      }`}
    >
      {isOverdue ? (
        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
      ) : (
        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase border rounded-none ${
            isOverdue
              ? 'bg-rose-950 text-rose-300 border-rose-500/60'
              : 'bg-amber-950 text-amber-300 border-amber-500/60'
          } inline-flex items-center whitespace-nowrap`}
        >
          {badgeText}
        </span>
        <span className="text-gray-200">{message}</span>
      </div>
    </div>
  );
}
