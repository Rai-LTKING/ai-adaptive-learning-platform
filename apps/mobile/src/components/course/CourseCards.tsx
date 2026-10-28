import { Image } from 'expo-image';
import { cdnImage } from '@/lib/cdn-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, BookOpen, Users } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, Badge, PressableScale, ProgressBar } from '@/components/ui';
import { LEVEL_LABEL } from '@/services/courses';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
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
    return <Image source={{ uri: cdnImage(course.thumbnail_url, 480, undefined, 'limit') ?? course.thumbnail_url }} recyclingKey={course.id} cachePolicy="memory-disk" style={{ height, borderRadius: radius, width: '100%' }} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />;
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

/** Nhãn cấp độ nền tối trên ảnh bìa (web: bg-slate-900/80 text-white uppercase). */
function LevelPill({ level }: { level: Course['level'] }) {
  return (
    <View className="absolute right-2.5 top-2.5 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(15,23,42,0.8)' }}>
      <AppText variant="caption" tone="white" style={{ fontFamily: fonts.bold, fontSize: 10, lineHeight: 13, letterSpacing: 0.6, textTransform: 'uppercase' }}>
        {LEVEL_LABEL[level]}
      </AppText>
    </View>
  );
}

/** Thẻ "Đang học" — bố cục giống thẻ khóa học trên bảng điều khiển web. */
export function ContinueCourseCard({ course, progress, onPress, width = 270 }: { course: Course; progress: number; onPress: () => void; width?: number }) {
  const { colors, scheme } = useTheme();
  return (
    <PressableScale
      accessibilityLabel={`${course.title}, hoàn thành ${Math.round(progress)}%`}
      onPress={onPress}
      className="overflow-hidden rounded-3xl border border-border bg-surface"
      style={[{ width }, scheme === 'light' ? { shadowColor: '#0F172A', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 } : null]}
    >
      <View>
        <CourseCover course={course} height={130} radius={0} />
        <LevelPill level={course.level} />
      </View>
      <View className="gap-2 p-4">
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          <AppText variant="caption" tone="fg2" style={{ fontFamily: fonts.semibold }}>
            Giảng viên:{' '}
          </AppText>
          {course.instructor.full_name}
        </AppText>
        <AppText variant="bodyStrong" numberOfLines={2} style={{ minHeight: 42, fontSize: 15 }}>
          {course.title}
        </AppText>
        <View className="gap-1.5">
          <View className="flex-row justify-between gap-2">
            <AppText variant="caption" tone="fg2" numberOfLines={1} className="flex-1" style={{ fontFamily: fonts.bold }}>
              Tiến độ hoàn thành
            </AppText>
            <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
              {Math.round(progress)}%
            </AppText>
          </View>
          <ProgressBar value={progress} height={8} />
        </View>
        <View className="mt-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-border bg-bg py-2.5">
          <AppText variant="caption" tone="fg" style={{ fontFamily: fonts.bold }}>
            Tiếp tục học tập
          </AppText>
          <ArrowRight size={14} color={colors.fg} />
        </View>
      </View>
    </PressableScale>
  );
}

/** Thẻ khóa học trong danh mục / danh sách. */
export function CourseListCard({ course, progress, onPress }: { course: Course; progress?: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale accessibilityLabel={course.title} onPress={onPress} className="flex-row gap-3 rounded-2xl border border-border bg-surface p-3">
      <View style={{ width: 104 }}>
        <CourseCover course={course} height={96} radius={14} />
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
            <Badge label={LEVEL_LABEL[course.level]} tone="info" />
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
