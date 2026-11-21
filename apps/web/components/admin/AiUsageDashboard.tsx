'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bot, Loader2, RefreshCw, Save, ThumbsDown, ThumbsUp } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { fetchAi } from '../../lib/ai-api';
import { compactNumber, featureLabel, percent, pivotDaily, type AiDailyRow, type AiLlmConfig } from '../../lib/ai-admin';
import AiServerConfigPanel from './AiServerConfigPanel';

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
  llm?: AiLlmConfig;
}

const COLORS = ['#7c3aed', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#14b8a6', '#ec4899'];
const KIND_LABELS: Record<string, string> = { SUMMARY: 'Tóm tắt', NOTES: 'Ghi chú', QUIZ_DRAFT: 'Câu hỏi quiz', QUIZ_BLUEPRINT: 'Ma trận đề', PRACTICE_SET: 'Kho luyện tập', FLASHCARD_SET: 'Bộ thẻ' };

/** Mục "Thống kê AI" trong /admin: lượt dùng theo ngày và chức năng, token, lỗi, độ trễ, 👍/👎, hạn mức, bật/tắt AI theo khóa. */
export default function AiUsageDashboard() {
  const [days, setDays] = useState(14);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [limits, setLimits] = useState({ tutor_daily_limit: 50, generate_daily_limit: 20 });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAi<Stats>(`/admin/stats?days=${days}`);
      setStats(data);
      setLimits(data.limits);
    } catch (err: any) {
      setError(err.message || 'Không tải được thống kê AI (ai-service có đang chạy?).');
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
    setMessage(null);
    try {
      const data = await fetchAi<{ limits: Stats['limits'] }>('/admin/settings', { method: 'PUT', body: JSON.stringify(limits) });
      setLimits(data.limits);
      setMessage('Đã lưu hạn mức. Áp dụng cho các lượt hỏi tiếp theo (tối đa sau 1 phút).');
    } catch (err: any) {
      setMessage(err.message || 'Không lưu được hạn mức.');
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
      setMessage(err.message || 'Không đổi được trạng thái AI của khóa.');
    } finally {
      setToggling(null);
    }
  };

  if (loading && !stats) {
    return (
      <div className="space-y-6">
        <AiServerConfigPanel onConfigChanged={() => void load()} />
        <p className="text-sm text-slate-500 py-10 text-center">
          <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Đang tải thống kê AI...
        </p>
      </div>
    );
  }
  if (error && !stats) {
    return (
      <div className="space-y-6">
        <AiServerConfigPanel onConfigChanged={() => void load()} />
        <div className="bg-rose-50 border border-rose-200 rounded-3xl p-5 text-center space-y-2">
          <p className="text-sm font-bold text-rose-700">{error}</p>
          <p className="text-xs text-rose-600">
            Bạn có thể đổi sang địa chỉ AI Server dự phòng ở bảng trên rồi bấm <strong>Đổi sang AI Server này</strong> để kết nối lại ngay.
          </p>
        </div>
      </div>
    );
  }
  if (!stats) return null;

  const { summary } = stats;
  const cards = [
    { label: `Lượt dùng AI (${stats.days} ngày)`, value: compactNumber(summary.calls) },
    { label: 'Tỷ lệ lỗi', value: percent(summary.error_rate), hint: `${summary.errors} lượt lỗi / sai định dạng` },
    { label: 'Token (vào / ra)', value: `${compactNumber(summary.prompt_tokens)} / ${compactNumber(summary.completion_tokens)}` },
    { label: 'Hài lòng (👍 / tổng đánh giá)', value: percent(summary.satisfaction), hint: `${summary.feedback_up} 👍 · ${summary.feedback_down} 👎 / ${summary.tutor_answers} câu trả lời` },
  ];

  return (
    <div className="space-y-6">
      <AiServerConfigPanel initialLlm={stats.llm} onConfigChanged={() => void load()} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Bot className="w-5 h-5 text-violet-600" /> Thống kê AI</h2>
        <div className="flex items-center gap-2">
          <select value={days} onChange={(event) => setDays(Number(event.target.value))} className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold">
            {[7, 14, 30, 90].map((value) => <option key={value} value={value}>{value} ngày</option>)}
          </select>
          <button type="button" onClick={() => void load()} className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50" aria-label="Tải lại">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((card) => (
          <div key={card.label} className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-xs font-bold text-slate-500">{card.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{card.value}</p>
            {card.hint && <p className="text-xs text-slate-500 mt-0.5">{card.hint}</p>}
          </div>
        ))}
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-5">
        <p className="text-sm font-bold text-slate-900 mb-3">Số lượt mỗi ngày theo chức năng</p>
        {chart.features.length === 0 ? <p className="text-xs text-slate-500">Chưa có lượt dùng AI trong khoảng thời gian này.</p> : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart.data}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value: number, name: string) => [value, featureLabel(name)]} />
                <Legend formatter={(value: string) => featureLabel(value)} wrapperStyle={{ fontSize: 11 }} />
                {chart.features.map((feature, index) => <Bar key={feature} dataKey={feature} stackId="calls" fill={COLORS[index % COLORS.length]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="bg-white rounded-3xl border border-slate-200 p-5 overflow-x-auto">
          <p className="text-sm font-bold text-slate-900 mb-3">Theo chức năng</p>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500"><th className="py-2">Chức năng</th><th>Lượt</th><th>Người dùng</th><th>Token vào/ra</th><th>Lỗi</th><th>Độ trễ TB</th></tr></thead>
            <tbody>
              {stats.features.map((row) => (
                <tr key={row.feature} className="border-t border-slate-100">
                  <td className="py-2 font-bold text-slate-800">{featureLabel(row.feature)}</td>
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
              Tác vụ sinh nội dung: {stats.generation.map((row) => `${KIND_LABELS[row.kind] || row.kind} ${row.status} ${row.n}`).join(' · ')}
            </p>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
          <p className="text-sm font-bold text-slate-900">Hạn mức mỗi sinh viên / ngày</p>
          <label className="block text-xs font-bold text-slate-600">Câu hỏi AI Tutor
            <input type="number" min={1} max={1000} value={limits.tutor_daily_limit} onChange={(event) => setLimits((v) => ({ ...v, tutor_daily_limit: Number(event.target.value) || 1 }))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </label>
          <label className="block text-xs font-bold text-slate-600">Lượt tạo nội dung AI mới (ghi chú, thẻ, câu luyện tập)
            <input type="number" min={1} max={1000} value={limits.generate_daily_limit} onChange={(event) => setLimits((v) => ({ ...v, generate_daily_limit: Number(event.target.value) || 1 }))} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
          </label>
          <p className="text-xs text-slate-500">Giảng viên không bị giới hạn.</p>
          <button type="button" onClick={() => void saveLimits()} disabled={saving} className="w-full px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Lưu hạn mức
          </button>
          {message && <p className="text-xs text-slate-600">{message}</p>}
          <p className="text-xs text-slate-500 flex items-center gap-2 pt-1"><ThumbsUp className="w-3.5 h-3.5 text-emerald-600" /> {summary.feedback_up} <ThumbsDown className="w-3.5 h-3.5 text-rose-600 ml-2" /> {summary.feedback_down}</p>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-5 overflow-x-auto">
        <p className="text-sm font-bold text-slate-900 mb-3">AI theo khóa học</p>
        <table className="w-full text-xs">
          <thead><tr className="text-left text-slate-500"><th className="py-2">Khóa học</th><th>Lượt dùng</th><th>Lỗi</th><th className="text-right">AI</th></tr></thead>
          <tbody>
            {stats.courses.map((course) => (
              <tr key={course.id} className="border-t border-slate-100">
                <td className="py-2"><span className="font-bold text-slate-800">{course.title}</span> {course.course_code && <span className="text-slate-500">({course.course_code})</span>}</td>
                <td>{course.calls}</td>
                <td>{course.errors}</td>
                <td className="text-right">
                  <button type="button" onClick={() => void toggleCourse(course)} disabled={toggling === course.id}
                    className={`px-3 py-1 rounded-lg text-xs font-bold ${course.ai_enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {toggling === course.id ? '...' : course.ai_enabled ? 'Đang bật' : 'Đang tắt'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
