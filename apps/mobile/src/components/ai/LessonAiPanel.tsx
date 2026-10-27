import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { backoffInterval } from '@/lib/query-policy';
import { useRouter } from 'expo-router';
import { Bot, BookMarked, Dumbbell, Layers, NotebookPen, Plus, Search, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { AppButton, AppCard, AppText, Divider, ListItem, SearchBar, Skeleton, useDebounced, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { qk } from '@/lib/query-keys';
import { ACTIVE_JOB, contentService, flashcardsService, jobStatusText, searchService, type AiJob, type AiJobKind, type CardSetContent, type NotesContent } from '@/services/ai';
import { useTheme } from '@/theme/ThemeProvider';

/** Thời điểm bắt đầu tác vụ AI (để dừng hỏi lại sau một lúc); thiếu thì tính từ bây giờ. */
function jobStartedAt(createdAt: string | null | undefined): number {
  const at = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(at) ? at : Date.now();
}

/** Nội dung AI của bài: đọc bản đã có, yêu cầu tạo mới, theo dõi tiến độ (hỏi lại 5s/lần khi đang chạy). */
function useLessonContent<C>(courseId: string, lessonId: string, kind: AiJobKind) {
  const queryClient = useQueryClient();
  const key = qk.aiContents(lessonId, kind);
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const current = queryClient.getQueryData<AiJob<C> | null>(key);
      if (current && ACTIVE_JOB.has(current.status)) return contentService.job<C>(current.id);
      return contentService.latest<C>(lessonId, kind);
    },
    // Đang tạo: hỏi lại 5s → 10s → 20s, dừng sau 5 phút (sự kiện realtime ai:job_updated vẫn làm mới nếu có).
    refetchInterval: (q) => (q.state.data && ACTIVE_JOB.has((q.state.data as AiJob).status) ? backoffInterval(q.state.dataUpdateCount, jobStartedAt((q.state.data as AiJob).created_at), Date.now(), { base: 5000, max: 20_000, giveUpMs: 10 * 60_000 }) : false),
  });
  const generate = useMutation({
    mutationFn: () => contentService.generate<C>(kind, courseId, lessonId),
    onSuccess: (job) => queryClient.setQueryData(key, job),
  });
  return { query, generate };
}

function JobProgress({ job }: { job: AiJob }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2 py-2" accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.cyan} />
      <AppText variant="caption" tone="muted">
        {jobStatusText(job)}
      </AppText>
    </View>
  );
}

