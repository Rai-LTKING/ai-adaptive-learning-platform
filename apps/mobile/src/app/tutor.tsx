import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createBatcher } from '@/lib/frame-batch';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bot, FileText, History, Lock, MessageSquarePlus, Send, Sparkles, Square, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Markdown } from '@/components/ai/Markdown';
import { CourseListCard } from '@/components/course/CourseCards';
import { AppCard, AppText, Badge, BottomSheet, Divider, EmptyState, ErrorState, Header, IconButton, ListItem, OfflineBanner, QueryView, Skeleton, SkeletonList, useToast } from '@/components/ui';
import { hasAnswerFor, pendingToMessage, quotaLabel, reduceTutorEvent, sourceLabels, startPending, type PendingAnswer, type TutorMessage, type TutorSource } from '@/lib/ai-tutor-state';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { relativeTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { tutorErrorText, tutorService } from '@/services/ai';
import { coursesService } from '@/services/courses';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

const SUGGESTIONS = ['Giải thích khái niệm chính của bài này', 'Cho mình một ví dụ minh họa', 'Tóm tắt nội dung trong 5 ý', 'Những lỗi thường gặp là gì?'];

const STAGE_TEXT: Record<string, string> = { sending: 'Đang gửi câu hỏi…', searching: 'Đang tìm trong tài liệu môn học…', writing: 'Đang viết câu trả lời…' };

type SavedThread = Awaited<ReturnType<typeof tutorService.get>>;

/** Tải lại cuộc trò chuyện tới khi câu trả lời cho `question` đã được lưu (server lưu ngay trước sự kiện "done"). */
async function loadSavedAnswer(conversationId: string, question: string): Promise<SavedThread | null> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const thread = await tutorService.get(conversationId);
      if (hasAnswerFor(thread.messages, question)) return thread;
    } catch {
      return null;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return null;
}

