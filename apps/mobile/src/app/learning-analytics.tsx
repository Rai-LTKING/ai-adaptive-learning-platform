import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Activity, BarChart3, Clock, Lightbulb } from 'lucide-react-native';
import { View } from 'react-native';
import { AppCard, AppText, Badge, Metric, ProgressBar, ProgressRing, QueryView, Screen, SkeletonDashboard, StatTile } from '@/components/ui';
import { formatMinutes, formatScore } from '@/lib/format';
import { learningOverview } from '@/lib/learning-stats';
import { qk } from '@/lib/query-keys';
import { analyticsService } from '@/services/engagement';
import { useTheme } from '@/theme/ThemeProvider';
import type { EngagementLevel } from '@/types/domain';

const LEVEL: Record<EngagementLevel, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  HIGH: { label: 'Gắn kết tốt', tone: 'success' },
  MEDIUM: { label: 'Khá', tone: 'warning' },
  LOW: { label: 'Cần cố gắng', tone: 'danger' },
};

// Route riêng "/learning-analytics": "/analytics" trùng URL với tab Phân tích của giảng viên ((instructor)/(tabs)/analytics),
// sinh viên bị điều hướng vào khu vực giảng viên rồi bị đẩy ra liên tục -> màn hình chớp mà không hiện gì.
/** Phân tích học tập cá nhân trên mọi khóa — chỉ hiển thị chỉ số tích cực, không có xác suất rủi ro. */
export default function MyAnalyticsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.analyticsMe, queryFn: analyticsService.me });

  return (
    <Screen back title="Phân tích học tập" subtitle="14 ngày gần nhất" onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <QueryView query={query} skeleton={<SkeletonDashboard />} empty={{ icon: BarChart3, title: 'Chưa có dữ liệu học tập', body: 'Ghi danh và học bài đầu tiên để xem phân tích của bạn.' }}>
        {(items) => {
          const overview = learningOverview(
            items.map((i) => i.metrics),
            items.map((i) => i.course.title),
          );
          return (
            <View className="gap-4 px-4 pt-2">
              <View className="flex-row gap-3">
                <StatTile label="Gắn kết trung bình" value={overview.engagement ?? '—'} icon={Activity} tone="primary" />
                <StatTile label="Thời gian học" value={formatMinutes(overview.minutes)} icon={Clock} tone="success" />
              </View>
              <AppCard className="flex-row gap-3">
                <Lightbulb size={20} color={colors.warning} />
                <AppText variant="body" tone="fg2" className="flex-1">
                  {overview.advice}
                </AppText>
              </AppCard>
              <AppText variant="h2" accessibilityRole="header">
                Theo khóa học
              </AppText>
              {items.map((item) => {
                const m = item.metrics;
                const level = m ? LEVEL[m.engagement_level] : null;
                return (
                  <AppCard key={item.course.id} className="gap-3" onPress={() => router.push(`/course/${item.course.id}?tab=analytics`)} accessibilityLabel={`${item.course.title}, gắn kết ${Math.round(m?.engagement_score ?? 0)}`}>
                    <View className="flex-row items-center gap-3">
                      <ProgressRing value={m?.engagement_score ?? 0} size={56} stroke={6} label={String(Math.round(m?.engagement_score ?? 0))} tone={level?.tone ?? 'primary'} />
                      <View className="flex-1 gap-1">
                        <AppText variant="bodyStrong" numberOfLines={2}>
                          {item.course.title}
                        </AppText>
                        {level ? <Badge label={level.label} tone={level.tone} /> : <Badge label="Chưa đủ dữ liệu" />}
                      </View>
                    </View>
                    <View className="gap-1">
                      <ProgressBar value={item.progress_percentage} height={6} label={`Tiến độ ${item.progress_percentage}%`} />
                      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <Metric label="Tiến độ" value={`${Math.round(item.progress_percentage)}%`} />
                        {m?.expected_progress != null ? <Metric label="Lộ trình" value={`${Math.round(m.expected_progress)}%`} /> : null}
                      </View>
                    </View>
                    {m ? (
                      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
                        <AppText variant="caption" tone="fg2">
                          {m.active_days_14d}/14 ngày có học
                        </AppText>
                        <AppText variant="caption" tone="fg2">
                          {formatMinutes(m.active_minutes_14d)} học
                        </AppText>
                        <AppText variant="caption" tone="fg2">
                          Điểm TB {formatScore(m.avg_score)}
                        </AppText>
                        {m.on_time_rate != null ? (
                          <AppText variant="caption" tone="fg2">
                            {Math.round(m.on_time_rate * 100)}% nộp đúng hạn
                          </AppText>
                        ) : null}
                      </View>
                    ) : null}
                  </AppCard>
                );
              })}
            </View>
          );
        }}
      </QueryView>
    </Screen>
  );
}
