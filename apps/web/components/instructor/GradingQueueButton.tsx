'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ClipboardCheck, ClipboardList, FileQuestion, PartyPopper } from 'lucide-react';
import { dueLabel } from '@khoaluanlms/ui-semantics';
import { useGradingQueue } from '../../lib/queries';
import { useEscapeClose } from '../ui/Overlay';

/**
 * Nút "n bài chờ chấm" trên dashboard giảng viên: bấm mở danh sách từng bài tập / bài kiểm tra còn bài chưa chấm,
 * mỗi dòng dẫn thẳng tới modal chấm của khóa đó. Không còn bài nào thì hiện trạng thái "đã chấm hết".
 */
export default function GradingQueueButton({ userId }: { userId: string }) {
  const query = useGradingQueue(userId);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscapeClose(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const data = query.data;
  const total = data ? data.totals.assignments + data.totals.quizzes : 0;
  if (!data) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`whitespace-nowrap px-4 py-2.5 border font-bold text-xs sm:text-sm rounded-xl flex items-center gap-2 transition-ui hover:-translate-y-0.5 ${
          total ? 'bg-accent-soft text-accent-strong border-amber-200 hover:bg-amber-100' : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
        }`}
      >
        <ClipboardCheck className="w-4 h-4" />
        {total ? <>{total}&nbsp;bài chờ chấm</> : 'Đã chấm hết'}
        <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="menu" aria-label="Bài chờ chấm" className="absolute right-0 top-full z-30 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-pop animate-pop">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-sm font-bold text-slate-900">Bài chờ chấm</p>
            <p className="text-xs text-slate-500">
              {data.totals.assignments}&nbsp;bài tập · {data.totals.quizzes}&nbsp;lượt làm quiz
            </p>
          </div>
          {total === 0 ? (
            <p className="flex items-center gap-2 px-4 py-6 text-sm text-emerald-700">
              <PartyPopper className="h-5 w-5" /> Không còn bài nào cần chấm.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto p-1.5">
              {data.assignments.map(({ assignment, course, pending }) => (
                <li key={`a-${assignment.id}`}>
                  <Link
                    role="menuitem"
                    href={`/courses/${course.id}?tab=tasks&action=grade&assignmentId=${assignment.id}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                      <ClipboardList className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-slate-800">{assignment.title}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {course.course_code || course.title} · {dueLabel(new Date(assignment.due_date))}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 tabular-nums">{pending}</span>
                  </Link>
                </li>
              ))}
              {data.quizzes.map(({ quiz, course, pending }) => (
                <li key={`q-${quiz.id}`}>
                  <Link
                    role="menuitem"
                    href={`/courses/${course.id}?tab=tasks&action=grade-quiz&quizId=${quiz.id}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-slate-50"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
                      <FileQuestion className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-slate-800">{quiz.title}</span>
                      <span className="block truncate text-xs text-slate-500">{course.course_code || course.title} · câu tự luận / nộp tệp</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800 tabular-nums">{pending}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
