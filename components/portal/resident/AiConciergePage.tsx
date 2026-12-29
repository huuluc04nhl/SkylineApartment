'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useResidentApartment, inferTowerFromAptCode } from '@/lib/hooks/useResidentApartment';
import MissingApartmentNotice from '@/components/portal/resident/MissingApartmentNotice';
import { 
  Bot, 
  Sparkles, 
  Send, 
  RefreshCw, 
  Zap, 
  Building, 
  CreditCard, 
  ShieldCheck, 
  Wrench, 
  Waves, 
  Cpu, 
  MessageSquare, 
  FileText, 
  CheckCircle2,
  Clock,
  ChevronRight,
  HelpCircle,
  ThumbsUp,
  Share2,
  Bookmark,
  Copy,
  Check
} from 'lucide-react';
import { User as UserType } from '@/lib/dataStore';
import { getBills } from '@/lib/billingStore';
import { getTickets } from '@/lib/ticketStore';
import { getApartmentMembers } from '@/lib/userStore';
import { getFacilityBookings, createFacilityBooking, cancelFacilityBookingWithRefund, FacilityBooking } from '@/lib/facilityStore';
import AiMessageFormatter from '@/components/portal/shared/AiMessageFormatter';
import FacilityPassCard from '@/components/portal/shared/FacilityPassCard';
import AiBookingProposalCard from '@/components/portal/shared/AiBookingProposalCard';
import { detectAiBookingIntent, type AiBookingProposal } from '@/lib/aiBookingIntent';
import { useLanguage } from '@/lib/languageContext';
import { getVietnamNow } from '@/lib/realtimeClock';

interface AiMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  ragSource?: string;
  suggestions?: string[];
  actionButton?: { label: string; moduleId: string };
  bookingProposal?: AiBookingProposal;
  facilityBooking?: FacilityBooking;
  cancelledBooking?: {
    bookingId: string;
    ticketCode?: string;
    facilityName?: string;
    refundAmount: number;
    refundRate: number;
  };
}

interface AiConciergePageProps {
  currentUser: UserType;
  onNavigateModule?: (moduleId: string) => void;
}

function buildKnowledgeCategories(aptCode: string, towerCode: string, isEn: boolean) {
  const unit = aptCode || 'CH-06';
  const tower = towerCode || 'BS-07';
  if (isEn) {
    return [
      {
        category: '🏢 Building & Unit Scale',
        prompts: [
          'Scale of the 4 The Tropical & Beverly Solari buildings',
          `What are the details and floor plan of unit ${unit}?`,
          'How many floors do towers BS-07, BS-08, BS-09, and BS-10 have?',
        ]
      },
      {
        category: '🏊 Amenities & Skyline Services',
        prompts: [
          'What time does the 1st-floor restaurant open?',
          'Opening hours of the resort pool & sky pool',
          'Pricing for VIP salt-stone sauna on the 3rd floor',
        ]
      },
      {
        category: '💳 Utility Bills & Living Expenses',
        prompts: [
          `View this month's utility bill for unit ${unit}`,
          'Details of electricity, water and management fees',
          'Skyline Management BIDV bank transfer account info',
        ]
      },
      {
        category: '🔧 Maintenance & Skyline Tech Services',
        prompts: [
          'Progress on my technical maintenance requests',
          `Cleaning schedule & trash disposal for tower ${tower}`,
          'How long does a technician take to arrive at the unit?',
        ]
      }
    ];
  }
  return [
    {
      category: '🏢 Quy Mô Chung Cư & Căn Hộ',
      prompts: [
        'Quy mô 4 chung cư The Tropical và Beverly Solari',
        `Thông tin diện tích và quy chuẩn căn hộ ${unit} thuộc tòa ${tower}?`,
        'Chung cư BS-07, BS-08, BS-09, BS-10 có bao nhiêu tầng?',
      ]
    },
    {
      category: '🏊 Tiện Ích & Dịch Vụ Skyline',
      prompts: [
        'Dịch vụ nhà hàng ẩm thực tầng 1 mở cửa lúc mấy giờ?',
        'Giờ mở cửa cụm hồ bơi resort & hồ bơi chân mây',
        'Biểu phí phòng xông hơi đá muối VIP tầng 3',
      ]
    },
    {
      category: '💳 Hóa Đơn & Tiền Điện Nước Sinh Hoạt',
      prompts: [
        `Xem hóa đơn sinh hoạt tháng này của căn hộ ${unit}`,
        'Chi tiết tiền điện, nước và phí quản lý',
        'Thông tin số tài khoản chuyển khoản ngân hàng BIDV BQL',
      ]
    },
    {
      category: '🔧 Báo Hỏng & Dịch Vụ Kỹ Thuật Skyline',
      prompts: [
        'Tiến độ các phiếu hỗ trợ kỹ thuật của căn hộ',
        `Dịch vụ vệ sinh chung cư và tập kết rác tòa ${tower}`,
        'Bao lâu thì kỹ thuật viên có mặt tại căn hộ?',
      ]
    }
  ];
}

