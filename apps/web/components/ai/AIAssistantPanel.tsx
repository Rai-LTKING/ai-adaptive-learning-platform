'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bot, Compass, Dumbbell, Layers, Maximize2, MessageCircle, NotebookPen, Search, Sparkles, X } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { tutorApi, type TutorStatus } from '../../lib/ai-tutor';
import { useSocket } from '../../lib/socket-context';
import AiTutorPanel from './AiTutorPanel';
import CourseSearchBox from './CourseSearchBox';
import LearningPathWidget from './LearningPathWidget';
import LessonFlashcardsPanel from './LessonFlashcardsPanel';
import LessonNotesPanel from './LessonNotesPanel';
import type { FlashcardStats } from './FlashcardReviewDialog';
import { useEscapeClose } from '../ui/Overlay';

export type AssistantTab = 'chat' | 'search' | 'path' | 'review' | 'practice' | 'notes';

const TABS: Array<{ id: AssistantTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Hỏi đáp', icon: MessageCircle },
  { id: 'search', label: 'Tìm kiếm', icon: Search },
  { id: 'path', label: 'Lộ trình', icon: Compass },
  { id: 'review', label: 'Ôn tập', icon: Layers },
  { id: 'practice', label: 'Luyện tập', icon: Dumbbell },
  { id: 'notes', label: 'Ghi chú', icon: NotebookPen },
];

/** Mở Trợ lý AI ở một tab từ nơi khác trên trang (ví dụ nút "Ghi chú AI" dưới bài học). */
export function openAssistant(tab: AssistantTab) {
  window.dispatchEvent(new CustomEvent('lms:assistant', { detail: { tab } }));
}

interface MasteryUnit {
  unit_key: string;
  topic_id: string | null;
  lesson_id: string | null;
  name: string;
  mastery: number;
  evidence_count: number;
  weak: boolean;
}

interface PracticeHistory {
  id: string;
  topic_name: string | null;
  status: string;
  score: number | null;
  correct_count: number | null;
  total: number;
  created_at: string;
}

/**
 * Trợ lý học tập AI: drawer bên phải trang học bài với các tab Hỏi đáp | Tìm kiếm | Lộ trình | Ôn tập | Luyện tập | Ghi chú.
 * Tự lấy ngữ cảnh bài đang học; ẩn hoàn toàn khi giảng viên tắt AI của khóa; khi sinh viên đang làm quiz thì các
 * chức năng AI bị khóa ở server (AI Tutor hiển thị lý do).
 */
