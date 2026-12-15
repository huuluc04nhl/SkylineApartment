'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

interface QrImageProps {
  value: string;
  externalImageUrl?: string;
  size?: number;
  alt?: string;
  className?: string;
  margin?: number;
}

export default function QrImage({
  value,
  externalImageUrl,
  size = 140,
  alt = 'QR Code',
  className = 'w-28 h-28 object-contain',
  margin = 2,
}: QrImageProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [hasError, setHasError] = useState<boolean>(false);
  const [extFailed, setExtFailed] = useState<boolean>(false);

  useEffect(() => {
    setExtFailed(false);
  }, [externalImageUrl]);

  useEffect(() => {
    let active = true;
    const trimmed = String(value ?? '').trim();
    if (!trimmed) {
      setDataUrl('');
      setHasError(true);
      return;
    }

    setHasError(false);
    const renderWidth = Math.max(280, size * 2);
    QRCode.toDataURL(trimmed, {
      width: renderWidth,
      margin,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A0E14',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) {
          setDataUrl('');
          setHasError(true);
        }
      });

    return () => {
      active = false;
    };
  }, [value, size, margin]);

  if (externalImageUrl && !extFailed) {
    return (
      <img decoding="async"
        src={externalImageUrl}
        alt={alt}
        className={className}
        onError={() => setExtFailed(true)}
      />
    );
  }

  if (hasError || !dataUrl) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${className} bg-[#141B24] border border-[#222B35] rounded-none flex flex-col items-center justify-center text-[#C5A880] gap-1 p-2 text-center`}
      >
        <QrCode className="w-6 h-6 opacity-80" />
        <span className="text-[9px] font-mono text-gray-400">QR</span>
      </div>
    );
  }

  return <img decoding="async" src={dataUrl} alt={alt} className={className} />;
}
