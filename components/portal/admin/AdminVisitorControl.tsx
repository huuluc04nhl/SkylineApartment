'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError } from '@/components/ui/ResourceState';
import { toast } from '@/components/ui/Toast';
import QRCode from 'qrcode';
import {
  Search,
  RefreshCw,
  LogIn,
  LogOut,
  ShieldCheck,
  Users,
  Plus,
  Trash2,
  Clock,
  X,
  CheckCircle2,
  AlertTriangle,
  Scan,
  Sparkles,
  BellRing,
  ShieldAlert,
} from 'lucide-react';
import AiMessageFormatter from '@/components/portal/shared/AiMessageFormatter';
import type { VisitorSecurityAnomaly } from '@/lib/server/visitorAnomalyEngine';
import {
  buildVisitorPassQrUrl,
  maskIdCard,
  type GeneratedVisitorPass,
  type GateAuditLog,
  type PassEntryType,
  type VerificationScanResult,
} from '@/lib/visitorStore';
import { getApartmentUnits, syncApartmentsFromApi, type ApartmentUnit } from '@/lib/apartmentStore';
import {
  cleanCccdNumber,
  cleanPhoneNumber,
  getCccdValidationError,
  getPhoneValidationError,
  getFullNameValidationError,
  cleanLicensePlate,
  getLicensePlateValidationError,
  getVisitorNoteValidationError,
  getEffectiveVisitorPassStatus,
  isVisitorPassOverstay,
} from '@/lib/validationUtils';
import { useLanguage } from '@/lib/languageContext';
import ConfirmDeleteModal from '@/components/portal/shared/ConfirmDeleteModal';

export type VisitorTab = 'LIST' | 'AUDIT_LOGS';

