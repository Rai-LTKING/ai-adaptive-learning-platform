'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth-context';
import { Clock, ArrowRight, X, Minimize2, Maximize2, AlertCircle } from 'lucide-react';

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
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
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

  // Minimized pill in the bottom corner
  if (isMinimized) {
    return (
      <div className="fixed bottom-6 right-6 z-50 animate-in fade-in zoom-in-90 duration-200">
        <button
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2.5 px-4 py-2.5 bg-slate-900/95 hover:bg-black text-white rounded-2xl shadow-xl border border-amber-500/50 backdrop-blur-md transition-all hover:scale-105 cursor-pointer group"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
          <Clock className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold tracking-tight">
            Quiz dở dang: <span className="font-mono text-amber-300 font-black">{formatTime(timeLeft)}</span>
          </span>
          <Maximize2 className="w-3.5 h-3.5 text-slate-400 group-hover:text-white transition-colors" />
        </button>
      </div>
    );
  }

  // Full floating resume card
  return (
    <div className="fixed top-20 right-4 sm:right-6 z-50 max-w-md w-[calc(100%-2rem)] bg-white/95 backdrop-blur-md rounded-3xl p-5 shadow-2xl border-2 border-amber-400/80 ring-4 ring-amber-400/20 animate-in slide-in-from-top-4 fade-in duration-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-amber-500/30">
            <Clock className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
              <h3 className="text-[11px] font-black uppercase tracking-wider text-amber-800">
                Bài kiểm tra đang làm dở dang
              </h3>
            </div>
            <h4 className="text-sm font-black text-slate-900 line-clamp-1 mt-0.5">
              {activeSession.quizTitle}
            </h4>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setIsMinimized(true)}
            title="Thu nhỏ"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsDismissed(true)}
            title="Đóng tạm thời"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500 font-semibold">Thời gian còn lại:</span>
          <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 font-mono font-black text-xs flex items-center gap-1 shadow-2xs">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            {formatTime(timeLeft)}
          </span>
        </div>

        <button
          onClick={handleResume}
          className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-black text-xs rounded-xl shadow-md shadow-amber-600/25 flex items-center gap-1.5 transition-all hover:scale-105 cursor-pointer"
        >
          <span>Tiếp tục làm bài</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
