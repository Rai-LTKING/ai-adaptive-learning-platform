'use client';

import React, { useEffect, useState } from 'react';
import { BellRing, Check, EyeOff, Loader2, MessageSquareText, PhoneCall, ShieldAlert, StickyNote } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchAnalytics } from '../../lib/analytics-api';
import { formatRelativeTime } from '../../lib/analytics-format';
import type { InterventionAction, RiskHistoryPoint, RiskIntervention, StudentMetrics } from '../../lib/analytics-types';
import { INTERVENTION_LABEL, RISK_LABEL, formatPercent, reminderTemplate, visibleFactors } from '../../lib/risk-format';
import { CHART } from './chart-theme';
import { ChartTooltipBox, RiskBadge } from './AnalyticsParts';

const ACTIONS: Array<{ action: InterventionAction; label: string; icon: typeof BellRing; hint: string }> = [
  { action: 'REMINDER_SENT', label: 'Gửi nhắc nhở', icon: BellRing, hint: 'Sinh viên nhận thông báo ngay (tối đa 1 lần/ngày). Không nhắc tới mức hay xác suất nguy cơ.' },
  { action: 'CONTACTED', label: 'Đã liên hệ', icon: PhoneCall, hint: 'Ghi nhận đã trao đổi trực tiếp với sinh viên (ghi chú không bắt buộc).' },
  { action: 'NOTE', label: 'Ghi chú', icon: StickyNote, hint: 'Ghi chú nội bộ, sinh viên không thấy.' },
  { action: 'DISMISSED', label: 'Bỏ qua', icon: EyeOff, hint: 'Bắt buộc ghi lý do. Không cảnh báo lại trong 7 ngày trừ khi mức nguy cơ tăng.' },
];
const ACTION_ICON: Record<InterventionAction, typeof BellRing> = { REMINDER_SENT: BellRing, CONTACTED: PhoneCall, NOTE: StickyNote, DISMISSED: EyeOff };

