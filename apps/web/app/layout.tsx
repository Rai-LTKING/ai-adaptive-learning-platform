import './globals.css';
import Navbar from '../components/Navbar';
import ActiveQuizResumePopup from '../components/ActiveQuizResumePopup';
import FloatingChatBubble from '../components/FloatingChatBubble';
import { AuthProvider } from '../lib/auth-context';
import { ModalProvider } from '../lib/modal-context';
import { SocketProvider } from '../lib/socket-context';

export const metadata = {
  title: 'Smart LMS - AI-Driven Adaptive Learning Platform',
  description: 'Nền tảng học tập thông minh Microservices với Learning Analytics và AI Tutor',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <AuthProvider>
          <SocketProvider>
            <ModalProvider>
              <Navbar />
              <ActiveQuizResumePopup />
              <main className="flex-1">{children}</main>
              <FloatingChatBubble />
              <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
                <div className="max-w-7xl mx-auto px-4">
                  <p className="font-semibold text-slate-700">Smart LMS • AI-Driven Adaptive Learning Platform</p>
                  <p className="mt-1">Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ Nhân tạo & Learning Analytics. Bản quyền © 2026.</p>
                </div>
              </footer>
            </ModalProvider>
          </SocketProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
