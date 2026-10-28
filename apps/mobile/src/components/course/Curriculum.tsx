import { CheckCircle2, ChevronDown, ChevronUp, Circle, ClipboardList, FileQuestion, FileText, Lock, PlayCircle } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, PressableFade } from '@/components/ui';
import { lessonState, type LessonState } from '@/lib/course-progress';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import type { Assignment, LessonSummary, Material, QuizSummary } from '@/types/domain';

export interface CurriculumProps {
  lessons: LessonSummary[];
  materials: Material[];
  quizzes: QuizSummary[];
  assignments: Assignment[];
  enrolled: boolean;
  completed: ReadonlySet<string>;
  currentId: string | null;
  onOpenLesson: (lesson: LessonSummary) => void;
  onOpenQuiz: (quiz: QuizSummary) => void;
  onOpenMaterial: (material: Material) => void;
  onOpenAssignment: (assignment: Assignment) => void;
  onLocked: () => void;
}

const STATE_LABEL: Record<LessonState, string> = { done: 'Đã hoàn thành', current: 'Đang học', open: 'Chưa học', locked: 'Cần ghi danh' };

/** Cây giáo trình: Bài học → tài liệu → quiz → bài tập (mở rộng theo từng bài). */
export function Curriculum({ lessons, materials, quizzes, assignments, enrolled, completed, currentId, onOpenLesson, onOpenQuiz, onOpenMaterial, onOpenAssignment, onLocked }: CurriculumProps) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState<string | null>(currentId);
  const sorted = useMemo(() => [...lessons].sort((a, b) => a.order_index - b.order_index), [lessons]);
  // Gom tài liệu / quiz / bài tập theo bài một lần (trước đây lọc lại cả ba danh sách cho từng bài mỗi lần render).
  const byLesson = useMemo(() => {
    const group = <T extends { lesson_id?: string | null }>(items: T[]) => {
      const map = new Map<string, T[]>();
      for (const item of items) {
        if (!item.lesson_id) continue;
        const list = map.get(item.lesson_id);
        if (list) list.push(item);
        else map.set(item.lesson_id, [item]);
      }
      return map;
    };
    return { materials: group(materials), quizzes: group(quizzes), assignments: group(assignments) };
  }, [materials, quizzes, assignments]);

  const doneCount = sorted.filter((l) => completed.has(l.id)).length;

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2 px-1 pb-1">
        <AppText variant="h2" accessibilityRole="header" numberOfLines={1} className="flex-1">
          Giáo trình · {sorted.length} bài
        </AppText>
        {enrolled ? (
          <AppText variant="caption" tone="success" style={{ fontFamily: fonts.bold }}>
            {doneCount}/{sorted.length} đã học
          </AppText>
        ) : null}
      </View>
      {sorted.map((lesson, index) => {
        const state = lessonState(lesson, { enrolled, completed, currentId });
        const own = lesson.quizzes ?? [];
        const lessonQuizzes = [...own, ...(byLesson.quizzes.get(lesson.id) ?? []).filter((q) => !own.some((lq) => lq.id === q.id))];
        const lessonMaterials = byLesson.materials.get(lesson.id) ?? [];
        const lessonAssignments = byLesson.assignments.get(lesson.id) ?? [];
        const children = lessonQuizzes.length + lessonMaterials.length + lessonAssignments.length;
        const isOpen = expanded === lesson.id;
        const icon =
          state === 'done' ? <CheckCircle2 size={22} color={colors.success} /> : state === 'locked' ? <Lock size={20} color={colors.muted} /> : state === 'current' ? <PlayCircle size={22} color={colors.primary} /> : <Circle size={20} color={colors.muted} />;

        return (
          <View key={lesson.id} className={`overflow-hidden rounded-2xl border bg-surface ${state === 'current' ? 'border-primary' : 'border-border'}`} style={state === 'current' ? { borderWidth: 1.5 } : undefined}>
            <View className="flex-row items-center">
              <PressableFade
                accessibilityRole="button"
                accessibilityLabel={`Bài ${index + 1}: ${lesson.title}. ${STATE_LABEL[state]}`}
                onPress={() => (state === 'locked' ? onLocked() : onOpenLesson(lesson))}
                className="flex-1 flex-row items-center gap-3 p-3"
                style={{ minHeight: 60 }}
              >
                {icon}
                <View className="flex-1 gap-0.5">
                  <AppText variant="caption" tone="muted">
                    Bài {index + 1}
                    {lesson.video_url ? ' · Video' : ''}
                    {lesson.is_preview && !enrolled ? ' · Học thử' : ''}
                  </AppText>
                  <AppText variant="bodyStrong" tone={state === 'locked' ? 'muted' : 'fg'} numberOfLines={2}>
                    {lesson.title}
                  </AppText>
                </View>
                {state === 'current' ? <Badge label="Đang học" tone="primary" /> : null}
              </PressableFade>
              {children > 0 ? (
                <PressableFade
                  accessibilityRole="button"
                  accessibilityLabel={isOpen ? 'Thu gọn nội dung bài' : `Xem ${children} mục của bài`}
                  accessibilityState={{ expanded: isOpen }}
                  onPress={() => setExpanded(isOpen ? null : lesson.id)}
                  className="h-14 w-12 items-center justify-center"
                >
                  {isOpen ? <ChevronUp size={20} color={colors.muted} /> : <ChevronDown size={20} color={colors.muted} />}
                </PressableFade>
              ) : null}
            </View>
            {isOpen && children > 0 ? (
              <View className="gap-1 border-t border-border bg-bg px-3 py-2">
                {lessonMaterials.map((m) => (
                  <ChildRow key={m.id} icon={<FileText size={16} color={colors.cyan} />} label={m.file_name} meta="Tài liệu" locked={state === 'locked'} onPress={() => (state === 'locked' ? onLocked() : onOpenMaterial(m))} />
                ))}
                {lessonQuizzes.map((q) => (
                  <ChildRow key={q.id} icon={<FileQuestion size={16} color={colors.violet} />} label={q.title} meta={`Quiz · ${q.time_limit} phút`} locked={state === 'locked'} onPress={() => (state === 'locked' ? onLocked() : onOpenQuiz(q))} />
                ))}
                {lessonAssignments.map((a) => (
                  <ChildRow key={a.id} icon={<ClipboardList size={16} color={colors.warning} />} label={a.title} meta="Bài tập" locked={state === 'locked'} onPress={() => (state === 'locked' ? onLocked() : onOpenAssignment(a))} />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function ChildRow({ icon, label, meta, locked, onPress }: { icon: React.ReactNode; label: string; meta: string; locked: boolean; onPress: () => void }) {
  return (
    <PressableFade accessibilityRole="button" accessibilityLabel={`${meta}: ${label}${locked ? '. Cần ghi danh' : ''}`} onPress={onPress} className="flex-row items-center gap-2.5 rounded-md px-2 py-2" style={{ minHeight: 44 }}>
      {icon}
      <AppText variant="body" className="flex-1" numberOfLines={1} tone={locked ? 'muted' : 'fg'}>
        {label}
      </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 0, maxWidth: '40%' }}>
        {meta}
      </AppText>
    </PressableFade>
  );
}
