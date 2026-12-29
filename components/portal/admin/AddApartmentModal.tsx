'use client';
import { useEscapeKey } from '@/lib/hooks/useEscapeKey';

import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Building, 
  Check, 
  Plus, 
  AlertCircle, 
  Layers, 
  Compass,
  FileText,
  Zap,
  Droplets,
  Key,
  ShieldCheck,
  Coins,
  TrendingUp,
  SlidersHorizontal,
  Home,
  Sun,
  Wind,
  Sparkles,
  Loader2
} from 'lucide-react';
import { 
  ApartmentUnit, 
  ApartmentType, 
  ApartmentStatus, 
  addApartmentUnitAsync 
} from '@/lib/apartmentStore';
import { useLanguage } from '@/lib/languageContext';
import { getVietnamNow } from '@/lib/realtimeClock';

interface AddApartmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newUnit: ApartmentUnit) => void;
  currentBlock?: 'BS-07' | 'BS-08' | 'BS-09' | 'BS-10';
  initialFloor?: number;
}

type TabType = 'ARCHITECTURE' | 'IOT_TECHNICAL' | 'FINANCE_LEGAL';

function buildSuggestedAptCode(block: 'BS-07' | 'BS-08' | 'BS-09' | 'BS-10', fl: number, slot: string): string {
  const floorPrefix = fl < 10 ? `0${fl}` : `${fl}`;
  return block === 'BS-07'
    ? `${floorPrefix}-CH-${slot}`
    : `${block.replace('-', '')}-${floorPrefix}-CH-${slot}`;
}

