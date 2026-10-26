import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { GraduationCap, Medal } from 'lucide-react-native';
import { View } from 'react-native';
import { AppCard, AppText, Badge, Divider, ProgressBar, QueryView, Screen, StatTile } from '@/components/ui';
import { formatScore } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { gradeLetter, transcriptSummary } from '@/lib/grades';
import { assignmentsService, weightedAverage } from '@/services/assignments';

/** Bảng điểm học tập toàn khóa (`/grades/student/academic-transcript`). */
export default function TranscriptScreen() {
  const router = useRouter();
  const query = useQuery({ queryKey: qk.transcript, queryFn: assignmentsService.transcript });

  return (
    <Screen back title="Bảng điểm" subtitle="Tất cả khóa học đã ghi danh" onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <QueryView query={query} empty={{ icon: GraduationCap, title: 'Chưa có điểm', body: 'Điểm các khóa học sẽ hiện ở đây khi giảng viên chấm bài.' }}>
        {(courses) => {
          const summary = transcriptSummary(courses);
          return (
            <View className="gap-4 px-4 pt-2">
              <View className="flex-row gap-3">
                <StatTile label="Điểm TB các khóa" value={formatScore(summary.average)} icon={Medal} tone="primary" />
                <StatTile label="Khóa đã có tổng kết" value={`${summary.finished}/${courses.length}`} icon={GraduationCap} tone="success" />
              </View>
              {courses.map((course) => {
                const { average, coveredWeight } = weightedAverage(course.columns);
                const total = course.columns.reduce((sum, c) => sum + c.weight, 0);
                const final = course.final_score;
                return (
                  <AppCard key={course.course.id} className="gap-3" onPress={() => router.push(`/course/${course.course.id}?tab=grades`)} accessibilityLabel={`${course.course.title}, điểm ${formatScore(final ?? average)}`}>
                    <View className="flex-row items-start gap-3">
                      <View className="flex-1 gap-1">
                        <AppText variant="bodyStrong" numberOfLines={2}>
                          {course.course.title}
                        </AppText>
                        <View className="flex-row flex-wrap gap-2">
                          {final != null ? <Badge label="Đã tổng kết" tone="success" /> : <Badge label="Điểm tạm tính" />}
                          {final != null || average != null ? <Badge label={`Xếp loại ${course.letter_grade ?? gradeLetter(final ?? average)}${course.gpa4 != null ? ` · ${String(course.gpa4).replace('.', ',')}/4` : ''}`} tone="primary" /> : null}
                        </View>
                      </View>
                      <AppText variant="display" tone={(final ?? average ?? 0) >= 5 ? 'fg' : 'danger'}>
                        {formatScore(final ?? average)}
                      </AppText>
                    </View>
                    <ProgressBar value={total ? (coveredWeight / total) * 100 : 0} height={6} tone="success" label={`Đã có điểm ${coveredWeight}/${total}% trọng số`} />
                    <AppText variant="caption" tone="muted">
                      Đã có điểm {coveredWeight}/{total}% trọng số
                    </AppText>
                    {course.columns.length ? <Divider /> : null}
                    {course.columns.map((column) => (
                      <View key={column.id} className="flex-row items-center gap-2">
                        <AppText variant="body" tone="fg2" className="flex-1" numberOfLines={1}>
                          {column.title} · {column.weight}%
                        </AppText>
                        <AppText variant="bodyStrong" tone={column.score == null ? 'muted' : 'fg'}>
                          {column.score == null ? '—' : `${formatScore(column.score)}/${column.max_score}`}
                        </AppText>
                      </View>
                    ))}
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
