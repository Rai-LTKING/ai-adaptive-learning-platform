import { ClipboardList } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, Badge, PressableScale } from '@/components/ui';
import { dueLabel, formatDateTime, formatScore } from '@/lib/format';
import { ASSIGNMENT_STATE_META, assignmentState } from '@/services/assignments';
import { useTheme } from '@/theme/ThemeProvider';
import type { Assignment } from '@/types/domain';

export function AssignmentRow({ assignment, onPress, showCourse, variant = 'card' }: { assignment: Assignment; onPress: () => void; showCourse?: boolean; variant?: 'card' | 'row' }) {
  const { colors } = useTheme();
  const state = assignmentState(assignment);
  const meta = ASSIGNMENT_STATE_META[state];
  const score = assignment.my_submission?.score;
  return (
    <PressableScale accessibilityLabel={`${assignment.title}. ${meta.label}. Hạn ${formatDateTime(assignment.due_date)}`} onPress={onPress} className={variant === 'card' ? 'flex-row items-center gap-3 rounded-2xl border border-border bg-surface p-3' : 'flex-row items-center gap-3 px-4 py-3'}>
      <View className="h-11 w-11 items-center justify-center rounded-md bg-warning-soft">
        <ClipboardList size={20} color={colors.warning} />
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="bodyStrong" numberOfLines={2}>
          {assignment.title}
        </AppText>
        <AppText variant="caption" tone={state === 'todo' ? 'warning' : 'muted'} numberOfLines={1}>
          {state === 'todo' || state === 'missed' ? dueLabel(assignment.due_date) : `Hạn ${formatDateTime(assignment.due_date)}`}
          {showCourse && assignment.course ? ` · ${assignment.course.title}` : ''}
        </AppText>
      </View>
      {state === 'graded' && score != null ? <Badge label={`${formatScore(score)}/${assignment.max_score}`} tone="success" /> : <Badge label={meta.label} tone={meta.tone} />}
    </PressableScale>
  );
}
