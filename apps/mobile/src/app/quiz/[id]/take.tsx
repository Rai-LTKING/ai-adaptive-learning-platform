import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronLeft, ChevronRight, CloudOff, Flag, Grid3x3, Send, ShieldAlert, Timer, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QuestionContent } from '@/components/quiz/QuestionContent';
import { answerHint, QuestionInput, typeLabel } from '@/components/quiz/QuestionInput';
import { AppButton, AppCard, AppText, Badge, BottomSheet, ConfirmSheet, ErrorState, IconButton, OfflineBanner, ProgressBar, Skeleton, StickyFooter, StillMotion, useIsOffline, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { haptics } from '@/lib/haptics';
import { countUnanswered, formatRemaining, isAnswered, remainingSeconds, toAnswerPayload } from '@/lib/quiz-answer';
import { integrityStatusLabel, LeaveMonitor, remainingLeavesBeforeSubmit, formatAwayDuration } from '@/lib/quiz-integrity';
import { qk } from '@/lib/query-keys';
import { quizzesService } from '@/services/quizzes';
import { useQuizDrafts } from '@/stores/quiz-draft';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import type { AnswerValue } from '@/types/quiz';

const AUTOSAVE_MS = 700;

function TakeQuizScreenBody() {
  const { id: quizId, courseId, resume } = useLocalSearchParams<{ id: string; courseId?: string; resume?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const offline = useIsOffline();
  usePreventScreenCapture('quiz');

  // Tải đề: tiếp tục lượt đang làm hoặc bắt đầu lượt mới (backend trả lại lượt đang làm nếu có).
  const session = useQuery({
    queryKey: ['quiz-session', quizId],
    queryFn: async () => {
      if (resume) {
        const info = await quizzesService.detail(quizId);
        const active = info.my_attempts.find((a) => a.status === 'IN_PROGRESS');
        if (active && info.questions.length) return { attempt: active, questions: info.questions, title: info.title, timeLimit: info.time_limit, maxLeaves: info.max_tab_switches };
      }
      const info = await quizzesService.detail(quizId);
      const started = await quizzesService.start(quizId);
      return { ...started, title: info.title, timeLimit: info.time_limit, maxLeaves: info.max_tab_switches };
    },
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const attemptId = session.data?.attempt.id;
  const questions = useMemo(() => [...(session.data?.questions ?? [])].sort((a, b) => a.order_index - b.order_index), [session.data]);
  const begin = useQuizDrafts((s) => s.begin);
  const draft = useQuizDrafts((s) => (attemptId ? s.drafts[attemptId] : undefined));
  const setAnswer = useQuizDrafts((s) => s.setAnswer);
  const toggleFlag = useQuizDrafts((s) => s.toggleFlag);
  const setIndex = useQuizDrafts((s) => s.setIndex);
  const markSaved = useQuizDrafts((s) => s.markSaved);
  const finish = useQuizDrafts((s) => s.finish);

  const [now, setNow] = useState(Date.now());
  const [palette, setPalette] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [exitConfirm, setExitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [leaveInfo, setLeaveInfo] = useState<{ count: number; max: number; awayMs: number } | null>(null);
  const warned = useRef(false);
  const submittedRef = useRef(false);

  useEffect(() => {
    if (attemptId && session.data) begin(attemptId, { quizId, courseId: courseId ?? null, title: session.data.title });
  }, [attemptId, begin, courseId, quizId, session.data]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const index = Math.min(draft?.index ?? 0, Math.max(0, questions.length - 1));
  const question = questions[index];
  const answers = draft?.answers ?? {};
  const remaining = session.data ? remainingSeconds(session.data.attempt.started_at, session.data.timeLimit, now) : null;
  const unanswered = countUnanswered(questions, answers);
  const answeredCount = questions.length - unanswered;

  const submit = useCallback(
    async (reason: 'manual' | 'timeout') => {
      if (!attemptId || submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        await quizzesService.submit(attemptId, toAnswerPayload(useQuizDrafts.getState().drafts[attemptId]?.answers ?? {}));
        haptics.success();
        finish(attemptId);
        void queryClient.invalidateQueries({ queryKey: qk.quiz(quizId) });
        if (reason === 'timeout') toast('Hết giờ — bài đã được nộp tự động', 'warning');
        router.replace(`/quiz/attempt/${attemptId}?courseId=${courseId ?? ''}&quizId=${quizId}`);
      } catch (error) {
        submittedRef.current = false;
        toast(`${errorMessage(error)} Đáp án vẫn được giữ trên máy.`, 'error');
      } finally {
        setSubmitting(false);
        setConfirm(false);
      }
    },
    [attemptId, courseId, finish, queryClient, quizId, router, toast],
  );

  // Đồng hồ: cảnh báo khi còn 2 phút, hết giờ thì tự nộp.
  useEffect(() => {
    if (remaining === null || !attemptId) return;
    if (remaining <= 120 && remaining > 0 && !warned.current) {
      warned.current = true;
      haptics.warning();
      toast('Còn 2 phút làm bài', 'warning');
    }
    if (remaining === 0) void submit('timeout');
  }, [remaining, attemptId, submit, toast]);

  // Tự lưu lên máy chủ 700ms sau lần sửa cuối; mất mạng thì chờ có mạng rồi gửi bù.
  const dirtyKey = draft?.dirty.join(',') ?? '';
  useEffect(() => {
    if (!attemptId || !dirtyKey || offline) return undefined;
    const timer = setTimeout(async () => {
      const current = useQuizDrafts.getState().drafts[attemptId];
      if (!current?.dirty.length) return;
      const ids = [...current.dirty];
      try {
        await quizzesService.saveAnswers(attemptId, ids.filter((qid) => current.answers[qid]).map((qid) => ({ questionId: qid, answer: current.answers[qid] })));
        markSaved(attemptId, ids);
      } catch {
        // giữ "dirty" để thử lại lần sau
      }
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [attemptId, dirtyKey, offline, markSaved]);

  // Giám sát rời ứng dụng.
  useEffect(() => {
    if (!attemptId) return undefined;
    const monitor = new LeaveMonitor();
    const sub = AppState.addEventListener('change', async (state) => {
      const left = monitor.onStateChange(state);
      if (!left || submittedRef.current) return;
      try {
        const result = await quizzesService.integrity(attemptId, { type: 'LEAVE_WINDOW', duration_ms: Math.min(left.awayMs, 86_400_000), answers: toAnswerPayload(useQuizDrafts.getState().drafts[attemptId]?.answers ?? {}) });
        if (result.auto_submitted) {
          submittedRef.current = true;
          finish(attemptId);
          toast('Bạn đã rời ứng dụng quá số lần cho phép — bài đã được nộp tự động.', 'error');
          router.replace(`/quiz/attempt/${attemptId}?courseId=${courseId ?? ''}&quizId=${quizId}`);
          return;
        }
        haptics.warning();
        setLeaveInfo({ count: result.tab_switch_count, max: result.max_tab_switches, awayMs: left.awayMs });
      } catch {
        // Mất mạng: không chặn việc làm bài.
      }
    });
    return () => sub.remove();
  }, [attemptId, courseId, finish, quizId, router, toast]);

  // Nút quay lại của Android: hỏi trước khi rời bài.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setExitConfirm(true);
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  const change = (value: AnswerValue | undefined) => attemptId && question && setAnswer(attemptId, question.id, value);
  const go = (next: number) => attemptId && setIndex(attemptId, Math.max(0, Math.min(questions.length - 1, next)));
  const lowTime = remaining !== null && remaining <= 120;

  if (session.isPending) {
    return (
      <View className="flex-1 gap-4 bg-bg p-4" style={{ paddingTop: insets.top + 16 }}>
        <Skeleton width="60%" height={22} />
        <Skeleton height={8} />
        <Skeleton height={120} radius={16} />
        <Skeleton height={56} radius={16} />
        <Skeleton height={56} radius={16} />
      </View>
    );
  }
  if (session.isError || !session.data || !question) {
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
        <View className="px-2">
          <IconButton icon={X} label="Đóng" onPress={() => router.back()} />
        </View>
        <ErrorState title="Chưa mở được bài kiểm tra" message={session.isError ? errorMessage(session.error) : 'Bài kiểm tra chưa có câu hỏi.'} onRetry={() => void session.refetch()} retrying={session.isRefetching} />
      </View>
    );
  }

  const flagged = draft?.flags.includes(question.id) ?? false;
  const last = index === questions.length - 1;

  const answeredNow = isAnswered(question, answers[question.id]);

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <View className="border-b border-border bg-surface">
        <View className="flex-row items-center gap-2 px-2" style={{ minHeight: 56 }}>
          <IconButton icon={X} label="Thoát bài làm" onPress={() => setExitConfirm(true)} />
          <View className="flex-1">
            <AppText variant="bodyStrong" numberOfLines={1}>
              {session.data.title}
            </AppText>
            <AppText variant="caption" tone="muted">
              Đã làm {answeredCount}/{questions.length} câu
            </AppText>
          </View>
          {remaining !== null ? (
            <View
              accessibilityRole="timer"
              accessibilityLabel={`Còn ${formatRemaining(remaining)}`}
              accessibilityLiveRegion={lowTime ? 'assertive' : 'none'}
              className={`mr-2 flex-row items-center gap-1.5 rounded-xl px-3 py-2 ${lowTime ? 'bg-danger' : 'bg-primary-soft'}`}
            >
              <Timer size={16} color={lowTime ? '#FFFFFF' : colors.primary} />
              <AppText variant="bodyStrong" tone={lowTime ? 'white' : 'primary'} style={{ fontVariant: ['tabular-nums'] }}>
                {formatRemaining(remaining)}
              </AppText>
            </View>
          ) : null}
        </View>
        {/* Dải số câu: chạm để chuyển câu; màu cho biết đã làm / đang xem / đánh dấu. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}>
          {questions.map((q, i) => {
            const done = isAnswered(q, answers[q.id]);
            const flag = draft?.flags.includes(q.id);
            const current = i === index;
            return (
              <Pressable
                key={q.id}
                accessibilityRole="button"
                accessibilityLabel={`Đến câu ${i + 1}${done ? ', đã làm' : ', chưa làm'}${flag ? ', đã đánh dấu' : ''}`}
                onPress={() => go(i)}
                className={`h-9 w-9 items-center justify-center rounded-xl ${current ? 'bg-ink' : done ? 'bg-primary-soft' : 'bg-subtle'} ${flag && !current ? 'border-2 border-warning' : ''}`}
              >
                <AppText variant="caption" tone={current ? 'onInk' : done ? 'primary' : 'fg2'} style={{ fontFamily: fonts.bold }}>
                  {i + 1}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
        <ProgressBar value={(answeredCount / questions.length) * 100} height={3} label="Tiến độ làm bài" />
      </View>
      <OfflineBanner />
      {draft?.dirty.length && offline ? (
        <View className="flex-row items-center gap-2 px-4 pt-2">
          <CloudOff size={14} color={colors.muted} />
          <AppText variant="caption" tone="muted">
            {draft.dirty.length} câu đã lưu trên máy, sẽ đồng bộ khi có mạng.
          </AppText>
        </View>
      ) : null}

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 pb-8 pt-4" keyboardShouldPersistTaps="handled">
        <AppCard padded={false}>
          <View className="flex-row items-center gap-2 px-4 pb-3 pt-4">
            <View className="rounded-xl bg-primary px-3 py-1.5">
              <AppText variant="label" tone="white">
                Câu {index + 1}/{questions.length}
              </AppText>
            </View>
            <Badge label={typeLabel(String(question.type))} tone="info" />
            <View className="flex-1" />
            <AppText variant="caption" tone="muted" style={{ fontFamily: fonts.semibold }}>
              {question.points > 0 ? `${question.points} điểm` : 'Khảo sát'}
            </AppText>
          </View>
          <View className="h-px bg-border" />
          <View className="gap-3 p-4">
            <QuestionContent content={question.content} blocks={question.content_blocks} />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: flagged }}
              accessibilityLabel={flagged ? 'Bỏ đánh dấu xem lại' : 'Đánh dấu để xem lại'}
              onPress={() => {
                haptics.selection();
                if (attemptId) toggleFlag(attemptId, question.id);
              }}
              className={`flex-row items-center gap-1.5 self-start rounded-full border px-3 py-1.5 ${flagged ? 'border-warning bg-warning-soft' : 'border-border bg-bg'}`}
              style={{ minHeight: 36 }}
            >
              <Flag size={14} color={flagged ? colors.warning : colors.muted} fill={flagged ? colors.warning : 'transparent'} />
              <AppText variant="caption" tone={flagged ? 'warning' : 'fg2'} style={{ fontFamily: fonts.semibold }}>
                {flagged ? 'Đã đánh dấu xem lại' : 'Đánh dấu để xem lại'}
              </AppText>
            </Pressable>
          </View>
        </AppCard>

        <View className="gap-3">
          <View className="flex-row items-center gap-2 px-1">
            <AppText variant="label" tone="muted" className="flex-1">
              Câu trả lời của bạn · {answerHint(String(question.type))}
            </AppText>
            {answeredNow ? <Badge label="Đã trả lời" tone="success" icon={Check} /> : <Badge label="Chưa trả lời" />}
          </View>
          <QuestionInput key={question.id} question={question} value={answers[question.id]} onChange={change} disabled={submitting} />
        </View>
      </ScrollView>

      <StickyFooter>
        <AppButton label="Trước" icon={ChevronLeft} variant="secondary" size="lg" disabled={index === 0} onPress={() => go(index - 1)} />
        <View className="flex-1">
          <AppButton label={`${answeredCount}/${questions.length}`} icon={Grid3x3} variant="soft" size="lg" fullWidth onPress={() => setPalette(true)} accessibilityHint="Mở bảng câu hỏi" />
        </View>
        {last ? <AppButton label="Nộp bài" icon={Send} size="lg" onPress={() => setConfirm(true)} /> : <AppButton label="Câu tiếp" iconRight={ChevronRight} size="lg" onPress={() => go(index + 1)} />}
      </StickyFooter>

      <BottomSheet
        visible={palette}
        onClose={() => setPalette(false)}
        title="Bảng câu hỏi"
        subtitle={`Đã làm ${answeredCount}/${questions.length} · đánh dấu ${draft?.flags.length ?? 0}`}
        footer={<AppButton label="Nộp bài" icon={Send} size="lg" fullWidth onPress={() => (setPalette(false), setConfirm(true))} />}
      >
        <View className="flex-row flex-wrap gap-2.5">
          {questions.map((q, i) => {
            const done = isAnswered(q, answers[q.id]);
            const flag = draft?.flags.includes(q.id);
            const current = i === index;
            return (
              <Pressable
                key={q.id}
                accessibilityRole="button"
                accessibilityLabel={`Câu ${i + 1}${done ? ', đã làm' : ', chưa làm'}${flag ? ', đã đánh dấu' : ''}`}
                onPress={() => {
                  go(i);
                  setPalette(false);
                }}
                className={`h-12 w-12 items-center justify-center rounded-md ${done ? 'bg-primary' : 'bg-bg'} ${current ? 'border-2 border-fg' : flag ? 'border-2 border-warning' : 'border border-border'}`}
              >
                <AppText variant="bodyStrong" tone={done ? 'onPrimary' : 'fg'}>
                  {i + 1}
                </AppText>
                {flag ? (
                  <View className="absolute -right-1 -top-1 rounded-full bg-warning p-0.5">
                    <Flag size={10} color={colors.onPrimary} />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View className="flex-row flex-wrap gap-4 pt-2">
          <Legend className="bg-primary" label="Đã làm" />
          <Legend className="border border-border bg-bg" label="Chưa làm" />
          <Legend className="border-2 border-warning" label="Đánh dấu" />
        </View>
      </BottomSheet>

      <ConfirmSheet
        visible={confirm}
        title="Nộp bài kiểm tra?"
        message={unanswered > 0 ? `Bạn còn ${unanswered} câu chưa trả lời. Sau khi nộp sẽ không sửa được bài.` : 'Bạn đã trả lời tất cả câu hỏi. Sau khi nộp sẽ không sửa được bài.'}
        confirmLabel="Nộp bài"
        cancelLabel="Làm tiếp"
        loading={submitting}
        onConfirm={() => void submit('manual')}
        onCancel={() => setConfirm(false)}
      />
      <ConfirmSheet
        visible={exitConfirm}
        title="Tạm rời bài làm?"
        message="Đáp án đã lưu trên máy. Đồng hồ vẫn tiếp tục chạy, hãy quay lại trước khi hết giờ."
        confirmLabel="Rời bài"
        cancelLabel="Ở lại làm tiếp"
        tone="danger"
        onConfirm={() => {
          setExitConfirm(false);
          router.back();
        }}
        onCancel={() => setExitConfirm(false)}
      />
      <BottomSheet visible={!!leaveInfo} onClose={() => setLeaveInfo(null)} title="Đã ghi nhận rời ứng dụng" footer={<AppButton label="Tiếp tục làm bài" size="lg" fullWidth onPress={() => setLeaveInfo(null)} />}>
        {leaveInfo ? (
          <View className="flex-row gap-3 rounded-card bg-warning-soft p-4">
            <ShieldAlert size={22} color={colors.warning} />
            <View className="flex-1 gap-1">
              <AppText variant="bodyStrong">{integrityStatusLabel(leaveInfo.count, leaveInfo.max)}</AppText>
              <AppText variant="body" tone="fg2">
                Bạn đã rời ứng dụng {formatAwayDuration(leaveInfo.awayMs)}.{' '}
                {remainingLeavesBeforeSubmit(leaveInfo.count, leaveInfo.max) !== null
                  ? `Còn ${remainingLeavesBeforeSubmit(leaveInfo.count, leaveInfo.max)} lần trước khi bài tự động được nộp.`
                  : 'Giảng viên có thể xem nhật ký này.'}
              </AppText>
            </View>
          </View>
        ) : null}
      </BottomSheet>
    </View>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={`h-4 w-4 rounded ${className}`} />
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
    </View>
  );
}

/** Trong lúc làm bài: tắt mọi hiệu ứng chuyển động (nhún nút, thanh tiến độ chạy, sheet trượt) để thao tác chính xác. */
export default function TakeQuizScreen() {
  return (
    <StillMotion>
      <TakeQuizScreenBody />
    </StillMotion>
  );
}
