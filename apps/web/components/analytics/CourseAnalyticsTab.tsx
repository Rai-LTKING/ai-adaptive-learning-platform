'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, BarChart3, CalendarClock, CheckCircle2, Flame, Gauge, GraduationCap, Radio, RefreshCw, TrendingUp, Users, WifiOff,
} from 'lucide-react';
import { useCourseAnalytics } from '../../lib/use-course-analytics';
import { Card, StatTile } from './AnalyticsParts';
import { ActivityHeatmap, EngagementDistribution, LessonFunnelChart } from './AnalyticsCharts';
import LiveActivityFeed from './LiveActivityFeed';
import StudentMetricsTable from './StudentMetricsTable';
import StudentAnalyticsDrawer from './StudentAnalyticsDrawer';

/** Tab "Phân tích học tập" của giảng viên trong trang khóa học, cập nhật realtime. */
export default function CourseAnalyticsTab({ courseId }: { courseId: string }) {
  const analytics = useCourseAnalytics(courseId, true);
  const { kpi, students, feed, lessons, heatmap, presence, flashing, loading, error, isLive } = analytics;
  const [selected, setSelected] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onlineIds = useMemo(() => new Set(presence?.studentIds ?? []), [presence]);
  const selectedVersion = students.find((row) => row.student.id === selected)?.metrics?.updated_at;

  const recompute = async () => {
    setRecomputing(true);
    try {
      const result = await analytics.recompute();
      setNotice(`Đã tính lại chỉ số cho ${result.recomputed} sinh viên.`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setRecomputing(false);
      window.setTimeout(() => setNotice(null), 4000);
    }
  };

  if (loading) return <div className="py-16 text-center text-xs text-slate-400">Đang tải dữ liệu phân tích...</div>;
  if (error && !kpi) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
        <WifiOff className="w-8 h-8 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-slate-700">{error}</p>
        <button type="button" onClick={() => void analytics.reload()} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Thử lại</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-slate-900 flex items-center gap-2"><BarChart3 className="w-5 h-5 text-brand-600" /> Phân tích học tập</h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Engagement tính trên 14 ngày gần nhất · {isLive ? 'đang cập nhật trực tiếp' : 'mất kết nối realtime, số liệu có thể chưa mới nhất'}
            {kpi && ` · cập nhật ${new Date(kpi.updated_at).toLocaleTimeString('vi-VN')}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {notice && <span className="text-[11px] font-bold text-slate-600">{notice}</span>}
          <button type="button" onClick={recompute} disabled={recomputing} className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50">
            <RefreshCw className={`w-3.5 h-3.5 ${recomputing ? 'animate-spin' : ''}`} /> Tính lại
          </button>
        </div>
      </div>

      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatTile icon={Radio} label="Đang học" live={isLive} value={presence?.online ?? 0} sub={`trên ${kpi.enrolled} sinh viên`} />
          <StatTile icon={Users} label="Hoạt động 7 ngày" value={`${kpi.active7d}/${kpi.enrolled}`} sub={kpi.notStarted ? `${kpi.notStarted} sinh viên chưa bắt đầu` : 'Tất cả đã bắt đầu học'} />
          <StatTile icon={TrendingUp} label="Tiến độ trung bình" value={`${kpi.avgProgress}%`} sub={kpi.expectedProgress !== null ? `Dự kiến ${kpi.expectedProgress}%` : 'Khóa chưa đặt ngày kết thúc'} />
          <StatTile icon={GraduationCap} label="Tỷ lệ hoàn thành" value={`${kpi.completionRate}%`} sub="Sinh viên đã học xong khóa" />
          <StatTile icon={Gauge} label="Engagement trung bình" value={kpi.avgEngagement} sub="Thang 0–100" />
          <StatTile icon={CalendarClock} label="Nộp bài đúng hạn" value={kpi.onTimeRate === null ? '—' : `${kpi.onTimeRate}%`} sub="Trên các bài đã tới hạn" />
          <StatTile icon={CheckCircle2} label="Điểm trung bình" value={kpi.avgScore ?? '—'} sub="Thang 10, gồm điểm chưa công bố" />
          <StatTile icon={AlertTriangle} label="Chậm tiến độ" value={kpi.behindSchedule} sub="Thấp hơn dự kiến trên 20%" />
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-5">
          {kpi && (
            <Card title="Phân bố mức Engagement" icon={Flame}>
              <EngagementDistribution distribution={kpi.engagementDistribution} />
            </Card>
          )}
          <Card title="Sinh viên trong lớp" icon={Users}>
            <StudentMetricsTable rows={students} onlineIds={onlineIds} flashing={flashing} onSelect={setSelected} />
          </Card>
        </div>
        <Card title="Hoạt động mới" icon={Activity} action={isLive ? <span className="text-[10px] font-black text-slate-500">TRỰC TIẾP</span> : null}>
          <LiveActivityFeed items={feed} onSelectStudent={setSelected} />
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card title="Mức độ hoàn thành theo bài học" icon={BarChart3}>
          {lessons ? <LessonFunnelChart lessons={lessons.lessons} totalStudents={lessons.total_students} /> : <p className="text-xs text-slate-400">Đang tải...</p>}
        </Card>
        <Card title="Thời điểm sinh viên học" icon={CalendarClock}>
          <ActivityHeatmap cells={heatmap} days={30} />
        </Card>
      </div>

      {selected && (
        <StudentAnalyticsDrawer
          courseId={courseId}
          studentId={selected}
          version={selectedVersion}
          online={onlineIds.has(selected)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
