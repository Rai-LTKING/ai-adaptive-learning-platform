import { useQuery } from '@tanstack/react-query';
import { BarChart3, Clock, Lightbulb, Medal, Target, Users } from 'lucide-react-native';
import { View } from 'react-native';
import { BarChart, Gauge, LineChart, RadarChart } from '@/components/charts/Charts';
import { AppCard, AppText, Badge, Divider, QueryView, Section, Skeleton, SkeletonList } from '@/components/ui';
import { formatMinutes, formatScore } from '@/lib/format';
import { ENGAGEMENT_LABEL, studyAdvice } from '@/lib/learning-stats';
import { qk } from '@/lib/query-keys';
import { assignmentsService, weightedAverage } from '@/services/assignments';
import { adaptiveService, analyticsService } from '@/services/engagement';
import { useTheme } from '@/theme/ThemeProvider';

const TYPE_LABEL: Record<string, string> = {
  ASSIGNMENT: 'Bài tập',
  QUIZ: 'Kiểm tra',
  MIDTERM: 'Giữa kỳ',
  FINAL: 'Cuối kỳ',
  PRACTICE: 'Luyện tập',
  REGULAR: 'Thường xuyên',
  OTHER: 'Khác',
};

/** Tab "Điểm": các cột điểm kèm trọng số và điểm tổng kết tạm tính. */
export function CourseGradesTab({ courseId }: { courseId: string }) {
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.grades(courseId), queryFn: () => assignmentsService.courseGrades(courseId) });
  return (
    <QueryView query={query} isEmpty={(d) => d.columns.length === 0} empty={{ icon: Medal, title: 'Chưa có cột điểm', body: 'Giảng viên chưa cấu hình sổ điểm cho khóa này.', compact: true }} compact>
      {(data) => {
        const { average, coveredWeight } = weightedAverage(data.columns);
        const totalWeight = data.columns.reduce((sum, c) => sum + c.weight, 0);
        return (
          <View className="gap-3">
            <AppCard className="flex-row items-center gap-4">
              <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
                <Medal size={28} color={colors.primary} />
              </View>
              <View className="flex-1">
                <AppText variant="caption" tone="muted">
                  {data.final_score != null ? 'Điểm tổng kết' : 'Điểm tạm tính'}
                </AppText>
                <AppText variant="display">{formatScore(data.final_score ?? average)}</AppText>
                <AppText variant="caption" tone="muted">
                  Đã có điểm {coveredWeight}/{totalWeight}% trọng số
                </AppText>
              </View>
            </AppCard>
            <Section title="Điểm thành phần" subtitle="Trọng số từng cột điểm của khóa" icon={Medal} tone="primary" flush>
              {data.columns.map((column, index) => (
                <View key={column.id}>
                  {index > 0 ? <Divider /> : null}
                  <View className="flex-row items-center gap-3 px-4 py-3" accessibilityLabel={`${column.title}, trọng số ${column.weight}%, điểm ${column.score ?? 'chưa có'}`}>
                    <View className="flex-1 gap-0.5">
                      <AppText variant="bodyStrong">{column.title}</AppText>
                      <AppText variant="caption" tone="muted">
                        {TYPE_LABEL[column.type] ?? column.type} · {column.weight}%
                      </AppText>
                    </View>
                    {column.score != null ? <AppText variant="h2">{`${formatScore(column.score)}/${column.max_score}`}</AppText> : <Badge label="Chưa có điểm" />}
                  </View>
                </View>
              ))}
            </Section>
          </View>
        );
      }}
    </QueryView>
  );
}

/** Tab "Phân tích" của sinh viên: gắn kết, thành thạo chủ đề, thời gian học — không hiển thị rủi ro thô. */
export function CourseAnalyticsTab({ courseId }: { courseId: string }) {
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.analyticsCourse(courseId), queryFn: () => analyticsService.meCourse(courseId) });
  const mastery = useQuery({ queryKey: qk.mastery(courseId), queryFn: () => adaptiveService.mastery(courseId) });

  return (
    <QueryView query={query} skeleton={<View className="gap-3"><Skeleton height={200} radius={16} /><SkeletonList count={2} withMedia={false} /></View>} compact>
      {(data) => {
        const m = data.metrics;
        return (
          <View className="gap-3">
            <AppCard className="items-center gap-2">
              <Gauge value={m?.engagement_score ?? 0} label="Chỉ số gắn kết" />
              {data.class_average ? (
                <View className="flex-row items-center gap-1.5">
                  <Users size={14} color={colors.muted} />
                  <AppText variant="caption" tone="muted">
                    Trung bình lớp: {Math.round(data.class_average.engagement_score)} · {data.class_average.students} sinh viên
                  </AppText>
                </View>
              ) : null}
            </AppCard>

            <AppCard className="flex-row gap-3" accessibilityRole="summary">
              <Lightbulb size={20} color={colors.warning} />
              <AppText variant="body" tone="fg2" className="flex-1">
                {studyAdvice(m)}
              </AppText>
            </AppCard>

            {m?.engagement_breakdown?.length ? (
              <Section title="5 yếu tố gắn kết" subtitle="Đều đặn · thời gian · nội dung · đánh giá · cộng tác" icon={BarChart3} tone="primary">
                <BarChart max={100} unit="%" data={m.engagement_breakdown.map((part) => ({ label: `${ENGAGEMENT_LABEL[part.key] ?? part.key} · ${part.detail}`, value: part.value == null ? 0 : Math.round(part.value * 100) }))} />
              </Section>
            ) : null}

            <Section title="Mức thành thạo theo chủ đề" subtitle="Cập nhật sau mỗi bài kiểm tra, luyện tập" icon={Target} tone="violet">
              {mastery.isPending ? (
                <Skeleton height={220} radius={16} />
              ) : (mastery.data ?? []).length === 0 ? (
                <AppText variant="body" tone="muted">
                  Làm thêm bài kiểm tra và luyện tập để hệ thống đánh giá mức thành thạo.
                </AppText>
              ) : (
                <RadarChart data={(mastery.data ?? []).map((t) => ({ label: t.topic_name, value: t.mastery }))} />
              )}
            </Section>

            <Section title="Thời gian học 14 ngày" subtitle={`Tổng ${formatMinutes(m?.active_minutes_14d ?? 0)} · ${m?.active_days_14d ?? 0}/14 ngày có học`} icon={Clock} tone="success">
              <LineChart values={data.daily.map((d) => d.active_minutes)} labels={data.daily.map((d) => d.date.slice(5).split('-').reverse().join('/'))} unit=" phút" tone="success" />
            </Section>

            {data.scores.length > 0 ? (
              <Section title="Điểm gần đây" subtitle="Bài tập và bài kiểm tra đã chấm" icon={Medal} tone="warning">
                <BarChart max={10} data={data.scores.map((s) => ({ label: s.title, value: s.score_on_10, tone: s.score_on_10 >= 5 ? 'success' : 'danger' }))} />
              </Section>
            ) : null}
          </View>
        );
      }}
    </QueryView>
  );
}
