'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronRight, Loader2, Search, Users, X } from 'lucide-react';
import { useEscapeClose } from './ui/Overlay';

export interface PickableCourse {
  id: string;
  title: string;
  course_code?: string | null;
  _count?: { enrollments?: number; lessons?: number };
}

interface CoursePickerDialogProps {
  title: string;
  description?: string;
  courses: PickableCourse[];
  /** Khóa đang được tải dữ liệu sau khi chọn (hiện vòng xoay, khóa các lựa chọn khác). */
  busyCourseId?: string | null;
  onPick: (course: PickableCourse) => void;
  onClose: () => void;
}

export default function CoursePickerDialog({ title, description, courses, busyCourseId, onPick, onClose }: CoursePickerDialogProps) {
  // Esc để đóng (như mọi hộp thoại khác).
  useEscapeClose(true, onClose);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((course) => course.title.toLowerCase().includes(q) || course.course_code?.toLowerCase().includes(q));
  }, [courses, query]);

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 flex flex-col max-h-[80vh] animate-pop duration-150"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm theo tên hoặc mã môn..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
            />
          </div>
        </div>

        <div className="p-3 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">Không có khóa học phù hợp.</p>
          ) : (
            filtered.map((course) => {
              const busy = busyCourseId === course.id;
              return (
                <button
                  key={course.id}
                  type="button"
                  disabled={Boolean(busyCourseId)}
                  onClick={() => onPick(course)}
                  className="w-full text-left px-3 py-3 rounded-2xl hover:bg-brand-50/60 disabled:opacity-60 disabled:cursor-wait transition-colors flex items-center gap-3 group"
                >
                  <span className="w-10 h-10 shrink-0 rounded-xl bg-brand-50 text-brand-600 border border-brand-100 flex items-center justify-center">
                    <BookOpen className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-900 truncate">{course.title}</span>
                    <span className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                      {course.course_code && <span className="font-mono font-bold text-slate-600">{course.course_code}</span>}
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {course._count?.enrollments ?? 0} học viên
                      </span>
                    </span>
                  </span>
                  {busy ? (
                    <Loader2 className="w-4 h-4 text-brand-600 animate-spin shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-brand-600 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
