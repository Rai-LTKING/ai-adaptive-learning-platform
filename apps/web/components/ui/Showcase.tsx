'use client';

/**
 * Thành phần trình bày cho giao diện "học đường tươi sáng" (docs/ui/STYLE.md §4): dải tab viên thuốc, ô số liệu,
 * lớp trang trí hero và vỏ thẻ khóa học. Chỉ lo phần nhìn; bố cục bên trong do trang tự quyết qua `className`/`children`.
 */
import React, { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from './cn';
import { TONE_CHIP, type Tone } from './tone';
import { nbsp } from '../../lib/text-fit';
import { Skeleton } from './Feedback';

export type ShowTone = Tone | 'accent';

const ICON_TILE: Record<ShowTone, string> = {
  ...TONE_CHIP,
  accent: 'bg-accent-soft text-accent-strong',
};

/** Bề mặt thẻ nội dung: bo 24px, bóng mềm, nhấc 2px khi rê chuột. */
export const cardSurface =
  'bg-white rounded-3xl border border-slate-200/80 shadow-card transition-ui duration-200 hover:-translate-y-0.5 hover:shadow-card-hover hover:border-slate-300/80';

export interface PillTabItem<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  count?: number | null;
}

/**
 * Dải tab nền tối kiểu viên thuốc: không bao giờ xuống dòng (cuộn ngang khi chật), ←/→ để chuyển, badge đếm.
 * Dùng thay các dải tab `bg-slate-900` viết tay ở trang sinh viên, giảng viên, quản trị và khóa học.
 */
export function PillTabs<T extends string>({ value, onChange, items, label, className, size = 'md' }: { value: T; onChange: (value: T) => void; items: ReadonlyArray<PillTabItem<T>>; label?: string; className?: string; size?: 'sm' | 'md' }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    refs.current[next]?.focus();
    onChange(items[next].value);
  };
  return (
    <div role="tablist" aria-label={label} className={cn('flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs [scrollbar-width:none]', className)}>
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
              'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl font-bold transition-ui duration-200',
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm',
              active ? 'bg-slate-900 text-white shadow-md shadow-slate-900/15' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {Icon ? <Icon className={cn('h-4 w-4', active ? 'text-white' : 'text-slate-400')} aria-hidden /> : null}
            {item.label}
            {item.count != null ? (
              <span className={cn('rounded-full px-1.5 py-0.5 text-xs leading-none tabular-nums', active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600')}>{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Nhịp nhẹ một lần khi giá trị đổi (không chạy ở lần hiển thị đầu). */
function usePulseOnChange(value: unknown) {
  const first = useRef(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setTick((t) => t + 1);
  }, [value]);
  return tick;
}

/**
 * Ô số liệu: icon tile tô màu, số lớn không bao giờ tách khỏi đơn vị, nhãn tối đa 2 dòng.
 * Có `onClick` thì là `<button>` (dùng được bằng bàn phím); `dark` cho nền hero tối.
 */
export function StatCard({
  icon: Icon,
  label,
  value,
  unit,
  hint,
  tone = 'primary',
  onClick,
  active,
  dark,
  className,
}: {
  icon?: LucideIcon;
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
  tone?: ShowTone;
  onClick?: () => void;
  active?: boolean;
  dark?: boolean;
  className?: string;
}) {
  const tick = usePulseOnChange(value);
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className={cn('min-w-0 text-xs font-semibold leading-snug line-clamp-2', dark ? 'text-indigo-200' : 'text-slate-500')}>{label}</span>
        {Icon ? (
          <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', dark ? 'bg-white/10 text-amber-300' : ICON_TILE[tone])}>
            <Icon className="h-5 w-5" aria-hidden />
          </span>
        ) : null}
      </span>
      <span key={tick} className={cn('mt-1 flex items-baseline gap-1 whitespace-nowrap tabular-nums', tick ? 'animate-count-pulse origin-left' : '')}>
        <span className={cn('text-2xl font-bold leading-none', dark ? 'text-white' : 'text-slate-900')}>{typeof value === 'string' ? nbsp(value) : value}</span>
        {unit ? <span className={cn('text-sm font-semibold', dark ? 'text-indigo-200' : 'text-slate-500')}>{unit}</span> : null}
      </span>
      {hint ? <span className={cn('mt-1 block truncate text-xs', dark ? 'text-indigo-300' : 'text-slate-500')}>{nbsp(hint)}</span> : null}
    </>
  );
  const base = cn(
    'flex min-w-0 flex-col rounded-2xl p-4 text-left sm:p-5',
    dark ? 'border border-white/10 bg-white/5 backdrop-blur-sm' : 'border bg-white shadow-card',
    !dark && (active ? 'border-brand-500 ring-2 ring-brand-500/15' : 'border-slate-200/80'),
    className,
  );
  return onClick ? (
    <button type="button" title={hint} aria-pressed={active} onClick={onClick} className={cn(base, 'transition-ui duration-200 hover:-translate-y-0.5 hover:shadow-card-hover')}>
      {body}
    </button>
  ) : (
    <div title={hint} className={base}>
      {body}
    </div>
  );
}

/**
 * Lớp trang trí cho hero nền tối: hoạ tiết chấm + vệt amber mờ ở góc phải. Đặt làm con đầu tiên của khối `relative overflow-hidden`.
 */
export function HeroBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <div className="absolute inset-0 bg-dots bg-dot-grid opacity-[0.08]" />
      <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-400/25 blur-3xl" />
      <div className="absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" />
    </div>
  );
}

/** Ảnh bìa khóa học: phóng nhẹ khi rê thẻ (`group`), lớp tối dưới đáy để chữ trên ảnh đọc được. */
export function CourseCover({ src, alt, badge, topLeft, className }: { src?: string | null; alt: string; badge?: React.ReactNode; topLeft?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('relative w-full overflow-hidden bg-gradient-to-br from-brand-100 to-violet-100', className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      ) : null}
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-slate-900/35 to-transparent" />
      {topLeft ? <div className="absolute left-3 top-3 max-w-[70%]">{topLeft}</div> : null}
      {badge ? <div className="absolute right-3 top-3">{badge}</div> : null}
    </div>
  );
}

