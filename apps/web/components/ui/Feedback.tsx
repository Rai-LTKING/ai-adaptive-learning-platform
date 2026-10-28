'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Info, Lightbulb, RefreshCw, X, type LucideIcon } from 'lucide-react';
import { Button } from './Button';
import { cn } from './cn';

type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT: Record<AlertTone, { box: string; icon: LucideIcon; iconClass: string }> = {
  info: { box: 'bg-blue-50 text-blue-900', icon: Info, iconClass: 'text-blue-600' },
  success: { box: 'bg-emerald-50 text-emerald-900', icon: CheckCircle2, iconClass: 'text-emerald-600' },
  warning: { box: 'bg-amber-50 text-amber-900', icon: AlertTriangle, iconClass: 'text-amber-600' },
  danger: { box: 'bg-rose-50 text-rose-900', icon: AlertCircle, iconClass: 'text-rose-600' },
};

/** Thông báo 1 dòng; phần dài để trong "Chi tiết". Mỗi màn tối đa 1 cái. */
export function Alert({ tone = 'info', children, details, action, className, role }: { tone?: AlertTone; children: React.ReactNode; details?: React.ReactNode; action?: React.ReactNode; className?: string; role?: 'alert' | 'status' }) {
  const [open, setOpen] = useState(false);
  const style = ALERT[tone];
  const Icon = style.icon;
  return (
    <div role={role ?? (tone === 'danger' ? 'alert' : 'status')} className={cn('rounded-chip px-3.5 py-2.5 text-sm', style.box, className)}>
      <div className="flex items-start gap-2.5">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', style.iconClass)} aria-hidden />
        <div className="min-w-0 flex-1">{children}</div>
        {details ? (
          <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold underline-offset-2 hover:underline">
            Chi tiết
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden />
          </button>
        ) : null}
        {action}
      </div>
      {details && open ? <div className="mt-2 pl-[26px] text-xs leading-relaxed opacity-90">{details}</div> : null}
    </div>
  );
}

/** Trống: icon + tiêu đề ≤6 từ + 1 câu ≤12 từ + 1 nút. */
export function EmptyState({ icon: Icon, title, body, action, compact, className }: { icon: LucideIcon; title: string; body?: string; action?: React.ReactNode; compact?: boolean; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-2 py-6' : 'gap-3 py-12', className)}>
      <span className={cn('grid place-items-center rounded-full bg-slate-100 text-slate-500', compact ? 'h-10 w-10' : 'h-12 w-12')}>
        <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden />
      </span>
      <div>
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        {body ? <p className="mt-0.5 text-sm text-slate-500">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** Lỗi tải: nói chuyện gì xảy ra + nút thử lại. */
export function ErrorState({ message = 'Không tải được dữ liệu.', onRetry, compact, className }: { message?: string; onRetry?: () => void; compact?: boolean; className?: string }) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 text-center', compact ? 'py-6' : 'py-12', className)}>
      <span className="grid h-10 w-10 place-items-center rounded-full bg-rose-50 text-rose-600">
        <AlertCircle className="h-5 w-5" aria-hidden />
      </span>
      <p className="max-w-sm text-sm text-slate-600">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}

/** Khung chờ theo bố cục (không chữ "Đang tải…"). */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block rounded-control bg-slate-100 bg-[linear-gradient(90deg,transparent_0%,rgb(255_255_255/0.7)_50%,transparent_100%)] bg-[length:200%_100%] bg-no-repeat animate-shimmer', className)} />;
}

export function SkeletonList({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div role="status" aria-label="Đang tải" className={cn('space-y-3', className)}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-card border border-slate-100 bg-white p-4">
          <Skeleton className="h-10 w-10 rounded-chip" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

const HINT_KEY = (id: string) => `hint:${id}`;

/** Hướng dẫn thao tác chỉ hiện lần đầu; đóng thì nhớ trong localStorage. */
export function FirstUseHint({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    try {
      setVisible(window.localStorage.getItem(HINT_KEY(id)) !== '1');
    } catch {
      setVisible(true);
    }
  }, [id]);
  if (!visible) return null;
  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(HINT_KEY(id), '1');
    } catch {
      // Trình duyệt chặn lưu trữ: chỉ ẩn trong phiên này.
    }
  };
  return (
    <div role="note" className={cn('flex items-start gap-2.5 rounded-chip bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900', className)}>
      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" onClick={dismiss} aria-label="Đã hiểu, ẩn gợi ý" className="-mr-1 inline-grid h-6 w-6 shrink-0 place-items-center rounded-control text-brand-700 hover:bg-brand-100">
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

/** Nội dung mở/đóng (quy chế, tùy chọn nâng cao). */
export function Disclosure({ summary, children, defaultOpen = false, className }: { summary: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn('rounded-chip border border-slate-200', className)}>
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40">
        <span className="min-w-0">{summary}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-500 transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? <div className="border-t border-slate-100 px-3.5 py-3">{children}</div> : null}
    </div>
  );
}
