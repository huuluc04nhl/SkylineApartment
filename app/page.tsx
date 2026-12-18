'use client';

import React, { useState } from 'react';
import HeaderNav from '@/components/landing/HeaderNav';
import HeroSection from '@/components/landing/HeroSection';
import AboutConcept from '@/components/landing/AboutConcept';
import dynamic from 'next/dynamic';
import Footer from '@/components/landing/Footer';

// Các section dưới màn hình đầu và modal đăng nhập (face-api) tải sau
const FloorPlanExplorer = dynamic(() => import('@/components/landing/FloorPlanExplorer'));
const AmenitiesSection = dynamic(() => import('@/components/landing/AmenitiesSection'));
const SmartTechSection = dynamic(() => import('@/components/landing/SmartTechSection'));
const LoginModal = dynamic(() => import('@/components/landing/LoginModal'), { ssr: false });
import { UserRole } from '@/lib/dataStore';
import { useLanguage } from '@/lib/languageContext';

export default function HomePage() {
  const { language } = useLanguage();
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [defaultAccount, setDefaultAccount] = useState('');

  const handleOpenLogin = (role?: UserRole | string) => {
    const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
    if (isDemo && role === 'OWNER') {
      setDefaultAccount('owner.ch06@skyline.example.com');
    } else if (isDemo && role === 'ADMIN') {
      setDefaultAccount('admin.demo@skyline.example.com');
    } else if (isDemo && role === 'TECHNICIAN') {
      setDefaultAccount('tech01.demo@skyline.example.com');
    } else if (typeof role === 'string' && role.includes('@')) {
      setDefaultAccount(role);
    } else {
      setDefaultAccount('');
    }
    setIsLoginOpen(true);
  };

  return (
    <div key={language} className="landing-shell min-h-screen bg-[#F4F1EA] dark:bg-[#0A0E17] flex flex-col justify-between transition-colors duration-300">
      {/* Navigation */}
      <HeaderNav onOpenLogin={handleOpenLogin} />

      {/* Main Content */}
      <main>
        {/* 1. Hero Showcase */}
        <HeroSection onOpenLogin={handleOpenLogin} />

        {/* 2. Architecture & Concept */}
        <AboutConcept />

        {/* 3. Interactive Floor Plan & Units */}
        <FloorPlanExplorer onOpenLogin={handleOpenLogin} />

        {/* 4. Luxury Amenities */}
        <AmenitiesSection />

        {/* 5. Smart AI Core & 24h Telemetry */}
        <SmartTechSection />
      </main>

      {/* Footer */}
      <Footer />

      {/* Login & Role Switcher Modal */}
      {isLoginOpen && (
        <LoginModal
          isOpen={isLoginOpen}
          defaultAccount={defaultAccount}
          onClose={() => setIsLoginOpen(false)}
        />
      )}
    </div>
  );
}
