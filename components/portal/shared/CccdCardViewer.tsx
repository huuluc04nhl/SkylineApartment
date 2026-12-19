'use client';

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/lib/languageContext';
import { validateCccdClientFile, validateCccdClientDimensions } from '@/lib/validationUtils';
import { compressImageDataUrl, rotateImageDataUrl } from '@/lib/ocrParser';
import { 
  X, 
  RotateCw, 
  ZoomIn, 
  ZoomOut, 
  Upload, 
  CreditCard, 
  CheckCircle2, 
  ShieldCheck, 
  AlertCircle,
  FileText
} from 'lucide-react';

export interface CccdCardViewerProps {
  isOpen: boolean;
  onClose: () => void;
  fullName: string;
  idCardNo: string;
  apartmentCode: string;
  frontImage?: string;
  backImage?: string;
  idDate?: string;
  idPlace?: string;
  dob?: string;
  gender?: string;
  pob?: string;
  avatarUrl?: string;
  allowUpload?: boolean;
  onUpdateImages?: (front: string, back: string) => void;
}

export default function CccdCardViewer({
  isOpen,
  onClose,
  fullName,
  idCardNo,
  apartmentCode,
  frontImage = '',
  backImage = '',
  idDate = '',
  idPlace = '',
  allowUpload = false,
  onUpdateImages,
}: CccdCardViewerProps) {
  const { t, isEn } = useLanguage();
  const [activeSide, setActiveSide] = useState<'FRONT' | 'BACK'>('FRONT');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [currentFront, setCurrentFront] = useState<string>(frontImage);
  const [currentBack, setCurrentBack] = useState<string>(backImage);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isVerifyingUpload, setIsVerifyingUpload] = useState<boolean>(false);

  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  // Synchronize with incoming props when changed
  React.useEffect(() => {
    setCurrentFront(frontImage || '');
    setCurrentBack(backImage || '');
  }, [frontImage, backImage]);

  if (!isOpen) return null;

  const verifyAndApplyCardSide = (file: File, side: 'FRONT' | 'BACK') => {
    setUploadError(null);
    const fileErr = validateCccdClientFile(file, isEn);
    if (fileErr) {
      setUploadError(fileErr);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawUrl = reader.result;
      const img = new Image();
      img.onerror = () => {
        setUploadError(
          isEn
            ? 'Unable to read image file. Please select a valid JPG, PNG, or WEBP photo.'
            : 'Không thể đọc tệp ảnh này. Vui lòng chọn ảnh hợp lệ (JPG, PNG, WEBP).'
        );
      };
      img.onload = async () => {
        const dimErr = validateCccdClientDimensions(img.width, img.height, isEn);
        if (dimErr) {
          setUploadError(dimErr);
          return;
        }
        const normalized =
          img.height > img.width
            ? await rotateImageDataUrl(rawUrl, 90, 1200)
            : await compressImageDataUrl(rawUrl, 1200);

        const nextFront = side === 'FRONT' ? normalized : currentFront;
        const nextBack = side === 'BACK' ? normalized : currentBack;
        if (nextFront && nextBack && nextFront === nextBack) {
          setUploadError(
            isEn
              ? 'Front and back card photos cannot be identical.'
              : 'Ảnh mặt trước và mặt sau không được trùng lặp.'
          );
          return;
        }

        // Kiểm định tính xác thực thẻ CCCD qua AI trước khi chấp nhận lưu ảnh
        if (nextFront) {
          setIsVerifyingUpload(true);
          try {
            const res = await fetch('/api/ai/ocr-cccd', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                frontImage: nextFront,
                backImage: nextBack || undefined,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) {
              setUploadError(
                data?.error ||
                  (isEn
                    ? 'Uploaded photo is not a valid Vietnamese Citizen ID card.'
                    : 'Ảnh tải lên không phải thẻ Căn cước công dân Việt Nam hợp lệ.')
              );
              return;
            }
          } catch {
            setUploadError(
              isEn
                ? 'Could not verify ID card image. Please try again.'
                : 'Không thể xác thực ảnh thẻ CCCD. Vui lòng thử lại.'
            );
            return;
          } finally {
            setIsVerifyingUpload(false);
          }
        }

        if (side === 'FRONT') setCurrentFront(normalized);
        else setCurrentBack(normalized);
        onUpdateImages?.(nextFront, nextBack);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  // Handle resident uploading their actual real photo file
  const handleFrontFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) verifyAndApplyCardSide(file, 'FRONT');
  };

  const handleBackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) verifyAndApplyCardSide(file, 'BACK');
  };

  const handleRotate = () => {
    setRotation(prev => (prev + 90) % 360);
  };

  const handleZoomIn = () => {
    setZoomLevel(prev => Math.min(prev + 0.25, 3));
  };

  const handleZoomOut = () => {
    setZoomLevel(prev => Math.max(prev - 0.25, 0.5));
  };

  const handleReset = () => {
    setZoomLevel(1);
    setRotation(0);
  };

  const activeImage = activeSide === 'FRONT' ? currentFront : currentBack;
  const hasImage = Boolean(activeImage && activeImage.trim().length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A0E14]/90 backdrop-blur-md animate-fadeIn select-none">
      <div className="relative w-full max-w-4xl bg-[#0D1117] border border-[#C5A880] p-6 text-white space-y-4 shadow-2xl rounded-none max-h-[95vh] flex flex-col justify-between overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222B35] pb-3">
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-[0.2em] text-[#C5A880] font-bold flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-[#C5A880]" /> {t('Hồ Sơ Ảnh Chụp CCCD Thật (e-KYC)', 'Actual ID Card Dossier (e-KYC)')}
            </div>
            <h3 className="font-serif text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <span>{fullName}</span>
              <span className="text-xs font-mono px-2 py-0.5 rounded-none bg-[#1C2533] border border-[#C5A880] text-[#C5A880] inline-flex items-center whitespace-nowrap">
                {t('Căn', 'Apt')} {apartmentCode}
              </span>
            </h3>
            <p className="text-xs text-gray-400 font-mono">
              {t('Số CCCD:', 'ID Card No:')} <strong className="text-white">{idCardNo || t('Chưa cập nhật', 'Not updated')}</strong>
              {idDate && <> • {t('Ngày cấp:', 'Issued date:')} {idDate}</>}
              {idPlace && <> • {t('Nơi cấp:', 'Issued at:')} {idPlace}</>}
            </p>
          </div>

          <button aria-label="Đóng"
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-white bg-[#161B22] border border-[#2D3748] hover:border-[#C5A880] rounded-none transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar & Side Switcher */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-[#121820] p-2.5 sm:p-3 border border-[#222B35] rounded-none text-xs">
          {/* Side Tabs: 50-50 Equal Grid on Mobile, Flex on Desktop */}
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex">
            <button
              type="button"
              onClick={() => { setActiveSide('FRONT'); handleReset(); }}
              className={`w-full sm:w-auto h-10 px-3.5 rounded-none font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs border ${
                activeSide === 'FRONT'
                  ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] shadow-lg'
                  : 'bg-[#161B22] text-gray-300 hover:text-white border-[#2D3748]'
              }`}
            >
              <span>{t('Mặt Trước', 'Front Side')}</span>
              {currentFront ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <span className="text-[10px] text-gray-500 shrink-0">({t('Chưa có', 'None')})</span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setActiveSide('BACK'); handleReset(); }}
              className={`w-full sm:w-auto h-10 px-3.5 rounded-none font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer text-xs border ${
                activeSide === 'BACK'
                  ? 'bg-[#C5A880] text-[#0D1117] border-[#C5A880] shadow-lg'
                  : 'bg-[#161B22] text-gray-300 hover:text-white border-[#2D3748]'
              }`}
            >
              <span>{t('Mặt Sau', 'Back Side')}</span>
              {currentBack ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : (
                <span className="text-[10px] text-gray-500 shrink-0">({t('Chưa có', 'None')})</span>
              )}
            </button>
          </div>

          {/* Inspection Tools */}
          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-[#222B35]">
            <div className="flex items-center gap-1.5">
              <button aria-label="Thu nhỏ"
                type="button"
                onClick={handleZoomOut}
                disabled={!hasImage}
                className="p-2 bg-[#161B22] hover:bg-[#1C2533] border border-[#2D3748] rounded-none text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                title={t('Thu nhỏ', 'Zoom out')}
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <span className="font-mono text-gray-400 text-xs px-1 min-w-[42px] text-center">
                {Math.round(zoomLevel * 100)}%
              </span>

              <button aria-label="Phóng to"
                type="button"
                onClick={handleZoomIn}
                disabled={!hasImage}
                className="p-2 bg-[#161B22] hover:bg-[#1C2533] border border-[#2D3748] rounded-none text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                title={t('Phóng to', 'Zoom in')}
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              <button aria-label="Xoay ảnh"
                type="button"
                onClick={handleRotate}
                disabled={!hasImage}
                className="p-2 bg-[#161B22] hover:bg-[#1C2533] border border-[#2D3748] rounded-none text-gray-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                title={t('Xoay 90 độ', 'Rotate 90°')}
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            {allowUpload && (
              <button
                type="button"
                disabled={isVerifyingUpload}
                onClick={() => {
                  if (activeSide === 'FRONT') frontInputRef.current?.click();
                  else backInputRef.current?.click();
                }}
                className="px-3 py-2 bg-[#1C2533] hover:bg-[#C5A880] hover:text-[#0D1117] text-[#C5A880] border border-[#C5A880] rounded-none font-bold flex items-center gap-1.5 transition-all shadow text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isVerifyingUpload ? t('Đang Kiểm Định...', 'Verifying...') : t('Tải Ảnh Thật', 'Upload Photo')}</span>
              </button>
            )}

            {/* Hidden Inputs for upload */}
            <input
              ref={frontInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFrontFile}
            />
            <input
              ref={backInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleBackFile}
            />
          </div>
        </div>

        {/* Upload Validation Error Banner */}
        {uploadError && (
          <div className="p-2.5 bg-rose-950/85 border border-rose-500 text-rose-200 text-xs flex items-center gap-2 rounded-none" role="alert">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        {/* Viewport Area: Exact Card Proportions (85.6mm x 54mm) */}
        <div className="relative w-full aspect-[85.6/54] max-h-[50vh] sm:max-h-none sm:h-96 bg-[#070A0E] border border-[#222B35] rounded-none flex items-center justify-center overflow-hidden shadow-inner mx-auto">
          {hasImage ? (
            <div 
              className="transition-transform duration-200 ease-out max-w-full max-h-full flex items-center justify-center p-2 sm:p-3"
              style={{
                transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
              }}
            >
              <img loading="lazy" decoding="async"
                src={activeImage}
                alt={t('Ảnh chụp thật CCCD', 'Actual ID Card Photo')}
                className="max-h-64 sm:max-h-84 w-auto max-w-full object-contain rounded-none shadow-2xl border border-gray-700"
              />
            </div>
          ) : (
            /* Honest State: No Photo Uploaded Yet */
            <div className="text-center p-4 sm:p-8 space-y-2.5">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-none bg-[#121820] border border-gray-700 flex items-center justify-center mx-auto text-gray-500">
                <CreditCard className="w-6 h-6 sm:w-8 sm:h-8 text-gray-600" />
              </div>
              <div className="space-y-1">
                <h4 className="text-white font-bold text-xs sm:text-sm">
                  {t('Chưa Có Ảnh Chụp', 'No Photo Uploaded Yet')} ({activeSide === 'FRONT' ? t('Mặt Trước', 'Front Side') : t('Mặt Sau', 'Back Side')})
                </h4>
                <p className="text-[11px] sm:text-xs text-gray-400 max-w-md mx-auto line-clamp-2 sm:line-clamp-none">
                  {t('Cư dân chưa tải lên ảnh chụp thật cho mặt này của thẻ Căn cước công dân.', 'Resident has not uploaded the actual photo for this side of the ID card.')}
                </p>
              </div>
              {allowUpload && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeSide === 'FRONT') frontInputRef.current?.click();
                    else backInputRef.current?.click();
                  }}
                  className="px-4 py-2 bg-[#C5A880] hover:bg-white text-[#0D1117] font-bold text-xs uppercase tracking-wider rounded-none transition-all shadow"
                >
                  {t('Tải Ảnh Chụp Thật', 'Upload Actual Photo')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Info: Clean security badge without redundant duplicate close button */}
        <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[#222B35] text-[11px] sm:text-xs text-gray-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span className="truncate">{t('Bản gốc ảnh chụp thật do cư dân tải lên khi làm thủ tục hồ sơ.', 'Original photo files uploaded by resident during registration.')}</span>
          </div>
          <span className="font-mono text-[10px] text-[#C5A880] shrink-0 font-bold hidden sm:inline">
            SKYLINE ENCRYPTED
          </span>
        </div>

      </div>
    </div>
  );
}
