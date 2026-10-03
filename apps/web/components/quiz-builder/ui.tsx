'use client';

import React from 'react';
import type { LucideIcon } from 'lucide-react';

/** Shared look of the quiz builder, aligned with the course pages (rounded-3xl cards, rounded-xl fields, pill tabs). */

export const fieldClass = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-100 disabled:text-slate-500 transition-colors';
export const compactFieldClass = 'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-100 disabled:text-slate-500 transition-colors';
export const labelClass = 'block text-xs font-bold text-slate-700';

export const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';
export const btnSuccess = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none';
export const btnDark = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed';
export const btnSecondary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed';
export const btnSoft = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed';
export const iconBtn = 'inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed';
export const iconBtnDanger = 'inline-flex items-center justify-center w-8 h-8 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed';

type Tone = 'brand' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate';

const toneChip: Record<Tone, string> = {
  brand: 'bg-brand-50 text-brand-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  sky: 'bg-sky-50 text-sky-600',
  violet: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-600',
};

const toneBadge: Record<Tone, string> = {
  brand: 'bg-brand-50 text-brand-700 border-brand-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  sky: 'bg-sky-50 text-sky-700 border-sky-200',
  violet: 'bg-violet-50 text-violet-700 border-violet-200',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

const toneText: Record<Tone, string> = {
  brand: 'text-brand-700',
  emerald: 'text-emerald-700',
  amber: 'text-amber-700',
  rose: 'text-rose-700',
  sky: 'text-sky-700',
  violet: 'text-violet-700',
  slate: 'text-slate-900',
};

export function Card({ children, className = '', as: Tag = 'section' }: { children: React.ReactNode; className?: string; as?: 'section' | 'div' | 'aside' | 'article' }) {
  return <Tag className={`bg-white rounded-3xl border border-slate-200/80 shadow-sm ${className}`}>{children}</Tag>;
}

export function CardHeader({ icon: Icon, tone = 'brand', title, description, actions }: { icon?: LucideIcon; tone?: Tone; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        {Icon && <span className={`w-10 h-10 shrink-0 rounded-2xl grid place-items-center ${toneChip[tone]}`}><Icon className="w-5 h-5" /></span>}
        <div className="min-w-0">
          <h2 className="text-base font-black text-slate-900 leading-tight">{title}</h2>
          {description && <p className="text-xs text-slate-500 mt-1 leading-relaxed">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'slate', className = '' }: { children: React.ReactNode; tone?: Tone; className?: string }) {
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${toneBadge[tone]} ${className}`}>{children}</span>;
}

export function Field({ label, hint, children, className = '' }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className={`${labelClass} mb-1.5`}>{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400 mt-1.5 font-normal leading-relaxed">{hint}</span>}
    </label>
  );
}

export function SubHeading({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{children}</span>
      {action}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 px-4 py-3 ${disabled ? 'opacity-60' : 'cursor-pointer hover:bg-slate-50'}`}>
      <span className="min-w-0">
        <span className="block text-xs font-bold text-slate-800">{label}</span>
        {description && <span className="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0 mt-0.5">
        <input type="checkbox" className="sr-only peer" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
        <span className="w-10 h-6 rounded-full bg-slate-300 peer-checked:bg-brand-600 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/40 transition-colors" />
        <span className="absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export function PillTabs<T extends string>({ value, onChange, items, className = '' }: { value: T; onChange: (value: T) => void; items: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon; count?: number }>; className?: string }) {
  return (
    <div role="tablist" className={`flex flex-wrap gap-2 ${className}`}>
      {items.map(({ value: itemValue, label, icon: Icon, count }) => {
        const active = itemValue === value;
        return (
          <button key={itemValue} type="button" role="tab" aria-selected={active} onClick={() => onChange(itemValue)} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 ${active ? 'bg-slate-900 text-white shadow-sm' : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'}`}>
            {Icon && <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-slate-400'}`} />}
            {label}
            {count !== undefined && <span className={`px-1.5 rounded-md text-[10px] ${active ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ChoiceCard({ selected, onSelect, title, description, icon: Icon, disabled }: { selected: boolean; onSelect: () => void; title: string; description?: string; icon?: LucideIcon; disabled?: boolean }) {
  return (
    <button type="button" role="radio" aria-checked={selected} disabled={disabled} onClick={onSelect} className={`text-left rounded-2xl border px-4 py-3 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${selected ? 'border-brand-500 bg-brand-50/70 ring-2 ring-brand-500/15' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}>
      <span className="flex items-center gap-2">
        {Icon && <Icon className={`w-4 h-4 shrink-0 ${selected ? 'text-brand-600' : 'text-slate-400'}`} />}
        <span className={`text-xs font-black ${selected ? 'text-brand-700' : 'text-slate-800'}`}>{title}</span>
        <span className={`ml-auto w-4 h-4 shrink-0 rounded-full border-2 ${selected ? 'border-brand-600 bg-brand-600 shadow-[inset_0_0_0_3px_white]' : 'border-slate-300'}`} />
      </span>
      {description && <span className="block mt-1 text-[11px] leading-relaxed text-slate-500">{description}</span>}
    </button>
  );
}

export function StatTile({ label, value, tone = 'slate' }: { label: string; value: React.ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-3">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
      <span className={`block mt-1 text-base font-black ${toneText[tone]}`}>{value}</span>
    </div>
  );
}

export function Notice({ tone, icon: Icon, title, children, role }: { tone: 'amber' | 'rose' | 'emerald' | 'brand'; icon?: LucideIcon; title?: React.ReactNode; children?: React.ReactNode; role?: 'alert' | 'status' }) {
  const styles = {
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    brand: 'border-brand-100 bg-brand-50 text-brand-900',
  }[tone];
  return (
    <div role={role} className={`flex gap-3 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${styles}`}>
      {Icon && <Icon className="w-4 h-4 shrink-0 mt-0.5" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
      </div>
    </div>
  );
}

export const formatPoints = (value: number) => Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
