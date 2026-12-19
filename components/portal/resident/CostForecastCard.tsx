'use client';

import React, { useState } from 'react';
import { Sparkles, TrendingDown, TrendingUp, Minus, Lightbulb, ChevronRight, Info, Zap, Droplets } from 'lucide-react';
import { Bill } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';

interface CostForecastCardProps {
  bills: Bill[];
  aptCode: string;
}

function parseMonthYear(billingMonth: string): { year: number; month: number } | null {
  const m = (billingMonth || '').match(/(\d{1,2})\D+(\d{4})/);
  if (m) return { month: Number(m[1]), year: Number(m[2]) };
  const y = (billingMonth || '').match(/(\d{4})\D+(\d{1,2})/);
  if (y) return { year: Number(y[1]), month: Number(y[2]) };
  return null;
}

function getNextPeriodLabel(latestBillingMonth: string | undefined, isEn: boolean): string {
  const parsed = latestBillingMonth ? parseMonthYear(latestBillingMonth) : null;
  if (!parsed) return isEn ? 'Next Month' : 'Kỳ Tháng Tới';
  const nextMonth = parsed.month === 12 ? 1 : parsed.month + 1;
  const nextYear = parsed.month === 12 ? parsed.year + 1 : parsed.year;
  const mm = String(nextMonth).padStart(2, '0');
  return isEn ? `Month ${mm}/${nextYear}` : `Tháng ${mm}/${nextYear}`;
}