function getTypingStatusText(query: string, isEn: boolean): string {
  const q = query.toLowerCase();
  if (/hóa đơn|tiền|phí|điện|nước|thanh toán|bill|invoice|fee|payment/.test(q)) {
    return isEn ? 'Skyline AI is checking your apartment invoices...' : 'Trợ lý Skyline đang tra cứu hóa đơn căn hộ...';
  }
  if (/báo hỏng|sửa|kỹ thuật|sự cố|ticket|repair|technician|leak/.test(q)) {
    return isEn ? 'Skyline AI is checking maintenance requests...' : 'Trợ lý Skyline đang kiểm tra tiến độ kỹ thuật...';
  }
  if (/tiện ích|hồ bơi|bbq|gym|xông hơi|dọn dẹp|giặt|book|pool|sauna|service/.test(q)) {
    return isEn ? 'Skyline AI is checking amenity & service schedules...' : 'Trợ lý Skyline đang tra cứu lịch tiện ích & dịch vụ...';
  }
  return isEn ? 'Skyline AI is searching apartment data...' : 'Trợ lý Skyline đang tra cứu dữ liệu căn hộ...';
}

function parseSuggestionsFromReply(rawReply: string): { cleanText: string; suggestions: string[] } {
  if (!rawReply) return { cleanText: '', suggestions: [] };
  const regex = /\[SUGGESTIONS:\s*([^\]]+)\]/i;
  const match = rawReply.match(regex);
  if (match) {
    const rawSuggestions = match[1];
    const suggestions = rawSuggestions
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const cleanText = rawReply.replace(regex, '').trim();
    return { cleanText, suggestions };
  }
  return { cleanText: rawReply.trim(), suggestions: [] };
}

