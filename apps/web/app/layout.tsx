import './globals.css';
import Navbar from '../components/Navbar';
import { AuthProvider } from '../lib/auth-context';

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
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
            <div className="max-w-7xl mx-auto px-4">
              <p className="font-semibold text-slate-700">Đề tài Khóa luận Tốt nghiệp - AI-Driven Adaptive Learning Platform</p>
              <p className="mt-1">Sinh viên thực hiện: Lê Minh Tuấn & Lê Huỳnh Công Tiếp • Kiến trúc Microservices</p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
