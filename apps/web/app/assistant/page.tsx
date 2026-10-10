'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, BookOpen, Bot, FileText, MessageSquarePlus } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { sourceLabels, type TutorConversation, type TutorSource } from '../../lib/ai-tutor';
import AiTutorPanel from '../../components/ai/AiTutorPanel';
import LearningPathWidget from '../../components/ai/LearningPathWidget';

interface CourseOption {
  id: string;
  title: string;
  ai_enabled?: boolean;
}

function relative(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} phút trước`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} giờ trước`;
  return `${Math.round(minutes / 1440)} ngày trước`;
}

/**
 * Trang Trợ lý học tập AI: hội thoại theo khóa (cột trái), khung chat (giữa), nguồn của câu trả lời gần nhất và
 * lộ trình gợi ý (cột phải). Dùng lại AI Tutor ở chế độ nhúng.
 */
export default function AssistantPageRoute() {
  return (
    <Suspense fallback={<div className="min-h-[60vh] grid place-items-center text-sm text-slate-400">Đang tải...</div>}>
      <AssistantPage />
    </Suspense>
  );
}

function AssistantPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [courseId, setCourseId] = useState<string | null>(searchParams.get('course'));
  const [conversations, setConversations] = useState<TutorConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [sources, setSources] = useState<{ list: TutorSource[]; open: (source: TutorSource) => void }>({ list: [], open: () => undefined });
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('chat');

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.push('/login');
      return;
    }
    const load = user.role === 'STUDENT'
      ? fetchApi('/enrollments/my-courses').then((res) => (res.data?.enrollments || [])
        .filter((item: any) => ['ACTIVE', 'COMPLETED'].includes(item.status))
        .map((item: any) => ({ id: item.course.id, title: item.course.title, ai_enabled: item.course.ai_enabled })))
      : fetchApi('/courses/instructor/my-created').then((res) => (res.data?.courses || []).map((course: any) => ({ id: course.id, title: course.title, ai_enabled: course.ai_enabled })));
    load.then((list: CourseOption[]) => {
      setCourses(list);
      setCourseId((current) => current && list.some((course) => course.id === current) ? current : list[0]?.id ?? null);
    }).catch(() => setCourses([]));
  }, [user, isLoading, router]);

  const course = useMemo(() => courses.find((item) => item.id === courseId) || null, [courses, courseId]);
  const labels = useMemo(() => sourceLabels(sources.list), [sources.list]);

  const pickCourse = (id: string) => {
    setCourseId(id);
    setSelectedId(undefined);
    setConversations([]);
    setSources({ list: [], open: () => undefined });
    window.history.replaceState(null, '', `/assistant?course=${id}`);
  };

  if (isLoading || !user) return <div className="min-h-[60vh] grid place-items-center text-sm text-slate-400">Đang tải...</div>;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={user.role === 'STUDENT' ? '/student' : '/instructor'} className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><ArrowLeft className="w-4 h-4" /></Link>
          <div>
            <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Bot className="w-5 h-5 text-violet-600" /> Trợ lý học tập AI</h1>
            <p className="text-xs text-slate-500">Hỏi đáp dựa trên tài liệu khóa học, có trích dẫn nguồn để đối chiếu.</p>
          </div>
        </div>
        <select value={courseId ?? ''} onChange={(event) => pickCourse(event.target.value)} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm max-w-xs">
          {courses.length === 0 && <option value="">Chưa có khóa học</option>}
          {courses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </div>

      <div className="flex gap-2 lg:hidden">
        {(['list', 'chat'] as const).map((view) => (
          <button key={view} type="button" onClick={() => setMobileView(view)} className={`flex-1 py-2 rounded-xl text-xs font-bold ${mobileView === view ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
            {view === 'list' ? 'Hội thoại' : 'Trò chuyện'}
          </button>
        ))}
      </div>

      {!course ? (
        <p className="text-sm text-slate-500 py-10 text-center">Bạn cần ghi danh một khóa học để dùng Trợ lý AI.</p>
      ) : course.ai_enabled === false ? (
        <p className="text-sm text-slate-500 py-10 text-center">Giảng viên đang tắt các chức năng AI của khóa “{course.title}”.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)_300px] items-start">
          <aside className={`${mobileView === 'list' ? 'block' : 'hidden'} lg:block bg-white rounded-3xl border border-slate-200 p-3 space-y-2 lg:sticky lg:top-24`}>
            <button type="button" onClick={() => { setSelectedId(null); setMobileView('chat'); }} className="w-full px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
              <MessageSquarePlus className="w-4 h-4" /> Cuộc trò chuyện mới
            </button>
            <div className="max-h-[60vh] overflow-y-auto space-y-1">
              {conversations.length === 0 && <p className="text-[11px] text-slate-400 text-center py-4">Chưa có hội thoại trong khóa này.</p>}
              {conversations.map((conversation) => (
                <button key={conversation.id} type="button" onClick={() => { setSelectedId(conversation.id); setMobileView('chat'); }}
                  className={`w-full text-left p-2.5 rounded-xl border ${conversation.id === activeId ? 'border-violet-300 bg-violet-50' : 'border-transparent hover:bg-slate-50'}`}>
                  <span className="block text-xs font-bold text-slate-800 truncate">{conversation.title}</span>
                  <span className="block text-[10px] text-slate-500 truncate">{[conversation.lesson_title, `${conversation.question_count} câu`, relative(conversation.updated_at)].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
            </div>
          </aside>

          <section className={`${mobileView === 'chat' ? 'flex' : 'hidden'} lg:flex flex-col h-[70vh] bg-white rounded-3xl border border-slate-200 overflow-hidden`}>
            <AiTutorPanel
              key={course.id}
              embedded
              hideHistory
              courseId={course.id}
              conversationId={selectedId}
              onConversationsChange={(list, active) => { setConversations(list); setActiveId(active); }}
              onSourcesChange={(list, open) => setSources({ list, open })}
              onOpenLesson={(lessonId) => router.push(`/courses/${course.id}/learn?lessonId=${lessonId}`)}
            />
          </section>

          <aside className="hidden lg:block space-y-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-3xl border border-slate-200 p-4 space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-slate-500">Nguồn của câu trả lời</p>
              {sources.list.length === 0 ? <p className="text-[11px] text-slate-400">Nguồn trích dẫn sẽ hiện ở đây.</p> : sources.list.map((source) => (
                <button key={source.n} type="button" onClick={() => sources.open(source)} className={`w-full text-left p-2 rounded-xl border text-[11px] ${source.cited ? 'border-violet-200 bg-violet-50/50' : 'border-slate-200'}`}>
                  <span className="flex items-center gap-1.5 font-bold text-slate-700">
                    <span className="w-4 h-4 rounded bg-violet-100 text-violet-700 text-[10px] font-black grid place-items-center">{source.n}</span>
                    {source.source_type === 'MATERIAL' ? <FileText className="w-3.5 h-3.5 text-slate-400" /> : <BookOpen className="w-3.5 h-3.5 text-slate-400" />}
                    <span className="truncate">{labels[source.n]}</span>
                  </span>
                  <span className="block mt-1 text-slate-500 line-clamp-3">{source.snippet}</span>
                </button>
              ))}
            </div>
            {user.role === 'STUDENT' && <div className="bg-white rounded-3xl border border-slate-200 p-4"><LearningPathWidget courseId={course.id} compact limit={4} /></div>}
          </aside>
        </div>
      )}
    </div>
  );
}
