import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BookOpen, Users } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, Badge, PressableScale, ProgressBar } from '@/components/ui';
import { LEVEL_LABEL } from '@/services/courses';
import { useTheme } from '@/theme/ThemeProvider';
import type { Course } from '@/types/domain';

const FALLBACKS = [
  ['#4F46E5', '#7C3AED'],
  ['#0891B2', '#4F46E5'],
  ['#059669', '#0891B2'],
  ['#DB2777', '#7C3AED'],
] as const;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Ảnh bìa khóa học; khi thiếu ảnh dùng dải màu + mã môn để vẫn nhận diện được. */
export function CourseCover({ course, height = 120, radius = 14 }: { course: Pick<Course, 'id' | 'title' | 'thumbnail_url' | 'course_code'>; height?: number; radius?: number }) {
  if (course.thumbnail_url) {
    return <Image source={{ uri: course.thumbnail_url }} style={{ height, borderRadius: radius, width: '100%' }} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />;
  }
  const colors = FALLBACKS[hash(course.id) % FALLBACKS.length];
  return (
    <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height, borderRadius: radius, alignItems: 'center', justifyContent: 'center' }}>
      <AppText variant="h1" style={{ color: '#FFFFFF' }}>
        {course.course_code ?? course.title.slice(0, 2).toUpperCase()}
      </AppText>
    </LinearGradient>
  );
}

/** Thẻ ngang "Đang học" trên trang chủ. */
export function ContinueCourseCard({ course, progress, onPress, width = 260 }: { course: Course; progress: number; onPress: () => void; width?: number }) {
  return (
    <PressableScale accessibilityLabel={`${course.title}, hoàn thành ${Math.round(progress)}%`} onPress={onPress} className="rounded-card border border-border bg-surface p-3" style={{ width }}>
      <CourseCover course={course} height={110} />
      <AppText variant="bodyStrong" numberOfLines={2} className="mt-3" style={{ minHeight: 42 }}>
        {course.title}
      </AppText>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {course.instructor.full_name}
      </AppText>
      <View className="mt-3 gap-1.5">
        <ProgressBar value={progress} height={6} />
        <View className="flex-row justify-between">
          <AppText variant="caption" tone="muted">
            Hoàn thành
          </AppText>
          <AppText variant="caption" tone="primary">
            {Math.round(progress)}%
          </AppText>
        </View>
      </View>
    </PressableScale>
  );
}

/** Thẻ khóa học trong danh mục / danh sách. */
export function CourseListCard({ course, progress, onPress }: { course: Course; progress?: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale accessibilityLabel={course.title} onPress={onPress} className="flex-row gap-3 rounded-card border border-border bg-surface p-3">
      <View style={{ width: 96 }}>
        <CourseCover course={course} height={96} radius={12} />
      </View>
      <View className="flex-1 justify-between gap-1">
        <View className="gap-1">
          <AppText variant="bodyStrong" numberOfLines={2}>
            {course.title}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {course.instructor.full_name}
          </AppText>
        </View>
        {progress !== undefined ? (
          <View className="gap-1">
            <ProgressBar value={progress} height={6} tone={progress >= 100 ? 'success' : 'primary'} />
            <AppText variant="caption" tone={progress >= 100 ? 'success' : 'muted'}>
              {progress >= 100 ? 'Đã hoàn thành' : `${Math.round(progress)}% hoàn thành`}
            </AppText>
          </View>
        ) : (
          <View className="flex-row flex-wrap items-center gap-2">
            <Badge label={LEVEL_LABEL[course.level]} tone="primary" />
            <View className="flex-row items-center gap-1">
              <BookOpen size={12} color={colors.muted} />
              <AppText variant="caption" tone="muted">
                {course._count?.lessons ?? 0} bài
              </AppText>
            </View>
            <View className="flex-row items-center gap-1">
              <Users size={12} color={colors.muted} />
              <AppText variant="caption" tone="muted">
                {course._count?.enrollments ?? 0}
              </AppText>
            </View>
          </View>
        )}
      </View>
    </PressableScale>
  );
}