export default function AdminVisitorControl() {
  const { t, isEn } = useLanguage();
  const [activeTab, setActiveTab] = useState<VisitorTab>('LIST');
  const [passesList, setPassesList] = useState<GeneratedVisitorPass[]>([]);
  const [auditLogs, setAuditLogs] = useState<GateAuditLog[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [tableSearch, setTableSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // Modals
  const [isQuickPassModalOpen, setIsQuickPassModalOpen] = useState(false);
  const [selectedPassForDetail, setSelectedPassForDetail] = useState<GeneratedVisitorPass | null>(null);
  const [detailQrDataUrl, setDetailQrDataUrl] = useState<string>('');
  const [deleteModalConfig, setDeleteModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    itemCode?: string;
    itemName?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Quick Pass Form
  const [newPassApt, setNewPassApt] = useState('CH-06');
  const [newPassVisitorName, setNewPassVisitorName] = useState('');
  const [newPassVisitorPhone, setNewPassVisitorPhone] = useState('');
  const [newPassIdCard, setNewPassIdCard] = useState('');
  const [newPassPlate, setNewPassPlate] = useState('');
  const [newPassEntryType, setNewPassEntryType] = useState<PassEntryType>('SINGLE');
  const [newPassHours, setNewPassHours] = useState('4');
  const [newPassNote, setNewPassNote] = useState('');
  const [confirmVacantApt, setConfirmVacantApt] = useState(false);
  const [quickPassSubmitted, setQuickPassSubmitted] = useState(false);
  const [quickPassError, setQuickPassError] = useState<string | null>(null);
  const [isSubmittingQuickPass, setIsSubmittingQuickPass] = useState(false);
  const [createdQuickPass, setCreatedQuickPass] = useState<GeneratedVisitorPass | null>(null);

  // Security ID Verification Gate on Check-In
  const [checkInVerifyTarget, setCheckInVerifyTarget] = useState<GeneratedVisitorPass | null>(null);
  const [checkInIdConfirmed, setCheckInIdConfirmed] = useState(false);
  const [checkInIdInput, setCheckInIdInput] = useState('');
  const [checkInVerifyNote, setCheckInVerifyNote] = useState('');
  const [checkInVerifyError, setCheckInVerifyError] = useState<string | null>(null);

  // Action & Verification Guards
  const [busyPassId, setBusyPassId] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState<VerificationScanResult | null>(null);

  // AI Security Anomaly Detection & Auto Overstay Reminder
  const [isScanningAi, setIsScanningAi] = useState(false);
  const [aiScanResult, setAiScanResult] = useState<{
    riskScore: number;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    aiBriefing: string;
    aiUsed: boolean;
    anomalies: VisitorSecurityAnomaly[];
    scannedAt: string;
  } | null>(null);
  const [remindingPassId, setRemindingPassId] = useState<string | null>(null);
  const [isAutoRemindingAll, setIsAutoRemindingAll] = useState(false);
  const [remindedPassIds, setRemindedPassIds] = useState<Record<string, boolean>>({});
  const autoDispatchedKeyRef = useRef<string>('');

  const [apartments, setApartments] = useState<ApartmentUnit[]>(() => {
    try {
      return getApartmentUnits('');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    syncApartmentsFromApi('')
      .then((units) => {
        if (units.length > 0) {
          setApartments(units);
          setNewPassApt((prev) => (units.some((u) => u.code === prev) ? prev : units[0].code));
        }
      })
      .catch(() => {});
  }, []);

  const visitorResource = useAsyncResource<{ passes: GeneratedVisitorPass[]; gateLogs: GateAuditLog[] }>(async () => {
    const res = await fetch('/api/visitor', { credentials: 'include' });
    if (!res.ok) throw new Error(`Không thể tải danh sách khách mời (HTTP ${res.status})`);
    const json = await res.json();
    return {
      passes: Array.isArray(json?.passes) ? json.passes : [],
      gateLogs: Array.isArray(json?.gateLogs) ? json.gateLogs : [],
    };
  }, []);

  useEffect(() => {
    if (visitorResource.data) {
      setPassesList(visitorResource.data.passes);
      setAuditLogs(visitorResource.data.gateLogs);
    }
  }, [visitorResource.data]);

  const refreshData = () => visitorResource.retry();

  const handleAutoSendOverstaySingle = async (pass: GeneratedVisitorPass) => {
    if (remindingPassId === pass.id) return;
    setRemindingPassId(pass.id);
    try {
      const res = await fetch('/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'auto_send',
          passId: pass.id,
          lang: isEn ? 'en' : 'vi',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        toast.error(
          json?.message
            ? t(json.message)
            : t('Không thể gửi thông báo nhắc khách quá giờ.', 'Unable to send overstay reminder.')
        );
        return;
      }
      setRemindedPassIds((prev) => ({ ...prev, [pass.id]: true }));
      if (json.alreadyReminded) {
        toast.warning(
          json.message
            ? t(json.message)
            : t('Chủ hộ này vừa được gửi nhắc quá giờ trong 30 phút gần đây.', 'Host was already reminded within the last 30 minutes.')
        );
      } else {
        toast.success(
          json.message
            ? t(json.message)
            : t('Đã tự động gửi nhắc khách quá giờ theo văn phong chuẩn Skyline.', 'Sent standardized Skyline overstay reminder.')
        );
        refreshData();
      }
    } catch {
      toast.error(t('Lỗi kết nối máy chủ khi gửi nhắc quá giờ.', 'Server connection error sending overstay reminder.'));
    } finally {
      setRemindingPassId(null);
    }
  };

  const handleAutoSendOverstayAll = async (silent = false) => {
    if (isAutoRemindingAll) return;
    setIsAutoRemindingAll(true);
    try {
      const res = await fetch('/api/visitor/overstay-reminder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'auto_send_all',
          lang: isEn ? 'en' : 'vi',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        if (!silent) {
          toast.error(
            json?.message
              ? t(json.message)
              : t('Không thể tự động gửi nhắc khách quá giờ.', 'Unable to auto-send overstay reminders.')
          );
        }
        return;
      }
      if (Array.isArray(json.items) && json.items.length > 0) {
        setRemindedPassIds((prev) => {
          const next = { ...prev };
          for (const item of json.items) {
            if (item?.passId) next[item.passId] = true;
          }
          return next;
        });
        toast.success(
          json.message
            ? t(json.message)
            : t(
                `Đã tự động gửi ${json.sentCount} thông báo nhắc khách quá giờ theo văn phong chuẩn Skyline.`,
                `Auto-sent ${json.sentCount} standardized Skyline overstay reminder(s).`
              )
        );
        refreshData();
      } else if (!silent) {
        toast.warning(
          json.message
            ? t(json.message)
            : t('Tất cả khách quá giờ đều đã được gửi nhắc trong 30 phút gần đây.', 'All overdue guests were already reminded within 30 minutes.')
        );
      }
    } catch {
      if (!silent) {
        toast.error(t('Lỗi kết nối máy chủ khi gửi nhắc quá giờ.', 'Server connection error sending overstay reminders.'));
      }
    } finally {
      setIsAutoRemindingAll(false);
    }
  };

  // Tự động gửi nhắc cho khách quá giờ ngay khi phát hiện (có chống trùng 30 phút trên server, không cần bấm soạn)
  useEffect(() => {
    const overdueIds = passesList
      .filter((p) => isVisitorPassOverstay(p))
      .map((p) => p.id)
      .sort()
      .join(',');
    if (!overdueIds || overdueIds === autoDispatchedKeyRef.current) return;
    autoDispatchedKeyRef.current = overdueIds;
    void handleAutoSendOverstayAll(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passesList]);

  const handleRunAiSecurityScan = async () => {
    if (isScanningAi) return;
    setIsScanningAi(true);
    try {
      const res = await fetch('/api/visitor/ai-security', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ lang: isEn ? 'en' : 'vi' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        toast.error(
          json?.message
            ? t(json.message)
            : t('Không thể quét bất thường an ninh AI.', 'Unable to run AI security scan.')
        );
        return;
      }
      setAiScanResult({
        riskScore: json.riskScore ?? 0,
        riskLevel: json.riskLevel || 'LOW',
        aiBriefing: json.aiBriefing || '',
        aiUsed: Boolean(json.aiUsed),
        anomalies: Array.isArray(json.anomalies) ? json.anomalies : [],
        scannedAt: json.scannedAt || new Date().toISOString(),
      });
      if ((json.anomalies?.length ?? 0) > 0) {
        toast.warning(
          t(
            `AI phát hiện ${json.anomalies.length} dấu hiệu bất thường an ninh khách thăm.`,
            `AI detected ${json.anomalies.length} visitor security finding(s).`
          )
        );
      } else {
        toast.success(
          t('Quét AI hoàn tất: An ninh khách thăm hiện ổn định.', 'AI scan complete: Visitor security looks normal.')
        );
      }
    } catch {
      toast.error(t('Lỗi kết nối máy chủ khi quét an ninh AI.', 'Connection error during AI security scan.'));
    } finally {
      setIsScanningAi(false);
    }
  };

  const handleVerifySearchCode = async () => {
    const code = tableSearch.trim();
    if (!code) {
      toast.warning(t('Vui lòng nhập mã PIN 6 số hoặc mã thẻ QR cần kiểm tra.', 'Please enter a 6-digit PIN or QR pass ID to verify.'));
      return;
    }
    if (isVerifyingPin) return;
    setIsVerifyingPin(true);
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'VERIFY',
          qrCode: code,
          checkpoint: 'Quầy Lễ Tân Sảnh Chính',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json?.message ? t(json.message) : t('Không thể xác thực mã thẻ.', 'Unable to verify visitor pass.'));
        return;
      }
      setVerifyBanner(json as VerificationScanResult);
      if (json.scanResult === 'VALID') {
        toast.success(json.title ? t(json.title) : t('Thẻ khách hợp lệ.', 'Valid visitor pass.'));
      } else {
        toast.warning(json.title ? t(json.title) : t('Thẻ khách không hợp lệ hoặc đã hết hạn.', 'Invalid or expired pass.'));
      }
      refreshData();
    } catch {
      toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const openCheckInVerification = (passOrId: string | GeneratedVisitorPass) => {
    if (busyPassId) return;
    const targetPass =
      typeof passOrId === 'string'
        ? passesList.find((p) => p.id === passOrId) ||
          (selectedPassForDetail?.id === passOrId ? selectedPassForDetail : null) ||
          (createdQuickPass?.id === passOrId ? createdQuickPass : null)
        : passOrId;

    if (!targetPass) {
      toast.error(t('Không tìm thấy thông tin thẻ khách để đối chiếu.', 'Visitor pass not found for verification.'));
      return;
    }
    const st = getEffectiveVisitorPassStatus(targetPass);
    if (st === 'EXPIRED') {
      toast.error(t('Thẻ khách đã quá hạn hiệu lực, không thể check-in.', 'Visitor pass has expired and cannot be checked in.'));
      return;
    }
    if (st === 'CHECKED_IN') {
      toast.warning(t('Khách này đã check-in và đang ở trong tòa nhà.', 'Visitor is already checked in.'));
      return;
    }
    if (targetPass.entryType === 'SINGLE' && st === 'COMPLETED') {
      toast.error(t('Thẻ vào 1 lần này đã hoàn tất lượt thăm trước đó.', 'This single-entry pass has already been used.'));
      return;
    }
    setCheckInVerifyTarget(targetPass);
    setCheckInIdConfirmed(false);
    setCheckInIdInput('');
    setCheckInVerifyNote('');
    setCheckInVerifyError(null);
  };

  const handleConfirmCheckInWithVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInVerifyTarget || busyPassId) return;
    if (!checkInIdConfirmed) {
      setCheckInVerifyError(
        t(
          'Vui lòng tích xác nhận đã đối chiếu CCCD/VNeID bản gốc của khách.',
          'Please confirm that you verified the guest original ID / VNeID.'
        )
      );
      return;
    }
    const cleanedId = checkInIdInput.replace(/\D/g, '');
    if (cleanedId && cleanedId.length !== 4 && cleanedId.length !== 12) {
      setCheckInVerifyError(
        t(
          'Nếu nhập số CCCD đối khớp, vui lòng nhập đúng 4 số cuối hoặc đủ 12 chữ số.',
          'Enter either the last 4 digits or full 12-digit ID number to cross-check.'
        )
      );
      return;
    }

    const passId = checkInVerifyTarget.id;
    setBusyPassId(passId);
    setCheckInVerifyError(null);
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CHECK_IN',
          passId,
          idVerified: true,
          verifiedIdCard: cleanedId || undefined,
          verificationNote: checkInVerifyNote.trim() || undefined,
          checkpoint: 'Quầy Lễ Tân Sảnh Chính',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        const msg = json?.message ? t(json.message) : t('Không thể xác nhận khách vào.', 'Cannot check in visitor.');
        setCheckInVerifyError(msg);
        toast.error(msg);
        return;
      }
      const updated: GeneratedVisitorPass = json.pass;
      toast.success(
        isEn
          ? `ID verified & checked in ${updated.visitorName} (Unit ${updated.apartmentCode})`
          : `Đã đối chiếu CCCD & cho khách ${updated.visitorName} vào Căn ${updated.apartmentCode}`
      );
      if (selectedPassForDetail?.id === passId) setSelectedPassForDetail(updated);
      if (verifyBanner?.visitor?.passId === passId) setVerifyBanner(null);
      if (createdQuickPass?.id === passId) resetQuickPassForm();
      setCheckInVerifyTarget(null);
      refreshData();
    } catch {
      const msg = t('Lỗi kết nối máy chủ.', 'Server connection error.');
      setCheckInVerifyError(msg);
      toast.error(msg);
    } finally {
      setBusyPassId(null);
    }
  };

  const handleCheckOut = async (passId: string) => {
    if (busyPassId) return;
    const targetPass = passesList.find((p) => p.id === passId);
    if (targetPass && getEffectiveVisitorPassStatus(targetPass) !== 'CHECKED_IN') {
      toast.error(t('Không thể check-out: khách chưa được xác nhận vào tòa nhà.', 'Cannot check out: visitor has not checked in yet.'));
      return;
    }
    setBusyPassId(passId);
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CHECK_OUT',
          passId,
          checkpoint: 'Quầy Lễ Tân Sảnh Chính',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        toast.error(json?.message ? t(json.message) : t('Không thể xác nhận khách ra về.', 'Cannot check out visitor.'));
        return;
      }
      const updated: GeneratedVisitorPass = json.pass;
      toast.info(
        isEn
          ? `Checked out ${updated.visitorName}`
          : `Đã ghi nhận khách ${updated.visitorName} ra về`
      );
      if (selectedPassForDetail?.id === passId) setSelectedPassForDetail(updated);
      if (verifyBanner?.visitor?.passId === passId) setVerifyBanner(null);
      refreshData();
    } catch {
      toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
    } finally {
      setBusyPassId(null);
    }
  };

  const handleDeletePass = (pass: GeneratedVisitorPass) => {
    if (getEffectiveVisitorPassStatus(pass) === 'CHECKED_IN') {
      toast.warning(
        t(
          'Khách hiện đang ở trong tòa nhà. Vui lòng xác nhận "Khách Ra Về" (Check-Out) trước khi xóa thẻ.',
          'Guest is currently inside the building. Please Check Out before deleting this pass.'
        )
      );
      return;
    }
    setDeleteModalConfig({
      isOpen: true,
      title: t('Hủy Lượt Mời Khách', 'Cancel Visitor Pass'),
      message: t(
        `Xác nhận hủy thẻ mời khách "${pass.visitorName}" của Căn ${pass.apartmentCode}?`,
        `Cancel visitor pass for "${pass.visitorName}" (Unit ${pass.apartmentCode})?`
      ),
      itemCode: pass.pinCode,
      itemName: `${pass.visitorName} (Căn ${pass.apartmentCode})`,
      onConfirm: async () => {
        try {
          const res = await fetch('/api/visitor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ action: 'DELETE', passId: pass.id }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            toast.error(json?.message ? t(json.message) : t('Không thể xóa thẻ khách.', 'Failed to delete visitor pass.'));
            return;
          }
          toast.info(t('Đã xóa thẻ mời khách.', 'Visitor pass deleted.'));
          if (selectedPassForDetail?.id === pass.id) setSelectedPassForDetail(null);
          refreshData();
        } catch {
          toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
        }
      },
    });
  };

  const handlePurgeExpired = () => {
    setDeleteModalConfig({
      isOpen: true,
      title: t('Dọn Thẻ Khách Đã Quá Hạn', 'Purge Expired Passes'),
      message: t('Xóa toàn bộ các thẻ khách đã hết hạn khỏi danh sách?', 'Delete all expired visitor passes?'),
      itemCode: 'EXPIRED',
      itemName: t('Các thẻ đã quá hạn', 'Expired passes'),
      onConfirm: async () => {
        try {
          const res = await fetch('/api/visitor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ action: 'PURGE_EXPIRED' }),
          });
          if (res.ok) {
            toast.info(t('Đã dọn các thẻ khách quá hạn.', 'Purged expired visitor passes.'));
            refreshData();
          }
        } catch {
          toast.error(t('Lỗi kết nối máy chủ.', 'Server connection error.'));
        }
      },
    });
  };

  const openPassDetail = async (pass: GeneratedVisitorPass) => {
    setSelectedPassForDetail(pass);
    setDetailQrDataUrl('');
    try {
      const raw = (pass.qrData || '').trim();
      const qrTarget = /^https?:\/\//i.test(raw) ? raw : buildVisitorPassQrUrl(pass.id, pass.pinCode);
      const url = await QRCode.toDataURL(qrTarget, {
        width: 220,
        margin: 2,
        color: { dark: '#0A0E14', light: '#FFFFFF' },
      });
      setDetailQrDataUrl(url);
    } catch {
      setDetailQrDataUrl('');
    }
  };

  const resetQuickPassForm = () => {
    setNewPassVisitorName('');
    setNewPassVisitorPhone('');
    setNewPassIdCard('');
    setNewPassPlate('');
    setNewPassEntryType('SINGLE');
    setNewPassHours('4');
    setNewPassNote('');
    setConfirmVacantApt(false);
    setQuickPassSubmitted(false);
    setQuickPassError(null);
    setIsSubmittingQuickPass(false);
    setCreatedQuickPass(null);
    setIsQuickPassModalOpen(false);
  };

  const selectedQuickPassUnit = apartments.find((u) => u.code === newPassApt);
  const isSelectedUnitVacant = Boolean(
    selectedQuickPassUnit && selectedQuickPassUnit.status && selectedQuickPassUnit.status !== 'OCCUPIED'
  );
  const quickNameError = quickPassSubmitted || newPassVisitorName.trim().length > 0
    ? getFullNameValidationError(newPassVisitorName, isEn)
    : null;
  const quickPhoneError = quickPassSubmitted || newPassVisitorPhone.trim().length > 0
    ? getPhoneValidationError(newPassVisitorPhone, isEn)
    : null;
  const quickIdCardError = quickPassSubmitted || newPassIdCard.trim().length > 0
    ? getCccdValidationError(newPassIdCard, isEn)
    : null;
  const quickPlateError = newPassPlate.trim().length > 0
    ? getLicensePlateValidationError(newPassPlate, isEn)
    : null;
  const quickNoteError = newPassNote.trim().length > 0
    ? getVisitorNoteValidationError(newPassNote, isEn)
    : null;

  const handleCreateQuickPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingQuickPass) return;
    setQuickPassSubmitted(true);
    setQuickPassError(null);

    const errName = getFullNameValidationError(newPassVisitorName, isEn);
    if (errName) {
      setQuickPassError(errName);
      toast.warning(errName);
      return;
    }
    const errPhone = getPhoneValidationError(newPassVisitorPhone, isEn);
    if (errPhone) {
      setQuickPassError(errPhone);
      toast.warning(errPhone);
      return;
    }
    const errIdCard = getCccdValidationError(newPassIdCard, isEn);
    if (errIdCard) {
      setQuickPassError(errIdCard);
      toast.warning(errIdCard);
      return;
    }
    if (newPassPlate.trim()) {
      const errPlate = getLicensePlateValidationError(newPassPlate, isEn);
      if (errPlate) {
        setQuickPassError(errPlate);
        toast.warning(errPlate);
        return;
      }
    }
    const errNote = getVisitorNoteValidationError(newPassNote, isEn);
    if (errNote) {
      setQuickPassError(errNote);
      toast.warning(errNote);
      return;
    }
    if (isSelectedUnitVacant && !confirmVacantApt) {
      const msg = t(
        `Căn hộ ${newPassApt} hiện đang trống / bảo trì. Vui lòng tích xác nhận trước khi cấp thẻ.`,
        `Unit ${newPassApt} is currently vacant/under maintenance. Please confirm before issuing a pass.`
      );
      setQuickPassError(msg);
      toast.warning(msg);
      return;
    }

    const hostName = selectedQuickPassUnit?.owner?.name || `Chủ hộ Căn ${newPassApt}`;
    const hostPhone = selectedQuickPassUnit?.owner?.phone || '';

    setIsSubmittingQuickPass(true);
    try {
      const res = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'CREATE',
          apartmentCode: newPassApt,
          hostName,
          hostPhone,
          visitorName: newPassVisitorName.trim().replace(/\s+/g, ' '),
          phoneNumber: cleanPhoneNumber(newPassVisitorPhone),
          visitorIdCard: cleanCccdNumber(newPassIdCard),
          licensePlate: cleanLicensePlate(newPassPlate).trim(),
          entryType: newPassEntryType,
          validHours: parseInt(newPassHours, 10) || 4,
          note: newPassNote.trim() || 'Đăng ký trực tiếp tại quầy lễ tân',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.pass) {
        const errMsg = json?.message ? t(json.message) : t('Không thể tạo thẻ khách.', 'Failed to create visitor pass.');
        setQuickPassError(errMsg);
        toast.error(errMsg);
        return;
      }
      setQuickPassError(null);
      setCreatedQuickPass(json.pass);
      refreshData();
      toast.success(`${t('Đã đăng ký khách! Mã PIN:', 'Visitor registered! PIN:')} ${json.pass.pinCode}`);
    } catch {
      const msg = t('Lỗi kết nối máy chủ.', 'Server connection error.');
      setQuickPassError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingQuickPass(false);
    }
  };

  const nowMs = Date.now();
  const passesWithEffectiveStatus = passesList.map((p) => ({
    pass: p,
    effectiveStatus: getEffectiveVisitorPassStatus(p, nowMs),
    overstay: isVisitorPassOverstay(p, nowMs),
  }));

  const totalPasses = passesWithEffectiveStatus.length;
  const inBuildingCount = passesWithEffectiveStatus.filter((x) => x.effectiveStatus === 'CHECKED_IN').length;
  const overstayCount = passesWithEffectiveStatus.filter((x) => x.overstay).length;
  const pendingCount = passesWithEffectiveStatus.filter((x) => x.effectiveStatus === 'ACTIVE').length;
  const completedCount = passesWithEffectiveStatus.filter((x) => x.effectiveStatus === 'COMPLETED').length;
  const expiredCount = passesWithEffectiveStatus.filter((x) => x.effectiveStatus === 'EXPIRED').length;

  const filteredPasses = passesWithEffectiveStatus.filter(({ pass: p, effectiveStatus }) => {
    if (filterStatus !== 'ALL' && effectiveStatus !== filterStatus) return false;
    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase().trim();
      return (
        p.visitorName.toLowerCase().includes(q) ||
        p.apartmentCode.toLowerCase().includes(q) ||
        p.hostName.toLowerCase().includes(q) ||
        (p.licensePlate || '').toLowerCase().includes(q) ||
        (p.phoneNumber || '').toLowerCase().includes(q) ||
        p.pinCode.includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredLogs = auditLogs.filter((log) => {
    if (!logSearch.trim()) return true;
    const q = logSearch.toLowerCase().trim();
    return (
      (log.visitorName || '').toLowerCase().includes(q) ||
      (log.apartmentCode || '').toLowerCase().includes(q) ||
      (log.hostName || '').toLowerCase().includes(q) ||
      (log.note || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5 animate-fadeIn select-none">
      {/* Header gọn gàng */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.22em] text-[#C5A880] font-semibold">
            {t('LỄ TÂN & AN NINH SẢNH • CHUNG CƯ THE TROPICAL', 'RECEPTION & LOBBY • THE TROPICAL')}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-0.5">
            {t('Kiểm Soát Khách Mời Cư Dân', 'Visitor Management')}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isScanningAi}
            onClick={handleRunAiSecurityScan}
            className="px-3.5 py-2 bg-[#141B24] hover:bg-[#1C2533] text-[#C5A880] hover:text-white border border-[#C5A880]/60 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer rounded-none disabled:opacity-50"
          >
            {isScanningAi ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isScanningAi ? t('AI Đang Quét...', 'AI Scanning...') : t('Quét Bất Thường AI', 'AI Security Scan')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCreatedQuickPass(null);
              setIsQuickPassModalOpen(true);
            }}
            className="px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Đăng Ký Khách Tại Quầy', 'Register Walk-in Guest')}</span>
          </button>

          <button
            type="button"
            onClick={refreshData}
            className="p-2 bg-[#121820] hover:bg-[#1C2533] text-gray-300 hover:text-[#C5A880] border border-[#2D3748] transition-colors cursor-pointer rounded-none"
            title={t('Làm mới', 'Refresh')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 Thẻ Lọc Nhanh */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          {
            id: 'ALL',
            label: t('Tất Cả Lượt Mời', 'All Passes'),
            count: totalPasses,
            color: 'text-white',
            activeBorder: 'border-[#C5A880] bg-[#161E29]',
          },
          {
            id: 'ACTIVE',
            label: t('Chờ Khách Đến', 'Expected'),
            count: pendingCount,
            color: 'text-amber-300',
            activeBorder: 'border-amber-400 bg-amber-950/30',
          },
          {
            id: 'CHECKED_IN',
            label: t('Đang Ở Trong Tòa Nhà', 'Inside Building'),
            count: inBuildingCount,
            color: 'text-emerald-300',
            activeBorder: 'border-emerald-400 bg-emerald-950/30',
          },
          {
            id: 'COMPLETED',
            label: t('Đã Ra Về', 'Departed'),
            count: completedCount,
            color: 'text-gray-300',
            activeBorder: 'border-gray-400 bg-[#1A222E]',
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => {
              setFilterStatus(card.id);
              setActiveTab('LIST');
            }}
            className={`p-3.5 text-left border transition-all cursor-pointer ${
              filterStatus === card.id && activeTab === 'LIST'
                ? card.activeBorder
                : 'bg-[#121820] border-[#222B35] hover:border-gray-600'
            }`}
          >
            <div className="text-xs text-gray-400">{card.label}</div>
            <div className={`text-2xl font-bold font-mono mt-1 ${card.color}`}>{card.count}</div>
          </button>
        ))}
      </div>

      {/* Thanh Tab gọn: Danh sách vs Lịch sử */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222B35]">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('LIST')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'LIST'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            {t('Danh Sách Khách Mời', 'Visitor List')} ({filteredPasses.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('AUDIT_LOGS')}
            className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'AUDIT_LOGS'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#121820]'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            {t('Lịch Sử Ra Vào', 'Entry/Exit Logs')} ({auditLogs.length})
          </button>
        </div>

        {activeTab === 'LIST' && expiredCount > 0 && (
          <button
            type="button"
            onClick={handlePurgeExpired}
            className="text-[11px] text-rose-300 hover:text-rose-200 underline pb-1 cursor-pointer"
          >
            {t(`Xóa ${expiredCount} thẻ đã hết hạn`, `Purge ${expiredCount} expired`)}
          </button>
        )}
      </div>

      {visitorResource.loading && passesList.length === 0 && (
        <ResourceSkeleton label={t('Đang tải danh sách khách mời...', 'Loading visitor list...')} />
      )}
      {!visitorResource.loading && visitorResource.error && (
        <ResourceError message={visitorResource.error} onRetry={visitorResource.retry} />
      )}

      {/* Cảnh báo khách lưu trú quá giờ */}
      {overstayCount > 0 && (
        <div className="p-3 bg-rose-950/40 border border-rose-500/70 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2 rounded-none">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              {isEn
                ? `Alert: ${overstayCount} checked-in visitor(s) have exceeded their pass validity time.`
                : `Cảnh báo an ninh: Hiện có ${overstayCount} khách đang ở trong tòa nhà đã quá thời hạn lưu trú.`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isAutoRemindingAll}
              onClick={() => void handleAutoSendOverstayAll(false)}
              className="px-2.5 py-1 bg-[#C5A880] hover:bg-white text-[#0A0E14] text-[11px] font-bold flex items-center gap-1 cursor-pointer rounded-none disabled:opacity-50"
            >
              {isAutoRemindingAll ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BellRing className="w-3.5 h-3.5" />
              )}
              <span>{t('Gửi Nhắc Tự Động', 'Auto-Send Reminders')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterStatus('CHECKED_IN');
                setActiveTab('LIST');
              }}
              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer rounded-none"
            >
              {t('Kiểm Tra Ngay', 'Inspect Now')}
            </button>
          </div>
        </div>
      )}

      {/* Bảng kết quả AI Phát Hiện Bất Thường An Ninh Khách Thăm */}
      {aiScanResult && (
        <div className="bg-[#0E131B] border border-[#C5A880]/60 p-4 space-y-3.5 rounded-none">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222B35] pb-2.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#C5A880]" />
              <span className="font-serif text-sm font-bold text-white">
                {t('Báo Cáo AI Phát Hiện Bất Thường An Ninh Khách Thăm', 'AI Visitor Security Anomaly Report')}
              </span>
              <span
                className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                  aiScanResult.riskLevel === 'HIGH'
                    ? 'bg-rose-950/70 border-rose-500 text-rose-300'
                    : aiScanResult.riskLevel === 'MEDIUM'
                      ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                      : 'bg-emerald-950/70 border-emerald-500 text-emerald-300'
                }`}
              >
                {t('Mức rủi ro:', 'Risk:')}{' '}
                {aiScanResult.riskLevel === 'HIGH'
                  ? t('CAO', 'HIGH')
                  : aiScanResult.riskLevel === 'MEDIUM'
                    ? t('TRUNG BÌNH', 'MEDIUM')
                    : t('AN TOÀN', 'LOW')}{' '}
                ({aiScanResult.riskScore}/100)
              </span>
            </div>

            <button
              type="button"
              onClick={() => setAiScanResult(null)}
              className="p-1 text-gray-400 hover:text-white cursor-pointer"
              aria-label={t('Đóng', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 bg-[#141B24] border border-[#222B35] text-xs text-gray-200 leading-relaxed">
            <AiMessageFormatter content={aiScanResult.aiBriefing} isUser={false} />
          </div>

          {aiScanResult.anomalies.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {aiScanResult.anomalies.map((item) => {
                const matchedPass = item.passId ? passesList.find((p) => p.id === item.passId) : undefined;
                return (
                  <div
                    key={item.id}
                    className={`p-3 border space-y-1.5 rounded-none ${
                      item.severity === 'HIGH'
                        ? 'bg-rose-950/25 border-rose-500/60'
                        : 'bg-amber-950/20 border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-white">{item.title}</div>
                      <span
                        className={`px-1.5 py-0.5 text-[9.5px] font-mono font-bold shrink-0 ${
                          item.severity === 'HIGH'
                            ? 'bg-rose-600/30 text-rose-200 border border-rose-500/60'
                            : 'bg-amber-600/30 text-amber-200 border border-amber-500/60'
                        }`}
                      >
                        {item.severity === 'HIGH' ? t('Mức cao', 'High') : t('Cần lưu ý', 'Medium')}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-300 leading-relaxed">{item.detail}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#222B35]/70">
                      <span className="text-[10.5px] text-[#C5A880]">{item.recommendedAction}</span>
                      <div className="flex items-center gap-1.5">
                        {item.type === 'OVERSTAY_GUEST' && matchedPass && (
                          <button
                            type="button"
                            disabled={remindingPassId === matchedPass.id}
                            onClick={() => void handleAutoSendOverstaySingle(matchedPass)}
                            className="px-2 py-0.5 bg-[#C5A880] hover:bg-white text-[#0A0E14] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer rounded-none disabled:opacity-50"
                          >
                            {remindingPassId === matchedPass.id ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <BellRing className="w-3 h-3" />
                            )}{' '}
                            {remindedPassIds[matchedPass.id]
                              ? t('Đã Gửi Nhắc', 'Reminded')
                              : t('Gửi Nhắc Ngay', 'Send Now')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setTableSearch(item.apartmentCode);
                            setFilterStatus('ALL');
                            setActiveTab('LIST');
                          }}
                          className="px-2 py-0.5 bg-[#141B24] hover:bg-[#1E2735] border border-[#2D3748] text-[10.5px] text-gray-200 cursor-pointer rounded-none"
                        >
                          {t('Lọc căn', 'Filter')} {item.apartmentCode}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: BẢNG DANH SÁCH KHÁCH MỜI */}
      {activeTab === 'LIST' && (
        <div className="bg-[#121820] border border-[#222B35] p-4 space-y-3">
          {/* Thanh tìm kiếm & xác thực PIN / QR */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'ALL', label: `${t('Tất cả', 'All')} (${totalPasses})` },
                { id: 'ACTIVE', label: `${t('Chờ đến', 'Expected')} (${pendingCount})` },
                { id: 'CHECKED_IN', label: `${t('Đang ở trong', 'Inside')} (${inBuildingCount})` },
                { id: 'COMPLETED', label: `${t('Đã về', 'Departed')} (${completedCount})` },
                { id: 'EXPIRED', label: `${t('Quá hạn', 'Expired')} (${expiredCount})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterStatus(f.id)}
                  className={`px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                    filterStatus === f.id
                      ? 'bg-[#C5A880] text-[#0A0E14] font-bold'
                      : 'bg-[#161D26] text-gray-400 hover:text-white border border-[#222B35]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#C5A880] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && tableSearch.trim()) {
                      e.preventDefault();
                      handleVerifySearchCode();
                    }
                  }}
                  placeholder={t('Nhập mã PIN 6 số, mã QR, tên khách, căn hộ...', 'Search 6-digit PIN, QR ID, guest, unit...')}
                  className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] pl-9 pr-8 py-1.5 text-xs text-white placeholder-gray-500 outline-none rounded-none"
                />
                {tableSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setTableSearch('');
                      setVerifyBanner(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={isVerifyingPin}
                onClick={handleVerifySearchCode}
                className="px-3 py-1.5 bg-[#161D26] hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0A0E14] border border-[#C5A880]/60 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap rounded-none disabled:opacity-50"
                title={t('Xác thực trực tiếp mã PIN 6 số hoặc mã QR với máy chủ', 'Verify 6-digit PIN or QR code against server')}
              >
                {isVerifyingPin ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Scan className="w-3.5 h-3.5" />}
                <span>{t('Xác Thực PIN', 'Verify PIN')}</span>
              </button>
            </div>
          </div>

          {/* Banner kết quả xác thực mã PIN/QR */}
          {verifyBanner && (
            <div
              className={`p-3 border text-xs flex flex-wrap items-center justify-between gap-2 rounded-none ${
                verifyBanner.scanResult === 'VALID'
                  ? 'bg-emerald-950/40 border-emerald-500/70 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-500/70 text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                {verifyBanner.scanResult === 'VALID' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-bold">
                    {t(verifyBanner.title)}
                    {verifyBanner.host?.apartmentCode ? ` • ${t('Căn', 'Unit')} ${verifyBanner.host.apartmentCode}` : ''}
                  </div>
                  <div className="text-[11px] opacity-90">{t(verifyBanner.message)}</div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {verifyBanner.canEnter && verifyBanner.visitor?.passId && verifyBanner.visitor.status === 'ACTIVE' && (
                  <button
                    type="button"
                    disabled={busyPassId === verifyBanner.visitor.passId}
                    onClick={() => openCheckInVerification(verifyBanner.visitor!.passId)}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer rounded-none disabled:opacity-50"
                  >
                    <LogIn className="w-3.5 h-3.5" /> {t('Đối Chiếu & Vào', 'Verify & Check In')}
                  </button>
                )}
                {verifyBanner.visitor?.passId && verifyBanner.visitor.status === 'CHECKED_IN' && (
                  <button
                    type="button"
                    disabled={busyPassId === verifyBanner.visitor.passId}
                    onClick={() => handleCheckOut(verifyBanner.visitor!.passId)}
                    className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer rounded-none disabled:opacity-50"
                  >
                    <LogOut className="w-3.5 h-3.5" /> {t('Khách Ra Về', 'Check Out')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setVerifyBanner(null)}
                  className="p-1 text-gray-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-[#161D26] text-gray-400 uppercase text-[10px] tracking-wider border-y border-[#222B35]">
                <tr>
                  <th className="py-3 px-3">{t('Mã PIN', 'PIN Code')}</th>
                  <th className="py-3 px-3">{t('Khách Mời', 'Visitor')}</th>
                  <th className="py-3 px-3">{t('Căn Hộ & Chủ Hộ', 'Apartment & Host')}</th>
                  <th className="py-3 px-3">{t('Thời Gian', 'Time')}</th>
                  <th className="py-3 px-3">{t('Trạng Thái', 'Status')}</th>
                  <th className="py-3 px-3 text-right">{t('Thao Tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222B35]">
                {filteredPasses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-gray-400">
                      <Users className="w-7 h-7 text-gray-600 mx-auto mb-1.5" />
                      <div>{t('Không có khách mời nào trong danh sách này.', 'No visitor passes found.')}</div>
                    </td>
                  </tr>
                ) : (
                  filteredPasses.map(({ pass, effectiveStatus, overstay }) => (
                    <tr key={pass.id} className="hover:bg-[#161D26]/70 transition-colors">
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 bg-[#0E131B] border border-[#C5A880]/50 text-[#C5A880] font-mono font-bold tracking-widest inline-flex items-center whitespace-nowrap">
                          {pass.pinCode}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white">{pass.visitorName}</span>
                          <span className="px-1.5 py-0.5 text-[9.5px] font-mono border border-[#2D3748] bg-[#0E131B] text-gray-300 whitespace-nowrap">
                            {pass.entryType === 'MULTI' ? t('Nhiều lượt', 'Multi') : t('1 lượt', 'Single')}
                          </span>
                          {pass.idVerified && (
                            <span className="px-1.5 py-0.5 text-[9.5px] font-mono border border-emerald-500/50 bg-emerald-950/60 text-emerald-300 whitespace-nowrap">
                              {t('✓ Đã soi CCCD', '✓ ID Checked')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-400 font-mono">
                          {pass.phoneNumber || t('Không SĐT', 'No phone')}
                          {pass.visitorIdCard ? ` • CCCD ${maskIdCard(pass.visitorIdCard)}` : ''}
                          {pass.licensePlate ? ` • ${pass.licensePlate}` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-mono font-bold text-[#C5A880]">
                          {t('Căn', 'Unit')} {pass.apartmentCode}
                        </div>
                        <div className="text-[11px] text-gray-400">{pass.hostName}</div>
                      </td>

                      <td className="py-3 px-3 text-[11px]">
                        {effectiveStatus === 'CHECKED_IN' && pass.checkedInAt ? (
                          <div className="space-y-0.5">
                            <span className={overstay ? 'text-rose-300 font-semibold' : 'text-emerald-300'}>
                              {t('Vào lúc', 'In at')}{' '}
                              {new Date(pass.checkedInAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            {overstay && (
                              <div className="text-[10px] text-rose-400">
                                {t('Quá hạn từ', 'Overdue since')}{' '}
                                {new Date(pass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            )}
                          </div>
                        ) : effectiveStatus === 'COMPLETED' && pass.checkedOutAt ? (
                          <span className="text-gray-400">
                            {t('Về lúc', 'Out at')}{' '}
                            {new Date(pass.checkedOutAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        ) : (
                          <span className={effectiveStatus === 'EXPIRED' ? 'text-rose-300/90' : ''}>
                            {t('Hạn đến', 'Until')}{' '}
                            {new Date(pass.validUntil).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}{' '}
                            ({new Date(pass.validUntil).toLocaleDateString('vi-VN')})
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        {effectiveStatus === 'CHECKED_IN' ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-2 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-500/60 text-[10.5px] font-bold inline-flex items-center whitespace-nowrap">
                              {t('Đang ở trong', 'Inside')}
                            </span>
                            {overstay && (
                              <span className="px-1.5 py-0.5 bg-rose-950 text-rose-300 border border-rose-500/70 text-[10px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap">
                                <AlertTriangle className="w-2.5 h-2.5" /> {t('Quá giờ', 'Overstay')}
                              </span>
                            )}
                          </div>
                        ) : effectiveStatus === 'ACTIVE' ? (
                          <span className="px-2 py-0.5 bg-amber-950 text-amber-300 border border-amber-500/60 text-[10.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3 h-3" /> {t('Chờ đến', 'Expected')}
                          </span>
                        ) : effectiveStatus === 'COMPLETED' ? (
                          <span className="px-2 py-0.5 bg-gray-800 text-gray-300 border border-gray-600 text-[10.5px] inline-flex items-center whitespace-nowrap">
                            {t('Đã ra về', 'Departed')}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-600 text-[10.5px] inline-flex items-center whitespace-nowrap">
                            {t('Quá hạn', 'Expired')}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {effectiveStatus === 'ACTIVE' && (
                            <button
                              type="button"
                              disabled={busyPassId === pass.id}
                              onClick={() => openCheckInVerification(pass)}
                              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busyPassId === pass.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <LogIn className="w-3.5 h-3.5" />
                              )}{' '}
                              {t('Xác Nhận Vào', 'Check In')}
                            </button>
                          )}

                          {effectiveStatus === 'CHECKED_IN' && overstay && (
                            <button
                              type="button"
                              disabled={remindingPassId === pass.id}
                              onClick={() => void handleAutoSendOverstaySingle(pass)}
                              className={`px-2.5 py-1 font-bold text-xs flex items-center gap-1 cursor-pointer rounded-none whitespace-nowrap disabled:opacity-50 ${
                                remindedPassIds[pass.id]
                                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/60'
                                  : 'bg-[#C5A880] hover:bg-white text-[#0A0E14]'
                              }`}
                              title={t('Tự động gửi nhắc quá giờ theo văn phong chuẩn Skyline tới chủ hộ', 'Auto-send standardized Skyline overstay reminder to host')}
                            >
                              {remindingPassId === pass.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : remindedPassIds[pass.id] ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <BellRing className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {remindedPassIds[pass.id]
                                  ? t('Đã Gửi Nhắc', 'Reminded')
                                  : t('Gửi Nhắc Ngay', 'Send Now')}
                              </span>
                            </button>
                          )}

                          {effectiveStatus === 'CHECKED_IN' && (
                            <button
                              type="button"
                              disabled={busyPassId === pass.id}
                              onClick={() => handleCheckOut(pass.id)}
                              className="px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busyPassId === pass.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <LogOut className="w-3.5 h-3.5" />
                              )}{' '}
                              {t('Khách Ra Về', 'Check Out')}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openPassDetail(pass)}
                            className="px-2.5 py-1 bg-[#161B22] hover:bg-[#1E2633] text-gray-300 hover:text-white border border-[#2D3748] text-[11px] cursor-pointer"
                          >
                            {t('Chi tiết', 'Details')}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeletePass(pass)}
                            className={`p-1 cursor-pointer ${
                              effectiveStatus === 'CHECKED_IN'
                                ? 'text-gray-700 hover:text-amber-400'
                                : 'text-gray-500 hover:text-rose-400'
                            }`}
                            title={
                              effectiveStatus === 'CHECKED_IN'
                                ? t('Cần xác nhận Khách Ra Về trước khi xóa', 'Check out guest before deleting')
                                : t('Xóa', 'Delete')
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: LỊCH SỬ RA VÀO */}
      {activeTab === 'AUDIT_LOGS' && (
        <div className="bg-[#121820] border border-[#222B35] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#222B35] pb-3">
            <div className="font-serif text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#C5A880]" />
              {t('Nhật Ký Khách Ra Vào Sảnh', 'Visitor Entry & Exit Logs')}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder={t('Tìm tên khách, căn hộ...', 'Search visitor, unit...')}
                className="w-full bg-[#161B22] border border-[#2D3748] pl-9 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none focus:border-[#C5A880]"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-[#161D26] text-gray-400 uppercase text-[10px] border-y border-[#222B35]">
                <tr>
                  <th className="py-2.5 px-3">{t('Thời Gian', 'Time')}</th>
                  <th className="py-2.5 px-3">{t('Căn Hộ', 'Apartment')}</th>
                  <th className="py-2.5 px-3">{t('Khách Mời', 'Visitor')}</th>
                  <th className="py-2.5 px-3">{t('Trạng Thái', 'Action')}</th>
                  <th className="py-2.5 px-3">{t('Ghi Chú', 'Notes')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222B35]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-gray-500">
                      {t('Chưa có lịch sử ra vào.', 'No logs recorded yet.')}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-[#161B22]/60">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-gray-400 whitespace-nowrap">{log.timestamp}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#C5A880]">
                        {t('Căn', 'Unit')} {log.apartmentCode}
                      </td>
                      <td className="py-2.5 px-3 text-white font-medium">{log.visitorName || '---'}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold border ${
                            log.action === 'CHECK_IN'
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-600/60'
                              : log.action === 'CHECK_OUT'
                              ? 'bg-amber-950 text-amber-300 border-amber-600/60'
                              : 'bg-sky-950 text-sky-300 border-sky-600/60'
                          } inline-flex items-center whitespace-nowrap`}
                        >
                          {log.action === 'CHECK_IN'
                            ? t('KHÁCH VÀO', 'CHECK IN')
                            : log.action === 'CHECK_OUT'
                            ? t('KHÁCH VỀ', 'CHECK OUT')
                            : t('TRA CỨU', 'VERIFIED')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-gray-400 truncate max-w-xs">{t(log.note)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: ĐĂNG KÝ KHÁCH TẠI QUẦY */}
      {isQuickPassModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0E131B] border border-[#C5A880] text-white p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <h3 className="font-serif text-lg font-bold text-white">
                {t('Đăng Ký Khách Thăm Tại Quầy', 'Register Walk-in Visitor')}
              </h3>
              <button type="button" onClick={resetQuickPassForm} className="text-gray-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            {!createdQuickPass ? (
              <form onSubmit={handleCreateQuickPass} noValidate className="space-y-3.5 text-xs">
                {quickPassError && (
                  <div className="p-2.5 bg-rose-950/40 border border-rose-500/60 text-rose-200 text-[11px] flex items-start gap-2 rounded-none">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">{quickPassError}</span>
                  </div>
                )}

                <div>
                  <label className="text-gray-300 font-medium block mb-1">{t('Căn Hộ Khách Đến Thăm:', 'Destination Unit:')}</label>
                  <select
                    value={newPassApt}
                    onChange={(e) => {
                      setNewPassApt(e.target.value);
                      setConfirmVacantApt(false);
                      if (quickPassError) setQuickPassError(null);
                    }}
                    className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] text-[#C5A880] font-bold p-2.5 outline-none font-mono rounded-none"
                  >
                    {apartments.length > 0 ? (
                      apartments.map((u) => (
                        <option key={u.code} value={u.code}>
                          {t('Căn', 'Unit')} {u.code} — {u.towerName} ({t('Tầng', 'Fl')} {u.floor})
                          {u.owner?.name ? ` • ${u.owner.name}` : ''}
                          {u.status && u.status !== 'OCCUPIED'
                            ? ` [${
                                u.status === 'VACANT'
                                  ? t('Căn trống', 'Vacant')
                                  : u.status === 'MAINTENANCE'
                                  ? t('Đang bảo trì', 'Maintenance')
                                  : t('Chờ bàn giao', 'Pending Handover')
                              }]`
                            : ''}
                        </option>
                      ))
                    ) : (
                      <option value="CH-06">{t('Căn', 'Unit')} CH-06 — The Tropical BS-07</option>
                    )}
                  </select>

                  {isSelectedUnitVacant && (
                    <div className="mt-2 p-2.5 bg-amber-950/40 border border-amber-500/60 text-amber-200 text-[11px] space-y-2 rounded-none">
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            `Căn hộ ${newPassApt} hiện đang ${
                              selectedQuickPassUnit?.status === 'MAINTENANCE'
                                ? 'bảo trì kỹ thuật'
                                : selectedQuickPassUnit?.status === 'HANDOVER_PENDING'
                                ? 'chờ bàn giao'
                                : 'trống'
                            } (chưa có cư dân ở). Vui lòng xác minh mục đích vào tòa nhà.`,
                            `Unit ${newPassApt} is currently ${
                              selectedQuickPassUnit?.status === 'MAINTENANCE'
                                ? 'under maintenance'
                                : selectedQuickPassUnit?.status === 'HANDOVER_PENDING'
                                ? 'pending handover'
                                : 'vacant'
                            }. Please verify visitor purpose.`
                          )}
                        </span>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer text-white font-medium">
                        <input
                          type="checkbox"
                          checked={confirmVacantApt}
                          onChange={(e) => {
                            setConfirmVacantApt(e.target.checked);
                            if (quickPassError) setQuickPassError(null);
                          }}
                          className="accent-[#C5A880]"
                        />
                        <span>{t('Xác nhận cấp thẻ cho khách xem nhà / bảo trì căn hộ này', 'Confirm issuing pass for viewing / maintenance')}</span>
                      </label>
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-gray-300 font-medium block mb-1">
                    {t('Họ Tên Khách:', 'Visitor Name:')} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newPassVisitorName}
                    onChange={(e) => {
                      setNewPassVisitorName(e.target.value);
                      if (quickPassError) setQuickPassError(null);
                    }}
                    placeholder={t('VD: Nguyễn Văn An', 'e.g. Nguyen Van An')}
                    className={`w-full bg-[#161B22] border focus:border-[#C5A880] text-white p-2.5 outline-none rounded-none ${
                      quickNameError ? 'border-rose-500/80' : 'border-[#2D3748]'
                    }`}
                  />
                  {quickNameError && (
                    <span className="text-[10.5px] text-rose-400 mt-1 block">{quickNameError}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Số Điện Thoại', 'Phone')} <span className="text-rose-400">*</span>:
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={newPassVisitorPhone}
                      onChange={(e) => {
                        setNewPassVisitorPhone(cleanPhoneNumber(e.target.value));
                        if (quickPassError) setQuickPassError(null);
                      }}
                      placeholder="0912345678"
                      className={`w-full bg-[#161B22] border focus:border-[#C5A880] text-white p-2.5 outline-none font-mono rounded-none ${
                        quickPhoneError ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {quickPhoneError && (
                      <span className="text-[10px] text-rose-400 mt-1 block leading-snug">{quickPhoneError}</span>
                    )}
                  </div>
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">
                      {t('Số CCCD (12 số)', 'Citizen ID (12 digits)')} <span className="text-rose-400">*</span>:
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={12}
                      value={newPassIdCard}
                      onChange={(e) => {
                        setNewPassIdCard(cleanCccdNumber(e.target.value));
                        if (quickPassError) setQuickPassError(null);
                      }}
                      placeholder="079092005566"
                      className={`w-full bg-[#161B22] border focus:border-[#C5A880] text-white p-2.5 outline-none font-mono rounded-none ${
                        quickIdCardError ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {quickIdCardError && (
                      <span className="text-[10px] text-rose-400 mt-1 block leading-snug">{quickIdCardError}</span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Biển Số Xe (nếu có):', 'License Plate:')}</label>
                    <input
                      type="text"
                      maxLength={15}
                      value={newPassPlate}
                      onChange={(e) => {
                        setNewPassPlate(cleanLicensePlate(e.target.value));
                        if (quickPassError) setQuickPassError(null);
                      }}
                      placeholder="51K-889.99"
                      className={`w-full bg-[#161B22] border focus:border-[#C5A880] text-[#C5A880] font-mono uppercase p-2.5 outline-none rounded-none ${
                        quickPlateError ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {quickPlateError && (
                      <span className="text-[10px] text-rose-400 mt-1 block leading-snug">{quickPlateError}</span>
                    )}
                  </div>
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Chế Độ Ra Vào:', 'Entry Mode:')}</label>
                    <select
                      value={newPassEntryType}
                      onChange={(e) => setNewPassEntryType(e.target.value as PassEntryType)}
                      className="w-full bg-[#161B22] border border-[#2D3748] text-white p-2.5 outline-none rounded-none"
                    >
                      <option value="SINGLE">{t('Vào 1 lần (Khuyến nghị)', 'Single Entry (Recommended)')}</option>
                      <option value="MULTI">{t('Ra vào nhiều lần', 'Multi Entry')}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Thời Hạn Lưu Trú:', 'Duration:')}</label>
                    <select
                      value={newPassHours}
                      onChange={(e) => setNewPassHours(e.target.value)}
                      className="w-full bg-[#161B22] border border-[#2D3748] text-white p-2.5 outline-none rounded-none"
                    >
                      <option value="2">2 {t('giờ', 'hours')}</option>
                      <option value="4">4 {t('giờ', 'hours')}</option>
                      <option value="8">8 {t('giờ', 'hours')}</option>
                      <option value="24">24 {t('giờ', 'hours')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-gray-300 font-medium block mb-1">{t('Ghi Chú:', 'Note:')}</label>
                    <input
                      type="text"
                      maxLength={250}
                      value={newPassNote}
                      onChange={(e) => {
                        setNewPassNote(e.target.value);
                        if (quickPassError) setQuickPassError(null);
                      }}
                      placeholder={t('Thăm người thân...', 'Visiting host...')}
                      className={`w-full bg-[#161B22] border focus:border-[#C5A880] text-white p-2.5 outline-none rounded-none ${
                        quickNoteError ? 'border-rose-500/80' : 'border-[#2D3748]'
                      }`}
                    />
                    {quickNoteError && (
                      <span className="text-[10px] text-rose-400 mt-1 block leading-snug">{quickNoteError}</span>
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[#222B35]">
                  <button
                    type="button"
                    onClick={resetQuickPassForm}
                    className="px-4 py-2 bg-[#161B22] text-gray-300 border border-[#2D3748] cursor-pointer rounded-none"
                  >
                    {t('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingQuickPass}
                    className="px-5 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] font-bold cursor-pointer rounded-none disabled:opacity-60 flex items-center gap-1.5"
                  >
                    {isSubmittingQuickPass && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('Cấp Mã Khách', 'Issue Pass')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 text-center">
                <div className="p-3 bg-emerald-950/70 border border-emerald-500 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('Đã đăng ký khách thành công!', 'Visitor pass created!')}</span>
                </div>

                <div className="p-4 bg-[#141B24] border border-[#222B35] space-y-2">
                  <div className="text-xs text-gray-400">{t('MÃ PIN CẤP CHO KHÁCH:', 'VISITOR PIN CODE:')}</div>
                  <div className="text-2xl font-mono font-bold text-[#C5A880] tracking-widest">
                    {createdQuickPass.pinCode}
                  </div>
                  <div className="text-xs text-gray-300">
                    {createdQuickPass.visitorName} • {t('Căn', 'Unit')} {createdQuickPass.apartmentCode}
                  </div>
                </div>

                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    disabled={busyPassId === createdQuickPass.id}
                    onClick={() => openCheckInVerification(createdQuickPass)}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <LogIn className="w-3.5 h-3.5" /> {t('Đối Chiếu CCCD & Cho Vào', 'Verify ID & Check In')}
                  </button>
                  <button
                    type="button"
                    onClick={resetQuickPassForm}
                    className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-200 text-xs font-semibold cursor-pointer"
                  >
                    {t('Đóng', 'Close')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 2: CHI TIẾT THẺ KHÁCH */}
      {selectedPassForDetail && (
        <div className="fixed inset-0 z-50 bg-[#0A0E14]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0E131B] border border-[#C5A880] text-white p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5">
              <h3 className="font-serif text-base font-bold text-white">
                {t('Thông Tin Thẻ Khách Mời', 'Visitor Pass Details')}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPassForDetail(null)}
                className="text-gray-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 bg-[#141B24] border border-[#222B35] text-center space-y-2">
              {detailQrDataUrl && (
                <img
                  src={detailQrDataUrl}
                  alt="Visitor QR"
                  className="w-36 h-36 mx-auto border-4 border-white"
                />
              )}
              <div className="text-[10px] text-gray-400 uppercase font-mono">{t('Mã PIN đối chiếu', 'PIN Code')}</div>
              <div className="text-2xl font-mono font-bold text-[#C5A880] tracking-widest">
                {selectedPassForDetail.pinCode}
              </div>
            </div>

            <div className="space-y-1.5 text-xs bg-[#121820] border border-[#222B35] p-3">
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Khách mời:', 'Visitor:')}</span>
                <strong className="text-white">{selectedPassForDetail.visitorName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Căn hộ:', 'Apartment:')}</span>
                <strong className="text-[#C5A880] font-mono">
                  {t('Căn', 'Unit')} {selectedPassForDetail.apartmentCode}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Chủ hộ:', 'Host:')}</span>
                <span className="text-gray-200">{selectedPassForDetail.hostName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Số ĐT / Xe:', 'Phone / Plate:')}</span>
                <span className="font-mono text-gray-300">
                  {selectedPassForDetail.phoneNumber || '---'}
                  {selectedPassForDetail.licensePlate ? ` • ${selectedPassForDetail.licensePlate}` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Số CCCD đăng ký:', 'Registered ID:')}</span>
                <span className="font-mono text-[#C5A880]">
                  {selectedPassForDetail.visitorIdCard || t('Chưa có (thẻ cũ)', 'Not provided')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">{t('Loại thẻ:', 'Entry Mode:')}</span>
                <span className="font-mono text-gray-200">
                  {selectedPassForDetail.entryType === 'MULTI' ? t('Ra vào nhiều lần', 'Multi Entry') : t('Vào 1 lần', 'Single Entry')}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              {getEffectiveVisitorPassStatus(selectedPassForDetail) === 'ACTIVE' && (
                <button
                  type="button"
                  disabled={busyPassId === selectedPassForDetail.id}
                  onClick={() => openCheckInVerification(selectedPassForDetail)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {t('Đối Chiếu & Cho Vào', 'Verify & Check In')}
                </button>
              )}
              {getEffectiveVisitorPassStatus(selectedPassForDetail) === 'CHECKED_IN' && (
                <button
                  type="button"
                  disabled={busyPassId === selectedPassForDetail.id}
                  onClick={() => handleCheckOut(selectedPassForDetail.id)}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {t('Khách Ra Về', 'Check Out')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPassForDetail(null)}
                className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-300 text-xs cursor-pointer"
              >
                {t('Đóng', 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: ĐỐI CHIẾU AN NINH CCCD / VNeID KHI LỄ TÂN CHECK-IN */}
      {checkInVerifyTarget && (
        <div className="fixed inset-0 z-[60] bg-[#0A0E14]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCheckInWithVerification}
            className="w-full max-w-md bg-[#0E131B] border border-[#C5A880] text-white p-5 space-y-4 shadow-2xl rounded-none"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#222B35] pb-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-[#C5A880] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t('Kiểm Soát An Ninh Sảnh • Bước Bắt Buộc', 'Lobby Security Gate • Mandatory Step')}
                </div>
                <h3 className="font-serif text-lg font-bold text-white mt-0.5">
                  {t('Đối Chiếu CCCD Trước Khi Check-In', 'Verify Visitor ID Before Check-In')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckInVerifyTarget(null)}
                className="text-gray-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {checkInVerifyError && (
              <div className="p-2.5 bg-rose-950/50 border border-rose-500/70 text-rose-200 text-xs flex items-start gap-2 rounded-none">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{checkInVerifyError}</span>
              </div>
            )}

            <div className="p-3 bg-[#141B24] border border-[#222B35] space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-gray-400">{t('Họ tên khách:', 'Guest Name:')}</span>
                <strong className="text-white text-right">{checkInVerifyTarget.visitorName}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-400">{t('SĐT khách:', 'Guest Phone:')}</span>
                <span className="font-mono text-gray-200">{checkInVerifyTarget.phoneNumber || '---'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-400">{t('CCCD chủ hộ khai báo:', 'Registered ID:')}</span>
                <strong className="font-mono text-[#C5A880]">
                  {checkInVerifyTarget.visitorIdCard || t('Chưa có — cần ghi nhận tại quầy', 'Missing — record at desk')}
                </strong>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 mt-1 border-t border-[#222B35]">
                <span className="text-gray-400">{t('Căn hộ / Chủ hộ:', 'Unit / Sponsor:')}</span>
                <span className="text-right">
                  <strong className="text-[#C5A880] font-mono">{checkInVerifyTarget.apartmentCode}</strong> •{' '}
                  <span className="text-white">{checkInVerifyTarget.hostName}</span>
                </span>
              </div>
              {checkInVerifyTarget.hostPhone && (
                <div className="flex justify-between gap-2 items-center">
                  <span className="text-gray-400">{t('Gọi xác minh chủ hộ:', 'Verify with Host:')}</span>
                  <a
                    href={`tel:${checkInVerifyTarget.hostPhone}`}
                    className="font-mono text-emerald-400 hover:text-emerald-300 underline"
                  >
                    {checkInVerifyTarget.hostPhone}
                  </a>
                </div>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-300 font-medium mb-1">
                  {checkInVerifyTarget.visitorIdCard
                    ? t('Nhập 4 số cuối (hoặc đủ 12 số) CCCD thực tế để đối khớp tự động:', 'Enter last 4 (or all 12) ID digits to auto-match:')
                    : t('Nhập số CCCD 12 số của khách tại quầy (khuyến nghị):', 'Enter guest 12-digit ID at reception (recommended):')}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={12}
                  value={checkInIdInput}
                  onChange={(e) => {
                    setCheckInIdInput(e.target.value.replace(/\D/g, '').slice(0, 12));
                    if (checkInVerifyError) setCheckInVerifyError(null);
                  }}
                  placeholder={
                    checkInVerifyTarget.visitorIdCard
                      ? isEn
                        ? 'e.g. 5566 or 079092005566'
                        : 'VD: 5566 hoặc 079092005566'
                      : isEn
                      ? 'e.g. 079092005566'
                      : 'VD: 079092005566'
                  }
                  className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] p-2.5 text-white font-mono outline-none rounded-none"
                />
              </div>

              <div>
                <label className="block text-gray-300 font-medium mb-1">
                  {t('Ghi chú lễ tân (nếu có):', 'Reception Note (optional):')}
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={checkInVerifyNote}
                  onChange={(e) => setCheckInVerifyNote(e.target.value)}
                  placeholder={t('VD: Đã soi VNeID mức 2, đã cấp thẻ thang máy tầng 12', 'e.g. Verified VNeID L2, issued lift card')}
                  className="w-full bg-[#161B22] border border-[#2D3748] focus:border-[#C5A880] p-2.5 text-white outline-none rounded-none"
                />
              </div>

              <label className="p-3 bg-emerald-950/30 border border-emerald-500/50 flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checkInIdConfirmed}
                  onChange={(e) => {
                    setCheckInIdConfirmed(e.target.checked);
                    if (checkInVerifyError) setCheckInVerifyError(null);
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#C5A880] cursor-pointer shrink-0"
                />
                <span className="text-emerald-100 leading-relaxed">
                  {t(
                    'Tôi xác nhận đã trực tiếp kiểm tra CCCD/VNeID bản gốc của khách trùng khớp với thông tin bảo lãnh của chủ hộ.',
                    'I confirm I directly inspected the guest original ID / VNeID and verified it matches the host sponsorship.'
                  )}
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#222B35]">
              <button
                type="button"
                onClick={() => setCheckInVerifyTarget(null)}
                className="px-4 py-2 bg-[#161B22] border border-[#2D3748] text-gray-300 text-xs cursor-pointer rounded-none"
              >
                {t('Hủy', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={!checkInIdConfirmed || busyPassId === checkInVerifyTarget.id}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer rounded-none"
              >
                {busyPassId === checkInVerifyTarget.id ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{t('Hoàn Tất Check-In', 'Complete Check-In')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={deleteModalConfig.isOpen}
        onClose={() => setDeleteModalConfig((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={deleteModalConfig.onConfirm}
        title={deleteModalConfig.title}
        message={deleteModalConfig.message}
        itemCode={deleteModalConfig.itemCode}
        itemName={deleteModalConfig.itemName}
      />
    </div>
  );
}
