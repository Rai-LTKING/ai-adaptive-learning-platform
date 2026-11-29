import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cdnImage } from '@/lib/cdn-image';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Camera, ClipboardList, Clock, FileText, FileUp, Images, MessageSquareQuote, Paperclip, Send, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AppButton, AppCard, AppInput, AppText, Badge, ConfirmSheet, Divider, KeyValue, ListItem, QueryView, Screen, Skeleton, StickyFooter, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { dueLabel, dueUrgency, fileExtension, formatDateTime, formatScore } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { materialHref } from '@/lib/links';
import { fileNameFromUrl, pickFile, type PickSource } from '@/lib/pick-file';
import { qk } from '@/lib/query-keys';
import { ASSIGNMENT_STATE_META, assignmentState, assignmentsService } from '@/services/assignments';
import { uploadsService, validateFile } from '@/services/uploads';
import { useTheme } from '@/theme/ThemeProvider';

const TYPE_LABEL: Record<string, string> = { PRACTICE: 'Luyện tập', REGULAR: 'Thường xuyên', MIDTERM: 'Giữa kỳ', FINAL: 'Cuối kỳ' };
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic'];

export default function AssignmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.assignment(id), queryFn: () => assignmentsService.detail(id) });
  const assignment = query.data;
  const submission = assignment?.my_submission ?? null;

  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState('');
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    setContent(submission?.content ?? '');
    setFileUrl(submission?.file_url ?? null);
  }, [submission?.content, submission?.file_url]);

  const submit = useMutation({
    mutationFn: () => assignmentsService.submit(id, { content: content.trim(), file_url: fileUrl ?? undefined }),
    onSuccess: async (result) => {
      setConfirm(false);
      if (result?.unchanged) {
        toast('Không có thay đổi so với lần nộp trước', 'info');
        return;
      }
      haptics.success();
      toast(submission ? 'Đã cập nhật bài nộp' : 'Nộp bài thành công', 'success');
      setEditing(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.assignment(id) }),
        queryClient.invalidateQueries({ queryKey: ['assignments'] }),
        queryClient.invalidateQueries({ queryKey: ['recommendations'] }),
      ]);
    },
    onError: (error) => {
      setConfirm(false);
      toast(errorMessage(error), 'error');
    },
  });

  const attach = async (source: PickSource) => {
    try {
      const file = await pickFile(source);
      if (!file) return;
      const invalid = validateFile(file, { maxSizeMb: 50 });
      if (invalid) {
        toast(invalid, 'warning');
        return;
      }
      setUploading(true);
      const uploaded = await uploadsService.upload(file, 'assignments');
      setFileUrl(uploaded.url);
      toast('Đã đính kèm tệp', 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  };

  const state = assignment ? assignmentState(assignment) : 'todo';
  const meta = ASSIGNMENT_STATE_META[state];
  const overdue = assignment ? dueUrgency(assignment.due_date) === 'overdue' : false;
  // Đã nộp thì hạn không còn là việc cần làm: hiện thời điểm nộp thay vì "Quá hạn N ngày".
  const submittedAt = submission?.submitted_at ?? null;
  const formOpen = !!assignment && (!submission || editing);
  const canSend = (content.trim().length > 0 || !!fileUrl) && !uploading;

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding">
      <Screen
        back
        title="Bài tập"
        subtitle={assignment?.course?.title}
        onRefresh={() => void query.refetch()}
        refreshing={query.isRefetching}
        footer={
          assignment ? (
            <StickyFooter>
              <View className="flex-1">
                {formOpen ? (
                  <AppButton label={submission ? 'Cập nhật bài nộp' : 'Nộp bài'} icon={Send} size="lg" fullWidth disabled={!canSend} loading={submit.isPending} onPress={() => (overdue ? setConfirm(true) : submit.mutate())} />
                ) : (
                  <AppButton label="Sửa bài đã nộp" icon={FileUp} size="lg" variant="secondary" fullWidth onPress={() => setEditing(true)} />
                )}
              </View>
            </StickyFooter>
          ) : null
        }
      >
        <QueryView query={query} skeleton={<View className="gap-3 p-4"><Skeleton height={120} radius={16} /><Skeleton height={80} radius={16} /><Skeleton height={160} radius={16} /></View>}>
          {(a) => (
            <View className="gap-4 px-4 pt-2">
              <AppCard className="gap-3">
                <View className="flex-row items-start gap-3">
                  <View className="h-11 w-11 items-center justify-center rounded-md bg-warning-soft">
                    <ClipboardList size={22} color={colors.warning} />
                  </View>
                  <View className="flex-1 gap-1">
                    <AppText variant="h1">{a.title}</AppText>
                    <View className="flex-row flex-wrap gap-2">
                      <Badge label={meta.label} tone={meta.tone} />
                      {a.type ? <Badge label={TYPE_LABEL[a.type] ?? a.type} /> : null}
                    </View>
                  </View>
                </View>
                <View className={`flex-row items-center gap-2 rounded-md p-3 ${submittedAt ? 'bg-success-soft' : overdue ? 'bg-danger-soft' : 'bg-warning-soft'}`} accessibilityLiveRegion="polite">
                  <Clock size={18} color={submittedAt ? colors.success : overdue ? colors.danger : colors.warning} />
                  <AppText variant="bodyStrong" tone={submittedAt ? 'success' : overdue ? 'danger' : 'warning'} className="flex-1">
                    {submittedAt ? `Đã nộp lúc ${formatDateTime(submittedAt)}` : dueLabel(a.due_date)}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {formatDateTime(a.due_date)}
                  </AppText>
                </View>
                <View>
                  <KeyValue label="Điểm tối đa" value={String(a.max_score)} />
                  <KeyValue label="Trọng số" value={`${a.weight}%`} />
                </View>
              </AppCard>

              {state === 'graded' && submission ? (
                <AppCard className="gap-2 border-success" elevation="raised">
                  <AppText variant="label" tone="success">
                    ĐIỂM CỦA BẠN
                  </AppText>
                  <AppText variant="display" tone="success">
                    {formatScore(submission.score)}/{a.max_score}
                  </AppText>
                  {submission.feedback ? (
                    <View className="flex-row gap-2 rounded-md bg-bg p-3">
                      <MessageSquareQuote size={18} color={colors.primary} />
                      <AppText variant="body" tone="fg2" className="flex-1">
                        {submission.feedback}
                      </AppText>
                    </View>
                  ) : null}
                  {submission.graded_at ? (
                    <AppText variant="caption" tone="muted">
                      Chấm lúc {formatDateTime(submission.graded_at)}
                    </AppText>
                  ) : null}
                </AppCard>
              ) : null}

              {a.description ? (
                <View className="gap-2">
                  <AppText variant="h2">Yêu cầu</AppText>
                  <AppText variant="body" tone="fg2">
                    {a.description}
                  </AppText>
                </View>
              ) : null}

              {a.attachments?.length ? (
                <AppCard padded={false}>
                  {a.attachments.map((file, index) => (
                    <View key={file.url}>
                      {index ? <Divider inset={68} /> : null}
                      <ListItem icon={Paperclip} iconTone="cyan" title={file.name} subtitle="Tài liệu đính kèm của giảng viên" onPress={() => router.push(materialHref({ file_url: file.url, file_name: file.name }) as never)} chevron />
                    </View>
                  ))}
                </AppCard>
              ) : null}

              {submission && !editing ? (
                <View className="gap-2">
                  <AppText variant="h2">Bài đã nộp</AppText>
                  <AppCard className="gap-2">
                    <AppText variant="caption" tone="muted">
                      Nộp lúc {formatDateTime(submission.submitted_at)}
                      {submission.edit_count ? ` · đã sửa ${submission.edit_count} lần` : ''}
                    </AppText>
                    {submission.content ? <AppText variant="body">{submission.content}</AppText> : null}
                    {submission.file_url ? <Attachment url={submission.file_url} onOpen={() => router.push(materialHref({ file_url: submission.file_url as string, file_name: fileNameFromUrl(submission.file_url) }) as never)} /> : null}
                  </AppCard>
                </View>
              ) : null}

              {formOpen ? (
                <View className="gap-3">
                  <AppText variant="h2">{submission ? 'Sửa bài nộp' : 'Bài làm của bạn'}</AppText>
                  {overdue ? (
                    <AppText variant="caption" tone="danger">
                      Đã quá hạn — bài sẽ được ghi nhận là nộp trễ.
                    </AppText>
                  ) : null}
                  <AppInput label="Nội dung bài làm" placeholder="Câu trả lời, link GitHub, link demo…" multiline value={content} onChangeText={setContent} textAlignVertical="top" />
                  {fileUrl ? <Attachment url={fileUrl} onRemove={() => setFileUrl(null)} /> : null}
                  <View className="flex-row gap-2">
                    <AppButton label="Tệp" icon={FileUp} variant="soft" size="sm" disabled={uploading} onPress={() => void attach('document')} />
                    <AppButton label="Thư viện" icon={Images} variant="soft" size="sm" disabled={uploading} onPress={() => void attach('library')} />
                    <AppButton label="Chụp ảnh" icon={Camera} variant="soft" size="sm" disabled={uploading} onPress={() => void attach('camera')} />
                  </View>
                  {uploading ? (
                    <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
                      Đang tải tệp lên…
                    </AppText>
                  ) : null}
                  {editing ? <AppButton label="Hủy sửa" variant="ghost" size="sm" onPress={() => setEditing(false)} /> : null}
                </View>
              ) : null}
            </View>
          )}
        </QueryView>
        <ConfirmSheet
          visible={confirm}
          title="Nộp bài sau hạn?"
          message="Bài nộp sẽ được đánh dấu NỘP TRỄ và giảng viên có thể trừ điểm."
          confirmLabel="Vẫn nộp bài"
          cancelLabel="Xem lại"
          loading={submit.isPending}
          onConfirm={() => submit.mutate()}
          onCancel={() => setConfirm(false)}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Attachment({ url, onOpen, onRemove }: { url: string; onOpen?: () => void; onRemove?: () => void }) {
  const { colors } = useTheme();
  const name = fileNameFromUrl(url);
  const isImage = IMAGE_EXT.includes(fileExtension(name));
  return (
    <Pressable accessibilityRole={onOpen ? 'link' : undefined} accessibilityLabel={`Tệp ${name}`} onPress={onOpen} disabled={!onOpen} className="flex-row items-center gap-3 rounded-md border border-border bg-bg p-2">
      {isImage ? <Image source={{ uri: cdnImage(url, 48, 48) ?? url }} style={{ width: 48, height: 48, borderRadius: 8 }} contentFit="cover" /> : <FileText size={24} color={colors.primary} />}
      <AppText variant="body" numberOfLines={1} className="flex-1">
        {name}
      </AppText>
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Gỡ tệp đính kèm" onPress={onRemove} className="h-11 w-11 items-center justify-center">
          <X size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}
