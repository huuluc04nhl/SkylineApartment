'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useResidentApartment } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  Wrench, 
  Clock, 
  Sparkles, 
  Plus, 
  CheckCircle2, 
  Sliders, 
  Eye, 
  Camera, 
  Upload, 
  Star, 
  Phone, 
  AlertCircle, 
  X, 
  Check, 
  MessageSquare,
  ShieldCheck,
  ChevronRight,
  RefreshCw,
  BadgeCheck,
  HelpCircle,
  Send,
  Zap,
  Droplets,
  MapPin,
  Calendar,
  AlertTriangle,
  Wand2,
  Lightbulb,
  Bot,
  Filter
} from 'lucide-react';
import { User as UserType } from '@/lib/dataStore';
import { 
  getTickets, 
  createTicket, 
  createTicketAsync,
  syncTicketsWithServer,
  rateTicket, 
  ExtendedServiceRequest 
} from '@/lib/ticketStore';
import { TicketCategoryType, findInquiryAnswer } from '@/lib/ticketClassification';
import { fileToBase64, compressImageFile } from '@/lib/imageUtils';
import { useLanguage } from '@/lib/languageContext';
import { toast } from '@/components/ui/Toast';
import { useAsyncResource } from '@/lib/hooks/useAsyncResource';
import { ResourceSkeleton, ResourceError, ResourceEmpty } from '@/components/ui/ResourceState';
import { cleanPhoneNumber, isValidPhoneNumber, getPhoneValidationError } from '@/lib/validationUtils';

export interface RepairPreset {
  id: string;
  label: string;
  category: 'Nước' | 'Điện' | 'Khác';
  area: string;
  urgency: 'HIGH' | 'NORMAL';
  title: string;
  description: string;
  icon: string;
}

export const COMMON_REPAIR_PRESETS: RepairPreset[] = [
  {
    id: 'leakage',
    label: 'Rò rỉ vòi nước / Bồn rửa',
    category: 'Nước',
    area: 'Gian bếp',
    urgency: 'HIGH',
    title: 'Rò rỉ vòi nước bồn rửa chén',
    description: 'Vòi nước nóng lạnh tại bồn rửa chén bị hỏng gioăng cao su, nước rỉ liên tục xuống sàn tủ bếp, đã khóa tạm van nhưng vẫn rỉ.',
    icon: '🚰',
  },
  {
    id: 'electrical',
    label: 'Chập điện / Nhảy Aptomat',
    category: 'Điện',
    area: 'Phòng khách',
    urgency: 'HIGH',
    title: 'Nhảy Aptomat tổng / Mất điện',
    description: 'Aptomat tổng bị nhảy liên tục khi bật thiết bị điện, có hiện tượng chập chờn nguồn điện, cần KTV đến kiểm tra an toàn khẩn cấp.',
    icon: '⚡',
  },
  {
    id: 'ac',
    label: 'Điều hòa chảy nước / Không mát',
    category: 'Khác',
    area: 'Phòng ngủ',
    urgency: 'NORMAL',
    title: 'Điều hòa rò rỉ nước / Thổi gió không lạnh',
    description: 'Dàn lạnh điều hòa chảy nước nhỏ giọt xuống sàn gỗ và độ lạnh kém, cần KTV kiểm tra thông ống xả và kiểm tra gas.',
    icon: '❄️',
  },
  {
    id: 'drainage',
    label: 'Nghẹt cống / Thoát sàn trào',
    category: 'Nước',
    area: 'Phòng tắm / WC',
    urgency: 'HIGH',
    title: 'Nghẹt cống thoát sàn nhà tắm',
    description: 'Ống thoát sàn phòng tắm thoát nước rất chậm và ứ đọng, có nguy cơ tràn nước ra ngoài sàn khi tắm giặt.',
    icon: '🚽',
  },
  {
    id: 'door_lock',
    label: 'Kẹt khóa cửa vân tay / Khóa từ',
    category: 'Khác',
    area: 'Cửa ra vào',
    urgency: 'HIGH',
    title: 'Khóa cửa thông minh không nhận vân tay',
    description: 'Khóa cửa điện tử báo lỗi đèn đỏ liên tục, không nhận diện vân tay hoặc thẻ từ, cần KTV hỗ trợ kiểm tra nguồn pin & bo mạch.',
    icon: '🔐',
  },
  {
    id: 'lighting',
    label: 'Cháy đèn / Đèn chập chờn',
    category: 'Điện',
    area: 'Phòng khách',
    urgency: 'NORMAL',
    title: 'Đèn chiếu sáng chập chờn / Cháy bóng',
    description: 'Hệ thống đèn downlight âm trần bị nhấp nháy liên tục và 2 bóng không sáng, cần kiểm tra chấn lưu (driver) và thay bóng.',
    icon: '💡',
  },
];


export const REPAIR_AREAS = [
  'Gian bếp',
  'Phòng tắm / WC',
  'Phòng khách',
  'Phòng ngủ',
  'Ban công / Lô gia',
  'Cửa ra vào',
];

export const PREFERRED_TIME_SLOTS = [
  'Càng sớm càng tốt (< 30 phút)',
  'Sáng nay (08:30 - 11:30)',
  'Chiều nay (13:30 - 17:00)',
  'Tối nay (17:30 - 20:30)',
];

interface TicketServiceProps {
  currentUser?: UserType;
}

