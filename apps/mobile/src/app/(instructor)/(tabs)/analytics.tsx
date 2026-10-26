import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ShieldCheck, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { CourseChips, RISK_ICON, RiskStudentCard } from '@/components/instructor/InstructorParts';
import { AppText, Chip, ChipRow, EmptyState, QueryView, Screen, SearchBar } from '@/components/ui';
import { RISK_META, riskCounts, riskOf, sortByRisk } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { insightService, teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';

type Level = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE' | 'ALL';

/** Sinh viên theo mức nguy cơ (chỉ giảng viên thấy), lọc theo khóa và mức. */
export default function RiskTab() {
  const router = useRouter();
  const { colors } = useTheme();
  const [picked, setPicked] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>('ALL');
  const [q, setQ] = useState('');
  const courses = useQuery({ queryKey: qk.teaching, queryFn: teachingService.myCourses });
  const courseId = picked ?? courses.data?.find((c) => c.status === 'PUBLISHED')?.id ?? null;
  const students = useQuery({ queryKey: qk.riskStudents(courseId ?? ''), queryFn: () => insightService.students(courseId as string), enabled: !!courseId });

  const counts = riskCounts(students.data ?? []);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sortByRisk(students.data ?? []).filter((r) => (level === 'ALL' || riskOf(r) === level) && (!needle || `${r.student.full_name} ${r.student.student_code ?? ''}`.toLowerCase().includes(needle)));
  }, [students.data, level, q]);

  return (
    <Screen title="Nguy cơ & can thiệp" large scroll={false}>
      <View className="mb-3 gap-3 border-b border-border px-4 pb-3">
        <CourseChips value={courseId} onChange={setPicked} />
        <ChipRow>
          <Chip label="Tất cả" selected={level === 'ALL'} onPress={() => setLevel('ALL')} count={students.data?.length} />
          {(['HIGH', 'MEDIUM', 'LOW', 'NONE'] as const).map((l) => (
            <Chip key={l} label={RISK_META[l].label.replace('Nguy cơ ', '')} icon={RISK_ICON[l]} selected={level === l} onPress={() => setLevel(l)} count={counts[l]} />
          ))}
        </ChipRow>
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
                  Mức nguy cơ do mô hình AI ước tính mỗi đêm. Sinh viên không thấy mức này — chỉ nhận lời nhắc mang tính hỗ trợ.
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
