import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BellRing, EyeOff, MessageCircle, NotebookPen, PhoneCall, TrendingUp, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { LineChart } from '@/components/charts/Charts';
import { RiskBadge } from '@/components/instructor/InstructorParts';
import { AppButton, AppCard, AppInput, AppText, Avatar, BottomSheet, Divider, EmptyState, InfoGrid, InfoPair, ListItem, PressableScale, QueryView, Screen, Section, Skeleton, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatDate, formatMinutes, formatScore, relativeTime } from '@/lib/format';
import { INTERVENTION_META, interventionPayload, reminderTemplate, topReasons, validateIntervention } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { conversationsService } from '@/services/collab';
import { insightService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import type { InterventionAction } from '@/types/instructor';

const ACTION_ICON: Record<InterventionAction, LucideIcon> = { REMINDER_SENT: BellRing, CONTACTED: PhoneCall, NOTE: NotebookPen, DISMISSED: EyeOff };

/** Chi tiết nguy cơ 1 sinh viên: lý do, diễn biến, nhật ký can thiệp và 4 hành động một chạm. */
export default function StudentRiskScreen() {
  const { courseId, userId } = useLocalSearchParams<{ courseId: string; userId: string }>();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const rows = useQuery({ queryKey: qk.riskStudents(courseId), queryFn: () => insightService.students(courseId) });
  const detail = useQuery({ queryKey: qk.riskDetail(courseId, userId), queryFn: () => insightService.risk(courseId, userId) });
  const row = rows.data?.find((r) => r.student.id === userId);
  const [action, setAction] = useState<InterventionAction | null>(null);
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);

  const open = (next: InterventionAction) => {
    setAction(next);
    setTouched(false);
    setText(next === 'REMINDER_SENT' && row ? reminderTemplate(row.student.full_name, 'này') : '');
  };

  const intervene = useMutation({
    mutationFn: () => insightService.intervene(courseId, userId, interventionPayload(action as InterventionAction, text)),
    onSuccess: () => {
      toast(action === 'REMINDER_SENT' ? 'Đã gửi lời nhắc tới sinh viên' : 'Đã ghi nhận', 'success');
      setAction(null);
      void queryClient.invalidateQueries({ queryKey: qk.riskDetail(courseId, userId) });
      if (action === 'DISMISSED') void queryClient.invalidateQueries({ queryKey: qk.riskStudents(courseId) });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const chat = useMutation({ mutationFn: () => conversationsService.openDirect(userId), onSuccess: ({ id }) => router.push(`/chat/${id}`), onError: (e) => toast(errorMessage(e), 'error') });

  const error = action && touched ? validateIntervention(action, text) : null;
  const m = row?.metrics;

  return (
    <Screen back title={row?.student.full_name ?? 'Sinh viên'} subtitle={row?.student.student_code ?? undefined} onRefresh={() => { void rows.refetch(); void detail.refetch(); }} refreshing={detail.isRefetching}>
      <QueryView query={rows} isEmpty={(list) => !list.some((r) => r.student.id === userId)} empty={{ icon: MessageCircle, title: 'Không tìm thấy sinh viên', body: 'Sinh viên có thể đã rời khóa học.' }}>
        {() =>
          row ? (
            <View className="gap-4 px-4 pt-2">
              <AppCard className="gap-3">
                <View className="flex-row items-center gap-3">
                  <Avatar name={row.student.full_name} uri={row.student.avatar_url} size={52} />
                  <View className="flex-1 gap-1">
                    <AppText variant="h2">{row.student.full_name}</AppText>
                    <RiskBadge row={row} />
                  </View>
                </View>
                <InfoGrid>
                  <InfoPair label="Tiến độ" value={`${Math.round(row.progress_percentage)}%`} />
                  {m?.projected_completion != null ? <InfoPair label="Dự báo hoàn thành" value={`${Math.round(m.projected_completion)}%`} /> : null}
                  {m ? <InfoPair label="Điểm gắn kết" value={`${Math.round(m.engagement_score)}/100`} /> : null}
                  {m?.avg_score != null ? <InfoPair label="Điểm trung bình" value={formatScore(m.avg_score)} /> : null}
                  {m ? <InfoPair label="Số ngày có học" value={`${m.active_days_14d}/14 ngày`} /> : null}
                  {m ? <InfoPair label="Thời gian học" value={formatMinutes(m.active_minutes_14d)} /> : null}
                </InfoGrid>
                {m ? (
                  <AppText variant="caption" tone="muted">
                    Số ngày và thời gian học tính trong 14 ngày gần nhất.
                  </AppText>
                ) : null}
                {topReasons(row, 5).length ? (
                  <View className="gap-1 rounded-md bg-danger-soft p-3">
                    <AppText variant="label" tone="danger">
                      Lý do chính
                    </AppText>
                    {topReasons(row, 5).map((reason) => (
                      <AppText key={reason} variant="body">
                        • {reason}
                      </AppText>
                    ))}
                  </View>
                ) : null}
              </AppCard>

              <Section title="Hành động" subtitle="Ghi nhận can thiệp hoặc liên hệ sinh viên" icon={BellRing}>
                <View className="flex-row flex-wrap justify-between gap-y-2">
                  {(Object.keys(INTERVENTION_META) as InterventionAction[]).map((a) => {
                    const Icon = ACTION_ICON[a];
                    return (
                      <PressableScale key={a} onPress={() => open(a)} accessibilityLabel={INTERVENTION_META[a].label} className="flex-row items-center gap-2 rounded-button border border-border bg-surface px-3" style={{ minHeight: 48, width: '48.5%' }}>
                        <Icon size={18} color={a === 'REMINDER_SENT' ? colors.primary : a === 'DISMISSED' ? colors.muted : colors.cyan} />
                        <AppText variant="bodyStrong" className="flex-1" numberOfLines={2}>
                          {INTERVENTION_META[a].label}
                        </AppText>
                      </PressableScale>
                    );
                  })}
                </View>
                <AppButton label="Nhắn tin trực tiếp" icon={MessageCircle} variant="secondary" fullWidth loading={chat.isPending} onPress={() => chat.mutate()} />
              </Section>

              <Section title="Diễn biến nguy cơ bỏ học" subtitle="Xác suất bỏ học theo từng lần dự đoán" icon={TrendingUp} tone="danger">
                {detail.isPending ? (
                  <Skeleton height={120} radius={12} />
                ) : (detail.data?.history ?? []).length < 2 ? (
                  <AppText variant="caption" tone="muted">
                    Chưa đủ lịch sử dự đoán để vẽ biểu đồ.
                  </AppText>
                ) : (
                  <LineChart values={(detail.data?.history ?? []).map((p) => Math.round(p.dropout_risk_score * 100))} labels={(detail.data?.history ?? []).map((p) => formatDate(p.computed_at).slice(0, 5))} unit="%" tone="danger" />
                )}
              </Section>

              <Section title="Nhật ký can thiệp" subtitle="Các lần nhắc, liên hệ và ghi chú" icon={NotebookPen} tone="cyan" flush>
                {detail.isPending ? (
                  <View className="p-4">
                    <Skeleton height={60} radius={12} />
                  </View>
                ) : (detail.data?.interventions ?? []).length === 0 ? (
                  <EmptyState compact icon={NotebookPen} title="Chưa có can thiệp" body="Các lần nhắc, liên hệ, ghi chú sẽ lưu ở đây." />
                ) : (
                  (detail.data?.interventions ?? []).map((iv, i) => (
                    <View key={iv.id}>
                      {i ? <Divider inset={68} /> : null}
                      <ListItem icon={ACTION_ICON[iv.action]} iconTone={iv.action === 'REMINDER_SENT' ? 'primary' : 'cyan'} title={INTERVENTION_META[iv.action].label} subtitle={iv.note ?? undefined} meta={relativeTime(iv.created_at)} />
                    </View>
                  ))
                )}
              </Section>
            </View>
          ) : null
        }
      </QueryView>

      <BottomSheet
        visible={!!action}
        onClose={() => setAction(null)}
        title={action ? INTERVENTION_META[action].label : undefined}
        subtitle={action === 'REMINDER_SENT' ? 'Sinh viên nhận thông báo ngay (tối đa 1 lần/ngày)' : action === 'DISMISSED' ? 'Không báo lại trong 7 ngày trừ khi mức tăng' : undefined}
        footer={
          <AppButton
            label={action === 'REMINDER_SENT' ? 'Gửi lời nhắc' : 'Lưu'}
            size="lg"
            fullWidth
            loading={intervene.isPending}
            onPress={() => {
              setTouched(true);
              if (action && !validateIntervention(action, text)) intervene.mutate();
            }}
          />
        }
      >
        {action && INTERVENTION_META[action].field ? (
          <AppInput label={action === 'REMINDER_SENT' ? 'Nội dung lời nhắc' : action === 'DISMISSED' ? 'Lý do' : 'Ghi chú'} value={text} onChangeText={setText} onBlur={() => setTouched(true)} multiline textAlignVertical="top" placeholder={INTERVENTION_META[action].placeholder} error={error} maxLength={1000} />
        ) : null}
      </BottomSheet>
    </Screen>
  );
}
