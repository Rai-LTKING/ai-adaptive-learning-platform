import { useQuery } from '@tanstack/react-query';
import { BookOpenCheck, ClipboardCheck, FileQuestion, LogIn, MessageSquare, Video, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, Avatar, Badge, Metric, PressableScale, ProgressBar, Select, Skeleton } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { iconOf, RISK_META as SHARED_RISK_META } from '@/lib/semantics';
import { RISK_META, riskOf, topReasons } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import type { ActivityItem, StudentRiskRow } from '@/types/instructor';

export const RISK_ICON = Object.fromEntries((Object.keys(RISK_META) as (keyof typeof RISK_META)[]).map((level) => [level, iconOf(SHARED_RISK_META[level].icon)])) as Record<keyof typeof RISK_META, LucideIcon>;

/** Nhãn mức nguy cơ: luôn có icon + chữ, không chỉ dựa vào màu. */
export function RiskBadge({ row }: { row: Pick<StudentRiskRow, 'metrics'> }) {
  const level = riskOf(row);
  return <Badge label={RISK_META[level].label} tone={RISK_META[level].tone} icon={RISK_ICON[level]} />;
}

export function RiskStudentCard({ row, onPress }: { row: StudentRiskRow; onPress: () => void }) {
  const reasons = topReasons(row);
  const m = row.metrics;
  return (
    <PressableScale onPress={onPress} accessibilityLabel={`${row.student.full_name}, ${RISK_META[riskOf(row)].label}. ${reasons.join('. ')}`} className="gap-2.5 rounded-card border border-border bg-surface p-3">
      <View className="flex-row items-center gap-3">
        <Avatar name={row.student.full_name} uri={row.student.avatar_url} size={44} />
        <View className="flex-1 gap-1">
          <AppText variant="bodyStrong" numberOfLines={1}>
            {row.student.full_name}
          </AppText>
          {/* Mỗi mẩu là một khối riêng: xuống dòng (nếu cần) chỉ xảy ra giữa các khối, không cắt giữa cụm chữ. */}
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <RiskBadge row={row} />
            {row.student.student_code ? (
              <AppText variant="caption" tone="muted">
                {row.student.student_code}
              </AppText>
            ) : null}
            {row.inactive_days != null ? (
              <AppText variant="caption" tone={row.inactive_days >= 7 ? 'danger' : 'muted'}>
                {row.inactive_days === 0 ? 'Học hôm nay' : `${row.inactive_days}\u00A0ngày\u00A0chưa\u00A0học`}
              </AppText>
            ) : null}
          </View>
        </View>
      </View>
      {reasons.length ? (
        <View className="gap-1">
          {reasons.map((reason) => (
            <AppText key={reason} variant="caption" tone="fg2">
              • {reason}
            </AppText>
          ))}
        </View>
      ) : null}
      <View className="gap-1">
        <ProgressBar value={row.progress_percentage} height={6} tone={row.behind_schedule ? 'warning' : 'primary'} label={`Tiến độ ${Math.round(row.progress_percentage)}%`} />
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Metric label="Tiến độ" value={`${Math.round(row.progress_percentage)}%`} />
          {m?.projected_completion != null ? <Metric label="Dự báo hoàn thành" value={`${Math.round(m.projected_completion)}%`} /> : null}
        </View>
      </View>
    </PressableScale>
  );
}

/** Combo box chọn khóa đang dạy — hiện tên khóa (mã khóa là dòng phụ trong danh sách). */
export function CourseSelect({ value, onChange, includeDrafts, label = 'Khóa học', courses: given }: { value: string | null; onChange: (courseId: string) => void; includeDrafts?: boolean; label?: string; courses?: { id: string; title: string; course_code?: string | null; status: string }[] }) {
  // Màn đã có danh sách khóa (VD tổng quan) truyền vào để khỏi gọi thêm một request.
  const courses = useQuery({ queryKey: qk.teaching, queryFn: teachingService.myCourses, enabled: !given });
  if (!given && courses.isPending) return <Skeleton height={52} radius={12} />;
  const list = (given ?? courses.data ?? []).filter((c) => includeDrafts || c.status !== 'DRAFT');
  return <Select label={label} value={value} onChange={onChange} placeholder="Chọn khóa học" options={list.map((c) => ({ value: c.id, label: c.title, description: c.course_code ?? undefined }))} />;
}

const ACTIVITY_META: Record<string, { label: string; icon: LucideIcon; tone: 'primary' | 'success' | 'warning' | 'cyan' | 'violet' }> = {
  COURSE_ENROLL: { label: 'ghi danh khóa học', icon: LogIn, tone: 'primary' },
  LESSON_COMPLETE: { label: 'hoàn thành bài', icon: BookOpenCheck, tone: 'success' },
  LESSON_VIEW: { label: 'đang học bài', icon: BookOpenCheck, tone: 'primary' },
  QUIZ_START: { label: 'bắt đầu làm', icon: FileQuestion, tone: 'violet' },
  QUIZ_SUBMIT: { label: 'nộp bài kiểm tra', icon: FileQuestion, tone: 'violet' },
  QUIZ_GRADED: { label: 'đã có điểm', icon: FileQuestion, tone: 'violet' },
  ASSIGNMENT_SUBMIT: { label: 'nộp bài tập', icon: ClipboardCheck, tone: 'warning' },
  ASSIGNMENT_EDIT: { label: 'sửa bài nộp', icon: ClipboardCheck, tone: 'warning' },
  MATERIAL_OPEN: { label: 'mở tài liệu', icon: BookOpenCheck, tone: 'cyan' },
  TASK_COMPLETED: { label: 'hoàn thành công việc nhóm', icon: ClipboardCheck, tone: 'success' },
  MEETING_JOINED: { label: 'tham gia họp nhóm', icon: Video, tone: 'cyan' },
};

export function ActivityRow({ item }: { item: ActivityItem }) {
  const { colors } = useTheme();
  const meta = ACTIVITY_META[item.event_type] ?? { label: item.event_type, icon: MessageSquare, tone: 'primary' as const };
  const Icon = meta.icon;
  const extra = item.detail.score != null ? ` · ${item.detail.score} điểm` : item.detail.is_late ? ' · nộp trễ' : '';
  return (
    <View className="flex-row items-start gap-3 py-2.5">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-surface border border-border">
        <Icon size={16} color={colors[meta.tone]} />
      </View>
            <View className="flex-1">
        <AppText variant="body" numberOfLines={3}>
          <AppText variant="bodyStrong">{item.student?.full_name ?? 'Sinh viên'}</AppText> {meta.label}
          {item.entity.title ? ` "${item.entity.title}"` : ''}
          {extra}
        </AppText>
        <AppText variant="caption" tone="muted">
          {relativeTime(item.occurred_at)}
        </AppText>
      </View>
    </View>
  );
}