function SourceChips({ sources, onOpen }: { sources: TutorSource[]; onOpen: (s: TutorSource) => void }) {
  const { colors } = useTheme();
  const labels = sourceLabels(sources);
  const cited = sources.filter((s) => s.cited);
  if (!cited.length) return null;
  return (
    <View className="gap-1.5 pt-1">
      <AppText variant="label" tone="muted">
        NGUỒN THAM KHẢO
      </AppText>
      {cited.map((s) => (
        <Pressable key={s.n} accessibilityRole="link" accessibilityLabel={`Mở nguồn ${s.n}: ${labels[s.n]}`} onPress={() => onOpen(s)} className="flex-row items-center gap-2 rounded-md bg-cyan-soft px-3 py-2" style={{ minHeight: 40 }}>
          <AppText variant="caption" tone="cyan">
            [{s.n}]
          </AppText>
          <FileText size={14} color={colors.cyan} />
          <AppText variant="caption" tone="fg2" className="flex-1" numberOfLines={1}>
            {labels[s.n]}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

export default function TutorScreen() {
  const params = useLocalSearchParams<{ courseId?: string; lessonId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [courseId, setCourseId] = useState<string | undefined>(params.courseId);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const [local, setLocal] = useState<TutorMessage[]>([]);
  const [history, setHistory] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<FlatList<TutorMessage>>(null);

  const myCourses = useQuery({ queryKey: qk.myCourses, queryFn: coursesService.myCourses, enabled: !courseId });
  const course = useQuery({ queryKey: qk.course(courseId ?? ''), queryFn: () => coursesService.detail(courseId as string), enabled: !!courseId });
  const status = useQuery({ queryKey: qk.tutorStatus(courseId ?? ''), queryFn: () => tutorService.status(courseId as string), enabled: !!courseId });
  const conversations = useQuery({ queryKey: qk.tutorConversations(courseId ?? ''), queryFn: () => tutorService.conversations(courseId as string), enabled: !!courseId });
  const thread = useQuery({ queryKey: qk.tutorConversation(conversationId ?? ''), queryFn: () => tutorService.get(conversationId as string), enabled: !!conversationId });

  useEffect(() => setLocal([]), [conversationId]);
  useEffect(() => () => abortRef.current?.abort(), []);

  const messages = useMemo(() => {
    const saved = thread.data?.messages ?? [];
    const ids = new Set(saved.map((m) => m.id));
    return [...saved, ...local.filter((m) => !ids.has(m.id))];
  }, [thread.data, local]);

  const remove = useMutation({
    mutationFn: tutorService.remove,
    onSuccess: (_, id) => {
      if (id === conversationId) setConversationId(null);
      void queryClient.invalidateQueries({ queryKey: qk.tutorConversations(courseId ?? '') });
    },
  });

  const feedback = useMutation({ mutationFn: ({ id, value }: { id: string; value: -1 | 1 }) => tutorService.feedback(id, value), onSuccess: () => toast('Cảm ơn bạn đã đánh giá câu trả lời', 'success') });

  const blocked = status.data?.blocked ?? null;
  const quota = pending?.quota ?? status.data?.quota ?? null;
  const outOfQuota = quota?.remaining_today === 0;
  const busy = !!pending && pending.stage !== 'done' && pending.stage !== 'error';
  const maxChars = status.data?.max_question_chars ?? 1000;

  const openSource = (source: TutorSource) => {
    if (source.source_type === 'MATERIAL' && source.file_url) router.push(`/viewer?url=${encodeURIComponent(source.file_url)}&title=${encodeURIComponent(source.title)}`);
    else if (source.lesson_id) router.push(`/lesson/${source.lesson_id}?courseId=${courseId}`);
  };

  const batchRef = useRef<ReturnType<typeof createBatcher<PendingAnswer>> | null>(null);
  const ask = async (questionText: string) => {
    const question = questionText.trim();
    if (!question || !courseId || busy) return;
    setInput('');
    const now = new Date().toISOString();
    setLocal((list) => [...list, { id: `local-${now}`, sender: 'USER', message: question, sources: [], mode: null, status: 'COMPLETED', feedback: null, created_at: now }]);
    let state = startPending(question);
    setPending(state);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let id = conversationId;
      if (!id) {
        const created = await tutorService.create(courseId, params.lessonId ?? null);
        id = created.id;
        setConversationId(id);
      }
      // Gộp các token đến dồn dập thành ~16 lần cập nhật/giây (ít render & phân tích Markdown hơn).
      const batch = createBatcher(setPending);
      batchRef.current = batch;
      await tutorService.stream(
        id,
        { question, lesson_id: params.lessonId ?? null },
        (event) => {
          state = reduceTutorEvent(state, event);
          if (event.event === 'token') batch.push(state);
          else {
            batch.push(state);
            batch.flush();
          }
        },
        controller.signal,
      );
      batch.flush();
      // Kết quả cuối lấy từ server: trên một số máy Android luồng SSE của expo/fetch về rỗng (không token nào),
      // trước đây để lại bong bóng trống dù server đã trả lời và lưu xong.
      const saved = await loadSavedAnswer(id, question);
      if (saved) {
        queryClient.setQueryData(qk.tutorConversation(id), saved);
        setLocal([]);
      } else {
        setLocal((list) => [...list, pendingToMessage(state, new Date().toISOString())]);
      }
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: qk.tutorConversations(courseId) });
      void queryClient.invalidateQueries({ queryKey: qk.tutorStatus(courseId) });
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') {
        setLocal((list) => [...list, { ...pendingToMessage({ ...state, stage: 'done' }, new Date().toISOString()), message: `${state.text}\n\n_(Đã dừng — câu trả lời đầy đủ vẫn được lưu trong lịch sử.)_` }]);
        setPending(null);
        return;
      }
      const message = error instanceof ApiError ? tutorErrorText(error.status, error.message) : errorMessage(error);
      setPending({ ...state, stage: 'error', error: message });
      if (error instanceof ApiError && (error.status === 423 || error.status === 403 || error.status === 429)) void status.refetch();
    } finally {
      batchRef.current?.flush();
      batchRef.current = null;
      abortRef.current = null;
    }
  };

  if (!courseId) {
    return (
      <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
        <Header back title="Trợ lý học tập AI" subtitle="Chọn khóa học để hỏi đáp theo tài liệu" />
        <QueryView query={myCourses} isEmpty={(d) => d.length === 0} empty={{ icon: Bot, title: 'Chưa có khóa học', body: 'Ghi danh một khóa học để dùng AI Tutor.' }}>
          {(list) => (
            <FlatList
              data={list.filter((e) => e.status !== 'DROPPED')}
              keyExtractor={(e) => e.id}
              contentContainerStyle={{ padding: 16, gap: 12 }}
              renderItem={({ item }) => <CourseListCard course={item.course} progress={item.progress_percentage} onPress={() => setCourseId(item.course_id)} />}
            />
          )}
        </QueryView>
      </View>
    );
  }

  const renderMessage = ({ item }: { item: TutorMessage }) =>
    item.sender === 'USER' ? (
      <View className="max-w-[85%] self-end rounded-card rounded-br-md bg-primary px-4 py-3">
        <AppText variant="body" tone="onPrimary">
          {item.message}
        </AppText>
      </View>
    ) : (
      <View className="gap-2 self-stretch">
        <View className="flex-row items-center gap-2">
          <View className="h-7 w-7 items-center justify-center rounded-full bg-cyan-soft">
            <Bot size={16} color={colors.cyan} />
          </View>
          {item.mode === 'HINT' ? <Badge label="Gợi ý cách làm — không giải hộ" tone="warning" /> : item.mode === 'NO_SOURCE' ? <Badge label="Không tìm thấy trong tài liệu" /> : null}
        </View>
        <AppCard className="gap-2">
          <Markdown text={item.message} onCite={(n) => { const s = item.sources.find((x) => x.n === n); if (s) openSource(s); }} />
          <SourceChips sources={item.sources} onOpen={openSource} />
          {!item.id.startsWith('pending') && !item.id.startsWith('local') ? (
            <View className="flex-row items-center justify-end gap-1 pt-1">
              <IconButton icon={ThumbsUp} label="Câu trả lời hữu ích" size={18} tone={item.feedback === 1 ? 'success' : 'muted'} onPress={() => feedback.mutate({ id: item.id, value: 1 })} />
              <IconButton icon={ThumbsDown} label="Câu trả lời chưa tốt" size={18} tone={item.feedback === -1 ? 'danger' : 'muted'} onPress={() => feedback.mutate({ id: item.id, value: -1 })} />
            </View>
          ) : null}
        </AppCard>
      </View>
    );

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior="padding" style={{ paddingTop: insets.top }}>
      <Header
        back
        title="Trợ lý học tập AI"
        subtitle={course.data?.title}
        right={
          <>
            <IconButton icon={History} label="Lịch sử trò chuyện" onPress={() => setHistory(true)} />
            <IconButton icon={MessageSquarePlus} label="Cuộc trò chuyện mới" onPress={() => setConversationId(null)} />
          </>
        }
      />
      <OfflineBanner />
      <View className="flex-row flex-wrap items-center gap-2 px-4 pb-2">
        {quotaLabel(quota) ? <Badge label={quotaLabel(quota) as string} tone={outOfQuota ? 'danger' : 'cyan'} icon={Sparkles} /> : status.isPending ? <Skeleton width={160} height={24} radius={999} /> : null}
        {params.lessonId ? <Badge label="Theo ngữ cảnh bài đang học" /> : null}
      </View>
      {blocked ? (
        <View accessibilityRole="alert" className="mx-4 mb-2 flex-row gap-3 rounded-card bg-warning-soft p-3">
          <Lock size={18} color={colors.warning} />
          <AppText variant="body" tone="fg2" className="flex-1">
            {blocked.reason === 'QUIZ_IN_PROGRESS' ? 'Bạn đang làm bài kiểm tra của khóa này — AI Tutor tạm khóa cho tới khi nộp bài.' : blocked.message}
          </AppText>
        </View>
      ) : null}

      {status.isError ? (
        <ErrorState compact message={errorMessage(status.error)} onRetry={() => void status.refetch()} />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderMessage}
          contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: !pending })}
          ListEmptyComponent={
            thread.isPending && conversationId ? (
              <SkeletonList count={2} withMedia={false} />
            ) : (
              <View className="flex-1 justify-center gap-4">
                <EmptyState icon={Bot} title="Hỏi bất cứ điều gì về môn học" body="Câu trả lời dựa trên tài liệu của khóa và có trích dẫn nguồn để bạn kiểm chứng." compact />
                <View className="gap-2">
                  {SUGGESTIONS.map((s) => (
                    <Pressable key={s} accessibilityRole="button" disabled={!!blocked || outOfQuota} onPress={() => void ask(s)} className="rounded-button border border-border bg-surface px-4 py-3" style={{ minHeight: 48 }}>
                      <AppText variant="body">{s}</AppText>
                    </Pressable>
                  ))}
                </View>
              </View>
            )
          }
          ListFooterComponent={
            pending ? (
              <View className="mt-4 gap-2">
                {pending.stage === 'error' ? (
                  <View accessibilityRole="alert" className="rounded-card bg-danger-soft p-3">
                    <AppText variant="body" tone="danger">
                      {pending.error}
                    </AppText>
                  </View>
                ) : (
                  <AppCard className="gap-2">
                    {pending.text ? <Markdown text={pending.text} /> : null}
                    <View className="flex-row items-center gap-2">
                      <ActivityIndicator size="small" color={colors.cyan} />
                      <AppText variant="caption" tone="muted" className="flex-1" accessibilityLiveRegion="polite">
                        {STAGE_TEXT[pending.stage] ?? ''}
                      </AppText>
                      <Pressable accessibilityRole="button" accessibilityLabel="Dừng tạo câu trả lời" onPress={() => abortRef.current?.abort()} className="flex-row items-center gap-1 rounded-full border border-border px-3 py-1.5" style={{ minHeight: 36 }}>
                        <Square size={12} color={colors.fg} fill={colors.fg} />
                        <AppText variant="caption">Dừng</AppText>
                      </Pressable>
                    </View>
                  </AppCard>
                )}
              </View>
            ) : undefined
          }
        />
      )}

      <View className="flex-row items-end gap-2 border-t border-border bg-surface px-3 pt-2" style={{ paddingBottom: Math.max(10, insets.bottom) }}>
        <TextInput
          accessibilityLabel="Câu hỏi cho AI Tutor"
          value={input}
          onChangeText={(t) => setInput(t.slice(0, maxChars))}
          placeholder={blocked ? 'AI Tutor đang tạm khóa' : outOfQuota ? 'Đã hết lượt hỏi hôm nay' : 'Hỏi về bài học…'}
          placeholderTextColor={colors.muted}
          editable={!blocked && !outOfQuota}
          multiline
          style={{ flex: 1, maxHeight: 120, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, color: colors.fg, paddingHorizontal: 16, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 15 }}
        />
        <IconButton icon={Send} label="Gửi câu hỏi" variant="soft" tone="primary" disabled={!input.trim() || busy || !!blocked || outOfQuota} onPress={() => void ask(input)} />
      </View>

      <BottomSheet visible={history} onClose={() => setHistory(false)} title="Lịch sử trò chuyện" subtitle={course.data?.title}>
        <QueryView query={conversations} compact skeleton={<SkeletonList count={3} withMedia={false} />} empty={{ icon: History, title: 'Chưa có cuộc trò chuyện', body: 'Câu hỏi của bạn sẽ được lưu tại đây.', compact: true }}>
          {(list) => (
            <AppCard padded={false}>
              {list.map((c, i) => (
                <View key={c.id}>
                  {i ? <Divider inset={16} /> : null}
                  <ListItem
                    title={c.title}
                    subtitle={`${c.lesson_title ? `${c.lesson_title} · ` : ''}${c.question_count} câu hỏi · ${relativeTime(c.updated_at)}`}
                    onPress={() => {
                      setConversationId(c.id);
                      setHistory(false);
                    }}
                    right={<IconButton icon={Trash2} label={`Xóa cuộc trò chuyện ${c.title}`} tone="danger" size={18} onPress={() => remove.mutate(c.id)} />}
                  />
                </View>
              ))}
            </AppCard>
          )}
        </QueryView>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}
