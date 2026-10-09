'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BarChart3, CalendarClock, ClipboardList, Gauge, HelpCircle, LineChart as LineIcon, PlayCircle, Timer, WifiOff } from 'lucide-react';
import { useSocket } from '../../lib/socket-context';
import { fetchAnalytics } from '../../lib/analytics-api';
import { formatMinutes, formatRelativeTime } from '../../lib/analytics-format';
import type { ClassAverage, DailyPoint, DeadlineItem, ScorePoint, StudentMetrics } from '../../lib/analytics-types';
import { Card, EngagementBadge, EngagementBreakdown, ProgressMeter } from './AnalyticsParts';
import { DailyMinutesChart, ScoreTrendChart } from './AnalyticsCharts';

interface MyCourse {
  course: { id: string; title: string; thumbnail_url: string | null; course_code: string | null; instructor: { full_name: string } };
  status: string;
  progress_percentage: number;
  metrics: StudentMetrics | null;
  class_average: ClassAverage | null;
}

interface MyCourseDetail {
  course: { id: string; title: string };
  progress_percentage: number;
  metrics: StudentMetrics | null;
  class_average: ClassAverage | null;
  daily: DailyPoint[];
  deadlines: DeadlineItem[];
  scores: ScorePoint[];
}

function hoursLeft(due: string): string {
  const hours = Math.max(0, Math.round((new Date(due).getTime() - Date.now()) / 3_600_000));
  return hours < 24 ? `còn ${hours} giờ` : `còn ${Math.round(hours / 24)} ngày`;
}

