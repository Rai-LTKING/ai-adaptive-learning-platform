/**
 * Tông màu & icon dùng chung với mobile (`@khoaluanlms/ui-semantics`): tông → lớp Tailwind, tên icon → lucide-react.
 */
import type { IconName, Tone } from '@khoaluanlms/ui-semantics';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Crown,
  FileQuestion,
  FileText,
  GraduationCap,
  Hourglass,
  Info,
  ListTodo,
  Loader,
  Lock,
  Megaphone,
  MessageSquare,
  PlayCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Table2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  Video,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

export type { Tone } from '@khoaluanlms/ui-semantics';

const ICONS: Record<IconName, LucideIcon> = {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  CircleDot,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Crown,
  FileQuestion,
  FileText,
  GraduationCap,
  Hourglass,
  Info,
  ListTodo,
  Loader,
  Lock,
  Megaphone,
  MessageSquare,
  PlayCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Table2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  Video,
  XCircle,
};

export function iconOf(name: IconName): LucideIcon {
  return ICONS[name];
}

/** Chip/badge: nền nhạt + chữ đậm cùng tông. */
export const TONE_CHIP: Record<Tone, string> = {
  primary: 'bg-brand-50 text-brand-700',
  info: 'bg-blue-50 text-blue-700',
  violet: 'bg-violet-50 text-violet-700',
  cyan: 'bg-cyan-50 text-cyan-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-800',
  orange: 'bg-orange-50 text-orange-700',
  danger: 'bg-rose-50 text-rose-700',
  neutral: 'bg-slate-100 text-slate-600',
};

/** Chữ/icon đứng riêng. */
export const TONE_TEXT: Record<Tone, string> = {
  primary: 'text-brand-600',
  info: 'text-blue-600',
  violet: 'text-violet-600',
  cyan: 'text-cyan-600',
  success: 'text-emerald-600',
  warning: 'text-amber-600',
  orange: 'text-orange-600',
  danger: 'text-rose-600',
  neutral: 'text-slate-500',
};

/** Nền đặc (chấm lịch, đoạn thanh tiến độ). */
export const TONE_SOLID: Record<Tone, string> = {
  primary: 'bg-brand-600',
  info: 'bg-blue-600',
  violet: 'bg-violet-600',
  cyan: 'bg-cyan-600',
  success: 'bg-emerald-600',
  warning: 'bg-amber-500',
  orange: 'bg-orange-500',
  danger: 'bg-rose-600',
  neutral: 'bg-slate-400',
};

/** Stroke cho SVG (vòng tiến độ). */
export const TONE_STROKE: Record<Tone, string> = {
  primary: 'stroke-brand-600',
  info: 'stroke-blue-600',
  violet: 'stroke-violet-600',
  cyan: 'stroke-cyan-600',
  success: 'stroke-emerald-600',
  warning: 'stroke-amber-500',
  orange: 'stroke-orange-500',
  danger: 'stroke-rose-600',
  neutral: 'stroke-slate-400',
};
