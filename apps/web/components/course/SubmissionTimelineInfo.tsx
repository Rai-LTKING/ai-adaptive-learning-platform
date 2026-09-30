'use client';

import React from 'react';
import { AlertTriangle, PencilLine, Send } from 'lucide-react';
import { formatDateTime, submissionTimeline, type SubmissionTimes } from '../../lib/course-structure';

interface SubmissionTimelineInfoProps {
  submission: SubmissionTimes | null | undefined;
  dueDate: string | null | undefined;
  /** Hiện cảnh báo "sửa sau khi chấm" (dành cho giảng viên). */
  showGradingWarning?: boolean;
  className?: string;
}

/** Nộp lần đầu lúc nào, có sửa sau khi nộp không (bao nhiêu lần, lần cuối lúc nào). */
export default function SubmissionTimelineInfo({ submission, dueDate, showGradingWarning = false, className = '' }: SubmissionTimelineInfoProps) {
  const timeline = submissionTimeline(submission, dueDate);
  if (!timeline.firstSubmittedAt) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 ${className}`}>
      <span className="inline-flex items-center gap-1">
        <Send className="w-3 h-3" />
        Nộp lần đầu: <strong className="text-slate-700">{formatDateTime(timeline.firstSubmittedAt)}</strong>
        {timeline.lateFirstSubmission && <span className="font-bold text-rose-600">(muộn)</span>}
      </span>
      {timeline.lastEditedAt ? (
        <span className="inline-flex items-center gap-1 text-amber-700">
          <PencilLine className="w-3 h-3" />
          Sửa lần cuối: <strong>{formatDateTime(timeline.lastEditedAt)}</strong>
          <span>· đã sửa {timeline.editCount} lần</span>
        </span>
      ) : (
        <span className="text-emerald-700 font-semibold">Chưa sửa sau khi nộp</span>
      )}
      {timeline.editedAfterDeadline && (
        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold">Sửa sau hạn nộp</span>
      )}
      {showGradingWarning && timeline.editedAfterGrading && (
        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold inline-flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" /> Sửa sau khi đã chấm — nên chấm lại
        </span>
      )}
    </div>
  );
}
