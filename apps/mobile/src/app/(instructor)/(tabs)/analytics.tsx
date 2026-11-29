import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ShieldCheck, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { CourseSelect, RISK_ICON, RiskStudentCard } from '@/components/instructor/InstructorParts';
import { AppText, EmptyState, QueryView, Screen, SearchBar, Select } from '@/components/ui';
import { RISK_META, riskCounts, riskOf, sortByRisk } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { insightService, teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import { matchesSearch } from '@/lib/search';

type Level = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE' | 'ALL';

/** Sinh viên theo mức nguy cơ (chỉ giảng viên thấy), lọc theo khóa và mức. */
export default function RiskTab() {
  const router = useRouter();
  const { colors } = useTheme();
  // Mở từ thông báo "Cảnh báo nguy cơ" (?courseId=…): chọn sẵn đúng khóa.
  const { courseId: linkedCourse } = useLocalSearchParams<{ courseId?: string }>();
  const [picked, setPicked] = useState<string | null>(linkedCourse ?? null);
  useEffect(() => {
    if (linkedCourse) setPicked(linkedCourse);
  }, [linkedCourse]);
  const [level, setLevel] = useState<Level>('ALL');
  const [q, setQ] = useState('');
  const courses = useQuery({ queryKey: qk.teaching, queryFn: teachingService.myCourses });
  const courseId = picked ?? courses.data?.find((c) => c.status === 'PUBLISHED')?.id ?? null;
  const students = useQuery({ queryKey: qk.riskStudents(courseId ?? ''), queryFn: () => insightService.students(courseId as string), enabled: !!courseId });

  const counts = riskCounts(students.data ?? []);
  const list = useMemo(() => {
    return sortByRisk(students.data ?? []).filter((r) => (level === 'ALL' || riskOf(r) === level) && matchesSearch([r.student.full_name, r.student.student_code], q));
  }, [students.data, level, q]);

  return (
    <Screen title="Nguy cơ & can thiệp" large scroll={false}>
      <View className="mb-3 gap-3 border-b border-border px-4 pb-3">
        <CourseSelect value={courseId} onChange={setPicked} />
        <Select<Level>
          label="Mức nguy cơ"
          value={level}
          onChange={setLevel}
          options={[{ value: 'ALL', label: 'Tất cả mức', count: students.data?.length }, ...(['HIGH', 'MEDIUM', 'LOW', 'NONE'] as const).map((l) => ({ value: l, label: RISK_META[l].label, icon: RISK_ICON[l], count: counts[l] }))]}
        />
        <SearchBar value={q} onChangeText={setQ} placeholder="Tên hoặc MSSV" label="Tìm sinh viên" />
      </View>
      {!courseId && !courses.isPending ? (
        <EmptyState icon={Users} title="Chưa có khóa đang mở" body="Chỉ số nguy cơ được tính cho các khóa đã xuất bản." />
      ) : (
        <QueryView query={students} empty={{ icon: Users, title: 'Khóa chưa có sinh viên', body: 'Thêm học viên trong trình quản lý khóa học.' }}>
          {() => (
            <FlatList
              data={list}
              keyExtractor={(r) => r.student.id}
              contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12, paddingBottom: 40 }}
              refreshControl={<RefreshControl refreshing={students.isRefetching} onRefresh={() => void students.refetch()} tintColor={colors.primary} />}
              ListHeaderComponent={
                <AppText variant="caption" tone="muted">
                  AI ước tính mỗi đêm; sinh viên không thấy mức này.
                </AppText>
              }
              ListEmptyComponent={<EmptyState compact icon={ShieldCheck} tone="success" title="Không có sinh viên ở mức này" body="Chọn mức khác hoặc xem tất cả." />}
              renderItem={({ item }) => <RiskStudentCard row={item} onPress={() => router.push(`/manage/risk/${courseId}/${item.student.id}`)} />}
            />
          )}
        </QueryView>
      )}
    </Screen>
  );
}
