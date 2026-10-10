'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Compass, Loader2, RefreshCw, X } from 'lucide-react';
import { fetchAi } from '../../lib/ai-api';
import { useSocket } from '../../lib/socket-context';
import {
  REASON_META,
  applyRecommendationsUpdate,
  recommendationTarget,
  type Recommendation,
  type RecommendationsUpdatedEvent,
} from '../../lib/recommendations';

/**
 * "Lộ trình của bạn": gợi ý của Adaptive Engine. Có `courseId` thì chỉ khóa đó (trang học bài), không có thì gộp
 * mọi khóa đang học (trang /student). Tải qua REST, cập nhật realtime qua `recommendations:updated`, tải lại khi
 * socket kết nối lại. Trong trang học bài, bài học / bài tập cùng khóa được mở tại chỗ qua callback.
 */
export default function LearningPathWidget({ courseId, limit = 5, compact = false, onOpenLesson, onOpenAssignment, onOpenPractice, onOpenFlashcards }: {
  courseId?: string;
  limit?: number;
  compact?: boolean;
  onOpenLesson?: (lessonId: string) => void;
  onOpenAssignment?: (assignmentId: string) => void;
  onOpenPractice?: (target: { topicId: string | null; lessonId: string | null; title: string }) => void;
  onOpenFlashcards?: () => void;
}) {
  const router = useRouter();
  const { socket, isConnected } = useSocket();
  const [items, setItems] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const versions = useRef<Record<string, string>>({});
  const connectedBefore = useRef(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const query = new URLSearchParams({ limit: String(limit) });
      if (courseId) query.set('course_id', courseId);
      const data = await fetchAi<{ items: Recommendation[] }>(`/recommendations?${query.toString()}`);
      setItems(data.items);
      versions.current = {};
    } catch (err: any) {
      setError(err.message || 'Không tải được lộ trình.');
    } finally {
      setLoading(false);
    }
  }, [courseId, limit]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!socket || !isConnected) return;
    // Kết nối lại sau khi mất mạng: tải lại toàn bộ để không sót cập nhật.
    if (connectedBefore.current) void load();
    connectedBefore.current = true;
    const onUpdate = (event: RecommendationsUpdatedEvent) => {
      setItems((current) => {
        const next = applyRecommendationsUpdate(current, event, versions.current, { courseId, limit });
        if (!next) return current;
        versions.current = next.versions;
        return next.items;
      });
    };
    socket.on('recommendations:updated', onUpdate);
    return () => {
      socket.off('recommendations:updated', onUpdate);
    };
  }, [socket, isConnected, courseId, limit, load]);

  const open = async (item: Recommendation) => {
    setBusyId(item.id);
    try {
      await fetchAi(`/recommendations/${item.id}/accept`, { method: 'POST' });
    } catch {
      // Ghi nhận lượt bấm là phụ; vẫn mở nội dung cho sinh viên.
    } finally {
      setBusyId(null);
    }
    const target = recommendationTarget(item);
    const sameCourse = courseId === item.course_id;
    if (target.kind === 'lesson' && sameCourse && onOpenLesson) onOpenLesson(target.lessonId);
    else if (target.kind === 'assignment' && sameCourse && onOpenAssignment) onOpenAssignment(target.assignmentId);
    else if (target.kind === 'flashcards' && sameCourse && onOpenFlashcards) onOpenFlashcards();
    else if (target.kind === 'practice' && sameCourse && onOpenPractice) onOpenPractice({ topicId: target.topicId, lessonId: target.lessonId, title: item.payload?.unit_name || '' });
    else if (target.kind === 'material') window.open(target.href, '_blank', 'noopener,noreferrer');
    else if (target.href) router.push(target.href);
  };

  const skip = async (item: Recommendation) => {
    setBusyId(item.id);
    try {
      await fetchAi(`/recommendations/${item.id}/skip`, { method: 'POST' });
      setItems((current) => current.filter((other) => other.id !== item.id));
    } catch (err: any) {
      setError(err.message || 'Không bỏ qua được gợi ý.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={compact ? 'space-y-2' : 'bg-white rounded-3xl border border-slate-200 shadow-sm p-5 space-y-3'} aria-label="Lộ trình của bạn">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`font-black text-slate-900 flex items-center gap-2 ${compact ? 'text-xs uppercase tracking-wider text-slate-500' : 'text-sm'}`}>
          <Compass className={compact ? 'w-4 h-4' : 'w-5 h-5 text-brand-600'} /> Lộ trình của bạn
        </h3>
        <button type="button" onClick={() => void load()} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Tải lại lộ trình">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
      {!compact && <p className="text-[11px] text-slate-500 -mt-1">Gợi ý dựa trên hạn nộp, kết quả làm bài theo từng chủ đề và tiến độ học. Tự cập nhật khi bạn làm bài.</p>}

      {loading ? (
        <div className="py-4 text-center text-xs text-slate-400"><Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Đang tải lộ trình...</div>
      ) : error ? (
        <p className="text-xs text-rose-600">{error}</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-slate-500 py-2">Chưa có gợi ý nào. Bạn đang theo kịp tiến độ, hãy tiếp tục giữ nhịp nhé.</p>
      ) : (
        <ul className={compact ? 'space-y-1.5' : 'grid gap-2 md:grid-cols-2'}>
          {items.map((item) => {
            const meta = REASON_META[item.reason_code] ?? REASON_META.NEXT;
            return (
              <li key={item.id} className="group relative rounded-2xl border border-slate-200 hover:border-brand-300 bg-white transition-colors">
                <button type="button" onClick={() => void open(item)} disabled={busyId === item.id} className={`w-full text-left ${compact ? 'p-2.5 pr-8' : 'p-3 pr-9'}`}>
                  <span className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold ${meta.className}`}>{meta.label}</span>
                    {!courseId && item.course_title && <span className="text-[10px] text-slate-400 truncate max-w-[12rem]">{item.course_title}</span>}
                    {item.status === 'ACCEPTED' && <span className="text-[10px] font-bold text-slate-400">Đang làm</span>}
                  </span>
                  <span className={`block text-slate-700 leading-snug ${compact ? 'text-[11px]' : 'text-xs'}`}>{item.reasoning}</span>
                  {item.reason_code === 'REMEDIATE' && typeof item.payload?.mastery === 'number' && (
                    <span className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-500">
                      <span className="flex-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <span className="block h-full bg-amber-500 rounded-full" style={{ width: `${Math.round(item.payload.mastery * 100)}%` }} />
                      </span>
                      Thành thạo {Math.round(item.payload.mastery * 100)}%
                    </span>
                  )}
                  <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-brand-700 opacity-0 group-hover:opacity-100 transition-opacity">
                    {busyId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowRight className="w-3 h-3" />} Mở
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void skip(item)}
                  disabled={busyId === item.id}
                  className="absolute top-2 right-2 p-1 rounded-lg text-slate-300 hover:text-slate-600 hover:bg-slate-100"
                  aria-label="Bỏ qua gợi ý này (3 ngày)"
                  title="Bỏ qua (không gợi ý lại trong 3 ngày)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