export default function AIAssistantPanel({ courseId, lessonId, lessonTitle, canManage = false, onOpenLesson, onOpenAssignment, onOpenPractice, onOpenFlashcards }: {
  courseId: string;
  lessonId?: string | null;
  lessonTitle?: string | null;
  canManage?: boolean;
  onOpenLesson?: (lessonId: string) => void;
  onOpenAssignment?: (assignmentId: string) => void;
  onOpenPractice?: (target: { topicId: string | null; lessonId: string | null; title: string }) => void;
  onOpenFlashcards?: () => void;
}) {
  const { socket } = useSocket();
  const [open, setOpen] = useState(false);
  useEscapeClose(open, () => setOpen(false));
  // Panel chiếm cạnh phải: báo để bong bóng chat dịch sang trái (FloatingChatBubble).
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('lms:ai-tutor-open', { detail: open }));
    return () => {
      window.dispatchEvent(new CustomEvent('lms:ai-tutor-open', { detail: false }));
    };
  }, [open]);
  const [tab, setTab] = useState<AssistantTab>('chat');
  const [status, setStatus] = useState<TutorStatus | null>(null);
  const [ask, setAsk] = useState<{ text: string; nonce: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mastery, setMastery] = useState<MasteryUnit[] | null>(null);
  const [history, setHistory] = useState<PracticeHistory[]>([]);
  const [cardStats, setCardStats] = useState<FlashcardStats | null>(null);
  const selection = useRef('');

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await tutorApi.status(courseId));
    } catch {
      setStatus(null);
    }
  }, [courseId]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!socket) return;
    const onToggle = (data: { course_id: string }) => {
      if (data?.course_id === courseId) void loadStatus();
    };
    socket.on('ai:tutor-status', onToggle);
    return () => {
      socket.off('ai:tutor-status', onToggle);
    };
  }, [socket, courseId, loadStatus]);

  // Nhớ đoạn văn sinh viên vừa bôi đen trong bài (bấm nút có thể làm mất vùng chọn).
  useEffect(() => {
    const onSelection = () => {
      const text = window.getSelection()?.toString().trim() ?? '';
      if (text.length >= 8) selection.current = text;
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const next = (event as CustomEvent<{ tab?: AssistantTab }>).detail?.tab;
      if (next) setTab(next);
      setOpen(true);
    };
    window.addEventListener('lms:assistant', onOpen);
    return () => window.removeEventListener('lms:assistant', onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (tab === 'path' || tab === 'practice') {
      fetchAi<{ units: MasteryUnit[] }>(`/mastery?course_id=${courseId}`).then((data) => setMastery(data.units)).catch(() => setMastery([]));
    }
    if (tab === 'practice') {
      fetchAi<{ items: PracticeHistory[] }>(`/practice?course_id=${courseId}`).then((data) => setHistory(data.items)).catch(() => setHistory([]));
    }
    if (tab === 'review') {
      fetchAi<{ stats: FlashcardStats }>(`/flashcards?course_id=${courseId}&limit=1`).then((data) => setCardStats(data.stats)).catch(() => setCardStats(null));
    }
  }, [open, tab, courseId]);

  if (!status || status.blocked?.reason === 'DISABLED') return null;

  const explainSelection = () => {
    const text = (window.getSelection()?.toString().trim() || selection.current).slice(0, 1200);
    if (text.length < 8) {
      setNotice('Hãy bôi đen một đoạn trong nội dung bài học trước, rồi bấm lại.');
      return;
    }
    setNotice(null);
    setTab('chat');
    setAsk({ text: `Giải thích giúp mình đoạn sau${lessonTitle ? ` trong bài “${lessonTitle}”` : ''}:\n«${text}»`, nonce: Date.now() });
  };

  const quickCheck = () => {
    if (!lessonId) return;
    onOpenPractice?.({ topicId: null, lessonId, title: lessonTitle || '' });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-24 right-6 z-30 inline-flex items-center gap-2 pl-3 pr-4 py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold shadow-xl shadow-violet-600/30"
      >
        <Bot className="w-5 h-5" /> Trợ lý AI
      </button>
    );
  }

  const weak = (mastery || []).filter((unit) => unit.weak);
  return (
    <aside className="fixed inset-0 z-50 flex flex-col bg-slate-50 lg:static lg:z-auto lg:w-[420px] lg:shrink-0 lg:border-l lg:border-slate-200 animate-slide-in-right-sm" aria-label="Trợ lý học tập AI">
      <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
        <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-violet-600 to-brand-600 text-white flex items-center justify-center shadow-md shadow-violet-600/25"><Sparkles className="w-4 h-4" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">Trợ lý học tập AI</p>
          <p className="text-xs text-slate-500 truncate">{lessonTitle ? `Đang học: ${lessonTitle}` : 'Ngữ cảnh: cả khóa học'}</p>
        </div>
        <Link href={`/assistant?course=${courseId}`} title="Mở trang Trợ lý đầy đủ" aria-label="Mở trang Trợ lý đầy đủ" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><Maximize2 className="w-4 h-4" /></Link>
        <button type="button" onClick={() => setOpen(false)} title="Đóng" aria-label="Đóng trợ lý" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><X className="w-4 h-4" /></button>
      </div>

      {/* 6 chức năng vừa khít một hàng (icon trên, nhãn dưới) — không cuộn ngang, không cắt chữ. */}
      <nav className="grid grid-cols-6 gap-1 px-2 py-2 bg-white border-b border-slate-200" aria-label="Chức năng trợ lý">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined} title={label}
            className={`min-w-0 flex flex-col items-center gap-0.5 rounded-xl px-0.5 py-1.5 text-[11px] tracking-tight font-bold leading-tight transition-ui ${tab === id ? 'bg-violet-600 text-white shadow-md shadow-violet-600/25' : 'text-slate-600 hover:bg-violet-50 hover:text-violet-700'}`}>
            <Icon className="w-4 h-4 shrink-0" />
            <span className="max-w-full whitespace-nowrap">{label}</span>
          </button>
        ))}
      </nav>

      {lessonId && (
        <div className="flex flex-wrap gap-1.5 px-3 py-2 bg-gradient-to-r from-violet-50 to-indigo-50 border-b border-violet-100">
          <button type="button" onClick={explainSelection} className="whitespace-nowrap px-2 py-1 rounded-lg bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100 transition-colors">Giải thích đoạn đang chọn</button>
          <button type="button" onClick={() => setTab('notes')} className="whitespace-nowrap px-2 py-1 rounded-lg bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100 transition-colors">Tóm tắt bài này</button>
          <button type="button" onClick={() => setTab('review')} className="whitespace-nowrap px-2 py-1 rounded-lg bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100 transition-colors">Tạo flashcard</button>
          <button type="button" onClick={quickCheck} className="whitespace-nowrap px-2 py-1 rounded-lg bg-white border border-violet-200 text-xs font-bold text-violet-800 hover:bg-violet-100 transition-colors">Kiểm tra nhanh 5 câu</button>
          {notice && <p className="w-full text-xs text-amber-700">{notice}</p>}
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col">
        {tab === 'chat' && <AiTutorPanel embedded courseId={courseId} lessonId={lessonId} lessonTitle={lessonTitle} onOpenLesson={onOpenLesson} ask={ask} />}

        {tab === 'search' && (
          <div className="p-4 space-y-2">
            <CourseSearchBox courseId={courseId} lessonId={lessonId || undefined} placeholder="Tìm trong tài liệu…" />
          </div>
        )}

        {tab === 'path' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <LearningPathWidget courseId={courseId} compact limit={8} onOpenLesson={onOpenLesson} onOpenAssignment={onOpenAssignment} onOpenPractice={onOpenPractice} onOpenFlashcards={onOpenFlashcards} />
            <MasteryList units={mastery} />
          </div>
        )}

        {tab === 'review' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">{cardStats ? `${cardStats.due} thẻ đến hạn` : 'Bộ ôn của bạn'}</p>
                <p className="text-xs text-slate-500">{cardStats ? `${cardStats.total} thẻ trong khóa · đã ôn hôm nay ${cardStats.reviewed_today}` : 'Đang tải...'}</p>
              </div>
              <button type="button" onClick={onOpenFlashcards} disabled={!cardStats?.due} className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40">Ôn ngay</button>
            </div>
            {lessonId ? <LessonFlashcardsPanel lessonId={lessonId} canManage={canManage} onAdded={setCardStats} /> : <p className="text-xs text-slate-500">Mở một bài học để tạo bộ thẻ cho bài đó.</p>}
          </div>
        )}

        {tab === 'practice' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {lessonId && (
              <button type="button" onClick={quickCheck} className="w-full rounded-2xl bg-violet-600 hover:bg-violet-700 text-white p-3 text-left">
                <span className="block text-sm font-bold">Kiểm tra nhanh 5 câu</span>
                <span className="block text-xs text-violet-100">Bài “{lessonTitle}” · không tính điểm</span>
              </button>
            )}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Chủ đề nên luyện thêm</p>
              {mastery === null ? <p className="text-xs text-slate-500">Đang tải...</p> : weak.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa có chủ đề yếu.</p>
              ) : weak.map((unit) => (
                <button key={unit.unit_key} type="button" onClick={() => onOpenPractice?.({ topicId: unit.topic_id, lessonId: unit.topic_id ? null : unit.lesson_id, title: unit.name })}
                  className="w-full rounded-2xl bg-white border border-slate-200 hover:border-violet-300 p-3 text-left">
                  <span className="block text-xs font-bold text-slate-900">{unit.name}</span>
                  <span className="block text-xs text-slate-500">Thành thạo {Math.round(unit.mastery * 100)}%</span>
                </button>
              ))}
            </div>
            {history.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-700">Lượt luyện tập gần đây</p>
                {history.slice(0, 5).map((item) => (
                  <p key={item.id} className="text-xs text-slate-600 flex justify-between gap-2">
                    <span className="truncate">{item.topic_name || 'Luyện tập'}</span>
                    <span className="shrink-0 font-bold">{item.status === 'COMPLETED' ? `${item.correct_count}/${item.total} · ${item.score}/10` : 'Đang làm'}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {lessonId ? <LessonNotesPanel lessonId={lessonId} canManage={canManage} /> : <p className="text-xs text-slate-500">Mở một bài học để xem ghi chú.</p>}
          </div>
        )}
      </div>
    </aside>
  );
}

function MasteryList({ units }: { units: MasteryUnit[] | null }) {
  if (!units) return null;
  if (!units.length) return <p className="text-xs text-slate-500">Làm quiz để xem mức thành thạo.</p>;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-500">Mức thành thạo theo chủ đề</p>
      {units.map((unit) => {
        const pct = Math.round(unit.mastery * 100);
        const tone = unit.mastery >= 0.75 ? 'bg-emerald-500' : unit.mastery >= 0.6 ? 'bg-sky-500' : unit.mastery >= 0.45 ? 'bg-amber-500' : 'bg-rose-500';
        return (
          <div key={unit.unit_key} className="space-y-1">
            <p className="flex justify-between gap-2 text-xs text-slate-700"><span className="truncate">{unit.name}</span><span className="font-bold">{pct}%</span></p>
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${tone} rounded-full`} style={{ width: `${pct}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}