/** Phân tích học tập cá nhân của sinh viên (chỉ số của bản thân + trung bình lớp ẩn danh). */
export default function StudentAnalyticsView() {
  const { socket, isConnected } = useSocket();
  const [courses, setCourses] = useState<MyCourse[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<MyCourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refetchTimer = useRef<number | null>(null);

  const loadCourses = useCallback(async () => {
    try {
      const data = await fetchAnalytics<{ courses: MyCourse[] }>('/me');
      setCourses(data.courses);
      setSelectedId((current) => current ?? data.courses[0]?.course.id ?? null);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (courseId: string) => {
    try {
      setDetail(await fetchAnalytics<MyCourseDetail>(`/me/courses/${courseId}`));
    } catch {
      setDetail(null);
    }
  }, []);

  useEffect(() => { void loadCourses(); }, [loadCourses]);
  useEffect(() => { if (selectedId) void loadDetail(selectedId); }, [selectedId, loadDetail]);

  // Realtime: chỉ số của bản thân thay đổi (vừa học xong bài, vừa nộp bài...).
  useEffect(() => {
    if (!socket || !isConnected) return;
    const onUpdate = (data: { courseId: string; metrics: StudentMetrics }) => {
      setCourses((list) => list.map((item) => (item.course.id === data.courseId ? { ...item, metrics: data.metrics, progress_percentage: data.metrics.progress_percentage } : item)));
      if (data.courseId === selectedId && !refetchTimer.current) {
        refetchTimer.current = window.setTimeout(() => {
          refetchTimer.current = null;
          void loadDetail(data.courseId);
        }, 1500);
      }
    };
    socket.on('analytics:me_updated', onUpdate);
    return () => {
      socket.off('analytics:me_updated', onUpdate);
    };
  }, [socket, isConnected, selectedId, loadDetail]);

  if (loading) return <div className="py-16 text-center text-xs text-slate-400">Đang tải phân tích học tập...</div>;
  if (error) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
        <WifiOff className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-slate-700">{error}</p>
        <button type="button" onClick={() => { setLoading(true); void loadCourses(); }} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Thử lại</button>
      </div>
    );
  }
  if (courses.length === 0) return <p className="py-16 text-center text-xs text-slate-400">Bạn chưa theo học khóa nào.</p>;

  const selected = courses.find((item) => item.course.id === selectedId) ?? courses[0];
  const metrics = detail?.course.id === selected.course.id ? detail.metrics : selected.metrics;
  const average = selected.class_average;

  return (
    <div className="space-y-5 mb-12">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {courses.map((item) => (
          <button
            key={item.course.id}
            type="button"
            onClick={() => setSelectedId(item.course.id)}
            className={`text-left px-4 py-3 rounded-2xl border min-w-[220px] max-w-[260px] transition-colors ${item.course.id === selected.course.id ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 hover:bg-slate-50'}`}
          >
            <p className={`text-xs font-black truncate ${item.course.id === selected.course.id ? 'text-white' : 'text-slate-900'}`}>{item.course.title}</p>
            <p className={`text-[11px] mt-1 ${item.course.id === selected.course.id ? 'text-slate-300' : 'text-slate-500'}`}>
              Tiến độ {Math.round(item.progress_percentage)}% · Engagement {item.metrics ? Math.round(item.metrics.engagement_score) : '—'}
            </p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Tiến độ của bạn" icon={BarChart3} className="lg:col-span-2" action={
          <Link href={`/courses/${selected.course.id}/learn`} className="text-xs font-bold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"><PlayCircle className="w-3.5 h-3.5" /> Vào học</Link>
        }>
          <div className="flex items-end justify-between gap-3 mb-3">
            <p className="text-3xl font-black text-slate-900">{Math.round(selected.progress_percentage)}%</p>
            {metrics?.expected_progress !== null && metrics?.expected_progress !== undefined && (
              <p className="text-xs text-slate-600 text-right max-w-[60%]">
                {selected.progress_percentage - metrics.expected_progress < -20
                  ? `Bạn đang chậm hơn tiến độ dự kiến ${Math.round(metrics.expected_progress - selected.progress_percentage)}%. Hãy ưu tiên các bài còn lại.`
                  : selected.progress_percentage >= metrics.expected_progress
                  ? 'Bạn đang theo kịp hoặc vượt tiến độ dự kiến.'
                  : 'Bạn đang hơi chậm so với tiến độ dự kiến.'}
              </p>
            )}
          </div>
          <ProgressMeter value={selected.progress_percentage} expected={metrics?.expected_progress} classAverage={average?.progress_percentage} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
            <div className="p-3 rounded-2xl bg-slate-50"><p className="text-[11px] text-slate-500 flex items-center gap-1"><Timer className="w-3 h-3" /> Học 14 ngày</p><p className="text-sm font-black text-slate-900">{formatMinutes(metrics?.active_minutes_14d ?? 0)}</p></div>
            <div className="p-3 rounded-2xl bg-slate-50"><p className="text-[11px] text-slate-500">Số ngày có học</p><p className="text-sm font-black text-slate-900">{metrics?.active_days_14d ?? 0}/14</p></div>
            <div className="p-3 rounded-2xl bg-slate-50"><p className="text-[11px] text-slate-500">Nộp đúng hạn</p><p className="text-sm font-black text-slate-900">{metrics?.on_time_rate === null || metrics?.on_time_rate === undefined ? '—' : `${Math.round(metrics.on_time_rate * 100)}%`}</p></div>
            <div className="p-3 rounded-2xl bg-slate-50"><p className="text-[11px] text-slate-500">Điểm TB đã công bố</p><p className="text-sm font-black text-slate-900">{metrics?.avg_score ?? '—'}</p></div>
          </div>
          {average ? (
            <p className="text-[11px] text-slate-500 mt-3">So với lớp ({average.students} sinh viên): tiến độ TB {average.progress_percentage}%, Engagement TB {average.engagement_score}, học TB {formatMinutes(average.active_minutes_14d)} / 14 ngày.</p>
          ) : (
            <p className="text-[11px] text-slate-400 mt-3">Số liệu trung bình lớp chỉ hiển thị khi lớp có từ 5 sinh viên.</p>
          )}
        </Card>

        <Card title="Mức độ tham gia" icon={Gauge} action={metrics ? <EngagementBadge level={metrics.engagement_level} score={metrics.engagement_score} /> : null}>
          <EngagementBreakdown components={metrics?.engagement_breakdown} showTips />
          <p className="text-[11px] text-slate-400 mt-3 flex items-start gap-1"><HelpCircle className="w-3 h-3 mt-0.5 shrink-0" /> Tính trên 14 ngày gần nhất; mục không áp dụng (ví dụ chưa có bài tới hạn) không làm giảm điểm.</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card title="Thời gian học thực 14 ngày" icon={Timer} className="lg:col-span-2">
          {detail ? <DailyMinutesChart points={detail.daily} height={180} /> : <p className="text-xs text-slate-400">Đang tải...</p>}
        </Card>
        <Card title="Sắp đến hạn (7 ngày)" icon={CalendarClock}>
          {!detail ? <p className="text-xs text-slate-400">Đang tải...</p> : detail.deadlines.length === 0 ? (
            <p className="text-xs text-slate-400">Không có bài nào sắp đến hạn mà bạn chưa nộp.</p>
          ) : (
            <ul className="space-y-2">
              {detail.deadlines.map((item) => (
                <li key={`${item.type}-${item.id}`}>
                  <Link
                    href={item.type === 'QUIZ' ? `/courses/${selected.course.id}/quiz/${item.id}` : `/courses/${selected.course.id}?tab=tasks`}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50"
                  >
                    <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">{item.type === 'QUIZ' ? <HelpCircle className="w-3.5 h-3.5" /> : <ClipboardList className="w-3.5 h-3.5" />}</span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold text-slate-900 truncate">{item.title}</span>
                      <span className="block text-[11px] text-slate-500">{new Date(item.due_date).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })} · {hoursLeft(item.due_date)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Diễn biến điểm đã công bố" icon={LineIcon}>
        {detail ? <ScoreTrendChart scores={detail.scores} height={200} /> : <p className="text-xs text-slate-400">Đang tải...</p>}
        {metrics?.last_active_at && <p className="text-[11px] text-slate-400 mt-2">Lần học gần nhất: {formatRelativeTime(metrics.last_active_at).toLowerCase()}</p>}
      </Card>
    </div>
  );
}
