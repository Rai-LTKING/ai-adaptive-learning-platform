'use client';

import React, { useId } from 'react';
import { Check, Circle } from 'lucide-react';
import { passwordRules } from '@khoaluanlms/ui-semantics';
import { cn } from './cn';

export const inputClass =
  'h-10 w-full rounded-control border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-rose-500/20';

interface FieldRenderProps {
  id: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/**
 * Nhãn luôn hiện + ô nhập + lỗi (hiện khi rời ô, do form quyết định) hoặc 1 hint ngắn.
 * `children` nhận props để gắn id/aria cho ô nhập.
 */
export function Field({ label, hint, error, optional, info, className, children }: { label: React.ReactNode; hint?: React.ReactNode; error?: string | null; optional?: boolean; info?: React.ReactNode; className?: string; children: (props: FieldRenderProps) => React.ReactNode }) {
  const id = useId();
  const messageId = `${id}-msg`;
  return (
    <div className={cn('block', className)}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <label htmlFor={id} className="text-xs font-semibold text-slate-700">
          {label}
        </label>
        {optional ? <span className="text-xs text-slate-500">Không bắt buộc</span> : null}
        {info}
      </div>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? messageId : undefined })}
      {error ? (
        <p id={messageId} className="mt-1.5 text-xs text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(inputClass, className)} {...rest} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(inputClass, 'h-auto min-h-[88px] py-2 leading-relaxed', className)} {...rest} />;
});

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(inputClass, 'pr-8', className)} {...rest}>
      {children}
    </select>
  );
});

/** Công tắc bật/tắt; mô tả dài để trong InfoTip ở `info`. */
export function Switch({ checked, onChange, label, info, disabled, className }: { checked: boolean; onChange: (checked: boolean) => void; label: React.ReactNode; info?: React.ReactNode; disabled?: boolean; className?: string }) {
  const id = useId();
  return (
    <div className={cn('flex items-center justify-between gap-4 py-2', disabled && 'opacity-60', className)}>
      <span className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
        {info}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40',
          checked ? 'bg-brand-600' : 'bg-slate-300',
        )}
      >
        <span className={cn('inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}

/** Danh sách điều kiện mật khẩu cập nhật khi gõ (cùng quy tắc với lms-api và mobile). */
export function PasswordChecklist({ password, className }: { password: string; className?: string }) {
  return (
    <ul className={cn('grid grid-cols-1 gap-1 sm:grid-cols-2', className)} aria-label="Điều kiện mật khẩu">
      {passwordRules(password).map((rule) => (
        <li key={rule.id} className={cn('flex items-center gap-1.5 text-xs', rule.ok ? 'text-emerald-700' : 'text-slate-500')}>
          {rule.ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3 w-3" aria-hidden />}
          <span>{rule.label}</span>
          <span className="sr-only">{rule.ok ? '(đạt)' : '(chưa đạt)'}</span>
        </li>
      ))}
    </ul>
  );
}
