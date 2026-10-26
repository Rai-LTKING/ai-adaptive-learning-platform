import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BookOpen, Compass, SearchX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { CourseListCard } from '@/components/course/CourseCards';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { Chip, ChipRow, EmptyState, ErrorState, Screen, SearchBar, SegmentedControl, SkeletonList, useDebounced } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { qk } from '@/lib/query-keys';
import { coursesService, LEVEL_LABEL } from '@/services/courses';
import { useTheme } from '@/theme/ThemeProvider';
import type { CourseLevel, Enrollment } from '@/types/domain';

type View_ = 'mine' | 'explore';
type MineFilter = 'active' | 'completed';

export default function CoursesTab() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<View_>(params.view === 'explore' ? 'explore' : 'mine');
  const [mineFilter, setMineFilter] = useState<MineFilter>('active');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [level, setLevel] = useState<CourseLevel | undefined>();
  const debounced = useDebounced(search, 300);
  const filters = { search: debounced || undefined, category_id: categoryId, level };

  const mine = useQuery({ queryKey: qk.myCourses, queryFn: coursesService.myCourses });
  const catalog = useQuery({ queryKey: qk.courses(filters), queryFn: () => coursesService.list(filters), enabled: view === 'explore' });
  const categories = useQuery({ queryKey: qk.categories, queryFn: coursesService.categories, enabled: view === 'explore' });

  const enrolledIds = useMemo(() => new Set((mine.data ?? []).map((e) => e.course_id)), [mine.data]);
  const mineList = (mine.data ?? []).filter((e: Enrollment) => (mineFilter === 'completed' ? e.status === 'COMPLETED' : e.status !== 'COMPLETED'));
  const hasFilters = !!(debounced || categoryId || level);
  const clearFilters = () => {
    setSearch('');
    setCategoryId(undefined);
    setLevel(undefined);
  };

  const active = view === 'mine' ? mine : catalog;

  return (
    <Screen title="Học tập" large scroll={false} right={<NotificationBell />}>
      <View className="gap-3 px-4 pb-2">
        <SegmentedControl<View_>
          segments={[
            { value: 'mine', label: 'Khóa của tôi', badge: (mine.data ?? []).filter((e) => e.status === 'ACTIVE').length || undefined },
            { value: 'explore', label: 'Khám phá' },
          ]}
          value={view}
          onChange={setView}
        />
        {view === 'explore' ? <SearchBar value={search} onChangeText={setSearch} placeholder="Tên môn, mã môn, từ khóa…" label="Tìm khóa học" /> : null}
      </View>

      <View className="border-b border-border pb-1">
      {view === 'mine' ? (
        <View className="pb-2">
          <ChipRow inset="page">
            <Chip label="Đang học" selected={mineFilter === 'active'} onPress={() => setMineFilter('active')} />
            <Chip label="Đã hoàn thành" selected={mineFilter === 'completed'} onPress={() => setMineFilter('completed')} />
          </ChipRow>
        </View>
      ) : (
        <View className="gap-2 pb-2">
          <ChipRow inset="page">
            <Chip label="Mọi danh mục" selected={!categoryId} onPress={() => setCategoryId(undefined)} />
            {(categories.data ?? []).map((c) => (
              <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? undefined : c.id)} />
            ))}
          </ChipRow>
          <ChipRow inset="page">
            {(Object.keys(LEVEL_LABEL) as CourseLevel[]).map((value) => (
              <Chip key={value} label={LEVEL_LABEL[value]} selected={level === value} onPress={() => setLevel(level === value ? undefined : value)} />
            ))}
          </ChipRow>
        </View>
      )}
      </View>

      {active.isPending ? (
        <SkeletonList count={5} />
      ) : active.isError && !active.data ? (
        <ErrorState message={errorMessage(active.error)} onRetry={() => void active.refetch()} retrying={active.isRefetching} />
      ) : view === 'mine' ? (
        <FlatList
          data={mineList}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={mine.isRefetching} onRefresh={() => void mine.refetch()} tintColor={colors.primary} />}
          renderItem={({ item }) => <CourseListCard course={item.course} progress={item.progress_percentage} onPress={() => router.push(`/course/${item.course_id}`)} />}
          ListEmptyComponent={
            mineFilter === 'completed' ? (
              <EmptyState icon={BookOpen} title="Chưa hoàn thành khóa nào" body="Khi đạt 100% tiến độ, khóa học sẽ chuyển vào đây." compact />
            ) : (
              <EmptyState icon={Compass} title="Chưa có khóa đang học" body="Khám phá danh mục để ghi danh môn học đầu tiên." actionLabel="Khám phá khóa học" onAction={() => setView('explore')} />
            )
          }
        />
      ) : (
        <FlatList
          data={catalog.data ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={catalog.isRefetching} onRefresh={() => void catalog.refetch()} tintColor={colors.primary} />}
          renderItem={({ item }) => (
            <CourseListCard
              course={item}
              progress={enrolledIds.has(item.id) ? (mine.data ?? []).find((e) => e.course_id === item.id)?.progress_percentage : undefined}
              onPress={() => router.push(`/course/${item.id}`)}
            />
          )}
          ListEmptyComponent={
            hasFilters ? (
              <EmptyState icon={SearchX} title="Không tìm thấy khóa học" body="Thử từ khóa khác hoặc bỏ bớt bộ lọc." actionLabel="Xóa bộ lọc" onAction={clearFilters} />
            ) : (
              <EmptyState icon={Compass} title="Chưa có khóa học công khai" body="Danh mục sẽ được cập nhật khi giảng viên xuất bản khóa mới." />
            )
          }
        />
      )}
    </Screen>
  );
}
