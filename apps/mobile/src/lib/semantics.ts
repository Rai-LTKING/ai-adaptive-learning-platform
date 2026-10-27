/**
 * Cầu nối từ `@khoaluanlms/ui-semantics` (nhãn, tông, tên icon dùng chung với web) sang component của app:
 * tên icon → component lucide-react-native, tông → khóa màu trong Palette.
 */
import type { IconName, Meta, Tone } from '@khoaluanlms/ui-semantics';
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
} from 'lucide-react-native';
import type { BadgeTone } from '@/components/ui/Badge';
import type { Palette } from '@/theme/tokens';

export * from '@khoaluanlms/ui-semantics';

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

/** Badge nhận đủ mọi tông dùng chung. */
export function badgeTone(tone: Tone): BadgeTone {
  return tone;
}

/** Màu thô (icon, SVG): tông trung tính dùng màu chữ phụ. */
export function toneColor(tone: Tone): keyof Palette {
  return tone === 'neutral' ? 'muted' : tone;
}

/** Meta kèm component icon, tiện cho các màn chỉ cần `{ label, tone, icon }`. */
export function withIcon<T extends Meta>(meta: T): Omit<T, 'icon'> & { icon: LucideIcon; tone: Tone } {
  return { ...meta, icon: iconOf(meta.icon) };
}
