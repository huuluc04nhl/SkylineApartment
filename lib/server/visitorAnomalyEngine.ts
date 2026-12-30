import type { GeneratedVisitorPass, GateAuditLog } from '@/lib/visitorStore';
import { maskIdCard } from '@/lib/visitorStore';
import { getEffectiveVisitorPassStatus, isVisitorPassOverstay } from '@/lib/validationUtils';

export type VisitorAnomalyType =
  | 'OVERSTAY_GUEST'
  | 'CROSS_UNIT_VISITOR'
  | 'HIGH_UNIT_TRAFFIC'
  | 'LATE_NIGHT_CHECKIN'
  | 'UNVERIFIED_CHECKIN';

export type AnomalySeverity = 'HIGH' | 'MEDIUM' | 'LOW';

export interface VisitorSecurityAnomaly {
  id: string;
  type: VisitorAnomalyType;
  severity: AnomalySeverity;
  apartmentCode: string;
  passId?: string;
  visitorName?: string;
  hostName?: string;
  title: string;
  detail: string;
  recommendedAction: string;
  overdueMinutes?: number;
  detectedAt: string;
}

export interface VisitorSecurityScanResult {
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  stats: {
    totalPasses: number;
    checkedInCount: number;
    overstayCount: number;
    highRiskCount: number;
    mediumRiskCount: number;
  };
  anomalies: VisitorSecurityAnomaly[];
  scannedAt: string;
}

function getLocalHourVn(isoStr: string): number | null {
  const ts = Date.parse(isoStr);
  if (!Number.isFinite(ts)) return null;
  // UTC+7 (Asia/Ho_Chi_Minh) without relying on runtime ICU locale tables
  const vnDate = new Date(ts + 7 * 60 * 60 * 1000);
  return vnDate.getUTCHours();
}

