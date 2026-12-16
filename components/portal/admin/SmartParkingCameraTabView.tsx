'use client';

import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2, Grid2X2, Video } from 'lucide-react';
import type { useSmartParking } from './useSmartParking';

interface CameraFeed {
  id: string;
  code: string;
  zone: string;
  titleVi: string;
  titleEn: string;
  image: string;
  spec: string;
  metric: string;
}

export default function SmartParkingCameraTabView({
  ctx,
}: {
  ctx: ReturnType<typeof useSmartParking>;
}) {
  const { t, registeredCars, TOTAL_B2_CAR_SLOTS, registeredMotos, MAX_MOTO_SLOTS } = ctx;
  const [focusedCamId, setFocusedCamId] = useState<string | null>(null);
  const [nowStr, setNowStr] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      setNowStr(
        d.toLocaleTimeString('vi-VN', { hour12: false }) +
          ' · ' +
          d.toLocaleDateString('vi-VN')
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const cameras: CameraFeed[] = [
    {
      id: 'cam-01',
      code: 'CAM-01',
      zone: t('Hầm B1 · Cổng Vào', 'B1 · Entry Ramp'),
      titleVi: 'Lối Xuống & Cổng Kiểm Soát Hầm B1',
      titleEn: 'Basement B1 Entry Ramp & Barrier',
      image: '/parking/cam-b1-entry.jpg',
      spec: '1080P · 30FPS',
      metric: t('Hoạt động bình thường', 'Normal flow'),
    },
    {
      id: 'cam-02',
      code: 'CAM-02',
      zone: t('Hầm B1 · Khu Xe Máy', 'B1 · Motorbike Zone'),
      titleVi: 'Bãi Đỗ Xe Máy Hầm B1 (Dãy M01–M32)',
      titleEn: 'B1 Motorbike Zone (Bays M01–M32)',
      image: '/parking/cam-b1-moto.jpg',
      spec: '1080P · 30FPS',
      metric: `${registeredMotos}/${MAX_MOTO_SLOTS} ${t('xe đã gửi', 'parked')}`,
    },
    {
      id: 'cam-03',
      code: 'CAM-03',
      zone: t('Hầm B2 · Khu Ô Tô', 'B2 · Car Garage'),
      titleVi: 'Khu Đỗ Ô Tô Hầm B2 (Zone A & Zone B)',
      titleEn: 'B2 Car Garage (Zone A & Zone B)',
      image: '/parking/cam-b2-car-a.jpg',
      spec: '2K · 30FPS',
      metric: `${registeredCars}/${TOTAL_B2_CAR_SLOTS} ${t('ô đã gán', 'bays occupied')}`,
    },
    {
      id: 'cam-04',
      code: 'CAM-04',
      zone: t('Hầm B2 · Sảnh Thang Máy', 'B2 · Lift Lobby'),
      titleVi: 'Sảnh Thang Máy & Lối Ra Hầm B2',
      titleEn: 'B2 Elevator Lobby & Exit Lane',
      image: '/parking/cam-b2-exit.jpg',
      spec: '1080P · 30FPS',
      metric: t('Quan sát 24/7', '24/7 Active'),
    },
  ];

  const focusedCam = cameras.find((c) => c.id === focusedCamId) || null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#121820] border border-[#222B35] px-4 py-3 rounded-none">
        <div className="flex items-center gap-2.5 text-xs">
          <Video className="w-4 h-4 text-[#C5A880]" />
          <span className="font-bold text-white uppercase tracking-wider">
            {t('Hệ Thống Camera Giám Sát Hầm B1 & B2', 'B1 & B2 CCTV Monitoring')}
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase rounded-none">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            4/4 Online
          </span>
        </div>

        <div className="flex items-center gap-2">
          {focusedCam && (
            <button
              type="button"
              onClick={() => setFocusedCamId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#161E29] hover:bg-[#C5A880] text-[#E2C9A5] hover:text-[#0A0E14] border border-[#C5A880]/40 text-xs font-bold uppercase tracking-wider transition-colors rounded-none cursor-pointer"
            >
              <Grid2X2 className="w-3.5 h-3.5" />
              {t('Lưới 4 Camera', '4-Cam Grid')}
            </button>
          )}
        </div>
      </div>

      {/* Focused Single Camera View OR 2x2 Grid */}
      {focusedCam ? (
        <div className="space-y-3">
          <div className="relative aspect-video bg-[#0A0E14] border border-[#C5A880]/50 overflow-hidden rounded-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={focusedCam.image}
              alt={t(focusedCam.titleVi, focusedCam.titleEn)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A0E14]/90 via-transparent to-[#0A0E14]/45 pointer-events-none" />

            <div className="absolute top-3 left-3 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 bg-[#0A0E14]/85 backdrop-blur-md border border-emerald-500/40 text-[11px] font-mono text-emerald-300 rounded-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                LIVE · {focusedCam.code}
              </span>
              <span className="inline-flex items-center whitespace-nowrap px-2.5 py-1 bg-[#0A0E14]/85 backdrop-blur-md border border-[#232D3B] text-[11px] text-[#C5A880] font-semibold rounded-none">
                {focusedCam.zone}
              </span>
            </div>

            <div className="absolute top-3 right-3 flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center whitespace-nowrap px-2.5 py-1 bg-[#0A0E14]/85 backdrop-blur-md border border-[#232D3B] text-[11px] font-mono text-gray-300 rounded-none">
                {nowStr} · {focusedCam.spec}
              </span>
              <button
                type="button"
                onClick={() => setFocusedCamId(null)}
                className="p-1.5 bg-[#0A0E14]/85 hover:bg-[#C5A880] text-white hover:text-[#0A0E14] border border-[#232D3B] transition-colors rounded-none cursor-pointer"
                title={t('Thu nhỏ', 'Exit focus')}
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>

            <div className="absolute bottom-3 left-3 right-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {t(focusedCam.titleVi, focusedCam.titleEn)}
                </h3>
                <p className="text-xs font-mono text-[#C5A880] mt-0.5">{focusedCam.metric}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {cameras.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setFocusedCamId(cam.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono border transition-colors rounded-none cursor-pointer ${
                      cam.id === focusedCam.id
                        ? 'bg-[#C5A880] text-[#0A0E14] border-[#C5A880] font-bold'
                        : 'bg-[#0A0E14]/85 text-gray-300 border-[#232D3B] hover:border-[#C5A880]'
                    }`}
                  >
                    {cam.code}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cameras.map((cam) => (
            <div
              key={cam.id}
              onClick={() => setFocusedCamId(cam.id)}
              className="group bg-[#121820] border border-[#222B35] hover:border-[#C5A880]/70 transition-colors cursor-pointer rounded-none overflow-hidden"
            >
              <div className="relative aspect-video bg-[#0A0E14] overflow-hidden border-b border-[#222B35]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cam.image}
                  alt={t(cam.titleVi, cam.titleEn)}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0E14]/85 via-transparent to-[#0A0E14]/40 pointer-events-none" />

                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 bg-[#0A0E14]/85 backdrop-blur-md border border-emerald-500/40 text-[10px] font-mono text-emerald-300 rounded-none">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE · {cam.code}
                  </span>
                </div>

                <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                  <span className="hidden sm:inline-flex items-center whitespace-nowrap px-2 py-0.5 bg-[#0A0E14]/85 backdrop-blur-md border border-[#232D3B] text-[10px] font-mono text-gray-300 rounded-none">
                    {nowStr}
                  </span>
                  <span className="p-1 bg-[#0A0E14]/85 text-[#C5A880] border border-[#232D3B] group-hover:bg-[#C5A880] group-hover:text-[#0A0E14] transition-colors rounded-none">
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#C5A880]">
                      {cam.zone}
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white mt-0.5">
                      {t(cam.titleVi, cam.titleEn)}
                    </div>
                  </div>
                  <span className="inline-flex items-center whitespace-nowrap px-2 py-0.5 bg-[#0A0E14]/85 border border-[#232D3B] text-[10px] font-mono text-gray-300 rounded-none">
                    {cam.spec}
                  </span>
                </div>
              </div>

              <div className="px-3.5 py-2.5 flex items-center justify-between text-xs bg-[#0E131B]">
                <span className="text-gray-400">{cam.metric}</span>
                <span className="text-[#C5A880] font-semibold group-hover:underline">
                  {t('Phóng to góc nhìn', 'Expand view')} →
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
