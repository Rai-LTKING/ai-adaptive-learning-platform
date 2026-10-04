'use client';

import React, { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { CHART, ENGAGEMENT_LEVEL_COLOR, heatColor } from './chart-theme';
import { ChartTooltipBox } from './AnalyticsParts';
import { ENGAGEMENT_LEVEL_LABEL, WEEKDAY_LABEL, formatMinutes } from '../../lib/analytics-format';
import type { DailyPoint, EngagementLevel, HeatmapCell, LessonFunnelRow, ScorePoint } from '../../lib/analytics-types';

const axisTick = { fontSize: 11, fill: CHART.inkMuted };

// ── Phân bố mức Engagement: một thanh xếp chồng 100%, có chú giải + nhãn số ─────────────
export function EngagementDistribution({ distribution }: { distribution: Record<EngagementLevel, number> }) {
  const [hover, setHover] = useState<EngagementLevel | null>(null);
  const order: EngagementLevel[] = ['HIGH', 'MEDIUM', 'LOW'];
  const total = order.reduce((sum, level) => sum + (distribution[level] ?? 0), 0);
  if (total === 0) return <p className="text-xs text-slate-400">Chưa có sinh viên.</p>;
  return (
    <div>
      <div className="flex h-6 w-full gap-[2px] rounded-md overflow-hidden" style={{ background: CHART.surface }}>
        {order.filter((level) => distribution[level] > 0).map((level) => (
          <div
            key={level}
            onMouseEnter={() => setHover(level)}
            onMouseLeave={() => setHover(null)}
            className="h-full transition-opacity first:rounded-l-md last:rounded-r-md"
            style={{ width: `${(distribution[level] / total) * 100}%`, background: ENGAGEMENT_LEVEL_COLOR[level], opacity: hover && hover !== level ? 0.45 : 1 }}
            title={`${ENGAGEMENT_LEVEL_LABEL[level]}: ${distribution[level]} sinh viên`}
          />
        ))}
      </div>
      <ul className="grid grid-cols-3 gap-2 mt-3">
        {order.map((level) => (
          <li key={level} className="text-xs" onMouseEnter={() => setHover(level)} onMouseLeave={() => setHover(null)}>
            <span className="inline-flex items-center gap-1.5 text-slate-500 font-bold">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: ENGAGEMENT_LEVEL_COLOR[level] }} /> {ENGAGEMENT_LEVEL_LABEL[level]}
            </span>
            <span className="block text-base font-black text-slate-900 tabular-nums">
              {distribution[level] ?? 0} <span className="text-[11px] font-bold text-slate-400">({Math.round(((distribution[level] ?? 0) / total) * 100)}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Phễu theo bài học: % sinh viên đã mở và đã hoàn thành từng bài ─────────────────────
export function LessonFunnelChart({ lessons, totalStudents }: { lessons: LessonFunnelRow[]; totalStudents: number }) {
  const data = useMemo(() => lessons.map((lesson, index) => ({
    ...lesson,
    label: `Bài ${index + 1}`,
  })), [lessons]);
  if (data.length === 0) return <p className="text-xs text-slate-400">Khóa học chưa có bài học.</p>;
  return (
    <div style={{ height: Math.max(160, data.length * 46 + 60) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid horizontal={false} stroke={CHART.grid} />
          <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={axisTick} axisLine={{ stroke: CHART.axis }} tickLine={false} />
          <YAxis type="category" dataKey="label" width={52} tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'rgba(11,11,11,0.04)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as LessonFunnelRow & { label: string };
              return (
                <ChartTooltipBox
                  title={`${row.label}: ${row.title}`}
                  rows={[
                    { label: 'Đã mở', value: `${row.viewed}/${totalStudents} (${row.view_rate}%)`, color: CHART.series1 },
                    { label: 'Hoàn thành', value: `${row.completed}/${totalStudents} (${row.completion_rate}%)`, color: CHART.series2 },
                    { label: 'Mở nhưng chưa xong', value: row.stuck },
                    ...(row.avg_video_watch_ratio !== null ? [{ label: 'Xem video TB', value: `${Math.round(row.avg_video_watch_ratio * 100)}%` }] : []),
                  ]}
                />
              );
            }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: CHART.inkSecondary }} formatter={(value) => <span style={{ color: CHART.inkSecondary }}>{value}</span>} />
          <Bar dataKey="view_rate" name="Đã mở" fill={CHART.series1} barSize={10} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="completion_rate" name="Hoàn thành" fill={CHART.series2} barSize={10} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Heatmap thứ × giờ (giờ Việt Nam) ──────────────────────────────────────────────
export function ActivityHeatmap({ cells, days }: { cells: HeatmapCell[]; days: number }) {
  const [hover, setHover] = useState<HeatmapCell | null>(null);
  const grid = useMemo(() => {
    const map = new Map(cells.map((cell) => [`${cell.dow}-${cell.hour}`, cell.events]));
    return { map, max: cells.reduce((max, cell) => Math.max(max, cell.events), 0) };
  }, [cells]);
  const hours = Array.from({ length: 24 }, (_, hour) => hour);
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[560px]">
          <div className="grid gap-[2px]" style={{ gridTemplateColumns: '28px repeat(24, minmax(0, 1fr))' }}>
            <span />
            {hours.map((hour) => (
              <span key={hour} className="text-[9px] text-center tabular-nums" style={{ color: CHART.inkMuted }}>{hour % 3 === 0 ? hour : ''}</span>
            ))}
            {[1, 2, 3, 4, 5, 6, 7].map((dow) => (
              <React.Fragment key={dow}>
                <span className="text-[10px] font-bold self-center" style={{ color: CHART.inkMuted }}>{WEEKDAY_LABEL[dow]}</span>
                {hours.map((hour) => {
                  const events = grid.map.get(`${dow}-${hour}`) ?? 0;
                  return (
                    <span
                      key={hour}
                      onMouseEnter={() => setHover({ dow, hour, events })}
                      onMouseLeave={() => setHover(null)}
                      className="h-5 rounded-[3px] outline-offset-1 hover:outline hover:outline-2 hover:outline-slate-900/40"
                      style={{ background: heatColor(events, grid.max) }}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-[11px] text-slate-500">
        <span>{hover ? <><b className="text-slate-900">{WEEKDAY_LABEL[hover.dow]}, {hover.hour}:00–{hover.hour}:59</b> · {hover.events} hoạt động</> : `Hoạt động của sinh viên trong ${days} ngày qua (giờ Việt Nam)`}</span>
        <span className="inline-flex items-center gap-1">
          Ít
          {[CHART.empty, CHART.blue[150], CHART.blue[350], CHART.blue[550], CHART.blue[650]].map((color) => (
            <span key={color} className="w-3 h-3 rounded-[3px]" style={{ background: color }} />
          ))}
          Nhiều
        </span>
      </div>
    </div>
  );
}

// ── Phút học thực theo ngày (một chuỗi, không cần chú giải) ───────────────────────────
export function DailyMinutesChart({ points, height = 160 }: { points: DailyPoint[]; height?: number }) {
  const data = points.map((point) => ({ ...point, label: `${point.date.slice(8, 10)}/${point.date.slice(5, 7)}` }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="label" tick={axisTick} axisLine={{ stroke: CHART.axis }} tickLine={false} interval={Math.max(0, Math.ceil(data.length / 7) - 1)} />
          <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'rgba(11,11,11,0.04)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as DailyPoint & { label: string };
              return (
                <ChartTooltipBox
                  title={row.label}
                  rows={[
                    { label: 'Học thực', value: formatMinutes(row.active_minutes), color: CHART.series1 },
                    { label: 'Hoạt động', value: row.events },
                    { label: 'Bài hoàn thành', value: row.lessons_completed },
                    { label: 'Bài nộp', value: row.submissions },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="active_minutes" name="Phút học" fill={CHART.series1} maxBarSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Diễn biến điểm (thang 10) ─────────────────────────────────────────────────────
export function ScoreTrendChart({ scores, height = 160 }: { scores: ScorePoint[]; height?: number }) {
  if (scores.length === 0) return <p className="text-xs text-slate-400">Chưa có điểm được công bố.</p>;
  const data = scores.map((score, index) => ({ ...score, index: index + 1 }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="index" tick={axisTick} axisLine={{ stroke: CHART.axis }} tickLine={false} tickFormatter={(v) => `#${v}`} />
          <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as ScorePoint;
              return <ChartTooltipBox title={row.title} rows={[{ label: 'Điểm', value: `${row.score_on_10}/10`, color: CHART.series1 }, { label: 'Ngày chấm', value: new Date(row.graded_at).toLocaleDateString('vi-VN') }]} />;
            }}
          />
          <Line type="monotone" dataKey="score_on_10" stroke={CHART.series1} strokeWidth={2} dot={{ r: 4, fill: CHART.series1, stroke: CHART.surface, strokeWidth: 2 }} activeDot={{ r: 6, stroke: CHART.surface, strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
