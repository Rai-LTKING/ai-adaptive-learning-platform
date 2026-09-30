'use client';

import React from 'react';

export interface LessonOption {
  id: string;
  title: string;
}

interface LessonPickerProps {
  lessons: LessonOption[];
  value: string | null;
  onChange: (lessonId: string | null) => void;
  label?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
}

/** Chọn bài học để gắn tài liệu / quiz / bài tập; để trống = tài nguyên chung của khóa học. */
export default function LessonPicker({ lessons, value, onChange, label = 'Thuộc bài học', hint, disabled, className = '' }: LessonPickerProps) {
  return (
    <label className={`block ${className}`}>
      <span className="block font-bold text-slate-700 mb-1.5">{label}</span>
      <select
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value || null)}
        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-100"
      >
        <option value="">Chung của khóa học (không gắn bài học)</option>
        {lessons.map((lesson, index) => (
          <option key={lesson.id} value={lesson.id}>
            Bài {index + 1}: {lesson.title}
          </option>
        ))}
      </select>
      {hint && <span className="block text-[11px] text-slate-400 mt-1 font-normal">{hint}</span>}
    </label>
  );
}
