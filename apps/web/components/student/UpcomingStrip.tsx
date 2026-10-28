'use client';

import Link from 'next/link';
import { CalendarCheck2, ClipboardList, FileQuestion, Clock } from 'lucide-react';
import { dueLabel, dueUrgency } from '@khoaluanlms/ui-semantics';
import { useCalendarWindow, type UpcomingEvent } from '../../lib/queries';
import { upcomingDeadlines } from '../../lib/student-home';
import { quizOverviewHref } from '../../lib/course-quiz-status';
import { Skeleton } from '../ui/Feedback';

const URGENCY_CHIP = {
  overdue: 'bg-rose-50 text-rose-700 border-rose-200',
  urgent: 'bg-rose-50 text-rose-700 border-rose-200',
  soon: 'bg-amber-50 text-amber-800 border-amber-200',
  later: 'bg-slate-100 text-slate-600 border-slate-200',
} as const;

function hrefFor(event: UpcomingEvent): string {
  if (event.event_type === 'QUIZ_DEADLINE' && event.quiz_id) return quizOverviewHref(event.course_id, event.quiz_id);
  return `/courses/${event.course_id}?tab=tasks`;
}

/** Dải "Sắp đến hạn": bài tập / bài kiểm tra chưa nộp trong 14 ngày tới của mọi khóa, có đếm ngược. */
export default function UpcomingStrip({ userId, variant = 'strip' }: { userId: string; variant?: 'strip' | 'list' }) {
  const query = useCalendarWindow(userId);
  const items = upcomingDeadlines(query.data ?? [], Date.now(), 14, variant === 'list' ? 5 : 4);

  // Bản danh sách dọc cho cột phụ của bảng học tập.
  if (variant === 'list') {
    return (
      <section aria-labelledby="upcoming-list-heading" className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <h2 id="upcoming-list-heading" className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent-strong">
            <Clock className="h-4 w-4" />
          </span>
          Sắp đến hạn
          {items.length ? <span className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 tabular-nums">{items.length}</span> : null}
        </h2>
        {query.isPending ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-2xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-3 text-xs font-semibold text-emerald-800">
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-emerald-600" /> Không có hạn nộp trong 2 tuần tới.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {items.map((event) => {
              const due = new Date(event.start_time);
              const urgency = dueUrgency(due);
              const isQuiz = event.event_type === 'QUIZ_DEADLINE';
              const Icon = isQuiz ? FileQuestion : ClipboardList;
              return (
                <li key={event.id}>
                  <Link href={hrefFor(event)} className="group flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-slate-50">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isQuiz ? 'bg-violet-50 text-violet-600' : 'bg-amber-50 text-amber-600'}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-slate-800 group-hover:text-brand-700">{event.title}</span>
                      <span className="block truncate text-xs text-slate-500">{event.course_title || (isQuiz ? 'Bài kiểm tra' : 'Bài tập')}</span>
                    </span>
                    <span className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${URGENCY_CHIP[urgency]}`}>{dueLabel(due)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }


  return (
    <section aria-labelledby="upcoming-heading" className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="upcoming-heading" className="flex items-center gap-2 text-base font-bold text-slate-900">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent-soft text-accent-strong">
            <Clock className="h-4 w-4" />
          </span>
          Sắp đến hạn
          {items.length ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 tabular-nums">{items.length}</span> : null}
        </h2>
      </div>

      {query.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-3.5 text-sm text-emerald-800">
          <CalendarCheck2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <span className="font-semibold">Không có hạn nộp nào trong 2 tuần tới.</span>
        </div>
      ) : (
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {items.map((event, index) => {
            const due = new Date(event.start_time);
            const urgency = dueUrgency(due);
            const isQuiz = event.event_type === 'QUIZ_DEADLINE';
            const Icon = isQuiz ? FileQuestion : ClipboardList;
            return (
              <Link
                key={event.id}
                href={hrefFor(event)}
                style={{ animationDelay: `${index * 40}ms` }}
                className="group flex w-64 shrink-0 snap-start flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition-ui duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover animate-fade-up sm:w-auto"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isQuiz ? 'bg-violet-50 text-violet-600' : 'bg-amber-50 text-amber-600'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-bold ${URGENCY_CHIP[urgency]}`}>{dueLabel(due)}</span>
                </div>
                <p className="line-clamp-2 text-sm font-bold leading-snug text-slate-900 group-hover:text-brand-700">{event.title}</p>
                <p className="mt-auto flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="min-w-0 truncate">{event.course_title || (isQuiz ? 'Bài kiểm tra' : 'Bài tập')}</span>
                  <span className="shrink-0 tabular-nums">
                    {due.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                  </span>
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