export default function CostForecastCard({ bills, aptCode }: CostForecastCardProps) {
  const { isEn } = useLanguage();
  const [showTips, setShowTips] = useState(false);

  // Sắp xếp kỳ hóa đơn mới nhất -> cũ nhất theo (năm, tháng)
  const recentBills = [...bills]
    .sort((a, b) => {
      const pa = parseMonthYear(a.billing_month);
      const pb = parseMonthYear(b.billing_month);
      const ka = pa ? pa.year * 100 + pa.month : 0;
      const kb = pb ? pb.year * 100 + pb.month : 0;
      return kb - ka;
    })
    .slice(0, 3);

  const latestBill = recentBills[0];
  const nextPeriodLabel = getNextPeriodLabel(latestBill?.billing_month, isEn);

  // Tính trung bình thực tế từ lịch sử hóa đơn căn hộ (không hardcode)
  const avgFixed = recentBills.length > 0
    ? Math.round(
        recentBills.reduce((sum, b) => {
          const fixedLines = (b.details || []).filter(
            d => d.service_type !== 'Electricity' && d.service_type !== 'Water'
          );
          return sum + fixedLines.reduce((s, d) => s + (d.total_line_amount || 0), 0);
        }, 0) / recentBills.length
      )
    : 0;

  const avgElecAmount = recentBills.length > 0
    ? Math.round(
        recentBills.reduce((sum, b) => {
          const line = (b.details || []).find(d => d.service_type === 'Electricity');
          return sum + (line?.total_line_amount || 0);
        }, 0) / recentBills.length
      )
    : 0;

  const avgElecKwh = recentBills.length > 0
    ? Math.round(
        recentBills.reduce((sum, b) => {
          const line = (b.details || []).find(d => d.service_type === 'Electricity');
          return sum + (line?.usage || 0);
        }, 0) / recentBills.length
      )
    : 0;

  const avgWaterAmount = recentBills.length > 0
    ? Math.round(
        recentBills.reduce((sum, b) => {
          const line = (b.details || []).find(d => d.service_type === 'Water');
          return sum + (line?.total_line_amount || 0);
        }, 0) / recentBills.length
      )
    : 0;

  const avgWaterM3 = recentBills.length > 0
    ? Math.round(
        recentBills.reduce((sum, b) => {
          const line = (b.details || []).find(d => d.service_type === 'Water');
          return sum + (line?.usage || 0);
        }, 0) / recentBills.length
      )
    : 0;

  const rawAvgTotal = recentBills.length > 0
    ? Math.round(recentBills.reduce((s, b) => s + b.total_amount, 0) / recentBills.length)
    : 0;
  const forecastMid = rawAvgTotal > 0 ? Math.round(rawAvgTotal / 10000) * 10000 : 0;

  const fixedCost = avgFixed;
  const estimatedElectricity = avgElecAmount;
  const estimatedWater = avgWaterAmount;

  const deltaPctVsLatest =
    latestBill && latestBill.total_amount > 0 && forecastMid > 0
      ? Number((((forecastMid - latestBill.total_amount) / latestBill.total_amount) * 100).toFixed(1))
      : 0;

  const tips = [
    {
      icon: Zap,
      color: 'text-amber-400',
      title: isEn ? 'Keep AC at 26°C + Fan' : 'Để điều hòa 26°C kèm quạt',
      desc: isEn
        ? 'Cools comfortably while trimming monthly electricity by ~10–12%.'
        : 'Vẫn mát dễ chịu mà giúp giảm khoảng 10–12% tiền điện mỗi tháng.'
    },
    {
      icon: Droplets,
      color: 'text-cyan-400',
      title: isEn ? 'Check Taps & Toilet Valve' : 'Kiểm tra vòi & van bồn cầu',
      desc: isEn
        ? 'A small hidden drip can quietly add several cubic meters of water.'
        : 'Tránh rò rỉ âm thầm làm hóa đơn nước tăng bất ngờ.'
    },
    {
      icon: Sparkles,
      color: 'text-emerald-400',
      title: isEn ? 'Use "Away" Scene' : 'Bật chế độ "Đi Vắng"',
      desc: isEn
        ? 'One tap turns off lights and standby appliances when heading out.'
        : 'Một chạm tắt hết đèn và thiết bị chờ trước khi ra khỏi nhà.'
    }
  ];

  if (recentBills.length === 0) return null;

  return (
    <div className="p-5 bg-gradient-to-r from-[#121820] via-[#141C28] to-[#121820] border border-[#C5A880]/40 space-y-4 shadow-xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222B35] pb-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-[#C5A880]/10 border border-[#C5A880]/40 text-[#C5A880]">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-semibold flex items-center gap-1.5">
              <span>{isEn ? 'Next Month Estimate' : 'Dự Tính Chi Phí Tháng Tới'}</span>
              <span className="px-1.5 py-0.5 bg-[#C5A880] text-[#0D1117] text-[9px] font-bold uppercase tracking-wider">
                {isEn ? 'AI' : 'AI Ước Tính'}
              </span>
            </div>
            <h4 className="text-sm font-bold text-white mt-0.5">
              {nextPeriodLabel} • {isEn ? 'Unit' : 'Căn hộ'} {aptCode}
            </h4>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <div className="text-[10px] text-gray-400">
            {isEn ? `Based on last ${recentBills.length} months:` : `Tính theo ${recentBills.length} tháng gần nhất:`}
          </div>
          <div className="text-lg font-serif font-bold text-[#C5A880]">
            ~{forecastMid.toLocaleString(isEn ? 'en-US' : 'vi-VN')} {isEn ? 'VND' : 'đ'}
          </div>
          <div className={`text-[10px] font-mono flex items-center gap-1 sm:justify-end ${
            Math.abs(deltaPctVsLatest) <= 2
              ? 'text-gray-300'
              : deltaPctVsLatest < 0
              ? 'text-emerald-400'
              : 'text-amber-300'
          }`}>
            {Math.abs(deltaPctVsLatest) <= 2 ? (
              <>
                <Minus className="w-3 h-3" />
                <span>{isEn ? 'Similar to last month' : 'Tương đương tháng gần nhất'}</span>
              </>
            ) : deltaPctVsLatest < 0 ? (
              <>
                <TrendingDown className="w-3 h-3" />
                <span>
                  {deltaPctVsLatest}% {isEn ? `vs ${latestBill.billing_month}` : `so với ${latestBill.billing_month}`}
                </span>
              </>
            ) : (
              <>
                <TrendingUp className="w-3 h-3" />
                <span>
                  +{deltaPctVsLatest}% {isEn ? `vs ${latestBill.billing_month}` : `so với ${latestBill.billing_month}`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Breakdown mini-bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-2.5 bg-[#0D1117]/80 border border-[#222B35]">
          <div className="text-[10px] text-gray-400 flex items-center justify-between">
            <span>{isEn ? 'Fixed Fees (Mgmt & Others)' : 'Phí Cố Định (QL & Khác)'}</span>
            <span className="text-[9px] text-emerald-400 font-bold">{isEn ? 'Fixed' : 'Ổn định'}</span>
          </div>
          <div className="text-sm font-mono font-bold text-white mt-0.5">
            {fixedCost.toLocaleString('vi-VN')} đ
          </div>
        </div>

        <div className="p-2.5 bg-[#0D1117]/80 border border-[#222B35]">
          <div className="text-[10px] text-gray-400 flex items-center justify-between">
            <span className="flex items-center gap-1 text-amber-400">
              <Zap className="w-3 h-3" /> {isEn ? 'Est. Electric' : 'Điện Dự Kiến'}
            </span>
            {avgElecKwh > 0 && <span className="text-[9px] text-gray-400">~{avgElecKwh} kWh</span>}
          </div>
          <div className="text-sm font-mono font-bold text-amber-400 mt-0.5">
            ~{estimatedElectricity.toLocaleString('vi-VN')} đ
          </div>
        </div>

        <div className="p-2.5 bg-[#0D1117]/80 border border-[#222B35]">
          <div className="text-[10px] text-gray-400 flex items-center justify-between">
            <span className="flex items-center gap-1 text-cyan-400">
              <Droplets className="w-3 h-3" /> {isEn ? 'Est. Water' : 'Nước Dự Kiến'}
            </span>
            {avgWaterM3 > 0 && <span className="text-[9px] text-gray-400">~{avgWaterM3} m³</span>}
          </div>
          <div className="text-sm font-mono font-bold text-cyan-400 mt-0.5">
            ~{estimatedWater.toLocaleString('vi-VN')} đ
          </div>
        </div>
      </div>

      {/* Energy Saving Tips Toggle */}
      <div className="pt-2 border-t border-[#222B35]">
        <button
          type="button"
          onClick={() => setShowTips(!showTips)}
          className="w-full flex items-center justify-between text-xs text-gray-300 hover:text-[#C5A880] transition-colors py-1 cursor-pointer"
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <Lightbulb className="w-3.5 h-3.5 text-[#C5A880]" />
            <span>{isEn ? '3 Simple Ways to Save Next Month' : '3 Mẹo Nhỏ Giúp Giảm Tiền Điện Nước'}</span>
          </span>
          <span className="text-[10px] text-[#C5A880] underline flex items-center gap-0.5">
            {showTips ? (isEn ? 'Hide' : 'Thu gọn') : (isEn ? 'View tips' : 'Xem gợi ý')}
            <ChevronRight className={`w-3 h-3 transition-transform ${showTips ? 'rotate-90' : ''}`} />
          </span>
        </button>

        {showTips && (
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2.5 animate-fadeIn">
            {tips.map((tItem, idx) => {
              const Icon = tItem.icon;
              return (
                <div key={idx} className="p-3 bg-[#0D1117] border border-[#222B35] space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Icon className={`w-3.5 h-3.5 ${tItem.color} shrink-0`} />
                    <span className="truncate">{tItem.title}</span>
                  </div>
                  <p className="text-[11px] text-gray-400 leading-relaxed">
                    {tItem.desc}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Safe Disclaimer */}
      <div className="text-[10px] text-gray-500 italic flex items-center gap-1">
        <Info className="w-3 h-3 text-gray-400 shrink-0" />
        <span>
          {isEn
            ? 'Estimate for budgeting only. Official bills are issued on the 5th from actual meter readings.'
            : 'Con số chỉ mang tính tham khảo để bạn dễ dự trù chi tiêu. Hóa đơn chính thức chốt ngày 05 hằng tháng.'}
        </span>
      </div>
    </div>
  );
}