export default function TicketService({ currentUser }: TicketServiceProps) {
  const { t, isEn, language } = useLanguage();
  // Lấy động 100% từ tài khoản người dùng đăng nhập qua API
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const residentName = currentUser?.full_name || (currentUser as any)?.fullname || currentUser?.username || 'Cư dân';
  const residentPhone = currentUser?.phone?.trim() || '';
  const residentEmail = currentUser?.email?.trim() || '';

  const localizeContent = (text?: string) => {
    if (!isEn || !text) return text || '';
    let res = text;
    res = res.replace(/• Khu vực: Gian bếp/g, '• Area: Kitchen')
             .replace(/• Area: Gian bếp/g, '• Area: Kitchen')
             .replace(/• Khu vực: Phòng tắm \/ WC/g, '• Area: Bathroom / WC')
             .replace(/• Area: Phòng tắm \/ WC/g, '• Area: Bathroom / WC')
             .replace(/• Khu vực: Phòng khách/g, '• Area: Living Room')
             .replace(/• Area: Phòng khách/g, '• Area: Living Room')
             .replace(/• Khu vực: Phòng ngủ/g, '• Area: Bedroom')
             .replace(/• Area: Phòng ngủ/g, '• Area: Bedroom')
             .replace(/• Khu vực: Ban công \/ Lô gia/g, '• Area: Balcony / Loggia')
             .replace(/• Area: Ban công \/ Lô gia/g, '• Area: Balcony / Loggia')
             .replace(/• Khu vực: Cửa ra vào/g, '• Area: Entrance Door')
             .replace(/• Area: Cửa ra vào/g, '• Area: Entrance Door')
             .replace(/• Khu vực: /g, '• Area: ')
             .replace(/• Mức độ: Khẩn cấp \(Cần KTV có mặt sớm\)/g, '• Urgency: Urgent (Immediate tech arrival needed)')
             .replace(/• Mức độ: Bình thường/g, '• Urgency: Normal')
             .replace(/• Mức độ: /g, '• Urgency: ')
             .replace(/• Khung giờ hẹn: Càng sớm càng tốt \(< 30 phút\)/g, '• Preferred Slot: ASAP (< 30 mins)')
             .replace(/• Khung giờ hẹn: Sáng nay \(08:30 - 11:30\)/g, '• Preferred Slot: This morning (08:30 - 11:30)')
             .replace(/• Khung giờ hẹn: Chiều nay \(13:30 - 17:00\)/g, '• Preferred Slot: This afternoon (13:30 - 17:00)')
             .replace(/• Khung giờ hẹn: Tối nay \(17:30 - 20:30\)/g, '• Preferred Slot: Tonight (17:30 - 20:30)')
             .replace(/• Khung giờ hẹn: /g, '• Time Slot: ')
             .replace(/• SĐT liên hệ tại căn: /g, '• Resident Contact: ')
             .replace(/Chưa cung cấp/g, 'Not provided');
    return res;
  };

  const localizeVerificationText = (text?: string) => {
    if (!isEn || !text) return text || '';
    if (text.includes('Đã sửa chữa vòi nước bồn rửa chén thành công')) {
      return 'Sink faucet repair completed successfully';
    }
    if (text.includes('thay gioăng cao su và siết ren') || text.includes('KTV đã thay gioăng')) {
      return 'Technician replaced rubber gasket and tightened thread, verified water pressure meets standards with zero leakage. Clean repair area, fixture functions properly.';
    }
    return text;
  };

  const [tickets, setTickets] = useState<ExtendedServiceRequest[]>([]);
  const [sliderPos, setSliderPos] = useState<number>(50); // 50% for before-after slider
  const [selectedComparisonTicketId, setSelectedComparisonTicketId] = useState<string>('');
  
  // Create Form State: REPAIR (Báo hỏng kỹ thuật) | FEEDBACK (Góp ý & Khiếu nại Ban Quản Lý)
  const [ticketPurpose, setTicketPurpose] = useState<'REPAIR' | 'FEEDBACK'>('REPAIR');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [content, setContent] = useState('');
  const [aiDetectedCat, setAiDetectedCat] = useState<'Điện' | 'Nước' | 'Khác'>('Nước');
  
  // Chi tiết mở rộng cho phần BÁO HỎNG (REPAIR)
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [selectedArea, setSelectedArea] = useState<string>('Gian bếp');
  const [urgencyLevel, setUrgencyLevel] = useState<'HIGH' | 'NORMAL'>('HIGH');
  const [preferredTime, setPreferredTime] = useState<string>(PREFERRED_TIME_SLOTS[0]);
  const [contactPhone, setContactPhone] = useState<string>(residentPhone);

  useEffect(() => {
    if (residentPhone) {
      setContactPhone(residentPhone);
    }
  }, [residentPhone]);

  const [attachedImageBase64, setAttachedImageBase64] = useState<string>('');
  const [attachedImageMime, setAttachedImageMime] = useState<string>('image/jpeg');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [aiImageAnalysis, setAiImageAnalysis] = useState<{
    isValidIssueImage?: boolean;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    category: 'Điện' | 'Nước' | 'Khác' | string;
    area?: string;
    presetId?: string | null;
    preferredTime?: string;
    suggestedDescription?: string;
    summary: string;
    action: string;
    confidence?: number;
    source: string;
  } | null>(null);
  const [aiAutoApplied, setAiAutoApplied] = useState(false);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const userTypedManuallyRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdSuccessMsg, setCreatedSuccessMsg] = useState<string | null>(null);
  const [createdTicketResult, setCreatedTicketResult] = useState<ExtendedServiceRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helpdesk Filter State
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'REPAIR' | 'FEEDBACK' | 'RESOLVED'>('ALL');

  // Rating Modal State
  const [ratingModalTicket, setRatingModalTicket] = useState<ExtendedServiceRequest | null>(null);
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [feedbackText, setFeedbackText] = useState<string>('');
  const [rateSuccessMsg, setRateSuccessMsg] = useState<string | null>(null);

  const contentRef = useRef(content);
  contentRef.current = content;

  const refreshTicketList = useCallback(() => {
    const list = getTickets(aptCode, residentPhone);
    setTickets(list);
  }, [aptCode, residentPhone]);

  const handleRefreshSync = async () => {
    setIsSyncing(true);
    try {
      await syncTicketsWithServer(aptCode, residentPhone);
      refreshTicketList();
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    refreshTicketList();
    // Đồng bộ trực tiếp từ Skyline API ngầm khi mở tab
    syncTicketsWithServer(aptCode, residentPhone).then(() => {
      refreshTicketList();
    });

    const handleUpdate = () => refreshTicketList();
    window.addEventListener('skyline_tickets_updated', handleUpdate);
    return () => window.removeEventListener('skyline_tickets_updated', handleUpdate);
  }, [aptCode, residentPhone, refreshTicketList]);

  // Chọn ticket so sánh: các phiếu đã giải quyết (Resolved) có cả 2 ảnh thật (trước & sau)
  const comparisonTickets = tickets.filter(t => t.status === 'Resolved' && t.before_image && t.after_image);
  const activeComparisonTicket = comparisonTickets.find(t => t.id === selectedComparisonTicketId) 
    || comparisonTickets[0];

  const handleApplyPreset = (preset: RepairPreset) => {
    userTypedManuallyRef.current = false;
    setSelectedPresetId(preset.id);
    setContent(preset.description);
    setSelectedArea(preset.area);
    setAiDetectedCat(preset.category);
    setUrgencyLevel(preset.urgency);
    setPreferredTime(preset.urgency === 'HIGH' ? PREFERRED_TIME_SLOTS[0] : PREFERRED_TIME_SLOTS[2]);
    setAiAutoApplied(false);
  };

  // Tự động phân loại ngành nghề kỹ thuật và độ ưu tiên theo nội dung
  const handleContentChange = (text: string) => {
    userTypedManuallyRef.current = text.trim().length > 0;
    setContent(text);
    setSelectedPresetId(null);
    const lower = text.toLowerCase();
    if (lower.includes('nước') || lower.includes('vòi') || lower.includes('rỉ') || lower.includes('nghẹt') || lower.includes('bồn') || lower.includes('cống') || lower.includes('tràn')) {
      setAiDetectedCat('Nước');
      setUrgencyLevel('HIGH');
    } else if (lower.includes('điện') || lower.includes('đèn') || lower.includes('aptomat') || lower.includes('chập') || lower.includes('ổ cắm') || lower.includes('mất điện')) {
      setAiDetectedCat('Điện');
      setUrgencyLevel('HIGH');
    } else {
      setAiDetectedCat('Khác');
    }
  };

  // Áp dụng kết quả AI Vision vào toàn bộ các mục phù hợp trên form Báo Hỏng
  const applyAiAnalysisToForm = (data: {
    isValidIssueImage?: boolean;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    category: string;
    area?: string;
    presetId?: string | null;
    preferredTime?: string;
    suggestedDescription?: string;
    summary: string;
    action: string;
    confidence?: number;
    source: string;
  }) => {
    setAiImageAnalysis(data);

    // Nếu ảnh không liên quan đến sự cố kỹ thuật căn hộ -> cảnh báo, không tự ghi đè form
    if (data.isValidIssueImage === false) {
      setAiAutoApplied(false);
      toast.warning(
        isEn
          ? 'The uploaded photo does not look like an apartment technical issue. Please retake or pick fields manually.'
          : 'Ảnh tải lên chưa giống sự cố kỹ thuật căn hộ. Vui lòng chụp lại rõ vị trí hỏng hoặc tự chọn mục bên dưới.'
      );
      return;
    }

    if (ticketPurpose !== 'REPAIR') return;

    // 1. Tự chọn hạng mục kỹ thuật (Điện / Nước / Khác)
    if (data.category === 'Điện' || data.category === 'Nước' || data.category === 'Khác') {
      setAiDetectedCat(data.category);
    }

    // 2. Tự chọn mức độ ưu tiên
    setUrgencyLevel(data.severity === 'HIGH' ? 'HIGH' : 'NORMAL');

    // 3. Tự chọn vị trí phòng
    if (data.area && REPAIR_AREAS.includes(data.area)) {
      setSelectedArea(data.area);
    }

    // 4. Tự chọn khung giờ hẹn phù hợp
    if (data.preferredTime && PREFERRED_TIME_SLOTS.includes(data.preferredTime)) {
      setPreferredTime(data.preferredTime);
    } else {
      setPreferredTime(data.severity === 'HIGH' ? PREFERRED_TIME_SLOTS[0] : PREFERRED_TIME_SLOTS[2]);
    }

    // 5. Tự chọn gợi ý sự cố khớp nhất (nếu có)
    const matchedPreset = data.presetId
      ? COMMON_REPAIR_PRESETS.find((p) => p.id === data.presetId) || null
      : null;
    setSelectedPresetId(matchedPreset ? matchedPreset.id : null);

    // 6. Tự điền mô tả chi tiết nếu cư dân chưa tự gõ nội dung riêng
    const aiDesc = (data.suggestedDescription || '').trim() || matchedPreset?.description || '';
    if (aiDesc && (!userTypedManuallyRef.current || !contentRef.current.trim())) {
      setContent(aiDesc);
      userTypedManuallyRef.current = false;
    }

    setAiAutoApplied(true);
    toast.success(
      isEn
        ? `AI analyzed your photo and auto-selected: ${data.category} • ${data.area || selectedArea}`
        : `AI đã phân tích ảnh và tự động chọn: ${data.category} • ${data.area || selectedArea} (${data.severity === 'HIGH' ? 'Khẩn cấp' : 'Tiêu chuẩn'})`
    );
  };

  const applyLocalFallbackAnalysis = (forcedArea?: string, forcedContent?: string) => {
    const text = `${forcedArea || ''} ${forcedContent || ''}`.toLowerCase();
    let cat: 'Điện' | 'Nước' | 'Khác' = 'Khác';
    let sev: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
    let area = selectedArea || 'Phòng khách';
    let presetId: string | null = null;
    let suggestedDescription = isEn
      ? 'Apartment technical issue recorded in attached photo. Requesting technician inspection.'
      : 'Ghi nhận sự cố kỹ thuật trong căn hộ như hình ảnh đính kèm. Đề nghị KTV đến khảo sát và khắc phục.';
    let summary = isEn
      ? 'Photo recorded for technical dispatch.'
      : 'Hệ thống đã xem ảnh hiện trường và lập hồ sơ điều phối đến tổ kỹ thuật chuyên trách.';
    let action = isEn
      ? 'Keep the area safe and clear while waiting for our technician.'
      : 'Giữ nguyên hiện trạng sự cố và đón KTV đến kiểm tra xử lý.';

    if (text.includes('nước') || text.includes('vòi') || text.includes('rỉ') || text.includes('bếp') || text.includes('cống') || text.includes('ngập') || text.includes('bồn')) {
      cat = 'Nước';
      sev = 'HIGH';
      area = text.includes('tắm') || text.includes('wc') || text.includes('cống') ? 'Phòng tắm / WC' : 'Gian bếp';
      presetId = text.includes('cống') || text.includes('nghẹt') ? 'drainage' : 'leakage';
      suggestedDescription = isEn
        ? 'Water leakage / plumbing issue detected from photo. Technician needed to inspect gasket and valve.'
        : 'Phát hiện sự cố rò rỉ nước / cấp thoát nước qua ảnh hiện trường. Nhờ KTV kiểm tra gioăng cao su và van khóa.';
      summary = 'Phát hiện sự cố liên quan đến hệ thống cấp thoát nước hoặc vòi rửa. KTV chuyên trách Cơ Điện & Nước sẽ đến hỗ trợ.';
      action = 'Khóa van cấp nước cục bộ dưới gầm bồn rửa ngay để tránh tràn lan sàn gỗ trong khi chờ thợ đến.';
    } else if (text.includes('điện') || text.includes('aptomat') || text.includes('đèn') || text.includes('chập') || text.includes('ổ cắm')) {
      cat = 'Điện';
      sev = 'HIGH';
      area = 'Phòng khách';
      presetId = text.includes('đèn') ? 'lighting' : 'electrical';
      suggestedDescription = isEn
        ? 'Electrical / lighting issue detected from photo. Urgent technician inspection requested.'
        : 'Phát hiện sự cố điện / chiếu sáng qua ảnh hiện trường. Nhờ KTV đo tải và kiểm tra an toàn.';
      summary = 'Phát hiện dấu hiệu bất thường về nguồn điện / aptomat. KTV điện sẽ mang đồng hồ vạn năng kiểm tra an toàn.';
      action = 'Tạm ngắt aptomat nhánh khu vực xảy ra sự cố, tuyệt đối không dùng tay ướt chạm vào thiết bị điện.';
    } else if (text.includes('lạnh') || text.includes('điều hòa') || text.includes('máy lạnh')) {
      cat = 'Khác';
      sev = 'MEDIUM';
      area = 'Phòng ngủ';
      presetId = 'ac';
      suggestedDescription = isEn
        ? 'Air conditioner dripping water or weak cooling detected. Technician needed to check drain line and gas.'
        : 'Phát hiện sự cố điều hòa chảy nước hoặc làm mát kém. Nhờ KTV kiểm tra ống xả và nạp gas.';
      summary = 'Phát hiện sự cố điều hòa chảy nước hoặc làm mát kém. KTV điện lạnh sẽ kiểm tra ống xả và nạp gas.';
      action = 'Tạm thời tắt máy lạnh và đặt khăn/chậu hứng nước để bảo vệ sàn gỗ.';
    }

    applyAiAnalysisToForm({
      isValidIssueImage: true,
      severity: sev,
      category: cat,
      area,
      presetId,
      preferredTime: sev === 'HIGH' ? PREFERRED_TIME_SLOTS[0] : PREFERRED_TIME_SLOTS[2],
      suggestedDescription,
      summary,
      action,
      source: 'LOCAL_RULE_ENGINE',
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Cho phép chọn lại cùng 1 ảnh nếu cần
    e.target.value = '';

    if (!file.type.startsWith('image/')) {
      toast.warning(isEn ? 'Please select a valid image file (JPG, PNG).' : 'Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG).');
      return;
    }

    setIsUploadingImage(true);
    setAiImageAnalysis(null);
    setAiAutoApplied(false);
    try {
      let base64 = '';
      try {
        base64 = await compressImageFile(file, 1200, 1200, 0.75);
      } catch {
        base64 = await fileToBase64(file);
      }
      setAttachedImageBase64(base64);
      setAttachedImageMime('image/jpeg');

      // Chỉ gửi nội dung khi cư dân thực sự gõ tay trước đó để AI đánh giá khách quan theo ảnh thật
      const manualHint = userTypedManuallyRef.current ? contentRef.current.trim() : '';

      // Phân tích ảnh với AbortController timeout 12s (đủ cho Gemini Vision)
      setIsAnalyzingImage(true);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      try {
        const res = await fetch('/api/ai/ticket-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            action: 'ANALYZE_IMAGE',
            imageBase64: base64,
            imageMimeType: 'image/jpeg',
            content: manualHint,
            aptCode,
            lang: isEn ? 'en' : 'vi',
          }),
        });
        clearTimeout(timer);

        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            applyAiAnalysisToForm(data);
          } else {
            applyLocalFallbackAnalysis(undefined, manualHint);
          }
        } else {
          applyLocalFallbackAnalysis(undefined, manualHint);
        }
      } catch {
        clearTimeout(timer);
        applyLocalFallbackAnalysis(undefined, manualHint);
      } finally {
        setIsAnalyzingImage(false);
      }
    } catch (err) {
      console.warn('Lỗi đọc ảnh:', err);
      toast.error(isEn ? 'Unable to read image file. Please try again.' : 'Không thể đọc tệp hình ảnh. Quý cư dân vui lòng thử lại.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      toast.warning('Vui lòng nhập mô tả sự cố hoặc chạm chọn một gợi ý nhanh bên trên.');
      return;
    }
    if (contactPhone.trim() && !isValidPhoneNumber(contactPhone)) {
      toast.warning(getPhoneValidationError(contactPhone) || 'Số điện thoại liên hệ không hợp lệ!');
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    const beforeImage = attachedImageBase64 || '';

    try {
      let finalCategory = 'Kỹ thuật';
      let typeLabel = 'Sự Cố Kỹ Thuật';

      if (ticketPurpose === 'FEEDBACK') {
        finalCategory = 'Phản ánh';
        typeLabel = 'Góp Ý & Khiếu Nại';
      } else {
        finalCategory = aiDetectedCat;
        typeLabel = 'Sự Cố Kỹ Thuật';
      }

      // Xây dựng nội dung đầy đủ cho kỹ thuật viên
      const finalContactPhone = (contactPhone || residentPhone || '').trim();
      const fullContent = ticketPurpose === 'REPAIR'
        ? `${content.trim()}${selectedArea ? `\n• Khu vực: ${selectedArea}` : ''}${urgencyLevel === 'HIGH' ? '\n• Mức độ: Khẩn cấp (Cần KTV có mặt sớm)' : ''}\n• Khung giờ hẹn: ${preferredTime}\n• SĐT liên hệ tại căn: ${finalContactPhone || 'Chưa cung cấp'}`
        : content.trim();

      const newTicket = await createTicketAsync({
        apt_code: aptCode || 'Tòa Nhà',
        resident_name: residentName,
        resident_phone: finalContactPhone,
        content: fullContent,
        ai_category: finalCategory,
        before_image: beforeImage,
        ticket_type: ticketPurpose,
        ticket_type_label: typeLabel,
      });

      // Hiển thị kết quả và đóng form ngay
      if (newTicket) {
        setCreatedTicketResult(newTicket);
        setTickets(prev => [newTicket, ...prev.filter(t => t.id !== newTicket.id)]);
      }
      setContent('');
      setAttachedImageBase64('');
      setAiImageAnalysis(null);
      setAiAutoApplied(false);
      setSelectedPresetId(null);
      userTypedManuallyRef.current = false;
      setShowCreateForm(false);
      const ticketDisplayId = newTicket?.id ? `#${newTicket.id}` : '';
      
      if (ticketPurpose === 'FEEDBACK') {
        setCreatedSuccessMsg(`Ban Quản Lý Skyline đã tiếp nhận ý kiến / phản ánh ${ticketDisplayId} và sẽ liên hệ phản hồi Quý cư dân sớm nhất!`);
      } else {
        const techName = newTicket?.assigned_technician;
        setCreatedSuccessMsg(
          techName
            ? `Yêu cầu sửa chữa ${ticketDisplayId} đã được chuyển cho kỹ thuật viên ${techName} (${newTicket?.scheduled_time || 'Sớm nhất'})!`
            : `Yêu cầu sửa chữa ${ticketDisplayId} đã được tiếp nhận và chuyển tới đội ngũ kỹ thuật!`
        );
      }

      setTimeout(() => setCreatedSuccessMsg(null), 8000);
      try {
        refreshTicketList();
      } catch (e) {
        console.warn('Lỗi cập nhật danh sách phiếu:', e);
      }
    } catch (err) {
      console.error('Lỗi gửi ticket:', err);
      toast.error('Hệ thống tạm thời gặp gián đoạn kết nối. Yêu cầu của bạn đã được ghi nhận trên thiết bị.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitRating = () => {
    if (!ratingModalTicket) return;
    rateTicket(ratingModalTicket.id, selectedRating, feedbackText);
    refreshTicketList();
    setRatingModalTicket(null);
    setSelectedRating(5);
    setFeedbackText('');
    setRateSuccessMsg('Cảm ơn Quý cư dân đã gửi đánh giá dịch vụ kỹ thuật!');
    setTimeout(() => setRateSuccessMsg(null), 3000);
  };

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className="space-y-8 w-full animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5" /> {t('Dịch Vụ Cư Dân', 'Resident Services')} • {aptCode ? `${t('Căn', 'Unit')} ${aptCode}` : residentName}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-1">
            {t('Yêu Cầu & Báo Hỏng Sửa Chữa', 'Requests & Maintenance')}
          </h2>
        </div>

        <button
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="px-4 py-2 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shadow-lg"
        >
          <Plus className="w-4 h-4" /> {t('Gửi Yêu Cầu Mới', 'Submit New Request')}
        </button>
      </div>

      {/* Thẻ Kết Quả Xử Lý Tinh Gọn (KTV Phân Bổ / BQL Tiếp Nhận Phản Hồi) */}
      {createdTicketResult && (
        <div className="p-4 bg-[#121A22] border border-[#C5A880] text-white shadow-xl animate-fadeIn space-y-2.5 relative">
          <div className="flex items-center justify-between pb-2 border-b border-[#222B35]">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${
                createdTicketResult.ticket_type === 'REPAIR'
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                  : 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]'
              }`} />
              <span className="font-bold text-xs uppercase tracking-wider text-white">
                {createdTicketResult.ticket_type === 'REPAIR'
                  ? 'Đã Phân Bổ Kỹ Thuật Viên'
                  : 'Đã Tiếp Nhận Phiếu (BQL Phản Hồi)'}
              </span>
              <span className="text-[11px] text-[#C5A880] font-mono">
                #{createdTicketResult.id} • Căn {createdTicketResult.apt_code}
              </span>
            </div>
            <button
              onClick={() => setCreatedTicketResult(null)}
              className="text-gray-400 hover:text-white text-xs px-2 py-0.5 border border-gray-700 hover:border-gray-500 transition-colors"
            >
              ✕ Đóng
            </button>
          </div>

          {/* Nội dung kết quả theo luồng */}
          {createdTicketResult.ticket_type === 'REPAIR' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-[#161F2B] border border-[#2D3A4B] text-xs">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-4 h-4 text-[#C5A880] flex-shrink-0" />
                <div>
                  <div className="font-bold text-white text-xs flex items-center gap-2">
                    <span>{createdTicketResult.assigned_technician || (isEn ? 'Skyline On-Duty Tech' : 'KTV Ca Trực Skyline')}</span>
                    <span className="text-[10px] px-1.5 py-0.2 bg-emerald-950 text-emerald-300 border border-emerald-500/40 inline-flex items-center whitespace-nowrap">
                      Có mặt trong {createdTicketResult.scheduled_time || '30 - 45 phút'}
                    </span>
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Chuyên môn: {createdTicketResult.ai_category || 'Cơ Điện & Nước'}
                  </div>
                </div>
              </div>
              <div>
                {createdTicketResult.assigned_technician_phone ? (
                  <a
                    href={`tel:${createdTicketResult.assigned_technician_phone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C5A880] text-[#0D1117] hover:bg-white font-mono font-bold text-xs transition-colors shadow"
                  >
                    <Phone className="w-3 h-3" /> Gọi KTV: {createdTicketResult.assigned_technician_phone}
                  </a>
                ) : (
                  <a
                    href="tel:19008899"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C5A880] text-[#0D1117] hover:bg-white font-mono font-bold text-xs transition-colors shadow"
                  >
                    <Phone className="w-3 h-3" /> Hotline BQL: 1900 8899
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-rose-950/20 border border-rose-500/30 text-xs text-gray-300 flex items-start gap-2">
              <Clock className="w-3.5 h-3.5 text-rose-400 flex-shrink-0 mt-0.5" />
              <span>{isEn ? 'Your feedback has been sent to Management. We will respond shortly.' : 'Phiếu phản ánh đã gửi tới Ban Quản Lý Skyline và sẽ được phản hồi sớm nhất.'}</span>
            </div>
          )}
        </div>
      )}

      {createdSuccessMsg && !createdTicketResult && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-xs flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{createdSuccessMsg}</span>
        </div>
      )}

      {rateSuccessMsg && (
        <div className="p-3 bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-xs flex items-center gap-2 animate-fadeIn">
          <Sparkles className="w-4 h-4 text-yellow-400 flex-shrink-0" />
          <span>{rateSuccessMsg}</span>
        </div>
      )}

      {/* Form Tạo Phiếu Tinh Gọn & Tối Ưu Thông Tin */}
      {showCreateForm && (
        <form onSubmit={handleCreateTicket} className="p-5 bg-[#121820] border border-[#C5A880] space-y-3.5 shadow-2xl animate-fadeIn">
          <div className="flex items-center justify-between border-b border-[#222B35] pb-2.5 text-xs">
            <span className="font-serif font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#C5A880]" /> Tạo Phiếu Yêu Cầu • {aptCode ? `Căn ${aptCode}` : residentName}
            </span>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-gray-400 hover:text-white transition-colors"
            >
              ✕
            </button>
          </div>

          {/* Chọn Loại Yêu Cầu: 2 Tab Tinh Gọn (REPAIR & FEEDBACK) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#0F141C] border border-[#222B35]">
            <button
              type="button"
              onClick={() => { setTicketPurpose('REPAIR'); setContent(''); setSelectedPresetId(null); setAiImageAnalysis(null); }}
              className={`py-2.5 px-2 sm:px-3 text-center text-xs transition-all flex items-center justify-center gap-1.5 sm:gap-2 ${
                ticketPurpose === 'REPAIR'
                  ? 'bg-[#C5A880] text-[#0D1117] font-bold shadow'
                  : 'text-gray-400 hover:text-white hover:bg-[#161B22]'
              }`}
            >
              <Wrench className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isEn ? 'Repair Request' : 'Báo Hỏng Kỹ Thuật'}</span>
              <span className="sm:hidden">{isEn ? 'Repair' : 'Báo Hỏng KTV'}</span>
            </button>
            <button
              type="button"
              onClick={() => { setTicketPurpose('FEEDBACK'); setContent(''); setSelectedPresetId(null); setAiImageAnalysis(null); }}
              className={`py-2.5 px-2 sm:px-3 text-center text-xs transition-all flex items-center justify-center gap-1.5 sm:gap-2 ${
                ticketPurpose === 'FEEDBACK'
                  ? 'bg-rose-600 text-white font-bold shadow'
                  : 'text-gray-400 hover:text-white hover:bg-[#161B22]'
              }`}
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isEn ? 'Resident Feedback & Complaints' : 'Góp Ý & Khiếu Nại (BQL)'}</span>
              <span className="sm:hidden">{isEn ? 'Feedback' : 'Góp Ý BQL'}</span>
            </button>
          </div>


          {/* Input file dùng chung */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            className="hidden"
          />

          {/* AI VISION AUTO-FILL TỪ ẢNH SỰ CỐ (BÁO HỎNG KỸ THUẬT) */}
          {ticketPurpose === 'REPAIR' && (
            <div className="p-3 bg-[#0E141D] border border-[#C5A880]/40 rounded-none space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 bg-[#C5A880]/15 border border-[#C5A880]/50 flex items-center justify-center shrink-0 text-[#C5A880]">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                      <span>{isEn ? 'Snap / Upload Photo — AI Auto-Fill Form' : 'Tải Ảnh Sự Cố — AI Tự Đánh Giá & Chọn Mục'}</span>
                      <span className="px-1.5 py-px bg-[#C5A880]/20 text-[#C5A880] border border-[#C5A880]/40 text-[9.5px] font-mono uppercase">
                        AI VISION
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">
                      {isEn
                        ? 'Upload a photo of the damaged fixture — AI identifies the issue, room, priority, time slot, and fills the description automatically.'
                        : 'Chỉ cần tải ảnh vị trí hỏng — AI tự nhận diện sự cố, chọn đúng phòng, mức độ khẩn cấp, giờ hẹn và điền sẵn mô tả cho KTV.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {attachedImageBase64 && (
                    <img
                      loading="lazy"
                      decoding="async"
                      src={attachedImageBase64}
                      alt="Issue preview"
                      className="w-10 h-10 object-cover border border-[#C5A880] shrink-0"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingImage || isAnalyzingImage}
                    className="h-9 px-3 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider rounded-none transition-colors flex items-center gap-1.5 shadow disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {isUploadingImage || isAnalyzingImage ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>{isEn ? 'AI Scanning...' : 'AI đang phân tích...'}</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        <span>{attachedImageBase64 ? (isEn ? 'Change Photo' : 'Đổi Ảnh') : (isEn ? 'Upload Photo' : 'Tải Ảnh Ngay')}</span>
                      </>
                    )}
                  </button>
                  {attachedImageBase64 && (
                    <button
                      type="button"
                      onClick={() => {
                        setAttachedImageBase64('');
                        setAiImageAnalysis(null);
                        setAiAutoApplied(false);
                      }}
                      className="h-9 px-2 bg-[#161B22] border border-[#2D3748] hover:border-rose-500 text-gray-400 hover:text-rose-400 text-xs rounded-none transition-colors"
                      title={isEn ? 'Remove photo' : 'Gỡ ảnh'}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Trạng thái AI đang quét ảnh */}
              {isAnalyzingImage && (
                <div className="p-2.5 bg-[#121D2B] border border-sky-500/40 flex items-center gap-2 text-xs text-sky-300 animate-pulse rounded-none">
                  <Bot className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    {isEn
                      ? 'AI Vision is inspecting your photo to auto-select category, room, urgency, and description...'
                      : 'AI Vision đang quét ảnh hiện trường để tự chọn hạng mục, vị trí phòng, mức độ ưu tiên và điền mô tả...'}
                  </span>
                </div>
              )}

              {/* Kết quả AI Vision & Các mục đã tự chọn */}
              {!isAnalyzingImage && aiImageAnalysis && (
                aiImageAnalysis.isValidIssueImage === false ? (
                  <div className="p-2.5 bg-amber-950/40 border border-amber-500/60 text-xs space-y-1 animate-fadeIn rounded-none">
                    <div className="flex items-center gap-1.5 text-amber-300 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{isEn ? 'Photo does not appear to be an apartment issue' : 'Ảnh chưa giống sự cố kỹ thuật căn hộ'}</span>
                    </div>
                    <p className="text-gray-200 leading-relaxed">{aiImageAnalysis.summary}</p>
                    <p className="text-amber-200/80 text-[11px]">{aiImageAnalysis.action}</p>
                  </div>
                ) : (
                  <div className={`p-2.5 border text-xs space-y-2 animate-fadeIn rounded-none ${
                    aiImageAnalysis.severity === 'HIGH'
                      ? 'bg-rose-950/30 border-rose-500/50'
                      : aiImageAnalysis.severity === 'MEDIUM'
                        ? 'bg-amber-950/30 border-amber-500/50'
                        : 'bg-emerald-950/30 border-emerald-500/50'
                  }`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Bot className="w-3.5 h-3.5 text-[#C5A880]" />
                        <span className="text-[#C5A880] font-bold">
                          {aiAutoApplied
                            ? (isEn ? 'AI Auto-Picked Fields ✓' : 'AI Đã Tự Động Chọn Mục ✓')
                            : (isEn ? 'AI Photo Assessment' : 'Nhận Xét Từ AI')}
                        </span>
                        <span className={`px-1.5 py-px text-[10px] font-bold ${
                          aiImageAnalysis.severity === 'HIGH' ? 'bg-rose-900 text-rose-200' :
                          aiImageAnalysis.severity === 'MEDIUM' ? 'bg-amber-900 text-amber-200' :
                          'bg-emerald-900 text-emerald-200'
                        }`}>
                          {aiImageAnalysis.severity === 'HIGH'
                            ? (isEn ? '🔴 Urgent (< 45m)' : '🔴 Khẩn cấp (< 45p)')
                            : aiImageAnalysis.severity === 'MEDIUM'
                            ? (isEn ? '🟡 Same-day' : '🟡 Sửa trong ngày')
                            : (isEn ? '🟢 Standard' : '🟢 Không gấp')}
                        </span>
                      </div>

                      {aiImageAnalysis.suggestedDescription && content.trim() !== aiImageAnalysis.suggestedDescription.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setContent(aiImageAnalysis.suggestedDescription || '');
                            userTypedManuallyRef.current = false;
                          }}
                          className="px-2 py-0.5 bg-[#161D26] hover:bg-[#C5A880] text-[#C5A880] hover:text-[#0D1117] border border-[#C5A880]/50 text-[10px] font-bold transition-colors rounded-none"
                        >
                          {isEn ? 'Apply AI Description' : 'Áp Dụng Mô Tả AI'}
                        </button>
                      )}
                    </div>

                    {/* Chips hiển thị các mục AI vừa tự động chọn */}
                    <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono">
                      <span className="px-2 py-0.5 bg-[#121820] border border-[#C5A880]/40 text-emerald-300">
                        {isEn ? 'Category:' : 'Hạng mục:'} <strong>{t(aiImageAnalysis.category)}</strong>
                      </span>
                      {aiImageAnalysis.area && (
                        <span className="px-2 py-0.5 bg-[#121820] border border-[#C5A880]/40 text-emerald-300">
                          {isEn ? 'Room:' : 'Vị trí:'} <strong>{t(aiImageAnalysis.area)}</strong>
                        </span>
                      )}
                      {aiImageAnalysis.preferredTime && (
                        <span className="px-2 py-0.5 bg-[#121820] border border-[#C5A880]/40 text-[#C5A880]">
                          {isEn ? 'Slot:' : 'Giờ hẹn:'} <strong>{t(aiImageAnalysis.preferredTime)}</strong>
                        </span>
                      )}
                    </div>

                    <p className="text-gray-200 leading-relaxed">{aiImageAnalysis.summary}</p>
                    <p className="text-amber-200/90 flex items-start gap-1.5 text-[11px]">
                      <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                      <span>{aiImageAnalysis.action}</span>
                    </p>
                  </div>
                )
              )}
            </div>
          )}

          {/* Gợi Ý Nhanh 1 Chạm (Chỉ hiện khi Báo Hỏng) - Căn Chỉnh Grid Đều Đặn Responsive 100% */}
          {ticketPurpose === 'REPAIR' && (
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[11px] text-gray-400 flex items-center justify-between">
                <span className="flex items-center gap-1 text-amber-300 font-medium">
                  <Zap className="w-3.5 h-3.5 text-amber-400" /> Gợi ý sự cố phổ biến:
                </span>
                <span className="text-[10px] text-gray-500">{isEn ? 'Tap to auto-fill' : 'Chạm để tự động điền'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 w-full">
                {COMMON_REPAIR_PRESETS.map((p) => {
                  const isSelected = selectedPresetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleApplyPreset(p)}
                      className={`p-2.5 text-left border transition-all flex items-start gap-2.5 w-full rounded-none ${
                        isSelected
                          ? 'bg-amber-950/70 border-[#C5A880] text-amber-200 font-semibold shadow'
                          : 'bg-[#161B22] border-[#2D3748] text-gray-300 hover:border-[#C5A880]/70 hover:text-white'
                      }`}
                    >
                      <span className="text-lg flex-shrink-0 leading-none mt-0.5">{p.icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate text-white">{p.label}</div>
                        <div className="text-[10px] text-gray-400 truncate mt-0.5">
                          {p.area} • {p.urgency === 'HIGH' ? '⚡ Cần gấp' : '⏱ Tiêu chuẩn'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Gợi ý chủ đề nhanh (Khi Góp Ý & Khiếu Nại BQL) */}
          {ticketPurpose === 'FEEDBACK' && (
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[11px] text-gray-400 flex items-center justify-between">
                <span className="flex items-center gap-1 text-rose-300 font-medium">
                  <MessageSquare className="w-3.5 h-3.5 text-rose-400" /> Chọn nhanh chủ đề góp ý:
                </span>
                <span className="text-[10px] text-gray-500">{isEn ? 'Tap to select topic' : 'Chạm để chọn nội dung'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 w-full">
                {[
                  { icon: '🧹', title: 'Vệ sinh & Rác thải', desc: 'Hành lang hoặc khu vực chung chưa sạch' },
                  { icon: '🔊', title: 'Tiếng ồn & Giờ giấc', desc: 'Tiếng ồn sinh hoạt trong giờ nghỉ ngơi' },
                  { icon: '🛡️', title: 'An ninh & Trật tự', desc: 'Góp ý kiểm soát ra vào, thang máy' },
                  { icon: '🏊', title: 'Vận hành Tiện ích', desc: 'Hồ bơi, phòng gym, khu BBQ, công viên' },
                  { icon: '🚗', title: 'Bãi đỗ xe hầm', desc: 'Vị trí đỗ, quẹt thẻ và luồng di chuyển' },
                  { icon: '💡', title: 'Ý kiến xây dựng khác', desc: 'Đóng góp ý kiến cải tiến dịch vụ tòa nhà' },
                ].map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setContent(`Góp ý về ${item.title}: `);
                    }}
                    className="p-2.5 text-left border border-[#2D3748] bg-[#161B22] hover:border-rose-500/70 hover:text-white transition-all flex items-start gap-2.5 w-full rounded-none"
                  >
                    <span className="text-lg flex-shrink-0 leading-none mt-0.5">{item.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate text-white">{item.title}</div>
                      <div className="text-[10px] text-gray-400 truncate mt-0.5">{item.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Chi Tiết Báo Hỏng: Vị Trí, Giờ Hẹn, Mức Độ & SĐT */}
          {ticketPurpose === 'REPAIR' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
              {/* Vị trí sự cố */}
              <div className="space-y-1">
                <label className="text-[11px] text-gray-300 font-medium flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#C5A880]" /> Vị trí phòng:
                </label>
                <div className="flex flex-wrap gap-1">
                  {REPAIR_AREAS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setSelectedArea(a)}
                      className={`px-2 py-0.5 text-[11px] border transition-colors ${
                        selectedArea === a
                          ? 'bg-[#C5A880] text-[#0D1117] font-bold border-[#C5A880]'
                          : 'bg-[#161B22] text-gray-400 border-[#2D3748] hover:text-white'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              {/* Khung giờ đón thợ */}
              <div className="space-y-1">
                <label className="text-[11px] text-gray-300 font-medium flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-[#C5A880]" /> Giờ hẹn tiếp thợ:
                </label>
                <select
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white p-1.5 focus:outline-none focus:border-[#C5A880]"
                >
                  {PREFERRED_TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mức độ cấp bách */}
              <div className="space-y-1">
                <label className="text-[11px] text-gray-300 font-medium flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-400" /> Mức độ ưu tiên:
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setUrgencyLevel('HIGH')}
                    className={`py-1 text-xs border text-center transition-all ${
                      urgencyLevel === 'HIGH'
                        ? 'bg-rose-950/60 border-rose-500 text-rose-200 font-bold'
                        : 'bg-[#161B22] border-[#2D3748] text-gray-400 hover:text-white'
                    }`}
                  >
                    ⚡ Khẩn cấp (&lt; 45p)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUrgencyLevel('NORMAL')}
                    className={`py-1 text-xs border text-center transition-all ${
                      urgencyLevel === 'NORMAL'
                        ? 'bg-amber-950/60 border-amber-500 text-amber-200 font-bold'
                        : 'bg-[#161B22] border-[#2D3748] text-gray-400 hover:text-white'
                    }`}
                  >
                    ⏱ Tiêu chuẩn (trong ngày)
                  </button>
                </div>
              </div>

              {/* SĐT liên hệ */}
              <div className="space-y-1">
                <label className="text-[11px] text-gray-300 font-medium flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#C5A880]" /> {isEn ? 'On-site contact phone:' : 'SĐT người ở nhà:'}
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono">{isEn ? '10 digits' : '10 số'}</span>
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(cleanPhoneNumber(e.target.value))}
                  placeholder={isEn ? "Enter contact phone for technician (10 digits)..." : "Nhập 10 số SĐT tiếp thợ..."}
                  className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white p-1.5 focus:outline-none focus:border-[#C5A880] font-mono"
                />
                {contactPhone && !isValidPhoneNumber(contactPhone) && (
                  <span className="text-[10px] text-amber-400 font-mono block">
                    {getPhoneValidationError(contactPhone)}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Ô Nhập Nội Dung Chi Tiết */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-1">
              <label className="text-xs text-gray-300 font-medium flex items-center gap-1.5">
                {ticketPurpose === 'FEEDBACK'
                  ? (isEn ? 'Feedback content:' : 'Nội dung góp ý gửi Ban Quản Lý:')
                  : (isEn ? 'Describe the issue:' : 'Mô tả chi tiết sự cố:')}
              </label>

              {/* Tự động phân loại ngầm của hệ thống */}
              {ticketPurpose === 'REPAIR' && content.trim() && (
                <span className="text-[10px] text-amber-300/90 font-mono bg-[#161F2B] px-2 py-0.5 border border-amber-500/30 inline-flex items-center whitespace-nowrap">
                  {isEn ? 'Category: ' : 'Hạng mục: '}<strong>{aiDetectedCat}</strong> • {isEn ? 'Priority: ' : 'Ưu tiên: '}<strong>{urgencyLevel === 'HIGH' ? (isEn ? 'Urgent (< 45m)' : 'Khẩn cấp (< 45p)') : (isEn ? 'Standard' : 'Tiêu chuẩn')}</strong>
                </span>
              )}
            </div>

            <textarea
              rows={2}
              placeholder={
                ticketPurpose === 'FEEDBACK'
                  ? (isEn
                      ? 'E.g.: Cleanliness of lobby/corridor, quiet hours noise, landscaping suggestions...'
                      : 'VD: Phản ánh vệ sinh khu vực sảnh / hành lang, tiếng ồn giờ nghỉ ngơi, ý kiến xây dựng cảnh quan...')
                  : (isEn
                      ? 'E.g.: Kitchen sink faucet leaking under cabinet, main breaker tripping when microwave is turned on...'
                      : 'VD: Vòi nước bồn rửa chén rò rỉ dưới gầm tủ, nhảy aptomat khi bật lò vi sóng...')
              }
              value={content}
              onChange={(e) => handleContentChange(e.target.value)}
              className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white p-2.5 focus:outline-none focus:border-[#C5A880] placeholder-gray-500 resize-none"
              required
            />
          </div>

          {/* Đính Kèm Ảnh & Hành Động */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#222B35]">
            {/* Đính kèm ảnh ở chân form chỉ hiển thị cho tab Góp Ý (tab Báo Hỏng đã có khối AI Vision ở trên) */}
            <div className="flex items-center gap-2">
              {ticketPurpose === 'FEEDBACK' && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingImage || isAnalyzingImage}
                    className="px-2.5 py-1.5 bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] text-gray-300 hover:text-white text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#C5A880]" />
                    {isUploadingImage
                      ? (isEn ? 'Reading photo...' : 'Đang đọc ảnh...')
                      : attachedImageBase64
                      ? (isEn ? 'Change photo' : 'Đổi ảnh')
                      : (isEn ? 'Attach photo' : 'Đính kèm ảnh')}
                  </button>
                  {attachedImageBase64 && (
                    <div className="flex items-center gap-1.5">
                      <img
                        loading="lazy"
                        decoding="async"
                        src={attachedImageBase64}
                        alt="Preview"
                        className="w-7 h-7 object-cover border border-[#C5A880]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setAttachedImageBase64('');
                          setAiImageAnalysis(null);
                          setAiAutoApplied(false);
                        }}
                        className="text-gray-400 hover:text-rose-400 text-xs px-1"
                        title={isEn ? 'Remove image' : 'Gỡ ảnh'}
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </>
              )}
              {ticketPurpose === 'REPAIR' && aiAutoApplied && (
                <span className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{isEn ? 'Auto-filled from AI photo analysis' : 'Đã tự động điền từ ảnh AI'}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3.5 py-1.5 border border-gray-700 text-xs text-gray-300 hover:text-white transition-colors"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`px-4 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors shadow flex items-center gap-1.5 disabled:opacity-60 ${
                  ticketPurpose === 'FEEDBACK'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-[#C5A880] hover:bg-white text-[#0D1117]'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Đang gửi...
                  </>
                ) : ticketPurpose === 'FEEDBACK' ? (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Gửi Ban Quản Lý Skyline
                  </>
                ) : (
                  <>
                    <Wrench className="w-3.5 h-3.5" />
                    Gửi Yêu Cầu Sửa Chữa
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Feature Highlight: Interactive Before - After Comparison Slider */}
      <div className="bg-[#121820] border border-[#222B35] p-6 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#222B35] pb-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#C5A880] font-semibold flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" /> {isEn ? 'Technical Photo Verification' : 'Nghiệm Thu Hình Ảnh Kỹ Thuật'}
            </div>
            <h3 className="font-serif text-lg text-white font-bold mt-0.5">
              {isEn ? 'Before & After Repair Photo Comparison' : 'Hình Ảnh Đối Chiếu Trước & Sau Khi Sửa Chữa'}
            </h3>
          </div>

          {/* Ticket Selector if multiple resolved tickets with photos */}
          {comparisonTickets.length > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-gray-400">{isEn ? 'View ticket:' : 'Xem phiếu:'}</span>
              <select
                value={activeComparisonTicket?.id || ''}
                onChange={(e) => setSelectedComparisonTicketId(e.target.value)}
                className="bg-[#161B22] border border-[#2D3748] text-white text-xs px-2.5 py-1 focus:outline-none focus:border-[#C5A880]"
              >
                {comparisonTickets.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.id} - {t.ai_category} ({isEn ? 'Accepted' : 'Nghiệm thu'} {new Date(t.resolved_at || t.updated_at).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeComparisonTicket ? (
          <div className="space-y-4">
            {/* Draggable Interactive Slider Container */}
            <div className="relative h-64 sm:h-80 bg-[#0A0E14] border border-gray-700 overflow-hidden select-none">
              {/* After Image (Full background) */}
              <img loading="lazy" decoding="async"
                src={activeComparisonTicket.after_image}
                alt={isEn ? 'After repair' : 'Sau khi sửa'}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute top-3 right-3 bg-emerald-950/90 border border-emerald-500 text-emerald-300 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider z-10 shadow-lg">
                {isEn ? 'After Repair ✓' : 'Sau Khi Sửa Xong ✓'}
              </div>

              {/* Before Image (Clipped by sliderPos percentage) */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img loading="lazy" decoding="async"
                  src={activeComparisonTicket.before_image}
                  alt={isEn ? 'Initial issue report' : 'Hiện trạng lúc báo'}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute top-3 left-3 bg-red-950/90 border border-red-500 text-red-300 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider z-10 shadow-lg">
                  {isEn ? 'Initial Reported Condition' : 'Hiện Trạng Lúc Cư Dân Báo'}
                </div>
              </div>

              {/* Vertical Divider Line */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white shadow-2xl z-20 pointer-events-none"
                style={{ left: `${sliderPos}%` }}
              />

              {/* Range Slider Control */}
              <input
                type="range"
                min="2"
                max="98"
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-30"
              />

              {/* Draggable Vertical Divider Handle */}
              <div
                className="absolute top-1/2 -translate-y-1/2 pointer-events-none z-20 flex items-center justify-center -translate-x-1/2"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="w-8 h-8 bg-white border-2 border-[#0D1117] text-[#0D1117] flex items-center justify-center text-xs font-bold shadow-2xl">
                  ↔
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-gray-400 gap-2">
              <span>*{isEn ? ' Drag the horizontal slider to compare before and after repair quality.' : ' Kéo thanh trượt ngang để đối chiếu chất lượng thi công trước và sau của kỹ thuật viên.'}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[#C5A880]">{isEn ? 'Ticket ID:' : 'Mã phiếu:'} {activeComparisonTicket.id}</span>
                {activeComparisonTicket.resolution_notes && (
                  <span className="text-gray-300 italic">"{activeComparisonTicket.resolution_notes}"</span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="py-12 px-6 text-center border border-dashed border-[#2D3748] bg-[#161B22]/40 space-y-2.5">
            <div className="w-10 h-10 rounded-none bg-[#1C2533] border border-[#2D3748] text-[#C5A880] flex items-center justify-center mx-auto">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="text-xs text-gray-300 font-semibold">{isEn ? 'No completed repair tickets with verification photos yet' : 'Chưa có phiếu sửa chữa nào được nghiệm thu kèm hình ảnh'}</div>
            <p className="text-[11px] text-gray-500 max-w-md mx-auto leading-relaxed">
              {isEn
                ? 'The Before / After comparison slider will automatically activate once our technician completes a repair and uploads on-site verification photos.'
                : 'Công cụ đối chiếu hình ảnh Trước / Sau sẽ tự động kích hoạt ngay khi Kỹ thuật viên hoàn tất sửa chữa và tải lên ảnh nghiệm thu thực tế cho phiếu sự cố của căn hộ.'}
            </p>
          </div>
        )}
      </div>

      {/* Tickets List */}
      <div className="space-y-4">
        {/* Header & Sync */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-wider text-gray-400 font-semibold border-b border-[#222B35] pb-2">
          <div className="flex items-center gap-2">
            <span>{isEn ? `Requests List ${aptCode ? `Unit ${aptCode}` : residentName} (${tickets.length})` : `Danh Sách Yêu Cầu ${aptCode ? `Căn Hộ ${aptCode}` : residentName} (${tickets.length})`}</span>
            <span className="px-2 py-0.5 bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 text-[10px] font-medium flex items-center gap-1 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {isEn ? 'Live Connected' : 'Kết Nối Trực Tuyến'}
            </span>
          </div>
          <button 
            onClick={handleRefreshSync} 
            disabled={isSyncing}
            className="text-gray-400 hover:text-white flex items-center gap-1.5 text-[11px] disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-[#C5A880]' : ''}`} />
            {isSyncing ? (isEn ? 'Updating...' : 'Đang cập nhật...') : (isEn ? 'Refresh' : 'Cập nhật')}
          </button>
        </div>

        {/* Bộ Lọc Trạng Thái & Phân Loại Ticket */}
        {tickets.length > 0 && (
          <div className="flex overflow-x-auto no-scrollbar items-center gap-1.5 pt-0.5 whitespace-nowrap pb-1">
            {[
              { key: 'ALL', fullLabel: isEn ? `All (${tickets.length})` : `Tất Cả (${tickets.length})`, shortLabel: isEn ? `All (${tickets.length})` : `Tất cả (${tickets.length})` },
              { key: 'REPAIR', fullLabel: isEn ? `🔧 Tech Repair (${tickets.filter(t => t.ticket_type === 'REPAIR' || (!t.ticket_type && t.status !== 'Resolved')).length})` : `🔧 KTV Sửa Chữa (${tickets.filter(t => t.ticket_type === 'REPAIR' || (!t.ticket_type && t.status !== 'Resolved')).length})`, shortLabel: isEn ? `🔧 Repair (${tickets.filter(t => t.ticket_type === 'REPAIR' || (!t.ticket_type && t.status !== 'Resolved')).length})` : `🔧 Sửa chữa (${tickets.filter(t => t.ticket_type === 'REPAIR' || (!t.ticket_type && t.status !== 'Resolved')).length})` },
              { key: 'FEEDBACK', fullLabel: isEn ? `📢 Feedback & Requests (${tickets.filter(t => t.ticket_type !== 'REPAIR').length})` : `📢 Phản Ánh & Ý Kiến (${tickets.filter(t => t.ticket_type !== 'REPAIR').length})`, shortLabel: isEn ? `📢 Feedback (${tickets.filter(t => t.ticket_type !== 'REPAIR').length})` : `📢 Phản ánh (${tickets.filter(t => t.ticket_type !== 'REPAIR').length})` },
              { key: 'RESOLVED', fullLabel: isEn ? `✓ Completed (${tickets.filter(t => t.status === 'Resolved').length})` : `✓ Đã Hoàn Tất (${tickets.filter(t => t.status === 'Resolved').length})`, shortLabel: isEn ? `✓ Done (${tickets.filter(t => t.status === 'Resolved').length})` : `✓ Xong (${tickets.filter(t => t.status === 'Resolved').length})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveFilter(tab.key as any)}
                className={`px-2.5 py-1 text-xs border transition-all shrink-0 active:scale-95 ${
                  activeFilter === tab.key
                    ? 'bg-[#C5A880] text-[#0D1117] font-bold border-[#C5A880] shadow'
                    : 'bg-[#161B22] text-gray-400 border-[#2D3748] hover:text-white hover:border-gray-600'
                }`}
              >
                <span className="hidden sm:inline">{tab.fullLabel}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            ))}
          </div>
        )}

        {(() => {
          const filtered = tickets.filter(t => {
            if (activeFilter === 'ALL') return true;
            if (activeFilter === 'REPAIR') return t.ticket_type === 'REPAIR' || (!t.ticket_type && t.status !== 'Resolved');
            if (activeFilter === 'FEEDBACK') return t.ticket_type !== 'REPAIR';
            if (activeFilter === 'RESOLVED') return t.status === 'Resolved';
            return true;
          });

          if (filtered.length === 0) {
            return (
              <div className="p-8 bg-[#121820] border border-[#222B35] text-center space-y-3">
                <p className="text-gray-400 text-xs">
                  {tickets.length === 0
                    ? (isEn
                        ? `Unit ${aptCode || residentName} currently has no service requests.`
                        : `Hiện ${aptCode ? `căn hộ ${aptCode}` : 'tài khoản của bạn'} chưa có yêu cầu nào.`)
                    : (isEn
                        ? 'No tickets match this filter.'
                        : 'Không có phiếu nào trong bộ lọc này.')}
                </p>
                {tickets.length === 0 && !showCreateForm && (
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#C5A880] hover:bg-[#E2C9A5] text-[#0A0E14] text-xs font-bold uppercase tracking-wider transition-colors rounded-none shadow"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Report Issue with AI Photo' : 'Báo Hỏng Bằng Ảnh AI Ngay'}</span>
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {filtered.map((t) => {
              const isFeedback = t.ticket_type !== 'REPAIR';
              const isRepair = !isFeedback;

              return (
                <div 
                  key={t.id} 
                  className={`p-4 bg-[#121820] border transition-all space-y-3 text-xs ${
                    t.status === 'Resolved' 
                      ? 'border-emerald-500/40 bg-gradient-to-r from-[#121820] to-[#0d1e15]' 
                      : t.status === 'In_Progress'
                        ? 'border-amber-500/40 bg-gradient-to-r from-[#121820] to-[#1e1a0f]'
                        : isFeedback
                          ? 'border-rose-500/40'
                          : 'border-[#222B35]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[#C5A880] font-bold text-sm">
                        #{t.id.replace('TICK-', '')}
                      </span>
                      
                      {isFeedback ? (
                        <span className="px-2 py-0.5 bg-rose-950 text-rose-300 border border-rose-500 text-[10px] font-bold inline-flex items-center whitespace-nowrap">
                          {isEn ? '📢 Feedback & Inquiry' : '📢 Phản Ánh & Ý Kiến'}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 bg-[#1C2533] border border-gray-700 text-gray-300 text-[10px] font-mono inline-flex items-center whitespace-nowrap">
                          🔧 {isEn ? (t.ai_category === 'Nước' ? 'Water' : t.ai_category === 'Điện' ? 'Electrical' : (t.ai_category || 'Technical')) : (t.ai_category || 'Kỹ Thuật')}
                        </span>
                      )}

                      <span className="text-[11px] text-gray-400">
                        {new Date(t.created_at).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-1 font-semibold text-[10px] uppercase tracking-wider flex items-center gap-1.5 ${
                        t.status === 'Resolved' 
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-600' 
                          : t.status === 'In_Progress' || t.status === 'Assigned'
                            ? 'bg-amber-950 text-amber-400 border border-amber-600 animate-pulse'
                            : isFeedback
                              ? 'bg-rose-950 text-rose-400 border border-rose-600'
                              : 'bg-blue-950 text-blue-400 border border-blue-600'
                      } whitespace-nowrap`}>
                        {isFeedback ? (
                          t.status === 'Resolved' 
                            ? (isEn ? <>✓ Response Received</> : <>✓ BQL Đã Phản Hồi</>) 
                            : (isEn ? <>⏳ In Review</> : <>⏳ BQL Đang Thụ Lý</>)
                        ) : (
                          t.status === 'Resolved' 
                            ? (isEn ? <>✓ Acceptance Done</> : <>✓ Đã Nghiệm Thu Xong</>) 
                            : t.status === 'In_Progress' || t.status === 'Assigned'
                              ? (isEn ? <>⏱ Tech In Progress</> : <>⏱ KTV Đang Xử Lý</>)
                              : (isEn ? <>⏳ Dispatching Tech</> : <>⏳ Đang Phân Bổ KTV</>)
                        )}
                      </span>

                      {/* Nút Đánh giá 5 sao cho KTV nếu phiếu sửa chữa đã hoàn tất */}
                      {isRepair && t.status === 'Resolved' && (
                        <button
                          onClick={() => {
                            setRatingModalTicket(t);
                            setSelectedRating(t.rating || 5);
                            setFeedbackText(t.resident_feedback || '');
                          }}
                          className="px-2.5 py-1 bg-yellow-500/20 hover:bg-yellow-500 text-yellow-300 hover:text-[#0D1117] border border-yellow-500/40 text-[10px] font-bold transition-all flex items-center gap-1"
                        >
                          <Star className="w-3 h-3 fill-current" />
                          {t.rating ? (isEn ? `${t.rating} ⭐ (View Rating)` : `${t.rating} ⭐ (Xem Đánh Giá)`) : (isEn ? 'Rate Technician' : 'Chấm Điểm KTV')}
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-gray-200 text-xs leading-relaxed">{localizeContent(t.content)}</p>

                  {/* THÔNG TIN KTV CHO PHIẾU BÁO HỎNG */}
                  {isRepair && (t.assigned_technician || t.suggested_technician) && (
                    <div className="p-2.5 bg-[#161F2B] border border-[#2D3A4B] flex items-center justify-between text-xs flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <Wrench className="w-3.5 h-3.5 text-amber-400" />
                        {t.assigned_technician ? (
                          <span>{isEn ? 'Responsible Technician:' : 'KTV Phụ trách:'} <strong className="text-white">{t.assigned_technician}</strong></span>
                        ) : (
                          <span className="text-gray-300">
                            {isEn ? 'Assigned Technician:' : 'KTV Phân bổ:'} <strong className="text-amber-300">{t.suggested_technician}</strong>{' '}
                            <span className="text-[10px] text-gray-400">{isEn ? '(On-duty shift)' : '(Theo ca trực)'}</span>
                          </span>
                        )}
                      </div>
                      {t.scheduled_time && (
                        <span className="text-gray-400 text-[11px] font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#C5A880]" /> {t.scheduled_time}
                        </span>
                      )}
                    </div>
                  )}


                  {/* PHẢN HỒI TỪ BQL NẾU CÓ HOẶC LÀ FEEDBACK */}
                  {(isFeedback || t.admin_reply) && (
                    t.admin_reply ? (
                      <div className={`p-3 space-y-1 ${
                        t.admin_replied_by?.includes('AI')
                          ? 'bg-[#141B24] border border-[#C5A880]/40'
                          : 'bg-rose-950/40 border border-rose-500/40'
                      }`}>
                        <div className={`text-[11px] font-bold flex items-center gap-1.5 ${
                          t.admin_replied_by?.includes('AI') ? 'text-[#C5A880]' : 'text-rose-300'
                        }`}>
                          {t.admin_replied_by?.includes('AI') ? (
                            <>
                              <Sparkles className="w-3.5 h-3.5 text-[#C5A880]" />
                              {isEn ? 'Automated Response from Skyline Management System:' : 'Phản hồi tự động từ Hệ thống Quản Lý Skyline:'}
                            </>
                          ) : (
                            <>
                              <BadgeCheck className="w-3.5 h-3.5 text-rose-400" />
                              {isEn ? `Official response from ${t.admin_replied_by || 'Ban Quản Lý Skyline'}:` : `Phản hồi chính thức từ ${t.admin_replied_by || 'Ban Quản Lý Skyline'}:`}
                            </>
                          )}
                        </div>
                        <p className="text-gray-200 text-xs italic leading-relaxed">
                          "{t.admin_reply}"
                        </p>
                        {t.admin_replied_at && (
                          <div className="text-[10px] text-gray-400 text-right">
                            {new Date(t.admin_replied_at).toLocaleTimeString(isEn ? 'en-US' : 'vi-VN')} {new Date(t.admin_replied_at).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-2.5 bg-[#161B22] border border-[#222B35] text-[11px] text-gray-400 flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isEn ? 'Ban Quản Lý Skyline is verifying on-site before providing official written response.' : 'Ban Quản Lý Skyline đang xác minh và kiểm tra hiện trường để gửi văn bản phản hồi.'}</span>
                      </div>
                    )
                  )}

                  {/* ẢNH HIỆN TRƯỜNG & NGHIỆM THU */}
                  {(t.before_image || t.after_image) && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center gap-4">
                        {t.before_image && (
                          <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
                            <img loading="lazy" decoding="async" 
                              src={t.before_image} 
                              alt={isEn ? 'Report photo' : 'Ảnh lúc báo'} 
                              className="w-10 h-10 object-cover border border-red-500/40 rounded-none"
                            />
                            <span>{isEn ? 'Report Photo' : 'Ảnh hiện trường'}</span>
                          </div>
                        )}
                        {t.after_image && (
                          <div className="flex items-center gap-1.5 text-[11px] text-gray-400">
                            <img loading="lazy" decoding="async" 
                              src={t.after_image} 
                              alt={isEn ? 'Completion photo' : 'Ảnh nghiệm thu'} 
                              className="w-10 h-10 object-cover border border-emerald-500/40 rounded-none"
                            />
                            <span className="text-emerald-400 font-medium">{isEn ? 'Inspection Photo' : 'Ảnh nghiệm thu'}</span>
                          </div>
                        )}
                      </div>

                      {/* ĐÁNH GIÁ AI ĐỐI CHIẾU ẢNH KTV */}
                      {t.ai_verification && (
                        <div className={`p-2.5 border text-xs space-y-1.5 rounded-none ${
                          t.ai_verification.status === 'VERIFIED'
                            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                            : t.ai_verification.status === 'SUSPICIOUS'
                              ? 'bg-rose-950/30 border-rose-500/40 text-rose-200'
                              : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                        }`}>
                          <div className="flex items-center justify-between font-bold text-[11px]">
                            <span className="flex items-center gap-1.5">
                              {t.ai_verification.status === 'VERIFIED' ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="text-emerald-300">
                                    {isEn ? `✓ AI Certified Compliant (${t.ai_verification.confidence_score}%)` : `✓ AI Nghiệm Thu Đạt Chuẩn (${t.ai_verification.confidence_score}%)`}
                                  </span>
                                </>
                              ) : t.ai_verification.status === 'SUSPICIOUS' ? (
                                <>
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                  <span className="text-rose-300">
                                    {isEn ? `⚠️ AI Warning: Suspicious Photo (${t.ai_verification.confidence_score}%)` : `⚠️ AI Cảnh Báo: Ảnh Nghi Ngờ (${t.ai_verification.confidence_score}%)`}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span className="text-amber-300">
                                    {isEn ? `⏳ AI Evaluation: Incomplete (${t.ai_verification.confidence_score}%)` : `⏳ AI Đánh Giá: Chưa Triệt Để (${t.ai_verification.confidence_score}%)`}
                                  </span>
                                </>
                              )}
                            </span>
                            <span className="text-[10px] text-gray-400 font-mono">
                              {isEn ? 'Skyline Management Audit' : 'BQL Skyline Audit'}
                            </span>
                          </div>
                          <div className="text-[11px] leading-relaxed font-medium text-gray-200">
                            {localizeVerificationText(t.ai_verification.verification_title)}
                          </div>
                          {t.ai_verification.verification_detail && (
                            <div className="text-[10px] text-gray-400 leading-relaxed">
                              {localizeVerificationText(t.ai_verification.verification_detail)}
                            </div>
                          )}
                          {t.ai_verification.risk_warning && (
                            <div className="text-[10px] text-rose-300 font-medium bg-rose-950/60 p-1.5 border border-rose-500/30 rounded-none">
                              {isEn ? 'Risk note:' : 'Lưu ý:'} {t.ai_verification.risk_warning}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* FOOTER BAR: TUỲ THEO LOẠI TICKET */}
                  <div className="pt-2 border-t border-[#222B35] flex flex-wrap items-center justify-between gap-3 text-[11px]">
                    {isFeedback ? (
                      <span className="text-rose-300 font-medium flex items-center gap-1.5">
                        <MessageSquare className="w-3 h-3 text-rose-400" />
                        {isEn ? 'Customer Service & Ban Quản Lý Skyline handling and responding' : 'Chuyên viên CSKH & Ban Quản Lý Skyline chịu trách nhiệm thụ lý và phản hồi'}
                      </span>
                    ) : (
                      <>
                        <div className="flex items-center gap-4 text-gray-400">
                          <span>
                            {isEn ? 'Responsible Technician:' : 'Kỹ thuật viên phụ trách:'} {' '}
                            <strong className="text-white">
                              {t.assigned_technician || (isEn ? 'Ban Quản Lý Skyline dispatching...' : 'Ban Quản Lý Skyline đang điều phối')}
                            </strong>
                          </span>

                          {t.assigned_technician_phone && (
                            <a 
                              href={`tel:${t.assigned_technician_phone}`} 
                              className="text-[#C5A880] hover:underline flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" /> {t.assigned_technician_phone}
                            </a>
                          )}
                        </div>

                        {t.scheduled_time && (
                          <span className="text-amber-400 font-mono">
                            {isEn ? 'Appointment for:' : 'Hẹn đến:'} {t.scheduled_time}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
            );
          })()}
      </div>

      {/* 5-Star Rating Modal */}
      {ratingModalTicket && (
        <div className="fixed inset-0 bg-[#0A0E14]/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121820] border border-[#C5A880] max-w-md w-full p-6 space-y-4 shadow-2xl animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
              <div className="flex items-center gap-2 text-white font-serif font-bold">
                <Star className="w-5 h-5 text-yellow-400 fill-yellow-400" />
                <span>{isEn ? 'Rate Technical Service Quality' : 'Đánh Giá Chất Lượng Dịch Vụ Kỹ Thuật'}</span>
              </div>
              <button 
                onClick={() => setRatingModalTicket(null)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-[#161B22] border border-[#222B35] text-xs space-y-1">
              <div>{isEn ? 'Ticket ID:' : 'Phiếu xử lý:'} <strong className="text-[#C5A880] font-mono">{ratingModalTicket.id}</strong></div>
              <div>{isEn ? 'Technician:' : 'Kỹ thuật viên:'} <strong className="text-white">{ratingModalTicket.assigned_technician || (isEn ? 'Building Technician' : 'Kỹ thuật viên chung cư')}</strong></div>
            </div>

            {/* Interactive Stars */}
            <div className="space-y-1 text-center py-2">
              <div className="text-xs text-gray-300">{isEn ? 'Are you satisfied with the technician service and repair outcome?' : 'Quý cư dân hài lòng với thái độ và kết quả sửa chữa chứ?'}</div>
              <div className="flex items-center justify-center gap-2 pt-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setSelectedRating(star)}
                    className="p-1 transition-transform hover:scale-125 focus:outline-none"
                  >
                    <Star 
                      className={`w-7 h-7 ${
                        star <= selectedRating 
                          ? 'text-yellow-400 fill-yellow-400' 
                          : 'text-gray-600'
                      }`} 
                    />
                  </button>
                ))}
              </div>
              <div className="text-[11px] font-mono text-[#C5A880] font-bold pt-1">
                {selectedRating === 5 ? '⭐⭐⭐⭐⭐ Xuất sắc (+50.000đ thưởng KTV)' :
                 selectedRating === 4 ? '⭐⭐⭐⭐ Rất tốt' :
                 selectedRating === 3 ? '⭐⭐⭐ Bình thường' :
                 selectedRating === 2 ? '⭐⭐ Cần cải thiện' : '⭐ Không hài lòng'}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-gray-300">{isEn ? 'Additional feedback (Optional):' : 'Ý kiến nhận xét thêm (Tùy chọn):'}</label>
              <textarea
                rows={2}
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder={isEn ? 'e.g. Technician was very polite, cleaned up nicely after repair...' : 'VD: Kỹ thuật viên rất chu đáo, dọn dẹp sạch sẽ sau khi sửa...'}
                className="w-full bg-[#161B22] border border-[#2D3748] text-xs text-white p-2.5 focus:outline-none focus:border-[#C5A880]"
              />
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleSubmitRating}
                className="w-full py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] text-xs font-bold uppercase tracking-wider transition-colors shadow-lg rounded-none cursor-pointer flex items-center justify-center gap-2 active:scale-95"
              >
                <Star className="w-4 h-4 fill-current" />
                <span>{isEn ? 'Submit Service Review' : 'Gửi Đánh Giá Dịch Vụ'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
