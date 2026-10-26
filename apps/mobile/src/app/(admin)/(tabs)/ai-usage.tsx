import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertTriangle, BarChart3, BookOpen, Bot, Coins, Gauge, Save, ThumbsUp } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BarChart, LineChart } from '@/components/charts/Charts';
import { AppButton, AppInput, AppText, Badge, Divider, ErrorState, Screen, Section, SegmentedControl, SkeletonDashboard, StatTile, useToast } from '@/components/ui';
import { callsPerDay, compactNumber, featureLabel, percent, validateLimits } from '@/lib/admin';
import { errorMessage } from '@/lib/api/errors';
import { qk } from '@/lib/query-keys';
import { systemAdminService } from '@/services/admin';

const RANGES = ['7', '14', '30'] as const;

/** Sử dụng AI: lượt gọi, token, lỗi, mức hài lòng theo tính năng & khóa; chỉnh hạn mức hằng ngày. */
export default function AiUsageScreen() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<(typeof RANGES)[number]>('14');
  const days = Number(range);
  const query = useQuery({ queryKey: qk.aiStats(days), queryFn: () => systemAdminService.aiStats(days) });
  const [tutor, setTutor] = useState('');
  const [generate, setGenerate] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setTutor(String(query.data.limits.tutor_daily_limit));
    setGenerate(String(query.data.limits.generate_daily_limit));
  }, [query.data]);

  const checked = validateLimits({ tutor, generate });
  const save = useMutation({
    mutationFn: () => systemAdminService.saveLimits(checked.values!),
    onSuccess: () => {
      toast('Đã lưu hạn mức AI — áp dụng trong vòng 1 phút', 'success');
      void queryClient.invalidateQueries({ queryKey: ['ai-stats'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const data = query.data;
  const perDay = data ? callsPerDay(data.daily) : [];

  return (
    <Screen title="Sử dụng AI" subtitle="Lượt dùng, token, lỗi, đánh giá và hạn mức AI" large onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <View className="gap-4 px-4">
        <SegmentedControl segments={RANGES.map((r) => ({ value: r, label: `${r} ngày` }))} value={range} onChange={setRange} />
        {query.isPending ? (
          <SkeletonDashboard />
        ) : query.isError && !data ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
        ) : data ? (
          <>
            <View className="flex-row gap-3">
              <StatTile label="Lượt gọi AI" value={compactNumber(data.summary.calls)} icon={Bot} tone="cyan" hint={`${compactNumber(data.summary.tutor_answers)} câu trả lời Tutor`} />
              <StatTile label="Token" value={compactNumber(data.summary.prompt_tokens + data.summary.completion_tokens)} icon={Coins} tone="violet" hint={`vào ${compactNumber(data.summary.prompt_tokens)} · ra ${compactNumber(data.summary.completion_tokens)}`} />
            </View>
            <View className="flex-row gap-3">
              <StatTile label="Tỉ lệ lỗi" value={percent(data.summary.error_rate)} icon={AlertTriangle} tone={(data.summary.error_rate ?? 0) > 0.05 ? 'danger' : 'success'} hint={`${data.summary.errors} lỗi`} />
              <StatTile label="Hài lòng" value={percent(data.summary.satisfaction)} icon={ThumbsUp} tone="success" hint={`👍 ${data.summary.feedback_up} · 👎 ${data.summary.feedback_down}`} />
            </View>

            <Section title="Lượt gọi theo ngày" subtitle="Tổng mọi tính năng AI" icon={Activity} tone="cyan">
              {perDay.length > 1 ? <LineChart values={perDay.map((d) => d.calls)} labels={perDay.map((d) => d.day.slice(5).split('-').reverse().join('/'))} tone="cyan" /> : <AppText variant="body" tone="muted">Chưa có dữ liệu.</AppText>}
            </Section>

            <Section title="Theo tính năng" subtitle="Lượt gọi, người dùng, token và độ trễ" icon={BarChart3} tone="primary">
              {data.features.length ? <BarChart data={data.features.map((f) => ({ label: featureLabel(f.feature), value: f.calls, tone: (f.error_rate ?? 0) > 0.05 ? 'danger' : 'primary' }))} /> : <AppText variant="body" tone="muted">Chưa có lượt gọi.</AppText>}
              {data.features.map((f, i) => (
                <View key={f.feature}>
                  {i ? <Divider /> : null}
                  <View className="flex-row items-center gap-2 pt-2">
                    <AppText variant="bodyStrong" className="flex-1">
                      {featureLabel(f.feature)}
                    </AppText>
                    {(f.error_rate ?? 0) > 0.05 ? <Badge label={`Lỗi ${percent(f.error_rate)}`} tone="danger" /> : null}
                  </View>
                  <AppText variant="caption" tone="muted">
                    {compactNumber(f.calls)} lượt · {f.users} người dùng · {compactNumber(f.prompt_tokens + f.completion_tokens)} token{f.avg_latency_ms ? ` · ~${(f.avg_latency_ms / 1000).toFixed(1).replace('.', ',')} giây` : ''}
                  </AppText>
                </View>
              ))}
            </Section>

            {data.courses.length ? (
              <Section title="Khóa học dùng AI nhiều nhất" subtitle="Giảng viên có thể tắt AI theo khóa" icon={BookOpen} tone="info">
                {data.courses.slice(0, 8).map((c) => (
                  <View key={c.id} className="flex-row items-center gap-2 py-1">
                    <AppText variant="body" className="flex-1" numberOfLines={1}>
                      {c.course_code ? `${c.course_code} · ` : ''}
                      {c.title}
                    </AppText>
                    {!c.ai_enabled ? <Badge label="Tắt AI" tone="warning" /> : null}
                    <AppText variant="bodyStrong">{compactNumber(c.calls)}</AppText>
                  </View>
                ))}
              </Section>
            ) : null}

            <Section title="Hạn mức mỗi người / ngày" subtitle="Áp dụng cho mọi sinh viên trong vòng 1 phút" icon={Gauge} tone="warning">
              <AppInput label="Câu hỏi AI Tutor" value={tutor} onChangeText={setTutor} keyboardType="number-pad" error={touched ? checked.errors.tutor : null} hint="Sinh viên hết lượt sẽ thấy thông báo 429 thân thiện." />
              <AppInput label="Lượt sinh nội dung (ghi chú, thẻ, đề)" value={generate} onChangeText={setGenerate} keyboardType="number-pad" error={touched ? checked.errors.generate : null} />
              <AppButton
                label="Lưu hạn mức"
                icon={Save}
                loading={save.isPending}
                disabled={!!data && Number(tutor) === data.limits.tutor_daily_limit && Number(generate) === data.limits.generate_daily_limit}
                onPress={() => {
                  setTouched(true);
                  if (checked.values) save.mutate();
                }}
              />
            </Section>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