export function analyzeVisitorSecurityAnomalies(
  passes: GeneratedVisitorPass[],
  logs: GateAuditLog[],
  options?: { nowMs?: number; lang?: 'vi' | 'en' }
): VisitorSecurityScanResult {
  const nowMs = options?.nowMs ?? Date.now();
  const isEn = options?.lang === 'en';
  const scannedAt = new Date(nowMs).toISOString();
  const anomalies: VisitorSecurityAnomaly[] = [];

  const sevenDaysAgoMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const oneDayAgoMs = nowMs - 24 * 60 * 60 * 1000;

  let checkedInCount = 0;
  let overstayCount = 0;

  // Track cross-unit visits by CCCD or phone within 7 days
  const identityUnits = new Map<
    string,
    {
      label: string;
      visitorName: string;
      units: Set<string>;
      passCount: number;
      latestPassId: string;
    }
  >();

  // Track per-apartment pass volume in last 7 days & 24h
  const unitTraffic = new Map<
    string,
    {
      count7d: number;
      count24h: number;
      hostName: string;
      distinctVisitors: Set<string>;
    }
  >();

  for (const pass of passes) {
    const effStatus = getEffectiveVisitorPassStatus(pass, nowMs);
    const createdMs = Date.parse(pass.createdAt || '');
    const validUntilMs = Date.parse(pass.validUntil || '');

    if (effStatus === 'CHECKED_IN') {
      checkedInCount += 1;

      // 1. Overstay detection
      if (isVisitorPassOverstay(pass, nowMs)) {
        overstayCount += 1;
        const overdueMinutes = Math.max(1, Math.round((nowMs - validUntilMs) / 60000));
        const severity: AnomalySeverity = overdueMinutes >= 120 ? 'HIGH' : 'MEDIUM';
        anomalies.push({
          id: `ANOM-OVERSTAY-${pass.id}`,
          type: 'OVERSTAY_GUEST',
          severity,
          apartmentCode: pass.apartmentCode,
          passId: pass.id,
          visitorName: pass.visitorName,
          hostName: pass.hostName,
          overdueMinutes,
          title: isEn
            ? `Overstay Guest (${overdueMinutes} min overdue)`
            : `Khách lưu trú quá giờ (${overdueMinutes} phút)`,
          detail: isEn
            ? `${pass.visitorName} (Unit ${pass.apartmentCode}, Host: ${pass.hostName}) is still inside ${overdueMinutes} minutes past pass expiry.`
            : `Khách ${pass.visitorName} lên căn ${pass.apartmentCode} (Chủ hộ: ${pass.hostName}) đã quá thời hạn ${overdueMinutes} phút nhưng chưa check-out.`,
          recommendedAction: isEn
            ? 'Send an AI overstay reminder to the host or call the unit to verify.'
            : 'Gửi nhắc quá giờ AI tới chủ hộ hoặc gọi trực tiếp xác nhận tình trạng khách.',
          detectedAt: scannedAt,
        });
      }

      // 2. Unverified ID check-in detection
      if (!pass.idVerified) {
        anomalies.push({
          id: `ANOM-UNVERIFIED-${pass.id}`,
          type: 'UNVERIFIED_CHECKIN',
          severity: 'HIGH',
          apartmentCode: pass.apartmentCode,
          passId: pass.id,
          visitorName: pass.visitorName,
          hostName: pass.hostName,
          title: isEn ? 'Checked-In Without ID Verification' : 'Khách vào tòa chưa xác nhận đối chiếu CCCD',
          detail: isEn
            ? `${pass.visitorName} (Unit ${pass.apartmentCode}) is marked CHECKED_IN without recorded ID/VNeID verification.`
            : `Khách ${pass.visitorName} tại căn ${pass.apartmentCode} đang ở trạng thái Đang trong tòa nhưng chưa có dấu xác nhận đã đối chiếu CCCD/VNeID.`,
          recommendedAction: isEn
            ? 'Verify reception shift handover and confirm guest identity with the apartment host.'
            : 'Kiểm tra lại ca trực lễ tân và xác nhận ngay danh tính khách với chủ hộ.',
          detectedAt: scannedAt,
        });
      }

      // 3. Late-night check-in detection (22:00 - 05:30 VN time)
      const checkInIso = pass.checkedInAt || pass.createdAt;
      const checkInHour = checkInIso ? getLocalHourVn(checkInIso) : null;
      if (checkInHour !== null && (checkInHour >= 22 || checkInHour < 6)) {
        anomalies.push({
          id: `ANOM-NIGHT-${pass.id}`,
          type: 'LATE_NIGHT_CHECKIN',
          severity: 'MEDIUM',
          apartmentCode: pass.apartmentCode,
          passId: pass.id,
          visitorName: pass.visitorName,
          hostName: pass.hostName,
          title: isEn ? 'Late-Night Visitor Entry' : 'Khách vào tòa khung giờ đêm muộn',
          detail: isEn
            ? `${pass.visitorName} entered Unit ${pass.apartmentCode} during quiet hours (${String(checkInHour).padStart(2, '0')}:xx).`
            : `Khách ${pass.visitorName} check-in lên căn ${pass.apartmentCode} vào khung giờ đêm (${String(checkInHour).padStart(2, '0')}h).`,
          recommendedAction: isEn
            ? 'Keep reception night-shift note and ensure guest checks out on time.'
            : 'Lưu ý ca trực đêm và theo dõi thời điểm khách rời tòa nhà.',
          detectedAt: scannedAt,
        });
      }
    }

    // Aggregate recent 7-day passes for pattern detection
    if (Number.isFinite(createdMs) && createdMs >= sevenDaysAgoMs) {
      // Per-unit traffic
      const existingUnit = unitTraffic.get(pass.apartmentCode) ?? {
        count7d: 0,
        count24h: 0,
        hostName: pass.hostName,
        distinctVisitors: new Set<string>(),
      };
      existingUnit.count7d += 1;
      if (createdMs >= oneDayAgoMs) existingUnit.count24h += 1;
      existingUnit.distinctVisitors.add(
        (pass.visitorIdCard || pass.phoneNumber || pass.visitorName).trim().toLowerCase()
      );
      unitTraffic.set(pass.apartmentCode, existingUnit);

      // Cross-unit guest identity
      const idKey = pass.visitorIdCard?.trim()
        ? `cccd:${pass.visitorIdCard.trim()}`
        : pass.phoneNumber?.trim()
          ? `phone:${pass.phoneNumber.trim()}`
          : null;
      if (idKey) {
        const label = pass.visitorIdCard?.trim()
          ? `CCCD ${maskIdCard(pass.visitorIdCard)}`
          : `SĐT ${pass.phoneNumber}`;
        const existingId = identityUnits.get(idKey) ?? {
          label,
          visitorName: pass.visitorName,
          units: new Set<string>(),
          passCount: 0,
          latestPassId: pass.id,
        };
        existingId.units.add(pass.apartmentCode);
        existingId.passCount += 1;
        identityUnits.set(idKey, existingId);
      }
    }
  }

  // 4. Cross-unit visitor pattern (same CCCD/phone visiting >= 2 distinct units in 7 days)
  for (const [idKey, info] of Array.from(identityUnits.entries())) {
    if (info.units.size >= 2) {
      const unitList = Array.from(info.units).sort();
      anomalies.push({
        id: `ANOM-CROSS-${idKey}`,
        type: 'CROSS_UNIT_VISITOR',
        severity: info.units.size >= 3 ? 'HIGH' : 'MEDIUM',
        apartmentCode: unitList[0],
        passId: info.latestPassId,
        visitorName: info.visitorName,
        title: isEn
          ? `Guest Visited ${info.units.size} Different Apartments`
          : `1 khách ghé ${info.units.size} căn hộ khác nhau trong 7 ngày`,
        detail: isEn
          ? `${info.visitorName} (${info.label}) registered ${info.passCount} passes across units: ${unitList.join(', ')}.`
          : `Khách ${info.visitorName} (${info.label}) có ${info.passCount} lượt đăng ký tới các căn: ${unitList.join(', ')} trong 7 ngày qua.`,
        recommendedAction: isEn
          ? 'Verify purpose of visit (authorized contractor/relative vs. unapproved canvassing/broker).'
          : 'Kiểm tra mục đích ra vào (thợ bảo trì/người thân hợp lệ hay tiếp thị/môi giới không phép).',
        detectedAt: scannedAt,
      });
    }
  }

  // 5. High apartment visitor traffic (anti-unauthorized short-term subletting / gathering)
  for (const [aptCode, stats] of Array.from(unitTraffic.entries())) {
    if (stats.count24h >= 3 || stats.count7d >= 5) {
      const isHigh = stats.count24h >= 5 || stats.count7d >= 8;
      anomalies.push({
        id: `ANOM-TRAFFIC-${aptCode}`,
        type: 'HIGH_UNIT_TRAFFIC',
        severity: isHigh ? 'HIGH' : 'MEDIUM',
        apartmentCode: aptCode,
        hostName: stats.hostName,
        title: isEn
          ? `Unusual Visitor Surge — Unit ${aptCode}`
          : `Tần suất khách tăng bất thường — Căn ${aptCode}`,
        detail: isEn
          ? `Unit ${aptCode} (${stats.hostName}) issued ${stats.count24h} passes in 24h and ${stats.count7d} passes in 7 days (${stats.distinctVisitors.size} unique visitors).`
          : `Căn hộ ${aptCode} (${stats.hostName}) phát sinh ${stats.count24h} lượt khách trong 24h và ${stats.count7d} lượt trong 7 ngày (${stats.distinctVisitors.size} khách khác nhau).`,
        recommendedAction: isEn
          ? 'Review guest register for compliance with residential stay rules (prevent unapproved short-term subletting).'
          : 'Rà soát mục đích lưu trú theo nội quy chung cư (phòng ngừa cho thuê ngắn ngày hoặc tụ tập trái quy định).',
        detectedAt: scannedAt,
      });
    }
  }

  // Also check repeated invalid/expired gate scans in recent logs (last 24h)
  const failedScans24h = logs.filter((l) => {
    const ts = Date.parse(l.timestamp || '');
    return Number.isFinite(ts) && ts >= oneDayAgoMs && l.result !== 'VALID';
  });
  if (failedScans24h.length >= 3) {
    const topUnit = failedScans24h[0]?.apartmentCode || 'Sảnh chính';
    anomalies.push({
      id: `ANOM-FAILED-SCANS-${failedScans24h.length}`,
      type: 'HIGH_UNIT_TRAFFIC',
      severity: 'MEDIUM',
      apartmentCode: topUnit,
      title: isEn
        ? `${failedScans24h.length} Rejected/Expired QR Scans (24h)`
        : `${failedScans24h.length} lượt quét mã QR không hợp lệ/hết hạn trong 24h`,
      detail: isEn
        ? `Lobby scanners logged ${failedScans24h.length} invalid or expired pass attempts in the past 24 hours.`
        : `Hệ thống cổng sảnh ghi nhận ${failedScans24h.length} lượt quét mã hết hạn hoặc không hợp lệ trong 24 giờ qua.`,
      recommendedAction: isEn
        ? 'Remind reception staff to inspect original IDs and revoke reused QR screenshots.'
        : 'Nhắc lễ tân kiểm tra kỹ CCCD gốc và thu hồi các mã QR bị chụp gửi lại.',
      detectedAt: scannedAt,
    });
  }

  // Sort HIGH first, then MEDIUM, then LOW
  const weight: Record<AnomalySeverity, number> = { HIGH: 3, MEDIUM: 2, LOW: 1 };
  anomalies.sort((a, b) => weight[b.severity] - weight[a.severity]);

  const highRiskCount = anomalies.filter((a) => a.severity === 'HIGH').length;
  const mediumRiskCount = anomalies.filter((a) => a.severity === 'MEDIUM').length;

  const riskScore = Math.min(100, highRiskCount * 28 + mediumRiskCount * 14);
  const riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' =
    highRiskCount > 0 || riskScore >= 55 ? 'HIGH' : riskScore >= 20 ? 'MEDIUM' : 'LOW';

  return {
    riskScore,
    riskLevel,
    stats: {
      totalPasses: passes.length,
      checkedInCount,
      overstayCount,
      highRiskCount,
      mediumRiskCount,
    },
    anomalies,
    scannedAt,
  };
}