function getDynamicSuggestions(userQuestion: string, aiResponse: string, isEnglish?: boolean): string[] {
  const combined = (userQuestion + ' ' + aiResponse).toLowerCase();

  // 1. Facilities requiring reservation / booking
  if (
    (combined.includes('tiện ích') || combined.includes('dịch vụ') || combined.includes('amenit') || combined.includes('facilit')) &&
    (combined.includes('đặt trước') || combined.includes('hẹn trước') || combined.includes('đăng ký') || combined.includes('giữ chỗ') || combined.includes('tính phí') || combined.includes('book') || combined.includes('reserve'))
  ) {
    return isEnglish ? [
      '🧖 VIP Sauna Tier 3 price list',
      '🍖 Book panoramic BBQ party on 25th floor',
      '💳 Cancellation policy & 100% refund',
      '🏊 Which amenities are completely free?'
    ] : [
      '🧖 Bảng giá phòng xông hơi VIP Tầng 3',
      '🍖 Đặt tiệc nướng BBQ panoramic Tầng 25',
      '💳 Chính sách hủy vé & hoàn tiền 100%',
      '🏊 Các tiện ích nào hoàn toàn miễn phí?'
    ];
  }

  // 2. Free / Open Access Facilities
  if (
    combined.includes('miễn phí') || 
    combined.includes('tự do') || 
    combined.includes('không cần đặt') ||
    combined.includes('free') ||
    combined.includes('open access')
  ) {
    return isEnglish ? [
      '⏰ Infinity Pool 25th Floor opening hours',
      '🏋️ Is Technogym Gym open 24/7?',
      '🧖 Which amenities need advance booking?',
      '🛝 Sky Kids play area guidelines'
    ] : [
      '⏰ Giờ mở cửa Hồ bơi vô cực Tầng 25',
      '🏋️ Phòng Gym Technogym có mở 24/7 không?',
      '🧖 Tiện ích nào cần đăng ký lịch hẹn trước?',
      '🛝 Quy định khu vui chơi trẻ em Sky Kids'
    ];
  }

  // 3. Scale, building floors, apartments per floor
  if (
    combined.includes('bao nhiêu tầng') || 
    combined.includes('bao nhiêu căn') || 
    combined.includes('quy mô') || 
    combined.includes('mỗi tầng') || 
    combined.includes('1 tầng') ||
    combined.includes('tòa') ||
    combined.includes('block') ||
    combined.includes('beverly solari') ||
    combined.includes('tropical') ||
    combined.includes('tầng hầm') ||
    combined.includes('tower') ||
    combined.includes('scale') ||
    combined.includes('floor')
  ) {
    return isEnglish ? [
      '🏢 How many floors do BS-07, BS-08, BS-09, BS-10 have?',
      '🏠 Floor area of CH-06 and CH-01 in m²?',
      '🍽️ Restaurant opening hours on 1st floor?',
      '🏊 Does tropical resort pool need booking?'
    ] : [
      '🏢 Tòa BS-07, BS-08, BS-09, BS-10 có bao nhiêu tầng?',
      '🏠 Căn hộ CH-06 và CH-01 diện tích bao nhiêu m²?',
      '🍽️ Dịch vụ nhà hàng tầng 1 mở cửa lúc mấy giờ?',
      '🏊 Cụm bể bơi nhiệt đới resort có cần đặt trước không?'
    ];
  }

  // 4. General Facilities (hồ bơi, gym, xông hơi, bbq)
  if (
    combined.includes('hồ bơi') || 
    combined.includes('pool') || 
    combined.includes('gym') || 
    combined.includes('technogym') || 
    combined.includes('tiện ích') || 
    combined.includes('xông hơi') || 
    combined.includes('sauna') || 
    combined.includes('bbq')
  ) {
    return isEnglish ? [
      '🧖 Which amenities need advance reservation?',
      '⏰ Pool & Gym opening hours',
      '🍖 BBQ Garden pricing 25th floor',
      '🎫 Check my booked amenity tickets'
    ] : [
      '🧖 Tiện ích nào cần đăng ký lịch hẹn trước?',
      '⏰ Giờ mở cửa Hồ bơi & Phòng gym',
      '🍖 Bảng giá đặt vườn BBQ Tầng 25',
      '🎫 Kiểm tra vé tiện ích đã đặt của tôi'
    ];
  }

  // 5. Bookings / Tickets
  if (
    combined.includes('lịch đặt') || 
    combined.includes('đã đặt') || 
    combined.includes('vé') || 
    combined.includes('mã vé') || 
    combined.includes('booking') ||
    combined.includes('ticket')
  ) {
    return isEnglish ? [
      '🔄 How to cancel booking & get 100% refund',
      '🍖 Book additional BBQ slot on 25th floor',
      '🎟️ Check visitor guest passes for today',
      '🏊 Cloud pool operating schedule'
    ] : [
      '🔄 Hướng dẫn hủy vé & hoàn 100% tiền giữ chỗ',
      '🍖 Đặt thêm ca nướng BBQ tầng 25',
      '🎟️ Kiểm tra thẻ khách thăm hôm nay',
      '🏊 Giờ mở cửa hồ bơi chân mây'
    ];
  }

  // 6. Visitors / Guest passes
  if (
    combined.includes('khách') || 
    combined.includes('visitor') || 
    combined.includes('thăm') || 
    combined.includes('mã pin') || 
    combined.includes('thẻ khách') ||
    combined.includes('guest')
  ) {
    return isEnglish ? [
      '📱 How to generate QR code & PIN for guests',
      '🚗 Where can visitors park their cars?',
      '🚪 Remote door unlocking via video intercom',
      '🔑 Generate guest OTP door unlock code'
    ] : [
      '📱 Cách tạo mã QR & PIN gửi cho khách',
      '🚗 Khách thăm đỗ xe ở đâu?',
      '🚪 Mở cửa căn hộ từ xa qua chuông hình',
      '🔑 Tạo mã OTP mở khóa cửa cho khách'
    ];
  }

  // 7. Bills, Finance, Electricity, Water
  if (
    combined.includes('hóa đơn') || 
    combined.includes('tiền') || 
    combined.includes('phí') || 
    combined.includes('thanh toán') || 
    combined.includes('nước') || 
    combined.includes('điện') || 
    combined.includes('nợ') ||
    combined.includes('bill') ||
    combined.includes('utility') ||
    combined.includes('payment')
  ) {
    return isEnglish ? [
      '💧 What is my electricity and water bill this month?',
      '🔧 Progress of apartment maintenance tickets',
      '🚗 Monthly parking fee for cars & motorbikes',
      '💳 How to pay via Management VietQR'
    ] : [
      '💧 Tiền điện nước tháng này của căn hộ là bao nhiêu?',
      '🔧 Tiến độ các phiếu sửa chữa kỹ thuật của căn hộ',
      '🚗 Biểu phí gửi xe ô tô & xe máy',
      '💳 Hướng dẫn thanh toán quét mã VietQR BQL'
    ];
  }

  // 8. Maintenance / Repair
  if (
    combined.includes('sửa') || 
    combined.includes('hỏng') || 
    combined.includes('rò rỉ') || 
    combined.includes('kỹ thuật') || 
    combined.includes('sự cố') || 
    combined.includes('thợ') || 
    combined.includes('phiếu') ||
    combined.includes('repair') ||
    combined.includes('fix') ||
    combined.includes('leak')
  ) {
    return isEnglish ? [
      '⏱️ When will technician arrive at my unit?',
      '📞 Emergency technical hotline 1900 8899',
      '🔧 Status of current repair request',
      '🔊 Allowed hours for drilling and construction'
    ] : [
      '⏱️ Kỹ thuật viên khi nào có mặt tại căn hộ?',
      '📞 Hotline kỹ thuật khẩn cấp 1900 8899',
      '🔧 Phiếu sửa chữa của căn hộ xử lý tới đâu rồi?',
      '🔊 Giờ thi công khoan đục được phép'
    ];
  }

  // 9. Smart Door Lock / FaceID
  if (
    combined.includes('cửa') || 
    combined.includes('khóa') || 
    combined.includes('faceid') || 
    combined.includes('thẻ') || 
    combined.includes('chuông') ||
    combined.includes('lock') ||
    combined.includes('door')
  ) {
    return isEnglish ? [
      '📷 FaceID registration instructions',
      '🔑 Create temporary passcodes for guests',
      '💳 Register or report lost resident card',
      '🛡️ Smart anti-tamper security alert'
    ] : [
      '📷 Hướng dẫn cài FaceID cho người nhà',
      '🔑 Tạo mã số tạm thời cho khách đến chơi',
      '💳 Đăng ký hoặc báo mất thẻ cư dân',
      '🛡️ Cảnh báo chống cạy cửa thông minh'
    ];
  }

  // 10. Family members / Profile / Parking
  if (
    combined.includes('người nhà') || 
    combined.includes('thành viên') || 
    combined.includes('chủ hộ') || 
    combined.includes('xe') || 
    combined.includes('biển số') ||
    combined.includes('member') ||
    combined.includes('family') ||
    combined.includes('parking')
  ) {
    return isEnglish ? [
      '➕ How to add family members to unit',
      '🚗 Where is assigned parking slot in basement?',
      '📷 FaceID setup for resident entry',
      '💳 Monthly vehicle parking rates'
    ] : [
      '➕ Cách đăng ký thêm thành viên căn hộ',
      '🚗 Vị trí đỗ xe ô tô cố định ở hầm nào?',
      '📷 Cài đặt nhận diện khuôn mặt FaceID',
      '💳 Biểu phí gửi xe hàng tháng'
    ];
  }

  // Default fallback suggestions
  return isEnglish ? [
    '🏢 Overview of The Tropical & Beverly Solari towers',
    '🏠 Which tower, floor & area is my apartment?',
    '🍽️ How do restaurant, pool & cleaning services work?',
    '💳 View this month’s utility bill'
  ] : [
    '🏢 Quy mô các tòa The Tropical & Beverly Solari',
    '🏠 Căn hộ của tôi ở tòa nào, tầng mấy, diện tích bao nhiêu?',
    '🍽️ Dịch vụ nhà hàng, hồ bơi & vệ sinh hoạt động thế nào?',
    '💳 Xem hóa đơn sinh hoạt tháng này'
  ];
}

