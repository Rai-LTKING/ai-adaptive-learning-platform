import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Library } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { CourseCover } from '@/components/course/CourseCards';
import { AppText, Badge, Chip, ChipRow, EmptyState, PressableScale, QueryView, Screen, SearchBar } from '@/components/ui';
import { COURSE_STATUS_META } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { LEVEL_LABEL } from '@/services/courses';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import type { CourseStatus } from '@/types/domain';

export default function InstructorCourses() {
  const router = useRouter();
  const { colors } = useTheme();
  const [status, setStatus] = useState<CourseStatus | 'ALL'>('ALL');
  const [q, setQ] = useState('');
  const query = useQuery({ queryKey: qk.teaching, queryFn: teachingService.myCourses });
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (query.data ?? []).filter((c) => (status === 'ALL' || c.status === status) && (!needle || `${c.title} ${c.course_code ?? ''}`.toLowerCase().includes(needle)));
  }, [query.data, status, q]);
  const count = (s: CourseStatus) => (query.data ?? []).filter((c) => c.status === s).length;

  return (
    <Screen title="Khóa học của tôi" large scroll={false}>
      <View className="mb-3 gap-3 border-b border-border px-4 pb-3">
        <SearchBar value={q} onChangeText={setQ} placeholder="Tên hoặc mã khóa học" label="Tìm khóa học" />
        <ChipRow>
          <Chip label="Tất cả" selected={status === 'ALL'} onPress={() => setStatus('ALL')} count={query.data?.length} />
          {(Object.keys(COURSE_STATUS_META) as CourseStatus[]).map((s) => (
            <Chip key={s} label={COURSE_STATUS_META[s].label} selected={status === s} onPress={() => setStatus(s)} count={count(s)} />
          ))}
        </ChipRow>
      </View>
      <QueryView query={query} empty={{ icon: Library, title: 'Chưa có khóa học', body: 'Tạo khóa học mới trên bản web.' }}>
        {() => (
          <FlatList
            data={list}
            keyExtractor={(c) => c.id}
            contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 40 }}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
            ListEmptyComponent={<EmptyState compact icon={Library} title="Không có khóa phù hợp" body="Thử bộ lọc hoặc từ khóa khác." />}
            renderItem={({ item }) => (
              <PressableScale onPress={() => router.push(`/manage/course/${item.id}`)} accessibilityLabel={`${item.title}, ${COURSE_STATUS_META[item.status].label}`} className="flex-row gap-3 rounded-card border border-border bg-surface p-3">
                <View style={{ width: 96 }}>
                  <CourseCover course={item} height={72} radius={12} />
                </View>
                <View className="flex-1 gap-1">
                  <AppText variant="bodyStrong" numberOfLines={2}>
                    {item.title}
                  </AppText>
                  <View className="flex-row flex-wrap gap-1.5">
                    <Badge label={COURSE_STATUS_META[item.status].label} tone={COURSE_STATUS_META[item.status].tone} />
                    <Badge label={LEVEL_LABEL[item.level]} />
                    {item.ai_enabled === false ? <Badge label="Tắt AI" tone="warning" /> : null}
                  </View>
                  <AppText variant="caption" tone="muted">
                    {item._count?.enrollments ?? 0} sinh viên · {item._count?.lessons ?? 0} bài · {item._count?.assignments ?? 0} bài tập
                  </AppText>
                </View>
              </PressableScale>
            )}
          />
        )}
      </QueryView>
    </Screen>
  );
}
