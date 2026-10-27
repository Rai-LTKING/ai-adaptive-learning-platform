'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, type LucideIcon } from 'lucide-react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-rose-600 text-white hover:bg-rose-700',
  soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-sm gap-2',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  /** Icon đặt sau chữ (vd. mũi tên "Tiếp"). */
  trailingIcon?: LucideIcon;
  loading?: boolean;
  block?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon: Icon, trailingIcon: Trailing, loading, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-control font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT[variant],
        SIZE[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
      {children}
      {Trailing && !loading ? <Trailing className="h-4 w-4 shrink-0" aria-hidden /> : null}
    </button>
  );
});

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon;
  /** Bắt buộc: dùng làm aria-label và tooltip. */
  label: string;
  /** Phím tắt hiển thị trong tooltip. */
  shortcut?: string;
  tone?: 'neutral' | 'danger' | 'primary';
  size?: 'sm' | 'md';
  active?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, shortcut, tone = 'neutral', size = 'md', active, className, type = 'button', ...rest },
  ref,
) {
  const toneClass =
    tone === 'danger' ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-600' : tone === 'primary' ? 'text-brand-600 hover:bg-brand-50' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-8 w-8' : 'h-10 w-10',
        active ? 'bg-brand-50 text-brand-700' : toneClass,
        className,
      )}
      {...rest}
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
});

export interface SplitButtonItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
}

/** Nút chính + menu các hành động liên quan ("Thêm người dùng ▾"). */
export function SplitButton({ label, icon, onClick, items, menuLabel = 'Thêm lựa chọn' }: { label: string; icon?: LucideIcon; onClick: () => void; items: SplitButtonItem[]; menuLabel?: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <Button icon={icon} onClick={onClick} className="rounded-r-none">
        {label}
      </Button>
      <button
        type="button"
        aria-label={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-grid h-10 w-9 place-items-center rounded-r-control border-l border-brand-500 bg-brand-600 text-white hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 min-w-[200px] overflow-hidden rounded-chip border border-slate-200 bg-white py-1 shadow-lg">
          {items.map(({ label: itemLabel, icon: ItemIcon, onSelect }) => (
            <button
              key={itemLabel}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
            >
              {ItemIcon ? <ItemIcon className="h-4 w-4 text-slate-500" aria-hidden /> : null}
              {itemLabel}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** Menu "⋯" cho hành động phụ của một dòng/thẻ. */
export function ActionMenu({ items, label = 'Thêm hành động', trigger: Trigger }: { items: MenuItem[]; label?: string; trigger: LucideIcon }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <IconButton icon={Trigger} label={label} size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)} />
      {open ? (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 min-w-[180px] overflow-hidden rounded-chip border border-slate-200 bg-white py-1 shadow-lg">
          {items.map(({ label: itemLabel, icon: ItemIcon, onSelect, danger, disabled }) => (
            <button
              key={itemLabel}
              type="button"
              role="menuitem"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onSelect();
              }}
              className={cn(
                'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none disabled:opacity-40',
                danger ? 'text-rose-600' : 'text-slate-700',
              )}
            >
              {ItemIcon ? <ItemIcon className={cn('h-4 w-4', danger ? 'text-rose-500' : 'text-slate-500')} aria-hidden /> : null}
              {itemLabel}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