const getInitialAiMessage = (isEn: boolean, name: string, code: string): AiMessage => {
  const now = getVietnamNow();
  return {
    id: 'm-0',
    sender: 'ai',
    text: isEn
      ? `${now.greetingEn}, **${name}** (Unit **${code}**). How can **Skyline AI Concierge** assist you today with live amenity hours, tower info, utility bills, or 24/7 technical support?`
      : `${now.greetingVi} **${name}** (Căn **${code}**). **Skyline AI Concierge** sẵn sàng hỗ trợ tra cứu tiện ích đang mở cửa, tòa nhà, hóa đơn và kỹ thuật 24/7.`,
    timestamp: now.timeVi,
    ragSource: isEn ? 'Skyline Real-Time Data & The Tropical Plan (Beverly Solari)' : 'Dữ liệu thời gian thực Skyline & Quy hoạch The Tropical',
    suggestions: isEn ? [
      '🍖 Book Rooftop BBQ for 4 tonight',
      '🧹 Book housekeeping tomorrow afternoon',
      '⏰ Which amenities are open right now?',
      '💳 View this month\'s utility bills',
    ] : [
      '🍖 Đặt tiệc nướng BBQ tối nay 4 người',
      '🧹 Đặt dọn dẹp nhà chiều mai',
      '⏰ Bây giờ tiện ích nào đang mở cửa?',
      '💳 Xem hóa đơn sinh hoạt tháng này',
    ],
    actionButton: {
      label: isEn ? 'View Features' : 'Xem Tiện Ích',
      moduleId: 'resident-facilities'
    }
  };
};

