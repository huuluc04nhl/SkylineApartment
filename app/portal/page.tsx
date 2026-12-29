'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  ShieldAlert, 
  Sparkles, 
  ArrowLeft, 
  Lock, 
  RefreshCw,
  SlidersHorizontal,
  Home,
  KeyRound,
  QrCode,
  CreditCard,
  Wrench,
  Building,
  LayoutDashboard,
  KanbanSquare
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { useLanguage } from '@/lib/languageContext';
import { UserRole } from '@/lib/dataStore';

// Shell & Nav
import Topbar from '@/components/portal/Topbar';
import Sidebar from '@/components/portal/Sidebar';
import dynamic from 'next/dynamic';

// Tách mỗi module thành chunk riêng: chỉ tải tab đang mở thay vì toàn bộ portal (~460 kB)
const TabLoading = () => (
  <div className="p-8 text-xs font-mono text-[#C5A880] animate-pulse" role="status">Loading...</div>
);
const lazy = <P,>(load: () => Promise<{ default: React.ComponentType<P> }>) =>
  dynamic(load, { ssr: false, loading: TabLoading });
const lazyQuiet = <P,>(load: () => Promise<{ default: React.ComponentType<P> }>) =>
  dynamic(load, { ssr: false });

const LoginModal = lazyQuiet(() => import('@/components/landing/LoginModal'));

// Admin Core Modules (Includes Tech Desk)
const AdminDashboard = lazy(() => import('@/components/portal/admin/AdminDashboard'));
const AdminBuildingApartmentManager = lazy(() => import('@/components/portal/admin/AdminBuildingApartmentManager'));
const EkycApproval = lazy(() => import('@/components/portal/admin/EkycApproval'));
const KanbanBoard = lazy(() => import('@/components/portal/admin/KanbanBoard'));
const BillingStudio = lazy(() => import('@/components/portal/admin/BillingStudio'));
const DeviceHealth = lazy(() => import('@/components/portal/admin/DeviceHealth'));
const SmartParking = lazy(() => import('@/components/portal/admin/SmartParking'));
const SurveysVoting = lazy(() => import('@/components/portal/resident/SurveysVoting'));
const AdminVisitorControl = lazy(() => import('@/components/portal/admin/AdminVisitorControl'));
const AdminAiAnalytics = lazy(() => import('@/components/portal/admin/AdminAiAnalytics'));

// Resident Core Modules
const ResidentHome = lazy(() => import('@/components/portal/resident/ResidentHome'));
const ProfileEkyc = lazy(() => import('@/components/portal/resident/ProfileEkyc'));
const SmartHomeHub = lazy(() => import('@/components/portal/resident/SmartHomeHub'));
const SmartFacilityPass = lazy(() => import('@/components/portal/resident/SmartFacilityPass'));
const TicketService = lazy(() => import('@/components/portal/resident/TicketService'));
const FinanceBilling = lazy(() => import('@/components/portal/resident/FinanceBilling'));
const FamilyMembers = lazy(() => import('@/components/portal/resident/FamilyMembers'));
const VisitorQrModal = lazyQuiet(() => import('@/components/portal/resident/VisitorQrModal'));
const AiConciergePage = lazy(() => import('@/components/portal/resident/AiConciergePage'));
const ResidentServices = lazy(() => import('@/components/portal/resident/ResidentServices'));
const ResidentHandbook = lazy(() => import('@/components/portal/resident/ResidentHandbook'));
const ResidentAllServicesModal = lazyQuiet(() => import('@/components/portal/resident/ResidentAllServicesModal'));

// Floating Luxury AI Concierge Widget
const AiConciergeFloating = lazyQuiet(() => import('@/components/portal/shared/AiConciergeFloating'));

function PortalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser, isLoading, login, logout } = useAuth();
  const { language, t } = useLanguage();

  const [activeModule, setActiveModuleState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab');
      if (tabParam) return tabParam;
    }
    return 'resident-home';
  });

  const setActiveModule = (modId: string) => {
    setActiveModuleState(modId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== modId) {
        url.searchParams.set('tab', modId);
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    }
  };

  const [isVisitorModalOpen, setIsVisitorModalOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [isAllServicesOpen, setIsAllServicesOpen] = useState(false);

  // Auto-route to the appropriate screen according to role, preserving active screen across refreshes
  useEffect(() => {
    if (currentUser) {
      const userKey = currentUser.id || currentUser.username || 'user';
      let tabParam = searchParams.get('tab');
      const actionParam = searchParams.get('action');

      // Check if visitor pass action is requested
      if (actionParam === 'visitor' || tabParam === 'resident-visitor') {
        setIsVisitorModalOpen(true);
        setActiveModule('resident-home');
        return;
      }

      // If no tab in URL query, default will be selected based on role

      // Aliases for seamless linking
      if (tabParam === 'finance' || tabParam === 'billing' || tabParam === 'resident-billing') {
        tabParam = 'resident-finance';
      }
      if (tabParam === 'resident-request' || tabParam === 'tickets') tabParam = 'resident-tickets';
      if (tabParam === 'resident-community') tabParam = 'resident-surveys';
      if (tabParam === 'tech-kanban') tabParam = 'admin-kanban';
      if (tabParam === 'admin-building') tabParam = 'admin-apartments';
      if (tabParam === 'admin-visitor') tabParam = 'admin-visitors';

      let resolvedModule = 'resident-home';

      if (currentUser.role === 'ADMIN') {
        if (tabParam && tabParam.startsWith('admin-')) {
          resolvedModule = tabParam;
        } else {
          resolvedModule = 'admin-dashboard';
        }
      } else if (currentUser.role === 'TECHNICIAN') {
        if (tabParam === 'admin-kanban' || tabParam === 'admin-devices') {
          resolvedModule = tabParam;
        } else {
          resolvedModule = 'admin-kanban';
        }
      } else if (currentUser.role === 'RECEPTIONIST') {
        resolvedModule = 'admin-visitors';
      } else {
        // OWNER or TENANT (Family)
        if (tabParam && tabParam.startsWith('resident-')) {
          resolvedModule = tabParam;
        } else {
          resolvedModule = 'resident-home';
        }
      }

      setActiveModule(resolvedModule);
    }
  }, [currentUser, searchParams]);

  // 1. Loading State
  if (isLoading) {
    return (
      <div className="portal-shell min-h-screen bg-[#0A0E14] flex items-center justify-center text-white">
        <div className="text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#C5A880] animate-spin mx-auto" />
          <div className="font-serif text-lg tracking-wider text-[#C5A880]">
            {t('Đang Đồng Bộ Dữ Liệu Căn Hộ...')}
          </div>
        </div>
      </div>
    );
  }

  // 2. Unauthenticated State
  if (!currentUser) {
    return (
      <div className="portal-shell min-h-screen bg-[#0A0E14] flex items-center justify-center p-4 text-white">
        <div className="max-w-md w-full p-8 bg-[#121820] border border-[#C5A880] shadow-2xl text-center space-y-6">
          <div className="w-14 h-14 bg-[#161B22] border border-[#C5A880] flex items-center justify-center mx-auto text-[#C5A880]">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="font-serif text-2xl font-bold">{t('Yêu Cầu Đăng Nhập')}</h2>
            <p className="text-xs text-gray-400">
              {t('Vui lòng đăng nhập tài khoản Cư Dân hoặc Ban Quản Lý để truy cập hệ thống SKYLINE.')}
            </p>
          </div>
          <div className="space-y-3 pt-2">
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="w-full py-3 bg-[#C5A880] hover:bg-white text-[#0D1117] font-bold text-xs uppercase tracking-wider transition-colors shadow-lg"
            >
              {t('Đăng Nhập Tài Khoản (Email / SĐT)')}
            </button>
            <button
              onClick={() => router.push('/')}
              className="w-full py-2 text-gray-400 hover:text-white text-xs flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {t('Quay Lại Trang Chủ')}
            </button>
          </div>
        </div>

        <LoginModal
          isOpen={isLoginModalOpen}
          onClose={() => setIsLoginModalOpen(false)}
        />
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  const handleSelectModule = (modId: string) => {
    setActiveModule(modId);
  };

  const handleSemanticSearchSelect = (targetModuleId: string) => {
    const role = currentUser.role;
    if (role === 'ADMIN') {
      if (targetModuleId.startsWith('admin-')) setActiveModule(targetModuleId);
      return;
    }
    if (role === 'TECHNICIAN') {
      if (targetModuleId === 'admin-kanban' || targetModuleId === 'admin-devices') {
        setActiveModule(targetModuleId);
      }
      return;
    }
    if (role === 'RECEPTIONIST') {
      if (targetModuleId === 'admin-visitors') setActiveModule(targetModuleId);
      return;
    }
    if (targetModuleId.startsWith('resident-')) {
      setActiveModule(targetModuleId);
    }
  };

  return (
    <div key={language} className="portal-shell min-h-screen w-full bg-[#0A0E14] flex flex-col select-none overflow-x-hidden">
      {/* Topbar Header (Fixed Top) */}
      <Topbar
        currentUser={currentUser}
        onSemanticSearchSelect={handleSemanticSearchSelect}
        onToggleMobileSidebar={
          (currentUser.role === 'ADMIN' || currentUser.role === 'TECHNICIAN' || currentUser.role === 'RECEPTIONIST')
            ? () => setIsMobileSidebarOpen(!isMobileSidebarOpen)
            : undefined
        }
      />

      {/* Main Container: Fixed Left Sidebar + Responsive Margin Content */}
      <div className="flex-1 flex min-w-0 pt-16">
        {/* Left Sidebar (Fixed on Desktop) */}
        <Sidebar
          currentUser={currentUser}
          activeModule={activeModule}
          onSelectModule={handleSelectModule}
          onLogout={handleLogout}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        {/* Right Main Content Viewport with Dynamic Margin for Fixed Sidebar */}
        <main
          key={`${language}-${activeModule}`}
          className={`flex-1 min-w-0 px-3 sm:px-5 lg:px-6 pt-3 sm:pt-5 lg:pt-6 pb-20 md:pb-10 overflow-y-auto overflow-x-hidden bg-[#0A0E14] text-white transition-all duration-300 ease-in-out ${
            isSidebarCollapsed ? 'md:ml-20' : 'md:ml-64'
          }`}
        >
          <div className="w-full space-y-4 sm:space-y-6">
            {/* 1. ADMIN, TECHNICIAN & RECEPTIONIST ROLE MODULES */}
            {currentUser.role === 'ADMIN' && (
              <>
                {activeModule === 'admin-dashboard' && <AdminDashboard onNavigate={handleSelectModule} />}
                {activeModule === 'admin-apartments' && <AdminBuildingApartmentManager />}
                {activeModule === 'admin-ekyc' && <EkycApproval />}
                {activeModule === 'admin-visitors' && <AdminVisitorControl />}
                {activeModule === 'admin-kanban' && <KanbanBoard userRole={currentUser.role} />}
                {activeModule === 'admin-billing' && <BillingStudio />}
                {activeModule === 'admin-devices' && <DeviceHealth />}
                {activeModule === 'admin-parking' && <SmartParking />}
                {activeModule === 'admin-community' && <SurveysVoting currentUser={currentUser} />}
                {activeModule === 'admin-ai-analytics' && <AdminAiAnalytics onNavigate={handleSelectModule} />}
              </>
            )}

            {currentUser.role === 'TECHNICIAN' && (
              <>
                {activeModule === 'admin-kanban' && <KanbanBoard userRole={currentUser.role} />}
                {activeModule === 'admin-devices' && <DeviceHealth />}
              </>
            )}

            {currentUser.role === 'RECEPTIONIST' && (
              <>
                {activeModule === 'admin-visitors' && <AdminVisitorControl />}
              </>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 2. RESIDENT MODULES (OWNER & CƯ DÂN GIA ĐÌNH)                 */}
            {/* ------------------------------------------------------------- */}
            {(currentUser.role === 'OWNER' || currentUser.role === 'TENANT') && (
              <>
                {/* Shared Resident Features */}
                {activeModule === 'resident-home' && (
                  <ResidentHome
                    currentUser={currentUser}
                    onNavigate={(modId) => handleSelectModule(modId)}
                    onOpenVisitorModal={() => setIsVisitorModalOpen(true)}
                    onOpenAllServices={() => setIsAllServicesOpen(true)}
                  />
                )}
                {activeModule === 'resident-profile' && <ProfileEkyc currentUser={currentUser} />}
                {activeModule === 'resident-smarthome' && <SmartHomeHub currentUser={currentUser} />}
                {activeModule === 'resident-handbook' && (
                  <ResidentHandbook 
                    currentUser={currentUser} 
                    onNavigate={(modId) => handleSelectModule(modId)} 
                  />
                )}
                {activeModule === 'resident-facilities' && (
                  <SmartFacilityPass 
                    currentUser={currentUser} 
                    onNavigateModule={(modId) => handleSelectModule(modId)} 
                  />
                )}
                {activeModule === 'resident-services' && (
                  <ResidentServices
                    currentUser={currentUser}
                    onNavigateModule={(modId) => handleSelectModule(modId)}
                  />
                )}
                {activeModule === 'resident-tickets' && <TicketService currentUser={currentUser} />}
                {activeModule === 'resident-finance' && <FinanceBilling currentUser={currentUser} />}
                {activeModule === 'resident-ai-assistant' && (
                  <AiConciergePage
                    currentUser={currentUser}
                    onNavigateModule={(modId) => handleSelectModule(modId)}
                  />
                )}

                {/* Strictly Owner Only Features */}
                {currentUser.role === 'OWNER' && (
                  <>
                    {activeModule === 'resident-family' && <FamilyMembers currentUser={currentUser} />}
                  </>
                )}

                {/* Community Forum & Voting: Accessible by both Owner and Family Members (Tenant) */}
                {activeModule === 'resident-surveys' && (
                  <SurveysVoting currentUser={currentUser} />
                )}

                {/* Resident Member Limited Warning if attempting to access Owner-only features */}
                {currentUser.role === 'TENANT' && activeModule === 'resident-family' && (
                  <div className="p-10 rounded-none bg-[#121820] border border-[#C5A880]/80 text-center space-y-4 max-w-2xl mx-auto my-12 shadow-2xl animate-fadeIn">
                    <ShieldAlert className="w-12 h-12 text-[#C5A880] mx-auto" />
                    <h3 className="font-serif text-xl font-bold text-white">
                      {t('Tính Năng Dành Riêng Cho Chủ Hộ Đứng Tên')}
                    </h3>
                    <div className="p-4 rounded-none bg-[#161B22] border border-[#222B35] text-xs text-gray-300 space-y-2 text-left">
                      <p>
                        <strong>{t('Quy định Phân quyền Cư dân Tòa nhà:')}</strong>
                      </p>
                      <p className="text-gray-400">
                        • {t('Quyền Quản lý Nhân khẩu (Thêm/xóa thành viên, xác nhận FaceID người nhà) và các cuộc Biểu quyết dành riêng cho Chủ hộ thuộc độc quyền của Chủ hộ (Owner).', 'Household Member Management (Add/Remove members, Family FaceID sponsorship) and Owner-only Legal Polls belong exclusively to the Apartment Owner.')}
                      </p>
                      <p className="text-gray-400">
                        • {t('Tài khoản Người nhà / Khách thuê được cấp đầy đủ quyền tra cứu & thanh toán Hóa đơn, Mã QR đón khách, FaceID, Smart Home, Đặt tiện ích & dịch vụ, Báo hỏng, Diễn đàn và AI Concierge.', 'Family/Tenant accounts have full access to Billing & Payments, Visitor QR passes, FaceID, Smart Home, Amenities & Services, Maintenance tickets, Community Forum, and AI Concierge.')}
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveModule('resident-home')}
                      className="px-6 py-2.5 rounded-none bg-[#C5A880] text-[#0D1117] text-xs font-bold uppercase tracking-wider hover:bg-white transition-colors shadow-lg"
                    >
                      {t('Quay Lại Trang Chủ Cư Dân')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* ------------------------------------------------------------- */}
      {/* NATIVE MOBILE BOTTOM APP BAR (DÀNH CHO ĐIỆN THOẠI & TABLET)  */}
      {/* ------------------------------------------------------------- */}
      {(currentUser.role === 'OWNER' || currentUser.role === 'TENANT') && (
        <nav 
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0E131B]/95 border-t border-[#C5A880]/30 backdrop-blur-xl px-2 py-1 flex items-center justify-around shadow-[0_-8px_25px_rgba(0,0,0,0.85)] select-none"
        >
          {/* Tab 1: Trang chủ */}
          <button
            type="button"
            onClick={() => handleSelectModule('resident-home')}
            className={`flex flex-col items-center justify-center py-1 px-2 transition-all active:scale-95 ${
              activeModule === 'resident-home' ? 'text-[#C5A880]' : 'text-gray-400 hover:text-white'
            }`}
          >
            <Home className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] font-medium leading-tight">{t('Trang Chủ')}</span>
          </button>

          {/* Tab 2: Tiện ích / Thẻ */}
          <button
            type="button"
            onClick={() => handleSelectModule('resident-facilities')}
            className={`flex flex-col items-center justify-center py-1 px-2 transition-all active:scale-95 ${
              activeModule === 'resident-facilities' ? 'text-[#C5A880]' : 'text-gray-400 hover:text-white'
            }`}
          >
            <KeyRound className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] font-medium leading-tight">{t('Tiện Ích')}</span>
          </button>

          {/* Tab 3: CENTER GOLD ACTION - MÃ QR KHÁCH (RA VÀO SẢNH & THANG MÁY) */}
          <button
            type="button"
            onClick={() => setIsVisitorModalOpen(true)}
            className="flex flex-col items-center justify-center -mt-5 group active:scale-90 transition-transform"
          >
            <div className="w-12 h-12 bg-[#C5A880] group-hover:bg-white text-[#0D1117] flex items-center justify-center shadow-xl shadow-[#C5A880]/30 border-2 border-[#0A0E14] transition-all">
              <QrCode className="w-6 h-6 text-[#0D1117]" />
            </div>
            <span className="text-[9.5px] font-bold text-[#C5A880] mt-0.5 leading-tight">{t('Mã QR')}</span>
          </button>

          {/* Tab 4: Hóa Đơn (Chủ Hộ) hoặc Báo Hỏng (Người Nhà) */}
          <button
            type="button"
            onClick={() => handleSelectModule(currentUser.role === 'OWNER' ? 'resident-finance' : 'resident-tickets')}
            className={`flex flex-col items-center justify-center py-1 px-2 transition-all active:scale-95 ${
              (activeModule === 'resident-finance' || activeModule === 'resident-tickets') ? 'text-[#C5A880]' : 'text-gray-400 hover:text-white'
            }`}
          >
            {currentUser.role === 'OWNER' ? (
              <>
                <CreditCard className="w-5 h-5 mb-0.5" />
                <span className="text-[10px] font-medium leading-tight">{t('Hóa Đơn')}</span>
              </>
            ) : (
              <>
                <Wrench className="w-5 h-5 mb-0.5" />
                <span className="text-[10px] font-medium leading-tight">{t('Báo Hỏng')}</span>
              </>
            )}
          </button>

          {/* Tab 5: Menu Mở Rộng Tất Cả Tính Năng (Mobile App Bottom Sheet) */}
          <button
            type="button"
            onClick={() => setIsAllServicesOpen(true)}
            className={`flex flex-col items-center justify-center py-1 px-2 transition-all active:scale-95 ${
              isAllServicesOpen ? 'text-[#C5A880]' : 'text-gray-400 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] font-medium leading-tight">{t('Tất Cả')}</span>
          </button>
        </nav>
      )}

      {/* Floating AI Concierge Chatbot Widget — CHỈ hiển thị cho Cư Dân (OWNER / TENANT), không hiển thị bên BQL/Nhân sự */}
      {(currentUser.role === 'OWNER' || currentUser.role === 'TENANT') && activeModule !== 'resident-ai-assistant' && (
        <AiConciergeFloating
          currentUser={currentUser}
          isOpen={isAiChatOpen}
          onToggle={() => setIsAiChatOpen(!isAiChatOpen)}
          onNavigateModule={(modId) => handleSelectModule(modId)}
        />
      )}

      {/* Shared Visitor QR Generation Modal */}
      <VisitorQrModal
        isOpen={isVisitorModalOpen}
        onClose={() => setIsVisitorModalOpen(false)}
        apartmentCode={currentUser.apartment_code || ''}
        currentUser={currentUser}
      />

      {/* Native Mobile App "Tất Cả Dịch Vụ" Bottom Sheet */}
      {(currentUser.role === 'OWNER' || currentUser.role === 'TENANT') && (
        <ResidentAllServicesModal
          isOpen={isAllServicesOpen}
          onClose={() => setIsAllServicesOpen(false)}
          currentUser={currentUser}
          onNavigate={(modId) => handleSelectModule(modId)}
          onOpenVisitorModal={() => setIsVisitorModalOpen(true)}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}

export default function PortalPage() {
  const { t } = useLanguage();
  return (
    <Suspense fallback={
      <div className="portal-shell min-h-screen bg-[#0A0E14] flex items-center justify-center text-white">
        <div className="text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#C5A880] animate-spin mx-auto" />
          <div className="font-serif text-lg tracking-wider text-[#C5A880]">
            {t('Đang Đồng Bộ Dữ Liệu...')}
          </div>
        </div>
      </div>
    }>
      <PortalContent />
    </Suspense>
  );
}