function NotesCard({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const { colors } = useTheme();
  const toast = useToast();
  const { query, generate } = useLessonContent<NotesContent>(courseId, lessonId, 'NOTES');
  const job = query.data;
  const ready = job && (job.status === 'READY' || job.status === 'APPROVED') && job.content;

  return (
    <AppCard className="gap-3">
      <View className="flex-row items-center gap-2">
        <NotebookPen size={18} color={colors.violet} />
        <AppText variant="h2" className="flex-1">
          Ghi chú học tập AI
        </AppText>
      </View>
      {query.isPending ? (
        <Skeleton height={80} radius={12} />
      ) : ready && job.content ? (
        <View className="gap-3">
          {job.content.concepts.map((c) => (
            <View key={c.term} className="gap-0.5">
              <AppText variant="bodyStrong">{c.term}</AppText>
              <AppText variant="body" tone="fg2">
                {c.definition}
              </AppText>
              {c.example ? (
                <AppText variant="mono" tone="muted">
                  {c.example}
                </AppText>
              ) : null}
            </View>
          ))}
          {job.content.takeaways.length ? (
            <View className="gap-1 rounded-md bg-primary-soft p-3">
              <AppText variant="label" tone="primary">
                CẦN NHỚ
              </AppText>
              {job.content.takeaways.map((t) => (
                <AppText key={t} variant="body">
                  • {t}
                </AppText>
              ))}
            </View>
          ) : null}
        </View>
      ) : job && ACTIVE_JOB.has(job.status) ? (
        <JobProgress job={job} />
      ) : (
        <View className="gap-2">
          <AppText variant="body" tone="muted">
            {job?.status === 'REJECTED' ? 'Giảng viên đã ẩn bộ ghi chú này.' : job?.status === 'FAILED' ? 'Lần tạo trước chưa thành công.' : 'AI tóm lược khái niệm, định nghĩa và ví dụ của bài để bạn ôn nhanh.'}
          </AppText>
          {job?.status !== 'REJECTED' ? (
            <AppButton label="Tạo ghi chú bằng AI" icon={Sparkles} variant="soft" loading={generate.isPending} onPress={() => generate.mutate(undefined, { onError: (e) => toast(errorMessage(e), 'error') })} />
          ) : null}
        </View>
      )}
    </AppCard>
  );
}

function CardSetCard({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const { colors } = useTheme();
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { query, generate } = useLessonContent<CardSetContent>(courseId, lessonId, 'FLASHCARD_SET');
  const [open, setOpen] = useState<string[]>([]);
  const job = query.data;
  const cards = job?.content?.cards ?? [];
  const add = useMutation({
    mutationFn: () => flashcardsService.fromSet(job!.id),
    onSuccess: (result) => {
      toast(`Đã thêm ${result.added} thẻ vào bộ ôn`, 'success');
      void queryClient.invalidateQueries({ queryKey: qk.flashcards(courseId) });
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  return (
    <AppCard className="gap-3">
      <View className="flex-row items-center gap-2">
        <Layers size={18} color={colors.success} />
        <AppText variant="h2" className="flex-1">
          Bộ thẻ ghi nhớ AI
        </AppText>
      </View>
      {query.isPending ? (
        <Skeleton height={60} radius={12} />
      ) : cards.length ? (
        <>
          {cards.map((card) => {
            const flipped = open.includes(card.key);
            return (
              <Pressable
                key={card.key}
                accessibilityRole="button"
                accessibilityLabel={flipped ? `Đáp án: ${card.back}` : `${card.front}. Chạm để xem đáp án`}
                onPress={() => setOpen((keys) => (flipped ? keys.filter((k) => k !== card.key) : [...keys, card.key]))}
                className={`rounded-md border p-3 ${flipped ? 'border-success bg-success-soft' : 'border-border bg-bg'}`}
                style={{ minHeight: 52 }}
              >
                <AppText variant="body">{flipped ? card.back : card.front}</AppText>
              </Pressable>
            );
          })}
          <View className="flex-row gap-2">
            <AppButton label={`Thêm ${cards.length} thẻ vào bộ ôn`} icon={Plus} size="sm" loading={add.isPending} onPress={() => add.mutate()} />
            <AppButton label="Ôn ngay" size="sm" variant="ghost" onPress={() => router.push(`/flashcards?courseId=${courseId}`)} />
          </View>
        </>
      ) : job && ACTIVE_JOB.has(job.status) ? (
        <JobProgress job={job} />
      ) : (
        <View className="gap-2">
          <AppText variant="body" tone="muted">
            Tạo nhanh thẻ hỏi–đáp từ nội dung bài để ôn theo lặp lại ngắt quãng.
          </AppText>
          <AppButton label="Tạo thẻ bằng AI" icon={Sparkles} variant="soft" loading={generate.isPending} onPress={() => generate.mutate(undefined, { onError: (e) => toast(errorMessage(e), 'error') })} />
        </View>
      )}
    </AppCard>
  );
}

function SemanticSearch({ courseId }: { courseId: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 400);
  const results = useQuery({ queryKey: ['ai-search', courseId, debounced], queryFn: () => searchService.search(debounced, courseId), enabled: debounced.trim().length >= 3 });
  return (
    <AppCard className="gap-3">
      <View className="flex-row items-center gap-2">
        <Search size={18} color={colors.cyan} />
        <AppText variant="h2">Tìm trong tài liệu môn học</AppText>
      </View>
      <SearchBar value={q} onChangeText={setQ} placeholder="VD: promise, event loop…" label="Tìm theo ngữ nghĩa trong tài liệu" />
      {results.isFetching ? <Skeleton height={44} radius={12} /> : null}
      {debounced.trim().length >= 3 && results.data?.length === 0 ? (
        <AppText variant="caption" tone="muted">
          Không tìm thấy đoạn phù hợp. Thử diễn đạt khác.
        </AppText>
      ) : null}
      {(results.data ?? []).map((r, i) => (
        <View key={`${r.title}-${i}`}>
          {i ? <Divider /> : null}
          <ListItem
            icon={BookMarked}
            iconTone="cyan"
            title={r.lesson_title ?? r.title}
            subtitle={r.snippet}
            meta={r.page ? `tr. ${r.page}` : undefined}
            onPress={() => (r.file_url ? router.push(`/viewer?url=${encodeURIComponent(r.file_url)}&title=${encodeURIComponent(r.title)}`) : r.lesson_id ? router.push(`/lesson/${r.lesson_id}?courseId=${courseId}`) : undefined)}
          />
        </View>
      ))}
    </AppCard>
  );
}

/** Tab "AI hỗ trợ" của bài học. */
export function LessonAiPanel({ courseId, lessonId, lessonTitle }: { courseId: string; lessonId: string; lessonTitle: string }) {
  const router = useRouter();
  return (
    <View className="gap-3">
      <AppCard padded={false}>
        <ListItem icon={Bot} iconTone="cyan" title="Hỏi AI Tutor về bài này" subtitle={`Trả lời dựa trên tài liệu của "${lessonTitle}", có trích dẫn`} onPress={() => router.push(`/tutor?courseId=${courseId}&lessonId=${lessonId}`)} />
        <Divider inset={68} />
        <ListItem icon={Dumbbell} iconTone="violet" title="Luyện tập nhanh" subtitle="5 câu củng cố kiến thức của bài" onPress={() => router.push(`/practice/new?courseId=${courseId}&lessonId=${lessonId}`)} />
      </AppCard>
      <NotesCard courseId={courseId} lessonId={lessonId} />
      <CardSetCard courseId={courseId} lessonId={lessonId} />
      <SemanticSearch courseId={courseId} />
      <AppText variant="caption" tone="muted">
        AI gợi ý cách làm chứ không làm bài hộ. Luôn đối chiếu với tài liệu gốc.
      </AppText>
    </View>
  );
}
