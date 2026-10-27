'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity, AlertTriangle, Coins, RefreshCw, Save, ThumbsUp } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { fetchAi } from '../../lib/ai-api';
import { compactNumber, featureLabel, percent, pivotDaily, type AiDailyRow } from '../../lib/ai-admin';
import { notify } from '../../lib/notify';
import { Button, Card, EmptyState, ErrorState, IconButton, InfoTip, Input, Select, SkeletonList, StatTile, Switch } from '../ui';

interface FeatureRow {
  feature: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
  errors: number;
  error_rate: number | null;
  avg_latency_ms: number | null;
  users: number;
}

interface CourseRow {
  id: string;
  title: string;
  course_code: string | null;
  ai_enabled: boolean;
  calls: number;
  errors: number;
}

interface Stats {
  days: number;
  summary: {
    calls: number; errors: number; error_rate: number | null; prompt_tokens: number; completion_tokens: number;
    feedback_up: number; feedback_down: number; satisfaction: number | null; tutor_answers: number;
  };
  features: FeatureRow[];
  daily: AiDailyRow[];
  generation: Array<{ kind: string; status: string; n: number }>;
  courses: CourseRow[];
  limits: { tutor_daily_limit: number; generate_daily_limit: number };
}

const COLORS = ['#7c3aed', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#14b8a6', '#ec4899'];
const KIND_LABELS: Record<string, string> = { SUMMARY: 'Tóm tắt', NOTES: 'Ghi chú', QUIZ_DRAFT: 'Câu hỏi quiz', PRACTICE_SET: 'Kho luyện tập', FLASHCARD_SET: 'Bộ thẻ' };

/** Mục "AI" trong /admin: lượt dùng theo ngày và chức năng, token, lỗi, độ trễ, đánh giá, hạn mức, bật/tắt AI theo khóa. */
export default function AiUsageDashboard() {
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [limits, setLimits] = useState({ tutor_daily_limit: 50, generate_daily_limit: 20 });
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAi<Stats>(`/admin/stats?days=${days}`);
      setStats(data);
      setLimits(data.limits);
    } catch (err: any) {
      setError(err.message || 'Không tải được thống kê AI.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const chart = useMemo(() => (stats ? pivotDaily(stats.daily, stats.days) : { data: [], features: [] }), [stats]);

  const saveLimits = async () => {
    setSaving(true);
    try {
      const data = await fetchAi<{ limits: Stats['limits'] }>('/admin/settings', { method: 'PUT', body: JSON.stringify(limits) });
      setLimits(data.limits);
      notify.success('Đã lưu hạn mức');
    } catch (err: any) {
      notify.error(err.message || 'Không lưu được hạn mức.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCourse = async (course: CourseRow) => {
    setToggling(course.id);
    try {
      await fetchApi(`/courses/${course.id}`, { method: 'PUT', body: JSON.stringify({ ai_enabled: !course.ai_enabled }) });
      setStats((current) => current && { ...current, courses: current.courses.map((c) => (c.id === course.id ? { ...c, ai_enabled: !course.ai_enabled } : c)) });
    } catch (err: any) {
      notify.error(err.message || 'Không đổi được trạng thái AI của khóa.');
    } finally {
      setToggling(null);
    }
  };

  if (loading && !stats) return <SkeletonList count={4} />;
  if (error && !stats) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!stats) return null;

  const { summary } = stats;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-end gap-2">
        <Select value={days} onChange={(event) => setDays(Number(event.target.value))} aria-label="Khoảng thời gian" className="w-32">
          {[7, 14, 30, 90].map((value) => <option key={value} value={value}>{value} ngày</option>)}
        </Select>
        <IconButton icon={RefreshCw} label="Tải lại" onClick={() => void load()} disabled={loading} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Activity} label={`Lượt dùng · ${stats.days} ngày`} value={compactNumber(summary.calls)} />
        <StatTile icon={AlertTriangle} label="Tỉ lệ lỗi" value={percent(summary.error_rate)} tone={summary.error_rate && summary.error_rate > 0.1 ? 'danger' : 'neutral'} hint={`${summary.errors} lượt lỗi`} />
        <StatTile icon={Coins} label="Token vào / ra" value={`${compactNumber(summary.prompt_tokens)} / ${compactNumber(summary.completion_tokens)}`} />
        <StatTile icon={ThumbsUp} label="Hài lòng" value={percent(summary.satisfaction)} hint={`${summary.feedback_up} hữu ích · ${summary.feedback_down} chưa tốt / ${summary.tutor_answers} câu trả lời`} />
      </div>

      <Card>
        <h2 className="mb-3 text-sm font-bold text-slate-900">Lượt mỗi ngày</h2>
        {chart.features.length === 0 ? <EmptyState icon={Activity} title="Chưa có lượt dùng" compact /> : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart.data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value: number, name: string) => [value, featureLabel(name)]} />
                <Legend formatter={(value: string) => featureLabel(value)} wrapperStyle={{ fontSize: 12 }} />
                {chart.features.map((feature, index) => <Bar key={feature} dataKey={feature} stackId="calls" fill={COLORS[index % COLORS.length]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="overflow-x-auto">
          <h2 className="mb-3 text-sm font-bold text-slate-900">Theo chức năng</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs font-semibold text-slate-500"><th className="py-2">Chức năng</th><th>Lượt</th><th>Người dùng</th><th>Token vào/ra</th><th>Lỗi</th><th>Độ trễ TB</th></tr></thead>
            <tbody>
              {stats.features.map((row) => (
                <tr key={row.feature} className="border-t border-slate-100">
                  <td className="py-2 font-semibold text-slate-800">{featureLabel(row.feature)}</td>
                  <td>{row.calls}</td>
                  <td>{row.users}</td>
                  <td>{compactNumber(Number(row.prompt_tokens))} / {compactNumber(Number(row.completion_tokens))}</td>
                  <td className={row.error_rate && row.error_rate > 0.1 ? 'text-rose-600 font-bold' : ''}>{percent(row.error_rate)}</td>
                  <td>{row.avg_latency_ms ? `${(Number(row.avg_latency_ms) / 1000).toFixed(1)}s` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {stats.generation.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Sinh nội dung: {stats.generation.map((row) => `${KIND_LABELS[row.kind] || row.kind} ${row.status} ${row.n}`).join(' · ')}
            </p>
          )}
        </Card>

        <Card className="space-y-3">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            Hạn mức mỗi sinh viên / ngày
            <InfoTip label="Hạn mức">Giảng viên không bị giới hạn. Nội dung đã có sẵn không tính lượt. Áp dụng sau tối đa 1 phút.</InfoTip>
          </h2>
          <label className="block text-xs font-semibold text-slate-700">Câu hỏi AI Tutor
            <Input type="number" min={1} max={1000} value={limits.tutor_daily_limit} onChange={(event) => setLimits((v) => ({ ...v, tutor_daily_limit: Number(event.target.value) || 1 }))} className="mt-1" />
          </label>
          <label className="block text-xs font-semibold text-slate-700">Lượt tạo nội dung AI
            <Input type="number" min={1} max={1000} value={limits.generate_daily_limit} onChange={(event) => setLimits((v) => ({ ...v, generate_daily_limit: Number(event.target.value) || 1 }))} className="mt-1" />
          </label>
          <Button icon={Save} onClick={() => void saveLimits()} loading={saving} block>Lưu hạn mức</Button>
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <h2 className="mb-3 text-sm font-bold text-slate-900">Theo khóa học</h2>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs font-semibold text-slate-500"><th className="py-2">Khóa học</th><th>Lượt dùng</th><th>Lỗi</th><th className="text-right">AI</th></tr></thead>
          <tbody>
            {stats.courses.map((course) => (
              <tr key={course.id} className="border-t border-slate-100">
                <td className="py-2"><span className="font-semibold text-slate-800">{course.title}</span> {course.course_code && <span className="text-slate-500">({course.course_code})</span>}</td>
                <td>{course.calls}</td>
                <td>{course.errors}</td>
                <td className="text-right">
                  <Switch
                    checked={course.ai_enabled}
                    onChange={() => void toggleCourse(course)}
                    disabled={toggling === course.id}
                    label={<span className="sr-only">AI cho {course.title}</span>}
                    className="justify-end py-0"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