export type OverstayToneLevel = 'GENTLE' | 'STANDARD' | 'URGENT';

function formatTimeVn(isoStr?: string): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Văn phong thông báo chuẩn hóa của Ban Quản Lý Chung cư Skyline Smart Residence (The Tropical).
 * Không gọi LLM ngoài khi gửi -> phản hồi tức thì, không timeout/phụ thuộc Wi-Fi, đồng nhất thương hiệu.
 */
export function buildSkylineOverstayMessage(
  pass: GeneratedVisitorPass,
  overdueMinutes: number,
  lang: 'vi' | 'en' = 'vi'
): { toneLevel: OverstayToneLevel; subject: string; body: string } {
  const isEn = lang === 'en';
  const toneLevel: OverstayToneLevel =
    overdueMinutes >= 180 ? 'URGENT' : overdueMinutes >= 60 ? 'STANDARD' : 'GENTLE';

  const checkedInFmt = formatTimeVn(pass.checkedInAt);
  const validUntilFmt = formatTimeVn(pass.validUntil);

  if (toneLevel === 'URGENT') {
    return {
      toneLevel,
      subject: isEn
        ? `[URGENT • Skyline Security] Visitor Overstay Notice (${overdueMinutes} min) — Unit ${pass.apartmentCode}`
        : `[KHẨN • Ban Quản Lý Skyline] Thông báo khách lưu trú quá giờ (${overdueMinutes} phút) — Căn hộ ${pass.apartmentCode}`,
      body: isEn
        ? `Dear ${pass.hostName} (Unit ${pass.apartmentCode}),\n\nSkyline Smart Residence Security records that your guest ${pass.visitorName} (checked in at ${checkedInFmt}) has exceeded the registered visit time (${validUntilFmt}) by ${overdueMinutes} minutes without checking out.\n\nPer The Tropical building security regulations, please confirm immediately with Reception or call Hotline 1900 8899 within 15 minutes so our security team can update your pass without conducting a courtesy check at your apartment.\n\nSincerely,\nSkyline Smart Residence Management.`
        : `Kính gửi Quý Cư dân ${pass.hostName} (Căn hộ ${pass.apartmentCode}),\n\nBan Quản Lý chung cư Skyline Smart Residence (The Tropical) ghi nhận khách mời ${pass.visitorName} (vào sảnh lúc ${checkedInFmt}) hiện đã quá khung giờ đăng ký (${validUntilFmt}) ${overdueMinutes} phút nhưng chưa thực hiện xác nhận rời tòa nhà.\n\nTheo nội quy an ninh chung cư, kính đề nghị Quý Cư dân phản hồi xác nhận ngay với Quầy Lễ tân hoặc gọi Hotline 1900 8899 trong vòng 15 phút để cập nhật trạng thái khách, tránh việc đội ngũ bảo vệ phải trực tiếp lên kiểm tra an toàn tại căn hộ.\n\nTrân trọng,\nBan Quản Lý Skyline Smart Residence.`,
    };
  }

  if (toneLevel === 'STANDARD') {
    return {
      toneLevel,
      subject: isEn
        ? `[Skyline Management] Visitor Overstay Confirmation (${overdueMinutes} min) — Unit ${pass.apartmentCode}`
        : `[Ban Quản Lý Skyline] Xác nhận thời gian lưu trú của khách (${overdueMinutes} phút) — Căn hộ ${pass.apartmentCode}`,
      body: isEn
        ? `Dear ${pass.hostName} (Unit ${pass.apartmentCode}),\n\nSkyline Smart Residence Reception notes that your guest ${pass.visitorName} (checked in at ${checkedInFmt}) has passed the scheduled exit time (${validUntilFmt}) by ${overdueMinutes} minutes.\n\nKindly confirm with Reception whether your guest has already departed or requires a pass extension. For quick assistance, please contact Hotline 1900 8899.\n\nBest regards,\nSkyline Smart Residence Management.`
        : `Kính gửi Quý Cư dân ${pass.hostName} (Căn hộ ${pass.apartmentCode}),\n\nLễ tân & Ban Quản Lý chung cư Skyline Smart Residence xin thông báo khách mời ${pass.visitorName} (vào tòa lúc ${checkedInFmt}) đã quá thời hạn đăng ký (${validUntilFmt}) khoảng ${overdueMinutes} phút và chưa ghi nhận lượt check-out tại sảnh.\n\nKính đề nghị Quý Cư dân xác nhận sớm giúp Lễ tân tình trạng rời tòa của khách hoặc yêu cầu gia hạn thời gian thăm qua Quầy Lễ tân / Hotline 1900 8899.\n\nTrân trọng,\nBan Quản Lý Skyline Smart Residence.`,
    };
  }

  return {
    toneLevel,
    subject: isEn
      ? `[Skyline Reception] Friendly Visitor Time Check — Unit ${pass.apartmentCode}`
      : `[Lễ Tân Skyline] Nhắc nhẹ thời gian lưu trú của khách — Căn hộ ${pass.apartmentCode}`,
    body: isEn
      ? `Dear ${pass.hostName} (Unit ${pass.apartmentCode}),\n\nSkyline Smart Residence Reception kindly notes that your guest ${pass.visitorName} (checked in at ${checkedInFmt}) has just exceeded the scheduled visit window (${validUntilFmt}) by ${overdueMinutes} minute(s).\n\nIf your guest has already left or needs a brief extension, please let Reception know via Hotline 1900 8899 so we can keep your unit security log up to date.\n\nWarm regards,\nSkyline Smart Residence Management.`
      : `Kính gửi Quý Cư dân ${pass.hostName} (Căn hộ ${pass.apartmentCode}),\n\nLễ tân chung cư Skyline Smart Residence xin gửi lời chào trân trọng. Hệ thống ghi nhận khách mời ${pass.visitorName} (vào tòa lúc ${checkedInFmt}) vừa quá khung giờ đăng ký (${validUntilFmt}) khoảng ${overdueMinutes} phút.\n\nNếu khách đã rời tòa nhà hoặc cần gia hạn thêm thời gian thăm, Quý Cư dân vui lòng báo lại Quầy Lễ tân hoặc Hotline 1900 8899 để Ban Quản Lý hỗ trợ cập nhật kịp thời.\n\nTrân trọng cảm ơn,\nBan Quản Lý Skyline Smart Residence.`,
  };
}
