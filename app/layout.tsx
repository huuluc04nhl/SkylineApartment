import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { AuthProvider } from '@/lib/authContext';
import { ThemeProvider } from '@/lib/themeContext';
import { LanguageProvider, type Language } from '@/lib/languageContext';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { ToastProvider } from '@/components/ui/Toast';
import { getAuthenticatedUser } from '@/lib/server/auth';
import { formatSessionUser } from '@/lib/server/formatSessionUser';
import type { User } from '@/lib/dataStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#0A0E17',
};

export const metadata: Metadata = {
  title: 'SKYLINE Smart Residence | Luxury AI-Powered Living',
  description: 'Website Quản lý Chung cư Cao cấp Tích hợp AI Tự động hóa Vận hành & Trải nghiệm Cư dân Thượng lưu',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = cookies();
  const langCookie = cookieStore.get('skyline_language')?.value;
  const initialLanguage: Language = langCookie === 'en' ? 'en' : 'vi';
  const themeCookie = cookieStore.get('skyline_theme')?.value;
  const initialTheme = themeCookie === 'light' ? 'light' : 'dark';

  let initialUser: User | null = null;
  try {
    const sessionUser = await getAuthenticatedUser();
    if (sessionUser) {
      initialUser = formatSessionUser(sessionUser);
    }
  } catch {
    initialUser = null;
  }

  return (
    <html lang={initialLanguage} className={`scroll-smooth ${initialTheme}`} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Load via stylesheet instead of next/font/google to avoid next@14 loader regex crash on extensionless Google Fonts URLs */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..700;1,400..700&family=Plus+Jakarta+Sans:wght@300..700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#F6F4EF] dark:bg-[#0A0E17] text-[#1A202C] dark:text-[#FAFAFA] antialiased transition-colors duration-300" suppressHydrationWarning>
        <LanguageProvider initialLanguage={initialLanguage}>
          <ThemeProvider>
            <AuthProvider initialUser={initialUser}>
              <ToastProvider>
                {children}
                <LanguageSwitcher variant="floating" />
              </ToastProvider>
            </AuthProvider>
          </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