export default function AddApartmentModal({
  isOpen,
  onClose,
  onSuccess,
  currentBlock = 'BS-07',
  initialFloor = 12
}: AddApartmentModalProps) {
  useEscapeKey(isOpen, onClose);
  const { t, isEn } = useLanguage();
  // Tab điều hướng form
  const [activeTab, setActiveTab] = useState<TabType>('ARCHITECTURE');

  // 1. Kiến trúc & Vị trí
  const [floor, setFloor] = useState<number>(initialFloor);
  const [unitSlot, setUnitSlot] = useState<string>('22');
  const [code, setCode] = useState<string>(() => buildSuggestedAptCode(currentBlock, initialFloor, '22'));
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [towerSide, setTowerSide] = useState<'LEFT' | 'RIGHT'>('LEFT');
  const [type, setType] = useState<ApartmentType>('2PN');
  const [area, setArea] = useState<number>(78.5);
  const [wallArea, setWallArea] = useState<number>(83.2);
  const [bedrooms, setBedrooms] = useState<number>(2);
  const [bathrooms, setBathrooms] = useState<number>(2);
  const [direction, setDirection] = useState('Đông Nam');
  const [mainDoorDirection, setMainDoorDirection] = useState('Tây Bắc');
  const [viewDescription, setViewDescription] = useState('View Sông Sài Gòn & Hồ Bơi Nội Khu');

  // 2. Hạ tầng IoT & Kỹ thuật PCCC
  const [electricMeterId, setElectricMeterId] = useState('EM-12A06-IoT');
  const [waterMeterId, setWaterMeterId] = useState('WM-12A06-SKY');
  const [initialElectric, setInitialElectric] = useState<number>(12.5);
  const [initialWater, setInitialWater] = useState<number>(1.2);
  const [hasSprinkler, setHasSprinkler] = useState<boolean>(true);
  const [hasSmokeSensor, setHasSmokeSensor] = useState<boolean>(true);
  const [hasIntercom, setHasIntercom] = useState<boolean>(true);

  // 3. Tài chính, Pháp lý & Bàn giao
  const [priceBillion, setPriceBillion] = useState<number>(4.85);
  const [estimatedRentPrice, setEstimatedRentPrice] = useState<number>(19500000);
  const [managementUnitPrice, setManagementUnitPrice] = useState<number>(18000);
  const [legalStatus, setLegalStatus] = useState<'Sổ hồng lâu dài' | 'Hợp đồng mua bán SPA'>('Sổ hồng lâu dài');
  const [finishingStandard, setFinishingStandard] = useState('Hoàn thiện cao cấp Full nội thất 5 sao');
  const [keysCount, setKeysCount] = useState<number>(3);
  const [cardsCount, setCardsCount] = useState<number>(2);
  const [status, setStatus] = useState<ApartmentStatus>('VACANT');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Tự động tính phí quản lý & tổng số tầng theo tòa The Tropical
  const maxFloors = currentBlock === 'BS-08' ? 39 : 34;
  const floorOptions = useMemo(() => Array.from({ length: maxFloors }, (_, i) => maxFloors - i), [maxFloors]);
  const calculatedMonthlyFee = useMemo(() => {
    return Math.round(area * managementUnitPrice);
  }, [area, managementUnitPrice]);

  // Tỷ suất sinh lời cho thuê ước tính (%/năm)
  const calculatedRentalYield = useMemo(() => {
    if (!priceBillion || priceBillion <= 0) return 0;
    return (((estimatedRentPrice * 12) / (priceBillion * 1000000000)) * 100).toFixed(1);
  }, [estimatedRentPrice, priceBillion]);

  // Đồng bộ tầng và mã gợi ý mỗi khi mở modal theo tòa/tầng đang chọn
  useEffect(() => {
    if (!isOpen) return;
    const clampedFloor = Math.max(1, Math.min(maxFloors, initialFloor || 12));
    const suggested = buildSuggestedAptCode(currentBlock, clampedFloor, '22');
    setFloor(clampedFloor);
    setUnitSlot('22');
    setCode(suggested);
    setElectricMeterId(`EM-${suggested}-IoT`);
    setWaterMeterId(`WM-${suggested}-SKY`);
    setError(null);
    setActiveTab('ARCHITECTURE');
  }, [isOpen, currentBlock, initialFloor, maxFloors]);

  if (!isOpen) return null;

  // Khi thay đổi Tầng hoặc Số căn -> Tự gợi ý mã căn & mã đồng hồ IoT
  const handleFloorChange = (newFloor: number, newSlot?: string) => {
    setFloor(newFloor);
    const slot = newSlot !== undefined ? newSlot : unitSlot;
    const generatedCode = buildSuggestedAptCode(currentBlock, newFloor, slot);
    setCode(generatedCode);
    setElectricMeterId(`EM-${generatedCode}-IoT`);
    setWaterMeterId(`WM-${generatedCode}-SKY`);
  };

  const handleSlotChange = (newSlot: string) => {
    setUnitSlot(newSlot);
    handleFloorChange(floor, newSlot);
  };

  // Khi chọn loại căn hộ -> Tự động điền các thông số kỹ thuật & định giá chuẩn
  const handleTypeChange = (selectedType: ApartmentType) => {
    setType(selectedType);
    if (selectedType === '1PN') {
      setArea(52.0);
      setWallArea(56.4);
      setBedrooms(1);
      setBathrooms(1);
      setPriceBillion(3.20);
      setEstimatedRentPrice(13500000);
    } else if (selectedType === '2PN') {
      setArea(78.5);
      setWallArea(83.2);
      setBedrooms(2);
      setBathrooms(2);
      setPriceBillion(4.85);
      setEstimatedRentPrice(19500000);
    } else if (selectedType === '3PN') {
      setArea(112.0);
      setWallArea(119.5);
      setBedrooms(3);
      setBathrooms(3);
      setPriceBillion(7.60);
      setEstimatedRentPrice(28000000);
    } else if (selectedType === 'DUPLEX_PENTHOUSE') {
      setArea(215.0);
      setWallArea(232.0);
      setBedrooms(4);
      setBathrooms(4);
      setPriceBillion(18.50);
      setEstimatedRentPrice(65000000);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !/^[A-Z0-9-]{2,20}$/.test(cleanCode)) {
      setError(
        isEn
          ? 'Invalid apartment code (use 2–20 letters, numbers, or hyphens).'
          : 'Mã căn hộ không hợp lệ (chỉ gồm chữ cái, chữ số và dấu gạch ngang, 2–20 ký tự).'
      );
      setActiveTab('ARCHITECTURE');
      return;
    }

    let typeLabel = '2 Phòng Ngủ - 2WC';
    if (type === '1PN') typeLabel = '1 Phòng Ngủ - 1WC';
    if (type === '3PN') typeLabel = '3 Phòng Ngủ - 3WC';
    if (type === 'DUPLEX_PENTHOUSE') typeLabel = 'Duplex Penthouse';

    let statusLabel = 'Căn Hộ Trống';
    if (status === 'OCCUPIED') statusLabel = 'Đang Sinh Sống';
    if (status === 'MAINTENANCE') statusLabel = 'Đang Nghiệm Thu Kỹ Thuật';
    if (status === 'HANDOVER_PENDING') statusLabel = 'Chờ Bàn Giao Cư Dân';

    const safeArea = Number(area);
    const safeWallArea = Math.max(Number(wallArea) || safeArea, safeArea);

    const newUnit: ApartmentUnit = {
      code: cleanCode,
      tower: currentBlock,
      towerName: `The Tropical ${currentBlock}`,
      floor: Number(floor),
      type,
      typeLabel,
      area: safeArea,
      wallArea: safeWallArea,
      bedrooms: Number(bedrooms),
      bathrooms: Number(bathrooms),
      direction,
      mainDoorDirection,
      priceBillion: Number(priceBillion),
      status,
      statusLabel,
      membersCount: 0,
      vehicles: [],
      billing: {
        monthlyFee: calculatedMonthlyFee,
        parkingFee: 0,
        serviceFee: 0,
        totalAmount: calculatedMonthlyFee,
        status: 'PAID',
        period: getVietnamNow().billingMonthVi,
        dueDate: getVietnamNow().endOfMonthVi
      },
      handoverProtocol: {
        protocolCode: `BBBG-SKYLINE-${cleanCode}`,
        handoverDate: new Date().toLocaleDateString('vi-VN'),
        handoverOfficer: 'Ban Quản Lý Skyline',
        keysCount: Number(keysCount),
        cardsCount: Number(cardsCount),
        initialElectricMeter: Number(initialElectric),
        initialWaterMeter: Number(initialWater),
        notes: `Nghiệm thu căn hộ ${cleanCode}: ${finishingStandard}. Pháp lý: ${legalStatus}. PCCC: Đạt chuẩn QCVN 06.`
      },
      description: description.trim() || `Căn hộ ${cleanCode} (${typeLabel} • ${safeArea}m²) tầm view ${viewDescription} tại Chung Cư Skyline.`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setIsSubmitting(true);
    try {
      const result = await addApartmentUnitAsync(newUnit, currentBlock);
      if (!result.success) {
        setError(
          result.message
            ? t(result.message)
            : isEn
            ? `Unable to add apartment "${cleanCode}". Please check the details.`
            : `Không thể thêm căn hộ "${cleanCode}". Vui lòng kiểm tra lại thông tin.`
        );
        setActiveTab('ARCHITECTURE');
        return;
      }

      onSuccess(result.apartment || newUnit);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0A0E14]/85 backdrop-blur-md animate-fadeIn select-none">
      <div className="relative w-full max-w-4xl bg-[#090D14] border border-[#C5A880]/80 shadow-2xl flex flex-col max-h-[92vh] text-white rounded-none overflow-hidden">
        
        {/* ============================================================= */}
        {/* 1. HEADER MODAL                                               */}
        {/* ============================================================= */}
        <div className="p-4 sm:p-5 bg-[#101620] border-b border-[#222B35] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-[#C5A880]/20 border border-[#C5A880] flex items-center justify-center">
              <Plus className="w-5 h-5 text-[#C5A880]" />
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-[#C5A880] font-mono font-semibold flex items-center gap-1.5">
                <Building className="w-3 h-3" /> {isEn ? 'MANAGEMENT PORTAL • SKYLINE RESIDENCE' : 'KHỞI TẠO KHÔNG GIAN BQL • CHUNG CƯ SKYLINE'}
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-white mt-0.5">
                {isEn ? 'Add New Apartment Unit' : 'Thêm Căn Hộ Mới Vào Tòa Nhà'}
              </h2>
            </div>
          </div>

          <button aria-label={isEn ? 'Close' : 'Đóng'} 
            type="button" 
            onClick={onClose} 
            className="p-1.5 text-gray-400 hover:text-white hover:bg-rose-950/60 border border-transparent hover:border-rose-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ============================================================= */}
        {/* 2. THANH TAB CHUYỂN PHÂN ĐOẠN FORM                           */}
        {/* ============================================================= */}
        <div className="flex border-b border-[#222B35] bg-[#0C121B] text-xs font-mono">
          <button
            type="button"
            onClick={() => setActiveTab('ARCHITECTURE')}
            className={`flex-1 py-2.5 px-4 text-center transition-all border-b-2 flex items-center justify-center gap-2 ${
              activeTab === 'ARCHITECTURE'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#16202D] font-bold'
                : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121822]'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>{t('1. Kiến Trúc & Vị Trí')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('IOT_TECHNICAL')}
            className={`flex-1 py-2.5 px-4 text-center transition-all border-b-2 flex items-center justify-center gap-2 ${
              activeTab === 'IOT_TECHNICAL'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#16202D] font-bold'
                : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121822]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>{t('2. Hạ Tầng IoT & PCCC')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('FINANCE_LEGAL')}
            className={`flex-1 py-2.5 px-4 text-center transition-all border-b-2 flex items-center justify-center gap-2 ${
              activeTab === 'FINANCE_LEGAL'
                ? 'border-[#C5A880] text-[#C5A880] bg-[#16202D] font-bold'
                : 'border-transparent text-gray-400 hover:text-white hover:bg-[#121822]'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t('3. Tài Chính & Pháp Lý')}</span>
          </button>
        </div>

        {/* Thông báo lỗi nếu có */}
        {error && (
          <div className="mx-5 mt-3 p-3 bg-rose-950/80 border border-rose-600 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* ============================================================= */}
        {/* 3. NỘI DUNG FORM CHÍNH                                        */}
        {/* ============================================================= */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs font-mono">
          
          {/* ----------------------------------------------------------- */}
          {/* PHẦN 1: KIẾN TRÚC & VỊ TRÍ                                 */}
          {/* ----------------------------------------------------------- */}
          {activeTab === 'ARCHITECTURE' && (
            <div className="space-y-4">
              {/* Chung cư & Tầng & Số căn */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 bg-[#121822] border border-[#222B35]">
                <div>
                  <label className="block text-gray-400 mb-1">{isEn ? 'Building:' : 'Chung Cư:'}</label>
                  <div className="px-3 py-2 bg-[#161F2C] border border-[#2B394E] text-[#C5A880] font-bold text-xs">
                    The Tropical {currentBlock} ({maxFloors} {isEn ? 'Floors' : 'Tầng'})
                  </div>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? `Select Floor (1-${maxFloors}):` : `Chọn Tầng (1-${maxFloors}):`}</label>
                  <select
                    value={floor}
                    onChange={(e) => handleFloorChange(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    {floorOptions.map(f => (
                      <option key={f} value={f}>
                        {isEn ? `Floor ${f}` : `Tầng ${f}`} {f === maxFloors ? '(Penthouse)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Unit Slot on Floor:' : 'Vị Trí Căn Trên Sàn:'}</label>
                  <select
                    value={unitSlot}
                    onChange={(e) => handleSlotChange(e.target.value)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    {Array.from({ length: 21 }, (_, idx) => String(idx + 1).padStart(2, '0')).map(s => (
                      <option key={s} value={s}>{isEn ? `Unit #${s}` : `Căn số ${s}`}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    {isEn ? 'Apartment Code' : 'Mã Căn Hộ'} <span className="text-rose-400">*</span>:
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setCode(val);
                      setElectricMeterId(`EM-${val}-IoT`);
                      setWaterMeterId(`WM-${val}-SKY`);
                    }}
                    placeholder={isEn ? 'e.g. 12-CH-22' : 'VD: 12-CH-22'}
                    className="w-full bg-[#161F2C] border border-[#C5A880] px-3 py-2 text-white font-bold tracking-wider outline-none focus:ring-1 focus:ring-[#C5A880]"
                    required
                  />
                </div>
              </div>

              {/* Loại hình căn hộ (4 nút chọn nhanh) */}
              <div className="space-y-1.5">
                <label className="block text-gray-300 font-semibold">{isEn ? 'Standard Layout Type:' : 'Loại Hình Căn Hộ Chuẩn:'}</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: '1PN', label: isEn ? '1BR - 1WC' : '1PN - 1WC', area: '52 m²', price: isEn ? '3.20B VND' : '3.20 tỷ' },
                    { id: '2PN', label: isEn ? '2BR - 2WC' : '2PN - 2WC', area: '78.5 m²', price: isEn ? '4.85B VND' : '4.85 tỷ' },
                    { id: '3PN', label: isEn ? '3BR - 3WC' : '3PN - 3WC', area: '112 m²', price: isEn ? '7.60B VND' : '7.60 tỷ' },
                    { id: 'DUPLEX_PENTHOUSE', label: 'Penthouse', area: '215 m²', price: isEn ? '18.50B VND' : '18.50 tỷ' }
                  ].map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleTypeChange(t.id as any)}
                      className={`p-2.5 text-left border transition-all ${
                        type === t.id
                          ? 'bg-[#1C2533] text-[#C5A880] border-[#C5A880] ring-1 ring-[#C5A880]'
                          : 'bg-[#121820] text-gray-300 border-[#222B35] hover:border-gray-600'
                      }`}
                    >
                      <div className="font-bold text-white text-xs">{t.label}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">{t.area} • {t.price}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Diện tích & Cơ cấu phòng */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Carpet Area (m²):' : 'Diện Tích Thông Thủy (m²):'}</label>
                  <input
                    type="number"
                    step="0.1"
                    value={area}
                    onChange={(e) => setArea(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Built-up Area (m²):' : 'Diện Tích Tim Tường (m²):'}</label>
                  <input
                    type="number"
                    step="0.1"
                    value={wallArea}
                    onChange={(e) => setWallArea(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Bedrooms:' : 'Số Phòng Ngủ:'}</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={bedrooms}
                    onChange={(e) => setBedrooms(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Bathrooms:' : 'Số Phòng Vệ Sinh:'}</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={bathrooms}
                    onChange={(e) => setBathrooms(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>

              {/* Hướng & Tầm nhìn */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Main Balcony Orientation:' : 'Hướng Ban Công Chính:'}</label>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Đông Nam">{isEn ? 'Southeast (Cool breeze, river view)' : 'Đông Nam (Đón gió mát, view sông)'}</option>
                    <option value="Đông Bắc">{isEn ? 'Northeast (Gentle morning sun)' : 'Đông Bắc (Nắng sớm dịu mát)'}</option>
                    <option value="Tây Nam">{isEn ? 'Southwest (Warm sun, city view)' : 'Tây Nam (Ấm áp, view thành phố)'}</option>
                    <option value="Tây Bắc">{isEn ? 'Northwest (Internal park view)' : 'Tây Bắc (View công viên nội khu)'}</option>
                    <option value="Chính Nam">{isEn ? 'South' : 'Chính Nam'}</option>
                    <option value="Chính Bắc">{isEn ? 'North' : 'Chính Bắc'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Main Door Orientation (Feng Shui):' : 'Hướng Cửa Chính (Phong Thủy):'}</label>
                  <select
                    value={mainDoorDirection}
                    onChange={(e) => setMainDoorDirection(e.target.value)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Tây Bắc">{isEn ? 'Northwest' : 'Tây Bắc'}</option>
                    <option value="Tây Nam">{isEn ? 'Southwest' : 'Tây Nam'}</option>
                    <option value="Đông Bắc">{isEn ? 'Northeast' : 'Đông Bắc'}</option>
                    <option value="Đông Nam">{isEn ? 'Southeast' : 'Đông Nam'}</option>
                    <option value="Chính Nam">{isEn ? 'South' : 'Chính Nam'}</option>
                    <option value="Chính Bắc">{isEn ? 'North' : 'Chính Bắc'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Landscape View:' : 'Tầm Nhìn (View):'}</label>
                  <input
                    type="text"
                    value={viewDescription}
                    onChange={(e) => setViewDescription(e.target.value)}
                    placeholder={isEn ? 'e.g. Saigon River View, City Skyline...' : 'VD: View Sông Sài Gòn, Landmark 81...'}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------- */}
          {/* PHẦN 2: HẠ TẦNG IOT ĐO LƯỜNG & AN TOÀN PCCC                */}
          {/* ----------------------------------------------------------- */}
          {activeTab === 'IOT_TECHNICAL' && (
            <div className="space-y-4">
              <div className="p-3 bg-gradient-to-r from-[#141F2D] to-[#0E1622] border border-[#2B394E] space-y-1">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-400" /> {isEn ? 'SMART ELECTRICITY & WATER METERING' : 'HỆ THỐNG ĐO LƯỜNG ĐIỆN & NƯỚC THÔNG MINH'}
                </div>
                <div className="text-[11px] text-gray-400">
                  {isEn
                    ? 'Each apartment at Skyline Residence is equipped with digital electric and water meters synced to Building Management.'
                    : 'Mỗi căn hộ tại Chung Cư Skyline được tích hợp đồng hồ điện tử và công tơ nước thông minh đồng bộ số liệu về Ban Quản Lý.'}
                </div>
              </div>

              {/* Đồng hồ điện & nước */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Điện IoT */}
                <div className="p-3 bg-[#121822] border border-[#222B35] space-y-2">
                  <div className="text-amber-300 font-bold flex items-center gap-1.5 text-xs">
                    <Zap className="w-3.5 h-3.5 text-amber-400" /> {isEn ? 'Smart Electric Meter' : 'Đồng Hồ Điện Tử Thông Minh'}
                  </div>
                  <div>
                    <label className="block text-gray-400 text-[10.5px] mb-1">{isEn ? 'Electric Meter ID (IoT):' : 'Mã Thiết Bị IoT (Electric Meter ID):'}</label>
                    <input
                      type="text"
                      value={electricMeterId}
                      onChange={(e) => setElectricMeterId(e.target.value)}
                      className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-1.5 text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-[10.5px] mb-1">{isEn ? 'Initial Electric Meter Reading (kWh):' : 'Chỉ Số Khởi Điểm Nghiệm Thu (kWh):'}</label>
                    <input
                      type="number"
                      step="0.1"
                      value={initialElectric}
                      onChange={(e) => setInitialElectric(Number(e.target.value))}
                      className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-1.5 text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Nước IoT */}
                <div className="p-3 bg-[#121822] border border-[#222B35] space-y-2">
                  <div className="text-cyan-300 font-bold flex items-center gap-1.5 text-xs">
                    <Droplets className="w-3.5 h-3.5 text-cyan-400" /> {isEn ? 'Smart Water Meter' : 'Đồng Hồ Nước Sinh Hoạt Thông Minh'}
                  </div>
                  <div>
                    <label className="block text-gray-400 text-[10.5px] mb-1">{isEn ? 'Water Meter ID (IoT):' : 'Mã Thiết Bị IoT (Water Meter ID):'}</label>
                    <input
                      type="text"
                      value={waterMeterId}
                      onChange={(e) => setWaterMeterId(e.target.value)}
                      className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-1.5 text-white font-mono outline-none focus:border-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-[10.5px] mb-1">{isEn ? 'Initial Water Meter Reading (m³):' : 'Chỉ Số Nước Khởi Điểm (m³):'}</label>
                    <input
                      type="number"
                      step="0.1"
                      value={initialWater}
                      onChange={(e) => setInitialWater(Number(e.target.value))}
                      className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-1.5 text-white font-mono outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              </div>

              {/* An toàn PCCC & Smart Living */}
              <div className="p-3 bg-[#121822] border border-[#222B35] space-y-2">
                <div className="text-[#C5A880] font-bold flex items-center gap-1.5 text-xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> {isEn ? 'FIRE SAFETY & HANDOVER EQUIPMENT' : 'TIÊU CHUẨN AN TOÀN PCCC & THIẾT BỊ BÀN GIAO'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
                  <label className="p-2 bg-[#161F2C] border border-[#26354A] flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasSprinkler}
                      onChange={(e) => setHasSprinkler(e.target.checked)}
                      className="accent-[#C5A880]"
                    />
                    <span className="text-gray-200">{isEn ? 'Auto Fire Sprinklers' : 'Đầu Phun Sprinkler Tự Động'}</span>
                  </label>

                  <label className="p-2 bg-[#161F2C] border border-[#26354A] flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasSmokeSensor}
                      onChange={(e) => setHasSmokeSensor(e.target.checked)}
                      className="accent-[#C5A880]"
                    />
                    <span className="text-gray-200">{isEn ? 'Smart Smoke Sensor' : 'Cảm Biến Khói Thông Minh'}</span>
                  </label>

                  <label className="p-2 bg-[#161F2C] border border-[#26354A] flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasIntercom}
                      onChange={(e) => setHasIntercom(e.target.checked)}
                      className="accent-[#C5A880]"
                    />
                    <span className="text-gray-200">{isEn ? 'Smart Video Intercom' : 'Chuông Hình Video Intercom'}</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------------------------------------- */}
          {/* PHẦN 3: TÀI CHÍNH, PHÁP LÝ & BÀN GIAO                       */}
          {/* ----------------------------------------------------------- */}
          {activeTab === 'FINANCE_LEGAL' && (
            <div className="space-y-4">
              {/* Định giá bán & Cho thuê */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-[#121822] border border-[#222B35]">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Developer Listing Price (Billion VND):' : 'Giá Bán CĐT (Tỷ VNĐ):'}</label>
                  <input
                    type="number"
                    step="0.05"
                    value={priceBillion}
                    onChange={(e) => setPriceBillion(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-[#C5A880] font-bold outline-none focus:border-[#C5A880]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Reference Rental Price (VND/month):' : 'Giá Cho Thuê Tham Chiếu (VNĐ/tháng):'}</label>
                  <input
                    type="number"
                    step="500000"
                    value={estimatedRentPrice}
                    onChange={(e) => setEstimatedRentPrice(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-emerald-400 font-bold outline-none focus:border-emerald-400"
                  />
                  <div className="text-[10px] text-gray-400 mt-1 flex items-center gap-1">
                    <TrendingUp className="w-2.5 h-2.5 text-emerald-400" /> {isEn ? `Est. Yield: ~${calculatedRentalYield}%/yr` : `Tỷ suất cho thuê: ~${calculatedRentalYield}%/năm`}
                  </div>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Estimated Management Fee:' : 'Phí Quản Lý Chung Cư (Dự kiến):'}</label>
                  <div className="px-3 py-2 bg-[#161F2C] border border-[#2B394E] text-amber-300 font-bold text-xs">
                    {new Intl.NumberFormat(isEn ? 'en-US' : 'vi-VN').format(calculatedMonthlyFee)} {isEn ? 'VND/month' : 'đ/tháng'}
                  </div>
                  <div className="text-[9.5px] text-gray-400 mt-1">{isEn ? 'Unit rate: 18,000 VND/m² carpet area' : 'Đơn giá: 18.000 đ/m² thông thủy'}</div>
                </div>
              </div>

              {/* Pháp lý & Bàn giao chìa khóa */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Ownership Title:' : 'Pháp Lý Sở Hữu:'}</label>
                  <select
                    value={legalStatus}
                    onChange={(e) => setLegalStatus(e.target.value as any)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Sổ hồng lâu dài">{isEn ? 'Long-term Pink Book Ownership' : 'Sổ hồng lâu dài (Vĩnh viễn)'}</option>
                    <option value="Hợp đồng mua bán SPA">{isEn ? 'Sales & Purchase Agreement (SPA)' : 'Hợp đồng mua bán SPA'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Physical Keys Count:' : 'Số Chìa Khóa Cơ:'}</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={keysCount}
                    onChange={(e) => setKeysCount(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  />
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Elevator Keycards:' : 'Số Thẻ Thang Máy Phân Tầng:'}</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={cardsCount}
                    onChange={(e) => setCardsCount(Number(e.target.value))}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  />
                </div>
              </div>

              {/* Tiêu chuẩn hoàn thiện & Trạng thái khởi tạo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Finishing Standard:' : 'Tiêu Chuẩn Hoàn Thiện:'}</label>
                  <select
                    value={finishingStandard}
                    onChange={(e) => setFinishingStandard(e.target.value)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="Hoàn thiện cao cấp Full nội thất 5 sao">{isEn ? 'Luxury 5-Star Fully Furnished' : 'Hoàn thiện cao cấp Full nội thất 5 sao'}</option>
                    <option value="Hoàn thiện liền tường cao cấp (Bếp & WC)">{isEn ? 'Semi-furnished (Kitchen & Bath)' : 'Hoàn thiện liền tường cao cấp (Bếp & WC)'}</option>
                    <option value="Bàn giao thô (Tự do thiết kế)">{isEn ? 'Bare Shell (Custom Interior)' : 'Bàn giao thô (Tự do thiết kế)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Initial Unit Status:' : 'Trạng Thái Khởi Tạo:'}</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                  >
                    <option value="VACANT">{isEn ? 'Vacant (Ready for Handover)' : 'Căn Hộ Trống (Sẵn sàng bàn giao)'}</option>
                    <option value="MAINTENANCE">{isEn ? 'Under Technical Review / Maintenance' : 'Đang Nghiệm Thu Kỹ Thuật / Bảo Trì'}</option>
                    <option value="HANDOVER_PENDING">{isEn ? 'Pending Resident Handover' : 'Chờ Bàn Giao Cư Dân'}</option>
                  </select>
                </div>
              </div>

              {/* Ghi chú mô tả */}
              <div>
                <label className="block text-gray-300 font-semibold mb-1">{isEn ? 'Technical Notes / Unit Description:' : 'Ghi Chú Kỹ Thuật / Mô Tả Căn Hộ:'}</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder={isEn ? 'Detailed notes on appliances, view, or maintenance guidelines...' : 'Ghi chú chi tiết về trang thiết bị nội thất, tầm view hoặc các lưu ý bảo dưỡng...'}
                  className="w-full bg-[#161F2C] border border-[#2D3748] px-3 py-2 text-white outline-none focus:border-[#C5A880]"
                />
              </div>
            </div>
          )}

          {/* ============================================================= */}
          {/* 4. CHÂN FORM & NÚT LƯU                                       */}
          {/* ============================================================= */}
          <div className="pt-3 border-t border-[#222B35] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-gray-400 text-[11px] text-center sm:text-left">
              {isEn ? 'Current section:' : 'Đang xem mục:'}{' '}
              <span className="text-[#C5A880] font-bold">
                {activeTab === 'ARCHITECTURE'
                  ? (isEn ? '1. Architecture & Location' : '1. Kiến Trúc & Vị Trí')
                  : activeTab === 'IOT_TECHNICAL'
                  ? (isEn ? '2. Utilities & Fire Safety' : '2. Hạ Tầng Kỹ Thuật & PCCC')
                  : (isEn ? '3. Finance & Legal' : '3. Tài Chính & Pháp Lý')}
              </span>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2.5 bg-[#161F2C] hover:bg-[#222E3E] text-gray-300 hover:text-white border border-[#2D3748] font-semibold transition-colors text-center"
              >
                {isEn ? 'Cancel' : 'Hủy Bỏ'}
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#C5A880] hover:bg-white disabled:opacity-60 disabled:cursor-not-allowed text-[#0D1117] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 shadow-lg"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>{isSubmitting ? (isEn ? 'Saving...' : 'Đang lưu...') : (isEn ? 'Save New Apartment' : 'Lưu Căn Hộ Mới')}</span>
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  );
}
