import { ClipboardList, FileQuestion, Video, CalendarClock, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, Badge, PressableScale } from '@/components/ui';
import { dueLabel, dueUrgency, formatTime, parseServerDate, weekdayShort } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import type { CalendarEvent, CalendarEventType } from '@/types/domain';

export const EVENT_META: Record<CalendarEventType, { label: string; icon: LucideIcon; tone: keyof Palette }> = {
  CLASS_SESSION: { label: 'Buổi học', icon: Video, tone: 'cyan' },
  ASSIGNMENT_DEADLINE: { label: 'Hạn bài tập', icon: ClipboardList, tone: 'warning' },
  QUIZ_DEADLINE: { label: 'Hạn kiểm tra', icon: FileQuestion, tone: 'danger' },
  COURSE_EVENT: { label: 'Sự kiện', icon: CalendarClock, tone: 'primary' },
};

/** Route mở khi chạm sự kiện lịch. */
export function eventHref(event: Pick<CalendarEvent, 'event_type' | 'assignment_id' | 'quiz_id' | 'course_id' | 'meeting_url'>): string {
  if (event.event_type === 'ASSIGNMENT_DEADLINE' && event.assignment_id) return `/assignment/${event.assignment_id}`;
  if (event.event_type === 'QUIZ_DEADLINE' && event.quiz_id) return `/quiz/${event.quiz_id}?courseId=${event.course_id}`;
  const jitsi = event.meeting_url ? /meet\.jit\.si\/([^/?#]+)/.exec(event.meeting_url) : null;
  if (jitsi) return `/meeting/${jitsi[1]}`;
  return `/course/${event.course_id}?tab=calendar`;
}

export function AgendaRow({ event, onPress, variant = 'card' }: { event: CalendarEvent; onPress: () => void; variant?: 'card' | 'row' }) {
  const { colors } = useTheme();
  const start = parseServerDate(event.start_time) ?? new Date();
  const meta = EVENT_META[event.event_type];
  const Icon = meta.icon;
  const isDeadline = event.event_type === 'ASSIGNMENT_DEADLINE' || event.event_type === 'QUIZ_DEADLINE';
  const urgency = isDeadline ? dueUrgency(event.start_time) : 'later';

  return (
    <PressableScale
      accessibilityLabel={`${meta.label}: ${event.title}, ${formatTime(start)}`}
      onPress={onPress}
      className={variant === 'card' ? 'flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-3' : 'flex-row items-center gap-3 px-4 py-3'}
    >
      <View className="w-12 items-center rounded-xl bg-primary-soft py-1.5">
        <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
          {weekdayShort(start)}
        </AppText>
        <AppText variant="h2" tone="primary">
          {start.getDate()}
        </AppText>
      </View>
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Icon size={14} color={colors[meta.tone]} />
          <AppText variant="caption" tone="muted">
            {meta.label} · {formatTime(start)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {event.title}
        </AppText>
        {event.course ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {event.course.title}
          </AppText>
        ) : null}
      </View>
      {isDeadline && (urgency === 'urgent' || urgency === 'overdue') ? <Badge label={dueLabel(event.start_time)} tone="danger" icon={meta.icon} /> : null}
      {event.event_type === 'CLASS_SESSION' && event.meeting_url ? <Badge label="Trực tuyến" tone="cyan" /> : null}
    </PressableScale>
  );
}
