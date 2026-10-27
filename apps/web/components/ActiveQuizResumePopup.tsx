'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth-context';
import { Clock, ArrowRight, X } from 'lucide-react';

interface ActiveQuizSession {
  quizId: string;
  courseId: string;
  quizTitle: string;
  startTime: number;
  durationSeconds: number;
  answers?: Record<string, string>;
  totalQuestions?: number;
}

export default function ActiveQuizResumePopup() {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const [activeSession, setActiveSession] = useState<ActiveQuizSession | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  // Check and sync active quiz session from localStorage
  const checkActiveSession = () => {
    if (!user || user.role === 'INSTRUCTOR' || user.role === 'ADMIN') {
      setActiveSession(null);
      return;
    }

    // Do not show popup if student is currently taking a quiz
    if (pathname && pathname.includes('/quiz/')) {
      setActiveSession(null);
      return;
    }

    try {
      const activeKey = `lms_active_quiz_${user.id}`;
      const raw = typeof window !== 'undefined' ? localStorage.getItem(activeKey) : null;
      if (!raw) {
        setActiveSession(null);
        return;
      }

      const session: ActiveQuizSession = JSON.parse(raw);
      if (!session.quizId || !session.courseId) {
        setActiveSession(null);
        return;
      }

      const now = Date.now();
      const elapsed = Math.floor((now - session.startTime) / 1000);
      const remaining = session.durationSeconds - elapsed;

      if (remaining <= 0) {
        // Session expired while away
        localStorage.removeItem(activeKey);
        setActiveSession(null);
      } else {
        setActiveSession(session);
        setTimeLeft(remaining);
      }
    } catch {
      setActiveSession(null);
    }
  };

  useEffect(() => {
    checkActiveSession();

    // Listen for custom event triggered from quiz page or other tabs
    const handleSync = () => checkActiveSession();
    window.addEventListener('activeQuizUpdated', handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      window.removeEventListener('activeQuizUpdated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [user, pathname]);

  // Real-time ticking interval
  useEffect(() => {
    if (!activeSession) return;

    const timer = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.floor((now - activeSession.startTime) / 1000);
      const remaining = activeSession.durationSeconds - elapsed;

      if (remaining <= 0) {
        clearInterval(timer);
        if (user && typeof window !== 'undefined') {
          localStorage.removeItem(`lms_active_quiz_${user.id}`);
        }
        setActiveSession(null);
      } else {
        setTimeLeft(remaining);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [activeSession, user]);

  if (!activeSession || timeLeft <= 0 || isDismissed) {
    return null;
  }

  // Format time MM:SS
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleResume = () => {
    router.push(`/courses/${activeSession.courseId}/quiz/${activeSession.quizId}`);
  };

  const urgent = timeLeft < 5 * 60;

  // Thanh mảnh dính dưới thanh điều hướng: không che nội dung, không đè các nút nổi ở góc phải dưới.
  return (
    <div role="status" className="sticky top-16 z-30 border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-sm font-bold ${urgent ? 'bg-rose-100 text-rose-700' : 'bg-white text-amber-800'}`}>
          <Clock className="h-4 w-4" aria-hidden />
          {formatTime(timeLeft)}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm text-amber-900">
          <span className="font-semibold">Đang làm dở:</span> {activeSession.quizTitle}
        </p>
        <button type="button" onClick={handleResume} className="inline-flex shrink-0 items-center gap-1.5 rounded-control bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-700">
          Tiếp tục
          <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
        <button type="button" onClick={() => setIsDismissed(true)} aria-label="Ẩn thanh nhắc" className="grid h-8 w-8 shrink-0 place-items-center rounded-control text-amber-700 hover:bg-amber-100">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