export default function AiConciergePage({ currentUser, onNavigateModule }: AiConciergePageProps) {
  const { t, isEn } = useLanguage();
  const { aptCode, missing: missingApartment } = useResidentApartment(currentUser);
  const residentName = currentUser.full_name || (currentUser as any)?.fullname || 'Cư Dân Skyline';

  const [messages, setMessages] = useState<AiMessage[]>([
    getInitialAiMessage(isEn, residentName, aptCode)
  ]);

  useEffect(() => {
    setMessages(prev => {
      if (prev.length === 1 && prev[0].id === 'm-0') {
        return [getInitialAiMessage(isEn, residentName, aptCode)];
      }
      return prev;
    });
  }, [isEn, residentName, aptCode]);

  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [lastQuery, setLastQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatStreamRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const towerCode = inferTowerFromAptCode(aptCode);
  const knowledgeCategories = React.useMemo(
    () => buildKnowledgeCategories(aptCode, towerCode, isEn),
    [aptCode, towerCode, isEn]
  );

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const scrollToBottom = () => {
    if (chatStreamRef.current) {
      chatStreamRef.current.scrollTo({ top: chatStreamRef.current.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputText).trim();
    if (!query || isTyping) return;
    setLastQuery(query);

    const userMsg: AiMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    };

    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    if (!textToSend) setInputText('');

    // Nhận diện tự nhiên ý định đặt Tiện ích / Dịch vụ để AI đưa chọn nhanh & làm thay cư dân
    const proposal = detectAiBookingIntent(query);
    if (proposal) {
      const nowInfo = getVietnamNow();
      const aiMsg: AiMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: isEn ? proposal.replyTextEn : proposal.replyTextVi,
        timestamp: nowInfo.timeVi,
        ragSource: isEn ? 'Skyline AI Auto-Booking • Real-Time' : 'Skyline AI Đặt Hộ • Thời Gian Thực',
        bookingProposal: proposal,
        suggestions: isEn
          ? ['🧖 Book Himalayan VIP Sauna', '🧺 Book laundry pickup', '🚗 Book B2 car care tomorrow morning']
          : ['🧖 Đặt Phòng Xông Hơi Đá Muối VIP', '🧺 Đặt Giặt Ủi & Giặt Hấp Cao Cấp', '🚗 Đặt Chăm Sóc Xe Hầm B2 sáng mai'],
      };
      setMessages((prev) => [...prev, aiMsg]);
      return;
    }

    setIsTyping(true);

    // Prepare history for Gemini API
    const historyPayload = newMessages.slice(-6).map((m) => ({
      role: (m.sender === 'user' ? 'user' : 'model') as 'user' | 'model',
      text: m.text,
    }));

    try {
      const bookings = typeof window !== 'undefined' ? getFacilityBookings(aptCode) : [];
      const bills = typeof window !== 'undefined' ? getBills(aptCode) : [];
      const tickets = typeof window !== 'undefined' ? getTickets(aptCode) : [];
      const visitorRes = await fetch('/api/visitor', { credentials: 'include' }).catch(() => null);
      const visitorJson = visitorRes && visitorRes.ok ? await visitorRes.json().catch(() => null) : null;
      const visitors = Array.isArray(visitorJson?.passes) ? visitorJson.passes : [];
      const members = typeof window !== 'undefined' ? getApartmentMembers(aptCode) : [];

      const response = await fetch('/api/ai/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history: historyPayload,
          aptCode,
          userName: residentName,
          userRole: currentUser?.role,
          phone: currentUser?.phone,
          licensePlate: currentUser?.license_plate,
          idCard: currentUser?.id_card_no,
          bookings,
          bills,
          tickets,
          visitors,
          members,
          language: isEn ? 'en' : 'vi',
        }),
      });

      const data = await response.json();
      let aiReply = '';
      let suggestions: string[] = [];

      if (response.ok && data.success && data.reply) {
        aiReply = data.reply;
        if (data.suggestions && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          suggestions = data.suggestions;
        }
      } else {
        aiReply = data.fallbackReply || data.error || (isEn ? 'The system is currently busy. Please try again in a moment.' : 'Dạ, hệ thống đang bận. Quý cư dân vui lòng thử lại sau giây lát.');
      }

      // If suggestions weren't supplied directly in data.suggestions, parse from text
      if (suggestions.length === 0) {
        const parsed = parseSuggestionsFromReply(aiReply);
        aiReply = parsed.cleanText;
        suggestions = parsed.suggestions.length > 0 ? parsed.suggestions : getDynamicSuggestions(query, aiReply, isEn);
      }

      // Contextual action button
      let actionButton: { label: string; moduleId: string } | undefined = undefined;
      const lower = (query + ' ' + aiReply).toLowerCase();

      if (lower.includes('hồ bơi') || lower.includes('pool') || lower.includes('gym') || lower.includes('tiện ích') || lower.includes('tennis') || lower.includes('pickleball')) {
        actionButton = {
          label: isEn ? 'Open Resident Amenities & Pass' : 'Mở Thẻ & Đăng Ký Tiện Ích',
          moduleId: 'resident-facilities',
        };
      } else if (lower.includes('hóa đơn') || lower.includes('tiền') || lower.includes('nước') || lower.includes('thanh toán') || lower.includes('phí') || lower.includes('bill') || lower.includes('invoice')) {
        actionButton = {
          label: isEn ? 'View & Pay Utility Bills' : 'Xem & Thanh Toán Hóa Đơn',
          moduleId: 'resident-finance',
        };
      } else if (lower.includes('sửa') || lower.includes('hỏng') || lower.includes('kỹ thuật') || lower.includes('sự cố') || lower.includes('repair') || lower.includes('maintenance')) {
        actionButton = {
          label: isEn ? 'Request Technical Support (Within 60m)' : 'Yêu Cầu Hỗ Trợ Kỹ Thuật (Trong 60 Phút)',
          moduleId: 'resident-tickets',
        };
      } else if (lower.includes('faceid') || lower.includes('cửa') || lower.includes('thẻ') || lower.includes('người nhà') || lower.includes('khóa') || lower.includes('door')) {
        actionButton = {
          label: isEn ? 'Manage Smart Lock & Resident Card' : 'Quản Lý Khóa Cửa & Thẻ Cư Dân',
          moduleId: 'resident-smarthome',
        };
      }

      // Automated Action Execution (Facility Booking & Cancellation)
      let facilityBooking: FacilityBooking | undefined = undefined;
      let cancelledBooking: { bookingId: string; ticketCode?: string; facilityName?: string; refundAmount: number; refundRate: number } | undefined = undefined;

      if (data.action && data.action.type === 'BOOK_FACILITY') {
        try {
          const booked = createFacilityBooking(
            aptCode,
            data.action.facilityId || 'bbq',
            data.action.facilityName || 'Vườn Tiệc Nướng BBQ Panoramic Tầng 25',
            data.action.bookingDate || new Date().toISOString().split('T')[0],
            data.action.timeSlot || '18:00 - 21:00',
            residentName,
            data.action.pricing || '600.000 đ/ca',
            data.action.guestCount || 4,
            data.action.notes || 'Đặt tự động qua AI Concierge',
            1,
            data.action.depositAmount || 600000,
            data.action.facilityId === 'sauna'
          );
          facilityBooking = booked.newBooking;
        } catch (err) {
          console.error('Failed to auto-create facility booking:', err);
        }
      } else if (data.action && data.action.type === 'CANCEL_BOOKING') {
        try {
          const allB = getFacilityBookings(aptCode);
          const reqId = data.action.bookingId;
          const target = allB.find(b => b.id === reqId || b.ticketCode === reqId || b.status === 'CONFIRMED') || allB[0];
          if (target) {
            const cancelRes = cancelFacilityBookingWithRefund(aptCode, target.id, data.action.reason || 'Cư dân hủy qua AI');
            cancelledBooking = {
              bookingId: target.id,
              ticketCode: target.ticketCode,
              facilityName: target.facilityName,
              refundAmount: cancelRes.refundAmount,
              refundRate: cancelRes.refundRate,
            };
          }
        } catch (err) {
          console.error('Failed to auto-cancel booking:', err);
        }
      }

      const aiMsg: AiMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: aiReply,
        timestamp: new Date().toLocaleTimeString(isEn ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' }),
        ragSource: isEn ? 'Skyline Resident Handbook & Live Data' : 'Sổ tay cư dân & Dữ liệu thời gian thực',
        actionButton,
        suggestions,
        facilityBooking,
        cancelledBooking,
      };

      setMessages((prev) => [...prev, aiMsg]);
    } catch (err: any) {
      console.error('Error sending query to Gemini:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: 'Không thể kết nối đến máy chủ AI. Quý cư dân vui lòng kiểm tra kết nối hoặc liên hệ Hotline BQL 1900 8899.',
          timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
          ragSource: 'Sổ tay cư dân',
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleAction = (modId: string) => {
    if (onNavigateModule) {
      onNavigateModule(modId);
    }
  };

  if (missingApartment) return <MissingApartmentNotice />;
  return (
    <div className="space-y-6 w-full animate-fadeIn select-none">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#222B35] pb-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-[#C5A880] font-semibold flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-[#C5A880]" /> {isEn ? 'Smart Virtual Assistant • Resident 24/7 Concierge' : 'Trợ Lý Ảo Thông Minh • Phục Vụ Cư Dân 24/7'}
          </div>
          <h2 className="font-serif text-2xl text-white font-bold mt-1 flex items-center gap-2.5">
            Skyline AI Concierge 24/7
            <span className="px-2 py-0.5 bg-[#C5A880] text-[#0D1117] text-[10px] font-mono font-bold uppercase rounded-none">
              AI Concierge
            </span>
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            <>{isEn ? 'Digital concierge for The Tropical regulations, utility bills, amenity schedules, and technical service for Unit ' : 'Trợ lý số giải đáp quy chuẩn chung cư The Tropical, biểu phí sinh hoạt, lịch tiện ích và tiếp nhận sự cố kỹ thuật cho Căn '}<strong className="text-white font-mono">{aptCode}</strong></>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 bg-[#121820] border border-emerald-500/80 text-emerald-300 text-xs font-mono font-bold flex items-center gap-1.5 shadow whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            {isEn ? 'System Online 24/7' : 'Hệ Thống Trực Tuyến 24/7'}
          </span>
        </div>
      </div>

      {/* Main Chat Layout: Left Knowledge Topics + Right Chat Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Knowledge Categories (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-4 bg-[#121820] border border-[#222B35] space-y-3">
            <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#C5A880]" /> {isEn ? 'Common Knowledge Topics:' : 'Danh Mục Tri Thức Thường Gặp:'}
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              {isEn ? 'Click any prompt below for AI automated handbook search:' : 'Bấm vào bất kỳ câu hỏi nào dưới đây để AI tự động tra cứu trong sổ tay vận hành:'}
            </p>

            <div className="space-y-3 pt-1">
              {knowledgeCategories.map((cat, catIdx) => (
                <div key={catIdx} className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#C5A880]">
                    {cat.category}
                  </div>
                  <div className="space-y-1">
                    {cat.prompts.map((p, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => handleSendMessage(p)}
                        className="w-full text-left text-[11px] p-2 bg-[#161B22] hover:bg-[#1C2533] border border-[#222B35] hover:border-[#C5A880] text-gray-300 hover:text-white transition-all flex items-center justify-between group rounded-none"
                      >
                        <span className="truncate pr-2">{p}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500 group-hover:text-[#C5A880] flex-shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* AI Security & Accuracy Card */}
          <div className="p-4 bg-[#161B22] border border-[#222B35] text-[11px] text-gray-400 space-y-2 rounded-none">
            <div className="text-white font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> {isEn ? 'Privacy & Accuracy Assured' : 'Bảo Mật & Thông Tin Chính Xác'}
            </div>
            <p className="leading-relaxed">
              {isEn 
                ? 'All resident conversations are strictly private and secured. Responses are checked and aligned with the latest building regulations.'
                : 'Mọi cuộc trò chuyện đều được bảo mật an toàn riêng tư. Nội dung giải đáp được đối soát và cập nhật liên tục theo quy chế mới nhất từ Ban Quản Lý Chung Cư.'}
            </p>
          </div>
        </div>

        {/* Right Full Chat Screen (8 Cols) - Borderless Sharp Luxury */}
        <div className="lg:col-span-8 bg-[#0D1219] shadow-2xl overflow-hidden rounded-none border-0 flex flex-col h-[650px]">
          {/* Chat Topbar */}
          <div className="p-4 bg-[#141B24] flex items-center justify-between flex-shrink-0 border-0 rounded-none">
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <div className="w-9 h-9 rounded-none bg-gradient-to-tr from-[#C5A880]/20 to-[#C5A880]/35 flex items-center justify-center text-[#C5A880] border-0">
                  <Bot className="w-4 h-4" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-none border-2 border-[#141B24]"></span>
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Skyline AI Concierge</span>
                  <span className="px-2 py-0.5 bg-emerald-950/80 text-emerald-400 text-[9px] font-mono font-bold uppercase rounded-none border-0 inline-flex items-center whitespace-nowrap">
                    Live
                  </span>
                </div>
                <div className="text-[11px] text-gray-400">
                  {isEn ? `Apartment ${aptCode} • Owner: ${residentName}` : `Căn hộ ${aptCode} • Chủ hộ: ${residentName}`}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setMessages([messages[0]]);
              }}
              className="p-2 hover:bg-white/10 text-gray-400 hover:text-white rounded-none transition-colors text-xs flex items-center gap-1.5 border-0"
              title={isEn ? "Reset conversation" : "Làm mới đoạn hội thoại"}
            >
              <RefreshCw className="w-3.5 h-3.5" /> {isEn ? 'Refresh' : 'Làm mới'}
            </button>
          </div>

          {/* Messages Stream */}
          <div ref={chatStreamRef} className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#0A0E14]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'} space-y-1.5`}
              >
                <div
                  className={`relative ${
                    m.sender === 'user'
                      ? 'max-w-[85%] p-3.5 text-[13px] leading-relaxed rounded-none bg-gradient-to-r from-[#C5A880] to-[#B39366] text-[#0B0F15] font-medium shadow-md border-0'
                      : 'max-w-[88%] p-4 text-[13px] leading-relaxed rounded-none bg-[#141B24] text-gray-200 shadow-sm border-0 space-y-2'
                  }`}
                >
                  <AiMessageFormatter content={m.text} isUser={m.sender === 'user'} />

                  {/* Interactive AI Booking Card (Chọn nhanh Ngày / Giờ / Số người & AI Đặt Hộ Ngay) */}
                  {m.bookingProposal && (
                    <AiBookingProposalCard
                      proposal={m.bookingProposal}
                      aptCode={aptCode}
                      residentName={residentName}
                      residentPhone={currentUser?.phone || ''}
                      isEn={isEn}
                      onNavigateModule={handleAction}
                    />
                  )}

                  {/* Automated Facility Booking Pass Card (If Action Triggered) */}
                  {(m.facilityBooking || m.cancelledBooking) && (
                    <FacilityPassCard
                      booking={m.facilityBooking}
                      cancelled={m.cancelledBooking}
                      isEn={isEn}
                      onOpenDetails={() => handleAction('resident-facilities')}
                    />
                  )}

                  {/* Copy Button & Timestamp (Only for AI messages) */}
                  {m.sender === 'ai' && (
                    <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-gray-400">
                      {m.ragSource ? (
                        <div className="flex items-center gap-1.5 font-mono text-[9px] text-gray-400">
                          <Bookmark className="w-3 h-3 text-[#C5A880] flex-shrink-0" />
                          <span className="truncate">{m.ragSource}</span>
                        </div>
                      ) : (
                        <span className="text-[9px] text-gray-500 font-mono">{m.timestamp}</span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopy(m.id, m.text)}
                        className="hover:text-white flex items-center gap-1 px-2 py-0.5 hover:bg-white/5 transition-colors text-gray-400 ml-2 flex-shrink-0 rounded-none border-0"
                        title={isEn ? "Copy reply" : "Sao chép nội dung câu trả lời"}
                      >
                        {copiedId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400 text-[9px]">{isEn ? 'Copied' : 'Đã chép'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span className="text-[9px]">{isEn ? 'Copy' : 'Sao chép'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Action Link Button */}
                  {m.actionButton && (
                    <button
                      type="button"
                      onClick={() => handleAction(m.actionButton!.moduleId)}
                      className="mt-2.5 w-full py-2.5 px-4 bg-gradient-to-r from-[#C5A880] to-[#B59569] hover:from-white hover:to-white text-[#0B0F15] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all rounded-none shadow border-0"
                    >
                      <Zap className="w-3.5 h-3.5" /> {m.actionButton.label} →
                    </button>
                  )}
                </div>

                <span className="text-[9px] text-gray-500 font-mono px-1">
                  {m.timestamp}
                </span>

                {/* Contextual Follow-up Question Suggestions */}
                {m.suggestions && m.suggestions.length > 0 && (
                  <div className="flex flex-col gap-1.5 pt-1.5 max-w-[95%] animate-in fade-in duration-200">
                    <div className="flex items-center gap-1.5 text-[11px] text-[#C5A880] font-medium px-0.5">
                      <Sparkles className="w-3 h-3 text-[#C5A880]" />
                      <span>{isEn ? 'Suggested follow-up questions:' : 'Gợi ý câu hỏi tiếp theo:'}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.suggestions.map((sug, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSendMessage(sug)}
                          disabled={isTyping}
                          className="text-xs px-3 py-1.5 bg-[#16202D] hover:bg-[#212E40] text-gray-300 hover:text-[#C5A880] transition-all rounded-none text-left flex items-center gap-1.5 border border-[#C5A880]/15 hover:border-[#C5A880]/40 shadow-sm group"
                        >
                          <span className="group-hover:translate-x-0.5 transition-transform">{sug}</span>
                          <ChevronRight className="w-2.5 h-2.5 text-[#C5A880]/60 group-hover:text-[#C5A880] transition-colors flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* AI Waveform Typing Indicator */}
            {isTyping && (
              <div className="flex items-center gap-3 p-3.5 bg-[#141B24] rounded-none w-fit animate-chat-bubble shadow-sm border-0">
                <div className="flex items-center gap-1 text-[#C5A880]">
                  <span className="w-2 h-2 rounded-none bg-[#C5A880] animate-typing-dot-1"></span>
                  <span className="w-2 h-2 rounded-none bg-amber-400 animate-typing-dot-2"></span>
                  <span className="w-2 h-2 rounded-none bg-emerald-400 animate-typing-dot-3"></span>
                </div>
                <span className="text-xs text-gray-300 font-mono">
                  {getTypingStatusText(lastQuery, isEn)}
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Box - Borderless Sharp Layout */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-3.5 bg-[#0E131B] flex items-center gap-2 flex-shrink-0 border-0 rounded-none"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={isEn ? "Ask a question (e.g. 'swimming pool', 'water leak bill', 'plumbing repair', 'faceid')..." : "Nhập câu hỏi (VD: 'hồ bơi', 'tiền nước rò rỉ', 'sửa ống nước', 'faceid')..."}
              className="flex-1 bg-[#141B24] p-3 text-xs text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-[#C5A880]/40 transition-colors rounded-none border-0"
            />

            <button
              type="submit"
              disabled={!inputText.trim() || isTyping}
              className={`px-5 py-3 rounded-none font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 border-0 ${
                inputText.trim() && !isTyping
                  ? 'bg-[#C5A880] text-[#0D1117] hover:bg-white shadow'
                  : 'bg-[#1A222F] text-gray-500 cursor-not-allowed'
              }`}
            >
              <span>{isEn ? 'Send' : 'Gửi'}</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
