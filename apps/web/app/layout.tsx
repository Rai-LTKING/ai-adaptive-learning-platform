import './globals.css';
import { Be_Vietnam_Pro } from 'next/font/google';
import Navbar from '../components/Navbar';
import ActiveQuizResumePopup from '../components/ActiveQuizResumePopup';
import FloatingChatBubble from '../components/FloatingChatBubble';
import { AuthProvider } from '../lib/auth-context';
import { ModalProvider } from '../lib/modal-context';
import { SocketProvider } from '../lib/socket-context';
import { QueryProvider } from '../lib/query-client';
import { ToastProvider } from '../components/ui/Toast';

import Footer from '../components/Footer';
import RouteProgress from '../components/RouteProgress';
import { Suspense } from 'react';

// Cùng font với app mobile; 4 độ đậm (500 cho `font-medium` đang dùng ở nhiều nhãn phụ).
const sans = Be_Vietnam_Pro({ subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], display: 'swap', variable: '--font-sans' });

export const metadata = {
  applicationName: 'Smart LMS',
  title: 'Smart LMS - AI-Driven Adaptive Learning Platform',
  description: 'Nền tảng học tập thông minh Microservices với Learning Analytics và AI Tutor',
  keywords: ['Smart LMS', 'Adaptive Learning', 'Learning Analytics', 'AI Tutor'],
  creator: 'Smart LMS',
  publisher: 'Smart LMS',
  openGraph: {
    title: 'Smart LMS - AI-Driven Adaptive Learning Platform',
    description: 'Nền tảng học tập thông minh Microservices với Learning Analytics và AI Tutor',
    type: 'website',
    locale: 'vi_VN',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4f46e5',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi" className={sans.variable}>
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <AuthProvider>
          <QueryProvider>
          <SocketProvider>
            <ToastProvider>
              <ModalProvider>
                <Suspense fallback={null}>
                  <RouteProgress />
                </Suspense>
                <Navbar />
                <ActiveQuizResumePopup />
                {/* Khung trang dạng `mx-auto max-w-*` nằm trong flex-col sẽ co theo nội dung thay vì giãn theo màn hình;
                    ép mọi con trực tiếp rộng 100% để bảng/lưới rộng không đẩy cả trang tràn ngang trên điện thoại. */}
                <main className="flex-1 flex flex-col [&>*]:w-full">{children}</main>
                <FloatingChatBubble />
                <Footer />
              </ModalProvider>
            </ToastProvider>
          </SocketProvider>
          </QueryProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
