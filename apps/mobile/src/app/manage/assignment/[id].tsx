import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, FileText, Minus, Plus, Save, UserX } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppCard, AppInput, AppText, Avatar, Badge, Chip, EmptyState, ErrorState, Header, IconButton, OfflineBanner, Select, Skeleton, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { fileExtension, formatDateTime, formatScore } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { QUICK_FEEDBACK, filterSubmissions, isLate, nextPendingIndex, parseScore, stepScore, type SubmissionFilter } from '@/lib/instructor';
import { materialHref } from '@/lib/links';
import { fileNameFromUrl } from '@/lib/pick-file';
import { qk } from '@/lib/query-keys';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

const FILTERS: { value: SubmissionFilter; label: string }[] = [
  { value: 'pending', label: 'Chờ chấm' },
  { value: 'graded', label: 'Đã chấm' },
  { value: 'missing', label: 'Chưa nộp' },
  { value: 'all', label: 'Tất cả' },
];

/** Speed Grader: trên là bài nộp, dưới là ô chấm điểm + nhận xét nhanh, "Lưu & bài kế". */
export default function SpeedGraderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.submissions(id), queryFn: () => teachingService.submissions(id) });
  const [filter, setFilter] = useState<SubmissionFilter>('pending');
  const [studentId, setStudentId] = useState<string | null>(null);
  const [scoreText, setScoreText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string | null>(null);

  const data = query.data;
  const max = data?.assignment.max_score ?? 10;
  const rows = useMemo(() => filterSubmissions(data?.submissions ?? [], filter), [data, filter]);
  const index = Math.max(0, rows.findIndex((r) => r.student.id === studentId));
  const current = rows[index] ?? null;

  useEffect(() => {
    if (!current) return;
    if (studentId !== current.student.id) setStudentId(current.student.id);
    setScoreText(current.score != null ? String(current.score).replace('.', ',') : '');
    setFeedback(current.feedback ?? '');
    setError(null);
    // Chỉ nạp lại khi đổi bài, không ghi đè khi đang gõ.
  }, [current?.student.id]);

  const save = useMutation({
    mutationFn: ({ score }: { score: number; advance: boolean }) => teachingService.grade(id, current!.student.id, score, feedback.trim()),
    onSuccess: async (_, { advance }) => {
      haptics.success();
      toast(`Đã lưu điểm cho ${current?.student.full_name}`, 'success');
      const all = data?.submissions ?? [];
      const position = all.findIndex((r) => r.student.id === current?.student.id);
      await queryClient.invalidateQueries({ queryKey: qk.submissions(id) });
      void queryClient.invalidateQueries({ queryKey: ['teaching-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['grading-queue'] });
      if (advance) {
        const next = nextPendingIndex(all.map((r, i) => (i === position ? { ...r, score: 0 } : r)), position);
        if (next != null) {
          setFilter('pending');
          setStudentId(all[next].student.id);
        } else toast('Đã chấm hết bài chờ chấm 🎉', 'info');
      }
    },
    onError: (e) => toast(errorMessage(e), 'error'),
  });

  const submit = (advance: boolean) => {
    const parsed = parseScore(scoreText, max);
    if (parsed.error || parsed.value == null) return setError(parsed.error);
    save.mutate({ score: parsed.value, advance });
  };
  const bump = (delta: number) => {
    const parsed = parseScore(scoreText || '0', max);
    setScoreText(String(stepScore(parsed.value ?? 0, delta, max)).replace('.', ','));
    setError(null);
  };

  const isImage = current?.file_url ? ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(fileExtension(current.file_url)) : false;

  return (
    <KeyboardAvoidingView className="flex-1 bg-bg" behavior="padding" style={{ paddingTop: insets.top }}>
      <Header
        back
        title={data?.assignment.title ?? 'Chấm bài'}
        subtitle={data ? `Đã chấm ${data.total_graded}/${data.total_submitted} bài nộp · ${data.total_enrolled} sinh viên` : undefined}
      />
      <OfflineBanner />
      <View className="px-4 pb-2">
        <Select<SubmissionFilter>
          label="Bài nộp"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setStudentId(null);
          }}
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: filterSubmissions(data?.submissions ?? [], f.value).length }))}
        />
      </View>
      {query.isPending ? (
        <View className="gap-3 p-4">
          <Skeleton height={64} radius={16} />
          <Skeleton height={200} radius={16} />
        </View>
      ) : query.isError && !data ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      ) : !current ? (
        <EmptyState icon={filter === 'missing' ? UserX : FileText} title={filter === 'pending' ? 'Không còn bài chờ chấm' : 'Không có bài nộp'} body={filter === 'pending' ? 'Bạn đã chấm xong. Xem lại ở mục "Đã chấm".' : 'Chọn bộ lọc khác.'} actionLabel="Về hàng đợi" onAction={() => router.back()} />
      ) : (
        <>
          <View className="flex-row items-center gap-2 border-y border-border bg-surface px-2 py-2">
            <IconButton icon={ChevronLeft} label="Bài trước" disabled={index === 0} onPress={() => setStudentId(rows[index - 1].student.id)} />
            <Avatar name={current.student.full_name} uri={current.student.avatar_url} size={36} />
            <View className="flex-1">
              <AppText variant="bodyStrong" numberOfLines={1}>
                {current.student.full_name}
              </AppText>
              <AppText variant="caption" tone="muted">
                {current.student.student_code} · {index + 1}/{rows.length}
              </AppText>
            </View>
            <IconButton icon={ChevronRight} label="Bài kế tiếp" disabled={index >= rows.length - 1} onPress={() => setStudentId(rows[index + 1].student.id)} />
          </View>

          <ScrollView className="flex-1" contentContainerClassName="gap-3 p-4" keyboardShouldPersistTaps="handled">
            {!current.has_submitted ? (
              <EmptyState compact icon={UserX} title="Sinh viên chưa nộp bài" body="Bạn vẫn có thể nhập điểm (VD: 0 điểm khi quá hạn)." />
            ) : (
              <AppCard className="gap-2">
                <View className="flex-row flex-wrap items-center gap-2">
                  {isLate(current) ? <Badge label="Nộp trễ" tone="danger" /> : <Badge label="Đúng hạn" tone="success" />}
                  {current.edit_count ? <Badge label={`Sửa ${current.edit_count} lần`} tone="warning" /> : null}
                  <AppText variant="caption" tone="muted">
                    {formatDateTime(current.submitted_at)}
                  </AppText>
                </View>
                {current.content ? (
                  <AppText variant="body" selectable>
                    {current.content}
                  </AppText>
                ) : null}
                {current.file_url ? (
                  <Pressable accessibilityRole="link" accessibilityLabel={`Mở tệp ${fileNameFromUrl(current.file_url)}`} onPress={() => router.push(materialHref({ file_url: current.file_url as string, file_name: fileNameFromUrl(current.file_url) }) as never)} className="gap-2 rounded-md border border-border bg-bg p-2">
                    {isImage ? <Image source={{ uri: current.file_url }} style={{ width: '100%', height: 220, borderRadius: 8 }} contentFit="contain" /> : null}
                    <View className="flex-row items-center gap-2">
                      <FileText size={20} color={colors.primary} />
                      <AppText variant="bodyStrong" tone="primary" numberOfLines={1} className="flex-1">
                        {fileNameFromUrl(current.file_url)}
                      </AppText>
                    </View>
                  </Pressable>
                ) : null}
              </AppCard>
            )}
            {current.score != null ? (
              <AppText variant="caption" tone="success">
                Điểm hiện tại: {formatScore(current.score)}/{max}
              </AppText>
            ) : null}
          </ScrollView>

          <View className="gap-3 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }}>
            <View className="flex-row items-center gap-2">
              <AppText variant="bodyStrong" className="flex-1">
                Điểm (tối đa {max})
              </AppText>
              <IconButton icon={Minus} label="Giảm 0,5 điểm" variant="surface" onPress={() => bump(-0.5)} />
              <TextInput
                value={scoreText}
                onChangeText={(v) => {
                  setScoreText(v);
                  setError(null);
                }}
                keyboardType="decimal-pad"
                accessibilityLabel={`Điểm, tối đa ${max}`}
                className={`rounded-button border bg-bg px-3 text-center text-fg ${error ? 'border-danger' : 'border-border'}`}
                style={{ width: 76, minHeight: 44, fontFamily: fonts.bold, fontSize: 18 }}
              />
              <IconButton icon={Plus} label="Tăng 0,5 điểm" variant="surface" onPress={() => bump(0.5)} />
            </View>
            {error ? (
              <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
                {error}
              </AppText>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
              {QUICK_FEEDBACK.map((text) => (
                <Chip key={text} label={text} onPress={() => setFeedback((f) => (f.includes(text) ? f : f ? `${f}\n${text}` : text))} />
              ))}
            </ScrollView>
            <AppInput label="Nhận xét" value={feedback} onChangeText={setFeedback} multiline textAlignVertical="top" containerClassName="max-h-40" />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <AppButton label="Lưu" icon={Save} variant="secondary" fullWidth loading={save.isPending && !save.variables?.advance} onPress={() => submit(false)} />
              </View>
              <View className="flex-[2]">
                <AppButton label="Lưu & bài kế" fullWidth loading={save.isPending && !!save.variables?.advance} onPress={() => submit(true)} />
              </View>
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}
