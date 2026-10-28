'use client';

import React from 'react';
import { Check } from 'lucide-react';
import type { Tone } from '@khoaluanlms/ui-semantics';
import { cn } from './cn';
import { TONE_SOLID, TONE_STROKE } from './tone';

const clamp = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

/** Thanh tiến độ mảnh; `marker` vẽ vạch mốc (dự kiến, yêu cầu, TB lớp). */
export function ProgressBar({ value, tone = 'primary', height = 6, marker, markerLabel, label, className }: { value: number; tone?: Tone; height?: number; marker?: number | null; markerLabel?: string; label?: string; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp(value))}
      aria-label={label}
      className={cn('relative w-full rounded-full bg-slate-100', className)}
      style={{ height }}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-300', TONE_SOLID[tone])} style={{ width: `${clamp(value)}%` }} />
      {marker != null ? <span title={markerLabel} className="absolute -top-1 w-0.5 rounded-full bg-slate-700" style={{ left: `calc(${clamp(marker)}% - 1px)`, height: height + 8 }} /> : null}
    </div>
  );
}

/** Vòng tiến độ; giữa vòng là số (hoặc `children`). */
export function ProgressRing({ value, size = 56, stroke = 6, tone = 'primary', label, children, marker }: { value: number; size?: number; stroke?: number; tone?: Tone; label?: string; children?: React.ReactNode; marker?: number | null }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamp(value) / 100);
  const markerAngle = marker != null ? (clamp(marker) / 100) * 2 * Math.PI - Math.PI / 2 : null;
  return (
    <span role="img" aria-label={label ?? `${Math.round(clamp(value))}%`} className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} className="fill-none stroke-slate-100" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn('fill-none transition-[stroke-dashoffset] duration-[400ms]', TONE_STROKE[tone])}
        />
      </svg>
      {markerAngle != null ? (
        <span
          aria-hidden
          className="absolute h-2 w-0.5 rounded-full bg-slate-800"
          style={{
            left: size / 2 + radius * Math.cos(markerAngle) - 1,
            top: size / 2 + radius * Math.sin(markerAngle) - 4,
            transform: `rotate(${(markerAngle * 180) / Math.PI + 90}deg)`,
          }}
        />
      ) : null}
      <span className="absolute inset-0 grid place-items-center text-center text-xs font-bold text-slate-900">{children ?? `${Math.round(clamp(value))}%`}</span>
    </span>
  );
}

export interface Segment<K extends string = string> {
  key: K;
  label: string;
  value: number;
  tone: Tone;
}

/**
 * Thanh nhiều đoạn có chú giải. Khi có `onSelect`, mỗi đoạn và mỗi mục chú giải là nút lọc
 * (vd. kết quả import: thêm mới / đã có / không tìm thấy).
 */
export function SegmentedBar<K extends string>({ segments, selected, onSelect, height = 8, showLegend = true, className }: { segments: Segment<K>[]; selected?: K | null; onSelect?: (key: K | null) => void; height?: number; showLegend?: boolean; className?: string }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value), 0);
  return (
    <div className={cn('w-full', className)}>
      <div className="flex w-full gap-0.5 overflow-hidden rounded-full bg-slate-100" style={{ height }}>
        {total > 0
          ? segments
              .filter((segment) => segment.value > 0)
              .map((segment) => (
                <span
                  key={segment.key}
                  title={`${segment.label}: ${segment.value}`}
                  className={cn('h-full transition-opacity', TONE_SOLID[segment.tone], selected && selected !== segment.key && 'opacity-30')}
                  style={{ width: `${(segment.value / total) * 100}%` }}
                />
              ))
          : null}
      </div>
      {showLegend ? (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {segments.map((segment) => {
            const active = selected === segment.key;
            const content = (
              <>
                <span className={cn('h-2 w-2 rounded-full', TONE_SOLID[segment.tone])} aria-hidden />
                <span>{segment.label}</span>
                <span className="font-bold text-slate-900">{segment.value}</span>
              </>
            );
            return onSelect ? (
              <button
                key={segment.key}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? null : segment.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
                  active && 'bg-slate-900 text-white hover:bg-slate-800 [&_.font-bold]:text-white',
                )}
              >
                {content}
              </button>
            ) : (
              <span key={segment.key} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                {content}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Bài nộp: đã chấm / chờ chấm / chưa nộp — dùng như bộ lọc. */
export function StackedProgress<K extends string>(props: { segments: Segment<K>[]; selected?: K | null; onSelect?: (key: K | null) => void; className?: string }) {
  return <SegmentedBar height={10} {...props} />;
}

/** Các bước tuần tự (đăng ký → OTP, chờ duyệt…). */
export function Stepper({ steps, current, className }: { steps: string[]; current: number; className?: string }) {
  return (
    <ol className={cn('flex items-center gap-2', className)}>
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={step} className="flex min-w-0 flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span
              className={cn(
                'inline-grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold',
                done ? 'bg-emerald-600 text-white' : active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : index + 1}
            </span>
            <span className={cn('truncate text-xs font-semibold', active ? 'text-slate-900' : 'text-slate-500')}>{step}</span>
            {index < steps.length - 1 ? <span className={cn('h-px flex-1', done ? 'bg-emerald-300' : 'bg-slate-200')} aria-hidden /> : null}
          </li>
        );
      })}
    </ol>
  );
}
