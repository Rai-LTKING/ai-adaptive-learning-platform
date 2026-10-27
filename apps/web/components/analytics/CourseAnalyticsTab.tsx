'use client';

import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Activity, AlertOctagon, AlertTriangle, BarChart3, CalendarClock, CheckCircle2, Eye, Flame, Gauge, GraduationCap, Radio, RefreshCw, ShieldAlert,
  TrendingUp, Users, WifiOff,
} from 'lucide-react';
import { useCourseAnalytics } from '../../lib/use-course-analytics';
import { Card, StatTile } from './AnalyticsParts';
import { Button, Chip, InfoTip, SkeletonList } from '../ui';
import { ActivityHeatmap, EngagementDistribution, LessonFunnelChart } from './AnalyticsCharts';
import LiveActivityFeed from './LiveActivityFeed';
import StudentMetricsTable from './StudentMetricsTable';
import StudentAnalyticsDrawer from './StudentAnalyticsDrawer';
import RiskAttentionPanel from './RiskAttentionPanel';
import type { StudentFilter } from '../../lib/analytics-format';
import { riskDistribution } from '../../lib/risk-format';

/** Tab "Phân tích học tập" của giảng viên trong trang khóa học, cập nhật realtime. */
export default function CourseAnalyticsTab({ courseId, courseTitle }: { courseId: string; courseTitle: string }) {
  const analytics = useCourseAnalytics(courseId, true);
  const { kpi, students, feed, lessons, heatmap, presence, flashing, loading, error, isLive, interventionTick } = analytics;
  const searchParams = useSearchParams();
  // Mở từ thông báo cảnh báo nguy cơ (?risk=HIGH): lọc sẵn bảng.
  const riskParam = searchParams.get('risk');
  const [filter, setFilter] = useState<StudentFilter>(riskParam === 'HIGH' ? 'risk_high' : riskParam === 'MEDIUM' ? 'risk' : 'all');
  const [selected, setSelected] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onlineIds = useMemo(() => new Set(presence?.studentIds ?? []), [presence]);
  const risk = useMemo(() => riskDistribution(students), [students]);
  const selectedMetrics = students.find((row) => row.student.id === selected)?.metrics;
  const selectedVersion = selectedMetrics ? `${selectedMetrics.updated_at}|${selectedMetrics.risk_updated_at ?? ''}` : undefined;
  const riskVersion = `${selectedVersion ?? ''}|${selected ? interventionTick[selected] ?? 0 : 0}`;

  const recompute = async () => {
    setRecomputing(true);
    try {
      const result = await analytics.recompute();
      const summary = result.risk?.summary;
      setNotice(`Đã tính lại chỉ số cho ${result.recomputed} sinh viên.${summary ? ` Nguy cơ cao: ${summary.HIGH}, cần theo dõi: ${summary.MEDIUM}.` : ''}`);
    } catch (err: any) {
      setNotice(err.message);
    } finally {
      setRecomputing(false);
      window.setTimeout(() => setNotice(null), 4000);
    }
  };

  if (loading) return <SkeletonList count={4} />;
  if (error && !kpi) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3">
        <WifiOff className="w-8 h-8 text-slate-500 mx-auto" />
        <p className="text-sm font-bold text-slate-700">{error}</p>
        <button type="button" onClick={() => void analytics.reload()} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">Thử lại</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2"><BarChart3 className="w-5 h-5 text-brand-600" /> Phân tích học tập</h2>
          <Chip tone="neutral">14 ngày</Chip>
          <span
            className={`inline-block h-2 w-2 rounded-full ${isLive ? 'bg-emerald-500' : 'bg-slate-300'}`}
            title={isLive ? 'Đang cập nhật trực tiếp' : 'Mất kết nối, số liệu có thể chưa mới'}
            aria-label={isLive ? 'Đang cập nhật trực tiếp' : 'Mất kết nối'}
          />
          {kpi ? <span className="text-xs text-slate-500">{new Date(kpi.updated_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span> : null}
          <InfoTip label="Cách tính">Điểm gắn kết (0–100) và tiến độ tính trên 14 ngày gần nhất. Nguy cơ dựa trên mô hình học từ dữ liệu OULAD.</InfoTip>
        </div>
        <div className="flex items-center gap-2">
          {notice && <span className="text-xs font-semibold text-slate-600">{notice}</span>}
          <Button variant="secondary" size="sm" icon={RefreshCw} loading={recomputing} onClick={recompute}>Tính lại</Button>
        </div>
      </div>

      {kpi && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={Radio} label="Đang học" live={isLive} value={`${presence?.online ?? 0}/${kpi.enrolled}`} />
            <StatTile icon={AlertOctagon} label="Nguy cơ cao" live={isLive} value={risk.HIGH} hint="Cảnh báo sớm bỏ học / trượt môn" />
            <StatTile icon={TrendingUp} label="Tiến độ TB" value={`${kpi.avgProgress}%`} sub={kpi.expectedProgress !== null ? `Dự kiến ${kpi.expectedProgress}%` : undefined} />
            <StatTile icon={CalendarClock} label="Nộp đúng hạn" value={kpi.onTimeRate === null ? '—' : `${kpi.onTimeRate}%`} hint="Trên các bài đã tới hạn" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatTile compact icon={Users} label="Hoạt động 7 ngày" value={`${kpi.active7d}/${kpi.enrolled}`} hint={kpi.notStarted ? `${kpi.notStarted} sinh viên chưa bắt đầu` : undefined} />
            <StatTile compact icon={GraduationCap} label="Hoàn thành" value={`${kpi.completionRate}%`} />
            <StatTile compact icon={Gauge} label="Điểm gắn kết TB" value={kpi.avgEngagement} hint="Thang 0–100" />
            <StatTile compact icon={CheckCircle2} label="Điểm TB" value={kpi.avgScore ?? '—'} hint="Thang 10, gồm điểm chưa công bố" />
            <StatTile compact icon={AlertTriangle} label="Chậm tiến độ" value={kpi.behindSchedule} hint="Thấp hơn dự kiến trên 20%" />
            <StatTile compact icon={Eye} label="Cần theo dõi" value={risk.MEDIUM} hint={risk.INSUFFICIENT ? `${risk.INSUFFICIENT} sinh viên chưa đủ dữ liệu` : undefined} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 space-y-5">
          <Card title="Cần chú ý" icon={ShieldAlert}>
            <RiskAttentionPanel rows={students} flashing={flashing} onSelect={setSelected} onShowAll={() => setFilter('risk')} />
          </Card>
          {kpi && (
            <Card title="Phân bố điểm gắn kết" icon={Flame}>
              <EngagementDistribution distribution={kpi.engagementDistribution} />
            </Card>
          )}
          <Card title="Sinh viên trong lớp" icon={Users}>
            <StudentMetricsTable rows={students} onlineIds={onlineIds} flashing={flashing} onSelect={setSelected} filter={filter} onFilterChange={setFilter} />
          </Card>
        </div>
        <Card title="Hoạt động mới" icon={Activity} action={isLive ? <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" title="Trực tiếp" aria-label="Trực tiếp" /> : null}>
          <LiveActivityFeed items={feed} onSelectStudent={setSelected} />
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Card title="Mức độ hoàn thành theo bài học" icon={BarChart3}>
          {lessons ? <LessonFunnelChart lessons={lessons.lessons} totalStudents={lessons.total_students} /> : <p className="text-xs text-slate-500">Đang tải...</p>}
        </Card>
        <Card title="Thời điểm sinh viên học" icon={CalendarClock}>
          <ActivityHeatmap cells={heatmap} days={30} />
        </Card>
      </div>

      {selected && (
        <StudentAnalyticsDrawer
          courseId={courseId}
          courseTitle={courseTitle}
          studentId={selected}
          version={selectedVersion}
          riskVersion={riskVersion}
          online={onlineIds.has(selected)}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
