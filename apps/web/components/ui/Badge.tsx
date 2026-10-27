'use client';

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ASSESSMENT_META, ASSESSMENT_ORDER, DUE_URGENCY_TONE, dueLabel, dueUrgency, roleMeta, type AssessmentKind, type Meta, type Tone } from '@khoaluanlms/ui-semantics';
import { cn } from './cn';
import { Popover } from './Overlay';
import { iconOf, TONE_CHIP, TONE_SOLID, TONE_TEXT } from './tone';

/** Chip trạng thái: icon + ≤2 từ, màu theo tông chung. */
export function Chip({ tone = 'neutral', icon: Icon, children, className, title }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex h-6 max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-semibold', TONE_CHIP[tone], className)}>
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Chip lấy thẳng từ một mục của ui-semantics (`CALENDAR_EVENT_META.CLASS_SESSION`, `RISK_META.HIGH`…). */
export function StatusBadge({ meta, label, className, hideIcon }: { meta: Meta; label?: string; className?: string; hideIcon?: boolean }) {
  return (
    <Chip tone={meta.tone} icon={hideIcon ? undefined : iconOf(meta.icon)} className={className}>
      {label ?? meta.label}
    </Chip>
  );
}

/** Icon + số, không nền ("📄 12"). Nhãn đầy đủ nằm ở tooltip/aria. */
export function StatChip({ icon: Icon, value, label, tone = 'neutral', className }: { icon: LucideIcon; value: React.ReactNode; label: string; tone?: Tone; className?: string }) {
  return (
    <span title={label} aria-label={`${label}: ${typeof value === 'string' || typeof value === 'number' ? value : ''}`} className={cn('inline-flex items-center gap-1 text-xs font-semibold text-slate-600', className)}>
      <Icon className={cn('h-3.5 w-3.5', TONE_TEXT[tone])} aria-hidden />
      <span>{value}</span>
    </span>
  );
}

/** Thanh cơ cấu điểm 20/30/50 (dùng trong popover của WeightChip và ở sổ điểm). */
export function WeightBar({ highlight, scores }: { highlight?: AssessmentKind | null; scores?: Partial<Record<AssessmentKind, number | null>> }) {
  const kinds = ASSESSMENT_ORDER.filter((kind) => ASSESSMENT_META[kind].weight > 0);
  return (
    <div className="w-56">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {kinds.map((kind) => {
          const meta = ASSESSMENT_META[kind];
          const score = scores?.[kind];
          return (
            <span key={kind} className="relative h-full border-r-2 border-white last:border-r-0" style={{ width: `${meta.weight}%` }}>
              <span
                className={cn('absolute inset-y-0 left-0', TONE_SOLID[meta.tone], highlight && highlight !== kind && 'opacity-30')}
                style={{ width: score == null ? '100%' : `${Math.max(0, Math.min(10, score)) * 10}%` }}
              />
            </span>
          );
        })}
      </div>
      <div className="mt-1.5 flex text-xs text-slate-600">
        {kinds.map((kind) => (
          <span key={kind} style={{ width: `${ASSESSMENT_META[kind].weight}%` }} className={cn(highlight === kind && 'font-bold text-slate-900')}>
            {ASSESSMENT_META[kind].short} {ASSESSMENT_META[kind].weight}%
          </span>
        ))}
      </div>
    </div>
  );
}

/** "GK 30%" — bấm để xem cơ cấu điểm cả học phần. */
export function WeightChip({ type, weight }: { type: string; weight?: number | null }) {
  const meta = ASSESSMENT_META[type as AssessmentKind];
  if (!meta) return null;
  const value = weight ?? meta.weight;
  return (
    <Popover
      label="Cơ cấu điểm học phần"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-expanded={open}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            toggle();
          }}
          className={cn('inline-flex h-6 items-center rounded-full px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40', TONE_CHIP[meta.tone])}
        >
          {meta.short} {value}%
        </button>
      )}
    >
      <span className="mb-2 block font-semibold text-slate-900">
        {meta.label} chiếm {value}% điểm học phần
      </span>
      <WeightBar highlight={type as AssessmentKind} />
    </Popover>
  );
}

/** Vai trò tiếng Việt kèm icon (thay "ADMIN", "STUDENT"). */
export function RoleChip({ role, className }: { role: string; className?: string }) {
  return <StatusBadge meta={roleMeta(role)} className={className} />;
}

/** "Còn 2 ngày" (đỏ khi dưới 24 giờ hoặc quá hạn). `due` đã parse sẵn. */
export function DueChip({ due, now, hideWhenLater }: { due: Date | null; now?: Date; hideWhenLater?: boolean }) {
  if (!due) return null;
  const urgency = dueUrgency(due, now);
  if (hideWhenLater && urgency === 'later') return null;
  return (
    <Chip tone={DUE_URGENCY_TONE[urgency]} title={due.toLocaleString('vi-VN')}>
      {dueLabel(due, now)}
    </Chip>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const last = parts[parts.length - 1][0] ?? '';
  return (parts.length > 1 ? parts[0][0] + last : last).toUpperCase();
}

export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className={cn('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={cn('inline-grid shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-700', className)} style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.38)) }}>
      {initials(name)}
    </span>
  );
}

/** Ảnh + tên (+ dòng phụ ngắn) cho giảng viên, sinh viên trong danh sách. */
export function UserChip({ name, avatarUrl, sub, size = 28 }: { name: string; avatarUrl?: string | null; sub?: React.ReactNode; size?: number }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={name} src={avatarUrl} size={size} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-slate-800">{name}</span>
        {sub ? <span className="block truncate text-xs text-slate-500">{sub}</span> : null}
      </span>
    </span>
  );
}

/** Avatar xếp chồng (+N). */
export function AvatarStack({ people, max = 4, size = 24 }: { people: { name: string; avatarUrl?: string | null }[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="inline-flex items-center" aria-label={`${people.length} thành viên`}>
      {shown.map((person, index) => (
        <span key={`${person.name}-${index}`} className={cn('rounded-full ring-2 ring-white', index > 0 && '-ml-2')}>
          <Avatar name={person.name} src={person.avatarUrl} size={size} />
        </span>
      ))}
      {rest > 0 ? (
        <span className="-ml-2 inline-grid place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 ring-2 ring-white" style={{ width: size, height: size }}>
          +{rest}
        </span>
      ) : null}
    </span>
  );
}
