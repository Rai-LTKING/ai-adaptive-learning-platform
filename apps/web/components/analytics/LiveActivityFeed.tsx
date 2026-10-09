'use client';

import React, { useEffect, useState } from 'react';
import { Award, BookOpenCheck, ClipboardCheck, Eye, FileText, HelpCircle, PencilLine, UserPlus, Users, Video, type LucideIcon } from 'lucide-react';
import { FEED_EVENT_LABEL, formatRelativeTime } from '../../lib/analytics-format';
import type { FeedItem } from '../../lib/analytics-types';

const EVENT_ICON: Record<string, LucideIcon> = {
  COURSE_ENROLL: UserPlus,
  LESSON_VIEW: Eye,
  LESSON_COMPLETE: BookOpenCheck,
  MATERIAL_OPEN: FileText,
  QUIZ_START: HelpCircle,
  QUIZ_SUBMIT: ClipboardCheck,
  QUIZ_GRADED: Award,
  ASSIGNMENT_SUBMIT: ClipboardCheck,
  ASSIGNMENT_EDIT: PencilLine,
  TASK_COMPLETED: Users,
  MEETING_JOINED: Video,
};

function detailText(item: FeedItem): string | null {
  const parts: string[] = [];
  if (item.detail.score !== undefined) parts.push(`${item.detail.score}/10`);
  if (item.detail.is_late) parts.push('nộp muộn');
  if (item.detail.is_passed === false && item.event_type === 'QUIZ_GRADED') parts.push('chưa đạt');
  return parts.length ? parts.join(' · ') : null;
}

export default function LiveActivityFeed({ items, onSelectStudent }: { items: FeedItem[]; onSelectStudent?: (studentId: string) => void }) {
  // Cập nhật nhãn "x phút trước" mỗi 30 giây.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (items.length === 0) return <p className="text-xs text-slate-400 py-6 text-center">Chưa có hoạt động nào.</p>;
  return (
    <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto -mx-1 pr-1">
      {items.map((item) => {
        const Icon = EVENT_ICON[item.event_type] ?? Eye;
        const extra = detailText(item);
        return (
          <li key={item.event_id} className="flex items-start gap-3 px-1 py-2.5">
            <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 mt-0.5"><Icon className="w-3.5 h-3.5" /></span>
            <div className="min-w-0 flex-1 text-xs leading-snug">
              <p className="text-slate-700">
                <button type="button" onClick={() => onSelectStudent?.(item.student.id)} className="font-black text-slate-900 hover:text-brand-700">
                  {item.student.full_name}
                </button>{' '}
                {FEED_EVENT_LABEL[item.event_type] ?? item.event_type.toLowerCase()}
                {item.entity.title && <span className="font-bold text-slate-900"> “{item.entity.title}”</span>}
                {extra && <span className="text-slate-500"> · {extra}</span>}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">{formatRelativeTime(item.occurred_at)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
