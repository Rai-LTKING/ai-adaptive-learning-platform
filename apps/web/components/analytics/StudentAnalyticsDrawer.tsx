'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Activity, ExternalLink, Gauge, LineChart as LineIcon, X } from 'lucide-react';
import { fetchAnalytics } from '../../lib/analytics-api';
import { formatMinutes, formatRelativeTime } from '../../lib/analytics-format';
import type { DailyPoint, FeedItem, ScorePoint, StudentInfo, StudentMetrics } from '../../lib/analytics-types';
import { EngagementBadge, EngagementBreakdown, ProgressMeter } from './AnalyticsParts';
import { DailyMinutesChart, ScoreTrendChart } from './AnalyticsCharts';
import LiveActivityFeed from './LiveActivityFeed';
import StudentRiskPanel from './StudentRiskPanel';

interface StudentDetail {
  student: StudentInfo;
  enrollment: { status: string; enrolled_at: string; progress_percentage: number };
  metrics: StudentMetrics | null;
  daily: DailyPoint[];
  activity: FeedItem[];
  scores: ScorePoint[];
}

/** Chi tiết 1 sinh viên cho giảng viên. `version` đổi khi có cập nhật realtime để tải lại. */
export default function StudentAnalyticsDrawer({ courseId, courseTitle, studentId, version, riskVersion, online, onClose }: {
  courseId: string;
  courseTitle: string;
  studentId: string;
  version: string | undefined;
  /** Đổi khi có can thiệp mới (kể cả của giảng viên khác) để tải lại lịch sử xử lý. */
  riskVersion: string;
  online: boolean;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAnalytics<StudentDetail>(`/courses/${courseId}/students/${studentId}`)
      .then((data) => { if (!cancelled) { setDetail(data); setError(null); } })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [courseId, studentId, version]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const m = detail?.metrics;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]" />
      <aside className="relative w-full max-w-xl h-full bg-slate-50 shadow-2xl overflow-y-auto">
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500">Chi tiết học tập</p>
            <h2 className="text-base font-black text-slate-900 truncate">{detail?.student.full_name ?? 'Đang tải...'}</h2>
            {detail && (
              <p className="text-[11px] text-slate-500">
                {detail.student.student_code ?? '—'} · {online ? 'đang học' : `hoạt động ${formatRelativeTime(m?.last_active_at).toLowerCase()}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            {detail && (
              <Link href={`/profile/${detail.student.id}`} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500" title="Xem hồ sơ">
                <ExternalLink className="w-4 h-4" />
              </Link>
            )}
            <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500" title="Đóng">
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {error && <p className="m-5 p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-600">{error}</p>}
        {detail && (
          <div className="p-5 space-y-4">
            <StudentRiskPanel
              courseId={courseId}
              courseTitle={courseTitle}
              studentId={studentId}
              studentName={detail.student.full_name}
              metrics={m ?? null}
              version={riskVersion}
            />

            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5"><Gauge className="w-4 h-4 text-brand-600" /> Engagement 14 ngày</h3>
                {m && <EngagementBadge level={m.engagement_level} score={m.engagement_score} />}
              </div>
              <EngagementBreakdown components={m?.engagement_breakdown} />
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <h3 className="text-xs font-black text-slate-900">Tiến độ khóa học</h3>
              <ProgressMeter value={detail.enrollment.progress_percentage} expected={m?.expected_progress} />
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{m ? `${m.submitted_count}/${m.due_count}` : '—'}</p><p className="text-[10px] text-slate-500">Đã nộp / tới hạn</p></div>
                <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{m?.on_time_rate === null || m?.on_time_rate === undefined ? '—' : `${Math.round(m.on_time_rate * 100)}%`}</p><p className="text-[10px] text-slate-500">Đúng hạn</p></div>
                <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{m?.avg_score ?? '—'}</p><p className="text-[10px] text-slate-500">Điểm TB (/10)</p></div>
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h3 className="text-xs font-black text-slate-900 mb-1">Phút học thực 30 ngày</h3>
              <p className="text-[11px] text-slate-500 mb-2">Tổng 14 ngày gần nhất: {formatMinutes(m?.active_minutes_14d ?? 0)} trong {m?.active_days_14d ?? 0} ngày</p>
              <DailyMinutesChart points={detail.daily} />
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h3 className="text-xs font-black text-slate-900 mb-2 flex items-center gap-1.5"><LineIcon className="w-4 h-4 text-brand-600" /> Diễn biến điểm</h3>
              <ScoreTrendChart scores={detail.scores} />
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h3 className="text-xs font-black text-slate-900 mb-2 flex items-center gap-1.5"><Activity className="w-4 h-4 text-brand-600" /> Hoạt động gần đây</h3>
              <LiveActivityFeed items={detail.activity} />
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