/** Chip nhỏ đặt trên ảnh bìa (danh mục, cấp độ). */
export function CoverChip({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <span className={cn('inline-block max-w-full truncate whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold shadow-sm backdrop-blur-md', dark ? 'bg-slate-900/80 text-white' : 'bg-white/90 text-slate-700')}>
      {children}
    </span>
  );
}

/** Thanh tiến độ của thẻ khóa học: brand → violet; đủ 100% chuyển màu success. */
export function CourseProgress({ value, label = 'Tiến độ hoàn thành' }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const done = pct >= 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs font-bold">
        <span className="min-w-0 truncate text-slate-600">{label}</span>
        <span className={cn('shrink-0 tabular-nums', done ? 'text-emerald-600' : 'text-brand-600')}>{pct}%</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={cn('h-full rounded-full transition-bar duration-[400ms]', done ? 'bg-emerald-500' : 'bg-gradient-to-r from-brand-600 to-violet-500')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Khung chờ dạng lưới thẻ (ảnh bìa + 3 dòng), giữ đúng chỗ của danh sách khóa học khi đang tải. */
export function SkeletonCards({ count = 3, className, label = 'Đang tải' }: { count?: number; className?: string; label?: string }) {
  return (
    <div role="status" aria-label={label} className={cn('grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3', className)}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
          <Skeleton className="h-40 rounded-none" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-2 w-full rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Khung chờ cả trang chi tiết: đầu trang + dải tab + 2 khối nội dung. */
export function SkeletonPage({ label = 'Đang tải' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
        <Skeleton className="h-24 w-24 shrink-0 rounded-2xl" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>
      <Skeleton className="h-11 w-full max-w-xl rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-3xl lg:col-span-2" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    </div>
  );
}
