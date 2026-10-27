'use client';

import React, { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { Tone } from '@khoaluanlms/ui-semantics';
import { cn } from './cn';
import { TONE_CHIP } from './tone';

export function Card({ children, className, as: Tag = 'section', padded = true }: { children: React.ReactNode; className?: string; as?: 'section' | 'div' | 'article' | 'aside'; padded?: boolean }) {
  return <Tag className={cn('rounded-card border border-slate-200 bg-white', padded && 'p-5', className)}>{children}</Tag>;
}

/** Tiêu đề khối: tên ≤4 từ, hành động bên phải, không phụ đề. */
export function SectionHeader({ title, icon: Icon, action, count, className }: { title: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode; count?: number; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900">
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /> : null}
        <span className="truncate">{title}</span>
        {count != null ? <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold text-slate-600">{count}</span> : null}
      </h2>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Đầu trang: 1 H1 + hành động chính. `meta` là hàng chip nhỏ (không phải câu mô tả). */
export function PageHeader({ title, actions, meta, back, className }: { title: React.ReactNode; actions?: React.ReactNode; meta?: React.ReactNode; back?: React.ReactNode; className?: string }) {
  return (
    <header className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {back}
        <h1 className="text-2xl font-bold leading-tight text-slate-900 sm:text-[28px]">{title}</h1>
        {meta ? <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** Ô số liệu: icon nhỏ → số → nhãn. Là <button> khi bấm được (bộ lọc). */
export function StatTile({ label, value, icon: Icon, tone = 'neutral', onClick, active, hint, className }: { label: string; value: React.ReactNode; icon?: LucideIcon; tone?: Tone; onClick?: () => void; active?: boolean; hint?: string; className?: string }) {
  const body = (
    <>
      {Icon ? (
        <span className={cn('mb-2 inline-grid h-8 w-8 place-items-center rounded-control', TONE_CHIP[tone])}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      ) : null}
      <span className="block text-2xl font-bold leading-none text-slate-900">{value}</span>
      <span className="mt-1 block text-xs font-semibold text-slate-500">{label}</span>
    </>
  );
  const base = cn('rounded-card border bg-white p-4 text-left', active ? 'border-brand-500 ring-2 ring-brand-500/15' : 'border-slate-200', className);
  return onClick ? (
    <button type="button" title={hint} aria-pressed={active} onClick={onClick} className={cn(base, 'transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40')}>
      {body}
    </button>
  ) : (
    <div title={hint} className={base}>
      {body}
    </div>
  );
}

export interface TabItem<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

/** Tab: icon + nhãn ngắn + badge đếm; ←/→ để chuyển. */
export function Tabs<T extends string>({ value, onChange, items, className, label }: { value: T; onChange: (value: T) => void; items: ReadonlyArray<TabItem<T>>; className?: string; label?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    refs.current[next]?.focus();
    onChange(items[next].value);
  };
  return (
    <div role="tablist" aria-label={label} className={cn('-mb-px flex gap-1 overflow-x-auto border-b border-slate-200', className)}>
      {items.map((item, index) => {
        const active = item.value === value;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/40',
              active ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            {Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
            {item.label}
            {item.count != null ? <span className={cn('rounded-full px-1.5 text-xs', active ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600')}>{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Nhóm nút chọn 1 (thay thẻ lựa chọn dài). */
export function SegmentedControl<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon; hint?: string }>; label?: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex flex-wrap gap-1 rounded-chip bg-slate-100 p-1', className)}>
      {options.map((option) => {
        const active = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
              active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" aria-hidden /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