/** Nguy cơ, diễn biến và quy trình can thiệp của 1 sinh viên (chỉ giảng viên / admin). */
export default function StudentRiskPanel({ courseId, courseTitle, studentId, studentName, metrics, version }: {
  courseId: string;
  courseTitle: string;
  studentId: string;
  studentName: string;
  metrics: StudentMetrics | null;
  version: string;
}) {
  const [history, setHistory] = useState<RiskHistoryPoint[] | null>(null);
  const [interventions, setInterventions] = useState<RiskIntervention[]>([]);
  const [form, setForm] = useState<{ action: InterventionAction; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAnalytics<{ history: RiskHistoryPoint[]; interventions: RiskIntervention[] }>(`/courses/${courseId}/students/${studentId}/risk`)
      .then((data) => {
        if (cancelled) return;
        setHistory(data.history);
        setInterventions(data.interventions);
      })
      .catch(() => { if (!cancelled) setHistory([]); });
    return () => { cancelled = true; };
  }, [courseId, studentId, version]);

  const factors = visibleFactors(metrics?.risk_factors);
  const level = metrics?.risk_level ?? null;

  const open = (action: InterventionAction) => {
    setMessage(null);
    setForm({ action, text: action === 'REMINDER_SENT' ? reminderTemplate(studentName, courseTitle, metrics?.risk_factors) : '' });
  };

  const submit = async () => {
    if (!form) return;
    setSaving(true);
    setMessage(null);
    try {
      const body = form.action === 'REMINDER_SENT' ? { action: form.action, message: form.text } : { action: form.action, note: form.text || undefined };
      const data = await fetchAnalytics<{ intervention: RiskIntervention }>(`/courses/${courseId}/students/${studentId}/interventions`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setInterventions((list) => (list.some((i) => i.id === data.intervention.id) ? list : [data.intervention, ...list]));
      setMessage({ ok: true, text: form.action === 'REMINDER_SENT' ? 'Đã gửi nhắc nhở tới sinh viên.' : `Đã lưu: ${INTERVENTION_LABEL[form.action].toLowerCase()}.` });
      setForm(null);
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || 'Không lưu được, vui lòng thử lại.' });
    } finally {
      setSaving(false);
    }
  };

  // Các lần tính trong cùng ngày (bấm "Tính lại", sau khi chấm điểm) thì hiện giờ thay vì ngày.
  const spanDays = history && history.length > 1
    ? (new Date(history[history.length - 1].computed_at).getTime() - new Date(history[0].computed_at).getTime()) / 86_400_000
    : 0;
  const chart = (history ?? []).map((point) => ({
    time: spanDays < 2
      ? new Date(point.computed_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      : new Date(point.computed_at).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
    at: point.computed_at,
    dropout: Math.round(point.dropout_risk_score * 100),
    performance: point.performance_risk_score === null ? null : Math.round(point.performance_risk_score * 100),
    level: point.risk_level,
  }));
  const formConfig = form ? ACTIONS.find((a) => a.action === form.action)! : null;
  const canSubmit = form && (form.action === 'REMINDER_SENT' ? form.text.trim().length >= 10 : form.action === 'DISMISSED' || form.action === 'NOTE' ? form.text.trim().length >= 5 : true);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 text-brand-600" /> Cảnh báo sớm</h3>
        <RiskBadge level={level} factors={metrics?.risk_factors} />
      </div>

      {level ? (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{formatPercent(metrics?.dropout_risk)}</p><p className="text-[10px] text-slate-500">Khả năng bỏ học</p></div>
            <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{formatPercent(metrics?.performance_risk)}</p><p className="text-[10px] text-slate-500">Khả năng trượt môn</p></div>
            <div className="p-2 rounded-xl bg-slate-50"><p className="text-sm font-black text-slate-900">{metrics?.projected_completion == null ? '—' : `${Math.round(metrics.projected_completion)}%`}</p><p className="text-[10px] text-slate-500">Dự kiến hoàn thành</p></div>
          </div>
          {factors.length > 0 && (
            <ul className="space-y-1">
              {factors.map((factor) => (
                <li key={factor.code} className="text-xs text-slate-700 flex gap-2"><span className="text-slate-400">•</span>{factor.text}</li>
              ))}
            </ul>
          )}
          <p className="text-[10px] text-slate-400">
            Xác suất đã hiệu chỉnh từ mô hình huấn luyện trên OULAD; chỉ là tín hiệu hỗ trợ, sinh viên không thấy mục này.
            {metrics?.risk_updated_at && ` Cập nhật ${formatRelativeTime(metrics.risk_updated_at).toLowerCase()}.`}
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-500">Chưa đủ dữ liệu để đánh giá (sinh viên cần học ít nhất 7 ngày).</p>
      )}

      {chart.length >= 2 && (
        <div style={{ height: 150 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 6, right: 8, bottom: 0, left: -22 }}>
              <CartesianGrid vertical={false} stroke={CHART.grid} />
              <XAxis dataKey="time" tick={{ fontSize: 10, fill: CHART.inkMuted }} axisLine={{ stroke: CHART.axis }} tickLine={false} minTickGap={16} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fontSize: 10, fill: CHART.inkMuted }} axisLine={false} tickLine={false} unit="%" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as (typeof chart)[number];
                  return (
                    <ChartTooltipBox
                      title={new Date(row.at).toLocaleString('vi-VN')}
                      rows={[
                        { label: 'Bỏ học', value: `${row.dropout}%`, color: CHART.series1 },
                        { label: 'Trượt môn', value: row.performance === null ? '—' : `${row.performance}%`, color: CHART.series2 },
                        { label: 'Mức', value: RISK_LABEL[row.level] },
                      ]}
                    />
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line name="Bỏ học" type="monotone" dataKey="dropout" stroke={CHART.series1} strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
              <Line name="Trượt môn" type="monotone" dataKey="performance" stroke={CHART.series2} strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {ACTIONS.map(({ action, label, icon: Icon }) => (
          <button
            key={action}
            type="button"
            onClick={() => open(action)}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 ${form?.action === action ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {form && formConfig && (
        <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <p className="text-[11px] text-slate-500">{formConfig.hint}</p>
          <textarea
            value={form.text}
            onChange={(event) => setForm({ ...form, text: event.target.value })}
            rows={form.action === 'REMINDER_SENT' ? 4 : 2}
            maxLength={1000}
            placeholder={form.action === 'DISMISSED' ? 'Lý do bỏ qua (ví dụ: sinh viên đã xin nghỉ ốm, đã trao đổi)...' : form.action === 'CONTACTED' ? 'Nội dung trao đổi (không bắt buộc)' : 'Nội dung'}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 rounded-xl text-[11px] font-bold text-slate-600 hover:bg-white">Hủy</button>
            <button type="button" disabled={!canSubmit || saving} onClick={() => void submit()} className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} {form.action === 'REMINDER_SENT' ? 'Gửi' : 'Lưu'}
            </button>
          </div>
        </div>
      )}
      {message && <p className={`text-[11px] font-bold ${message.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{message.text}</p>}

      <div>
        <p className="text-[11px] font-black text-slate-700 mb-1.5 flex items-center gap-1.5"><MessageSquareText className="w-3.5 h-3.5" /> Lịch sử xử lý</p>
        {interventions.length === 0 ? (
          <p className="text-[11px] text-slate-400">Chưa có thao tác nào.</p>
        ) : (
          <ol className="space-y-2">
            {interventions.map((item) => {
              const Icon = ACTION_ICON[item.action];
              return (
                <li key={item.id} className="flex gap-2 text-[11px]">
                  <Icon className="w-3.5 h-3.5 mt-0.5 text-slate-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-slate-800"><span className="font-bold">{INTERVENTION_LABEL[item.action]}</span> · {item.instructor.full_name} · <span className="text-slate-500">{formatRelativeTime(item.created_at)}</span></p>
                    {item.note && <p className="text-slate-600 whitespace-pre-line break-words">{item.note}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
