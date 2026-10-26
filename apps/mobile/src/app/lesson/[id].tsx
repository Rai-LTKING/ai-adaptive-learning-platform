import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bot, CheckCircle2, ChevronLeft, ChevronRight, FileQuestion, FileText, Layers, PartyPopper, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { LessonAiPanel } from '@/components/ai/LessonAiPanel';
import { HtmlContent } from '@/components/content/HtmlContent';
import { Confetti } from '@/components/lesson/Celebration';
import { LessonVideo } from '@/components/lesson/LessonVideo';
import { useLearningPresence } from '@/hooks/useLearningPresence';
import {
  AppButton,
  AppCard,
  AppText,
  BottomSheet,
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  Screen,
  Skeleton,
  StickyFooter,
  TopTabs,
  useToast,
} from '@/components/ui';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { neighbours } from '@/lib/course-progress';
import { formatDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { materialHref } from '@/lib/links';
import { qk } from '@/lib/query-keys';
import { coursesService } from '@/services/courses';
import { lessonsService } from '@/services/lessons';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'content' | 'materials' | 'ai';

export default function LessonScreen() {
  const { id, courseId: courseParam } = useLocalSearchParams<{ id: string; courseId?: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const role = useAuth((state) => state.user?.role);
  const isStudent = role === 'STUDENT';
  const [tab, setTab] = useState<Tab>('content');
  const [celebrate, setCelebrate] = useState(false);

  const lesson = useQuery({ queryKey: qk.lesson(id), queryFn: () => lessonsService.get(id) });
  const courseId = courseParam ?? lesson.data?.course_id;
  const course = useQuery({ queryKey: qk.course(courseId ?? ''), queryFn: () => coursesService.detail(courseId as string), enabled: !!courseId });
  const { prev, next } = course.data ? neighbours(course.data.lessons, id) : { prev: null, next: null };
  const position = course.data ? course.data.lessons.findIndex((l) => l.id === id) + 1 : 0;
  const markActive = useLearningPresence(courseId, id, isStudent);

  const complete = useMutation({
    mutationFn: () => lessonsService.complete(id),
    onSuccess: async (result) => {
      haptics.success();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.lesson(id) }),
        queryClient.invalidateQueries({ queryKey: qk.enrollment(courseId ?? '') }),
        queryClient.invalidateQueries({ queryKey: qk.myCourses }),
        queryClient.invalidateQueries({ queryKey: ['recommendations'] }),
      ]);
      if (result.is_completed) setCelebrate(true);
      else toast(`Đã hoàn thành bài · tiến độ khóa ${Math.round(result.progress_percentage)}%`, 'success');
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'VIDEO_WATCH_REQUIRED') toast('Hãy xem ít nhất 50% video trước khi đánh dấu hoàn thành.', 'warning');
      else toast(errorMessage(error), 'error');
    },
  });

  const go = (lessonId: string) => router.replace(`/lesson/${lessonId}?courseId=${courseId}`);

  if (lesson.isPending) {
    return (
      <Screen back title="Đang tải bài học">
        <View className="gap-4 p-4">
          <Skeleton height={200} radius={16} />
          <Skeleton width="80%" height={22} />
          <Skeleton width="95%" />
          <Skeleton width="88%" />
        </View>
      </Screen>
    );
  }
  if (lesson.isError || !lesson.data) {
    const enrolment = lesson.error instanceof ApiError && lesson.error.status === 403;
    return (
      <Screen back title="Bài học">
        {enrolment ? (
          <EmptyState icon={FileText} title="Cần ghi danh để xem bài" body="Bài học này chỉ dành cho học viên đã ghi danh khóa học." actionLabel="Xem khóa học" onAction={() => courseId && router.replace(`/course/${courseId}`)} />
        ) : (
          <ErrorState message={errorMessage(lesson.error)} onRetry={() => void lesson.refetch()} retrying={lesson.isRefetching} />
        )}
      </Screen>
    );
  }

  const l = lesson.data;
  const quizzes = l.quizzes ?? [];

  return (
    <Screen
      back
      title={l.title}
      subtitle={course.data ? `Bài ${position}/${course.data.lessons.length} · ${course.data.title}` : undefined}
      right={courseId ? <IconButton icon={Bot} label="Hỏi AI Tutor về bài này" tone="cyan" onPress={() => router.push(`/tutor?courseId=${courseId}&lessonId=${id}`)} /> : null}
      contentClassName="pb-6"
      footer={
        <StickyFooter>
          <IconButton icon={ChevronLeft} label="Bài trước" variant="surface" disabled={!prev} onPress={() => prev && go(prev.id)} />
          <View className="flex-1">
            {isStudent ? (
              l.isCompleted ? (
                <AppButton label="Đã hoàn thành" icon={CheckCircle2} variant="soft" fullWidth size="lg" onPress={() => (next ? go(next.id) : toast('Bạn đã ở bài cuối cùng', 'info'))} />
              ) : (
                <AppButton label="Đánh dấu hoàn thành" icon={CheckCircle2} fullWidth size="lg" loading={complete.isPending} onPress={() => complete.mutate()} />
              )
            ) : (
              <AppText variant="caption" tone="muted" align="center">
                Chế độ xem trước
              </AppText>
            )}
          </View>
          <IconButton icon={ChevronRight} label="Bài tiếp theo" variant="surface" disabled={!next} onPress={() => next && go(next.id)} />
        </StickyFooter>
      }
    >
      {l.video_url ? (
        <LessonVideo
          lessonId={id}
          url={l.video_url}
          progress={l.video_progress}
          track={isStudent}
          onProgress={(progress) => {
            markActive();
            queryClient.setQueryData(qk.lesson(id), { ...l, video_progress: progress });
          }}
        />
      ) : null}

      <View className="pt-3">
        <TopTabs
          tabs={[
            { value: 'content', label: 'Nội dung' },
            { value: 'materials', label: `Tài liệu${l.materials.length + quizzes.length ? ` (${l.materials.length + quizzes.length})` : ''}` },
            { value: 'ai', label: 'AI hỗ trợ' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      <View className="gap-3 px-4 pt-4" onTouchStart={markActive}>
        {tab === 'content' ? (
          <>
            {l.summary ? (
              <AppCard className="gap-1.5 border-cyan bg-cyan-soft">
                <View className="flex-row items-center gap-2">
                  <Sparkles size={16} color={colors.cyan} />
                  <AppText variant="label" tone="cyan">
                    TÓM TẮT BÀI HỌC
                  </AppText>
                </View>
                <AppText variant="body" tone="fg2">
                  {l.summary}
                </AppText>
              </AppCard>
            ) : null}
            {l.content ? <HtmlContent html={l.content} /> : <EmptyState icon={FileText} title="Bài học chưa có phần đọc" body="Hãy xem video và tài liệu đính kèm." compact />}
          </>
        ) : null}

        {tab === 'materials' ? (
          l.materials.length + quizzes.length === 0 ? (
            <EmptyState icon={Layers} title="Không có tài liệu" body="Bài học này chưa đính kèm tài liệu hay bài kiểm tra." compact />
          ) : (
            <AppCard padded={false}>
              {l.materials.map((m) => (
                <ListItem key={m.id} icon={FileText} iconTone="cyan" title={m.file_name} subtitle={`Tài liệu · ${formatDate(m.uploaded_at)}`} onPress={() => router.push(materialHref(m) as never)} />
              ))}
              {quizzes.map((q) => (
                <ListItem key={q.id} icon={FileQuestion} iconTone="violet" title={q.title} subtitle={`Bài kiểm tra · ${q.time_limit} phút`} onPress={() => router.push(`/quiz/${q.id}?courseId=${courseId}`)} />
              ))}
            </AppCard>
          )
        ) : null}

        {tab === 'ai' && courseId ? <LessonAiPanel courseId={courseId} lessonId={id} lessonTitle={l.title} /> : null}
      </View>

      <BottomSheet
        visible={celebrate}
        onClose={() => setCelebrate(false)}
        footer={
          <AppButton
            label="Về khóa học"
            size="lg"
            fullWidth
            onPress={() => {
              setCelebrate(false);
              router.replace(`/course/${courseId}`);
            }}
          />
        }
      >
        <View className="items-center gap-3 py-4">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-success-soft">
            <PartyPopper size={36} color={colors.success} />
          </View>
          <AppText variant="display" align="center">
            Hoàn thành khóa học!
          </AppText>
          <AppText variant="body" tone="fg2" align="center">
            Chúc mừng bạn đã học xong toàn bộ bài của {course.data?.title ?? 'khóa học'}. Hãy ôn thẻ ghi nhớ để giữ kiến thức lâu hơn.
          </AppText>
        </View>
      </BottomSheet>
      {celebrate ? <Confetti /> : null}
    </Screen>
  );
}
