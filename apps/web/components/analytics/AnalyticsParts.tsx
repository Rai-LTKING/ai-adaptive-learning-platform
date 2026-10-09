'use client';

import React from 'react';
import { AlertOctagon, AlertTriangle, Clock3, HelpCircle, ShieldCheck, type LucideIcon } from 'lucide-react';
import { CHART, ENGAGEMENT_LEVEL_COLOR } from './chart-theme';
import { ENGAGEMENT_COMPONENT_LABEL, ENGAGEMENT_LEVEL_LABEL } from '../../lib/analytics-format';
import type { EngagementComponent, EngagementLevel, RiskFactor, RiskLevel } from '../../lib/analytics-types';
import { RISK_LABEL, visibleFactors } from '../../lib/risk-format';

export function Card({ title, icon: Icon, action, children, className = '' }: {
  title?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {title && (
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              {Icon && <Icon className="w-4 h-4 text-brand-600" />} {title}
            </h3>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatTile({ label, value, sub, icon: Icon, live }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: LucideIcon; live?: boolean }) {
  return (
    <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex items-start gap-3 min-w-0">
      <span className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
          {label}
          {live && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-slate-600">
              <span className="relative flex w-2 h-2">
                <span className="absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping" style={{ background: CHART.status.good }} />
                <span className="relative inline-flex w-2 h-2 rounded-full" style={{ background: CHART.status.good }} />
              </span>
              Trực tiếp
            </span>
          )}
        </p>
        <p className="text-xl font-black text-slate-900 leading-tight mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-500 mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  );
}

export function EngagementBadge({ level, score }: { level: EngagementLevel; score?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: ENGAGEMENT_LEVEL_COLOR[level] }} />
      {score !== undefined && <span className="font-black text-slate-900 tabular-nums">{Math.round(score)}</span>}
      <span className="text-slate-500">{ENGAGEMENT_LEVEL_LABEL[level]}</span>
    </span>
  );
}

/** Thanh tiến độ: phần đã học + vạch tiến độ dự kiến + (tuỳ chọn) vạch trung bình lớp. */
export function ProgressMeter({ value, expected, classAverage, compact }: { value: number; expected?: number | null; classAverage?: number | null; compact?: boolean }) {
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  return (
    <div className={compact ? 'w-28' : 'w-full'}>
      <div className="relative h-2 rounded-full" style={{ background: CHART.blue[100] }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${clamp(value)}%`, background: CHART.blue[450] }} />
        {expected !== null && expected !== undefined && (
          <span className="absolute -top-1 -bottom-1 w-0.5 rounded" style={{ left: `calc(${clamp(expected)}% - 1px)`, background: CHART.ink }} title={`Tiến độ dự kiến ${expected}%`} />
        )}
        {classAverage !== null && classAverage !== undefined && (
          <span className="absolute -top-1 -bottom-1 w-0.5 rounded" style={{ left: `calc(${clamp(classAverage)}% - 1px)`, background: CHART.inkMuted }} title={`Trung bình lớp ${classAverage}%`} />
        )}
      </div>
      {!compact && (expected !== null && expected !== undefined || classAverage !== null && classAverage !== undefined) && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-1.5 rounded-full" style={{ background: CHART.blue[450] }} /> Đã học {Math.round(value)}%</span>
          {expected !== null && expected !== undefined && <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3" style={{ background: CHART.ink }} /> Dự kiến {expected}%</span>}
          {classAverage !== null && classAverage !== undefined && <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3" style={{ background: CHART.inkMuted }} /> TB lớp {classAverage}%</span>}
        </div>
      )}
    </div>
  );
}

const COMPONENT_TIPS: Record<string, string> = {
  regularity: 'Học đều hơn, ít nhất 3 ngày mỗi tuần.',
  time: 'Dành thêm thời gian học trên hệ thống (mục tiêu khoảng 2 giờ mỗi tuần).',
  content: 'Mở thêm bài học và tài liệu của khóa.',
  assessment: 'Nộp bài trước hạn để không bị tính trễ.',
  collaboration: 'Tham gia trao đổi, công việc trong nhóm học của lớp.',
};

/** Giải thích Engagement Score theo từng thành phần (công thức trong analytics-service). */
export function EngagementBreakdown({ components, showTips }: { components: EngagementComponent[] | null | undefined; showTips?: boolean }) {
  if (!components?.length) return <p className="text-xs text-slate-400">Chưa có dữ liệu.</p>;
  return (
    <ul className="space-y-3">
      {components.map((component) => {
        const pct = component.value === null ? null : Math.round(component.value * 100);
        return (
          <li key={component.key}>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-bold text-slate-700">{ENGAGEMENT_COMPONENT_LABEL[component.key]} <span className="font-medium text-slate-400">· {Math.round(component.weight * 100)}%</span></span>
              <span className="font-black text-slate-900 tabular-nums">{pct === null ? '—' : `${pct}%`}</span>
            </div>
            <div className="h-1.5 rounded-full mt-1.5" style={{ background: pct === null ? CHART.empty : CHART.blue[100] }}>
              {pct !== null && <div className="h-full rounded-full" style={{ width: `${pct}%`, background: CHART.blue[450] }} />}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {component.value === null ? `Không tính: ${component.detail}` : component.detail}
              {showTips && pct !== null && pct < 50 && <span className="text-slate-700"> — {COMPONENT_TIPS[component.key]}</span>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function WarningTag({ kind, days }: { kind: 'behind' | 'inactive'; days?: number | null }) {
  const config = kind === 'behind'
    ? { icon: AlertTriangle, color: CHART.status.serious, label: 'Chậm tiến độ' }
    : { icon: Clock3, color: CHART.status.warning, label: days === null || days === undefined ? 'Chưa hoạt động' : `${days} ngày không học` };
  const Icon = config.icon;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200 text-[10px] font-bold text-slate-700 whitespace-nowrap">
      <Icon className="w-3 h-3" style={{ color: config.color }} /> {config.label}
    </span>
  );
}

export function ChartTooltipBox({ title, rows }: { title: React.ReactNode; rows: Array<{ label: string; value: React.ReactNode; color?: string }> }) {
  return (
    <div className="rounded-xl bg-white border border-slate-200 shadow-lg px-3 py-2 text-[11px] min-w-[140px]">
      <p className="font-black text-slate-900 mb-1">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center justify-between gap-3 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            {row.color && <span className="w-2 h-2 rounded-full" style={{ background: row.color }} />} {row.label}
          </span>
          <span className="font-bold text-slate-900 tabular-nums">{row.value}</span>
        </p>
      ))}
    </div>
  );
}

const RISK_STYLE: Record<RiskLevel, { icon: LucideIcon; color: string }> = {
  HIGH: { icon: AlertOctagon, color: CHART.status.critical },
  MEDIUM: { icon: AlertTriangle, color: CHART.status.warning },
  LOW: { icon: ShieldCheck, color: CHART.status.good },
};

/** Mức nguy cơ: màu trạng thái luôn đi kèm biểu tượng + nhãn; rê chuột xem lý do. */
export function RiskBadge({ level, factors, compact }: { level: RiskLevel | null | undefined; factors?: RiskFactor[] | null; compact?: boolean }) {
  if (!level) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 whitespace-nowrap" title="Sinh viên học dưới 7 ngày hoặc chưa được tính">
        <HelpCircle className="w-3.5 h-3.5" /> {compact ? '—' : 'Chưa đủ dữ liệu'}
      </span>
    );
  }
  const { icon: Icon, color } = RISK_STYLE[level];
  const reasons = visibleFactors(factors).map((f) => `• ${f.text}`).join('\n');
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-800 whitespace-nowrap" title={reasons || undefined}>
      <Icon className="w-3.5 h-3.5" style={{ color }} /> {RISK_LABEL[level]}
    </span>
  );
}
