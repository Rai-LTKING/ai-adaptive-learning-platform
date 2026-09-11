import './globals.css';
import Navbar from '../components/Navbar';
import ActiveQuizResumePopup from '../components/ActiveQuizResumePopup';
import FloatingChatBubble from '../components/FloatingChatBubble';
import { AuthProvider } from '../lib/auth-context';
import { ModalProvider } from '../lib/modal-context';
import { SocketProvider } from '../lib/socket-context';

import Footer from '../components/Footer';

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
              <main className="flex-1 flex flex-col">{children}</main>
              <FloatingChatBubble />
              <Footer />
            </ModalProvider>
          </SocketProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
