import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Archive, Bot, Eye, FileQuestion, GraduationCap, Pencil, Plus, Rocket, Save, Trash2, UserPlus, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, Switch, View } from 'react-native';
import { KEYBOARD_BOTTOM_OFFSET, KeyboardScrollView } from '@/components/ui/keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppCard, AppInput, AppText, Avatar, Badge, BottomSheet, ConfirmSheet, Divider, EmptyState, ErrorState, Header, IconButton, ListItem, OfflineBanner, ProgressBar, SearchBar, Select, Skeleton, SkeletonList, TopTabs, useDebounced, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { COURSE_STATUS_META } from '@/lib/instructor';
import { editableTextToHtml, hasRichFormatting, htmlToEditableText } from '@/lib/lesson-text';
import { qk } from '@/lib/query-keys';
import { coursesService, LEVEL_LABEL } from '@/services/courses';
import { teachingService } from '@/services/instructor';
import { useTheme } from '@/theme/ThemeProvider';
import type { CourseDetail, CourseLevel, LessonSummary } from '@/types/domain';
import type { RosterStudent } from '@/types/instructor';

type Tab = 'info' | 'lessons' | 'students' | 'quizzes';

/** Trình quản lý khóa học trên điện thoại: thông tin & công tắc AI, bài học, học viên, bài kiểm tra. */
export default function CourseEditorScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const insets = useSafeAreaInsets();
  // Mở từ thông báo có thể kèm tab (vd. ?tab=students).
  const [tab, setTab] = useState<Tab>(() => (['info', 'lessons', 'students', 'quizzes'].includes(initialTab ?? '') ? (initialTab as Tab) : 'info'));
  const course = useQuery({ queryKey: qk.course(id), queryFn: () => coursesService.detail(id) });

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header back title={course.data?.title ?? 'Khóa học'} subtitle={course.data ? `${course.data.course_code ?? ''} · ${COURSE_STATUS_META[course.data.status].label}` : undefined} />
      <OfflineBanner />
      <TopTabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'info', label: 'Thông tin' },
          { value: 'lessons', label: `Bài học${course.data ? ` (${course.data.lessons.length})` : ''}` },
          { value: 'students', label: 'Học viên' },
          { value: 'quizzes', label: 'Kiểm tra' },
        ]}
      />
      {course.isPending ? (
        <View className="gap-3 p-4">
          <Skeleton height={120} radius={16} />
          <SkeletonList count={3} />
        </View>
      ) : course.isError && !course.data ? (
        <ErrorState message={errorMessage(course.error)} onRetry={() => void course.refetch()} retrying={course.isRefetching} />
      ) : course.data ? (
        tab === 'info' ? (
          <InfoTab course={course.data} />
        ) : tab === 'lessons' ? (
          <LessonsTab course={course.data} refreshing={course.isRefetching} onRefresh={() => void course.refetch()} />
        ) : tab === 'students' ? (
          <StudentsTab courseId={id} />
        ) : (
          <QuizzesTab course={course.data} />
        )
      ) : null}
    </View>
  );
}

function useCourseUpdate(id: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Parameters<typeof teachingService.updateCourse>[1]) => teachingService.updateCourse(id, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.course(id) });
      void queryClient.invalidateQueries({ queryKey: qk.teaching });
      void queryClient.invalidateQueries({ queryKey: qk.instructorOverview });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
}

function InfoTab({ course }: { course: CourseDetail }) {
  const toast = useToast();
  const { colors } = useTheme();
  const update = useCourseUpdate(course.id);
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? '');
  const [level, setLevel] = useState<CourseLevel>(course.level);
  const [confirm, setConfirm] = useState<'PUBLISHED' | 'ARCHIVED' | 'DRAFT' | null>(null);
  const dirty = title !== course.title || description !== (course.description ?? '') || level !== course.level;
  const titleError = title.trim().length < 3 ? 'Tiêu đề khóa học tối thiểu 3 ký tự.' : null;

  const save = () => {
    if (titleError) return;
    update.mutate({ title: title.trim(), description: description.trim(), level }, { onSuccess: () => toast('Đã lưu thông tin khóa học', 'success') });
  };

  return (
    <KeyboardScrollView contentContainerClassName="gap-4 p-4 pb-12" keyboardShouldPersistTaps="handled" bottomOffset={KEYBOARD_BOTTOM_OFFSET}>
      <AppCard className="flex-row items-center gap-3">
        <Bot size={22} color={colors.cyan} />
        <View className="flex-1">
          <AppText variant="bodyStrong">AI Tutor cho khóa học</AppText>
          <AppText variant="caption" tone="muted">
            Tắt trong tuần thi để sinh viên không hỏi AI.
          </AppText>
        </View>
        <Switch
          value={course.ai_enabled !== false}
          onValueChange={(value) => update.mutate({ ai_enabled: value }, { onSuccess: () => toast(value ? 'Đã bật AI Tutor' : 'Đã tắt AI Tutor', 'success') })}
          trackColor={{ true: colors.primary, false: colors.border }}
          accessibilityLabel="Bật AI Tutor cho khóa học"
        />
      </AppCard>

      <AppInput label="Tên khóa học" value={title} onChangeText={setTitle} error={titleError} maxLength={200} />
      <AppInput label="Mô tả" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />
      <Select<CourseLevel> label="Cấp độ" value={level} onChange={setLevel} options={(Object.keys(LEVEL_LABEL) as CourseLevel[]).map((l) => ({ value: l, label: LEVEL_LABEL[l] }))} />
      <AppButton label="Lưu thông tin" icon={Save} disabled={!dirty} loading={update.isPending && dirty} onPress={save} />

      <Divider />
      <AppText variant="h2">Trạng thái khóa học</AppText>
      <View className="flex-row items-center gap-2">
        <Badge label={COURSE_STATUS_META[course.status].label} tone={COURSE_STATUS_META[course.status].tone} />
        <AppText variant="caption" tone="muted" className="flex-1">
          {course.status === 'PUBLISHED' ? 'Sinh viên đang thấy và ghi danh được.' : course.status === 'DRAFT' ? 'Chỉ bạn thấy khóa học này.' : 'Khóa đã kết thúc, chỉ xem lại.'}
        </AppText>
      </View>
      {course.status !== 'PUBLISHED' ? <AppButton label="Xuất bản khóa học" icon={Rocket} variant="soft" onPress={() => setConfirm('PUBLISHED')} /> : null}
      {course.status === 'PUBLISHED' ? <AppButton label="Chuyển về bản nháp" variant="secondary" onPress={() => setConfirm('DRAFT')} /> : null}
      {course.status !== 'ARCHIVED' ? <AppButton label="Lưu trữ khóa học" icon={Archive} variant="ghost" onPress={() => setConfirm('ARCHIVED')} /> : null}

      <ConfirmSheet
        visible={!!confirm}
        title={confirm === 'PUBLISHED' ? 'Xuất bản khóa học?' : confirm === 'ARCHIVED' ? 'Lưu trữ khóa học?' : 'Chuyển về bản nháp?'}
        message={confirm === 'PUBLISHED' ? 'Sinh viên sẽ thấy khóa học trong danh mục và có thể ghi danh.' : confirm === 'ARCHIVED' ? 'Khóa học ẩn khỏi danh mục; sinh viên đã học vẫn xem lại được.' : 'Sinh viên mới sẽ không thấy khóa học cho tới khi xuất bản lại.'}
        confirmLabel={confirm === 'PUBLISHED' ? 'Xuất bản' : confirm === 'ARCHIVED' ? 'Lưu trữ' : 'Chuyển về nháp'}
        tone={confirm === 'ARCHIVED' ? 'danger' : 'primary'}
        loading={update.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && update.mutate({ status: confirm }, { onSuccess: () => { setConfirm(null); toast('Đã cập nhật trạng thái khóa học', 'success'); } })}
      />
    </KeyboardScrollView>
  );
}

function LessonsTab({ course, refreshing, onRefresh }: { course: CourseDetail; refreshing: boolean; onRefresh: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [editing, setEditing] = useState<LessonSummary | 'new' | null>(null);
  const lessons = [...course.lessons].sort((a, b) => a.order_index - b.order_index);
  const toggle = useMutation({
    mutationFn: (lesson: LessonSummary) => teachingService.updateLesson(course.id, lesson.id, { is_preview: !lesson.is_preview }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: qk.course(course.id) }),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <>
      <ScrollView contentContainerClassName="gap-3 p-4 pb-12" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
        <AppButton label="Thêm bài học" icon={Plus} variant="soft" onPress={() => setEditing('new')} />
        {lessons.length === 0 ? <EmptyState compact icon={GraduationCap} title="Chưa có bài học" body="Thêm bài học đầu tiên: tiêu đề, video và nội dung." /> : null}
        <AppCard padded={false}>
          {lessons.map((lesson, i) => (
            <View key={lesson.id}>
              {i ? <Divider inset={16} /> : null}
              <View className="flex-row items-center gap-3 px-4 py-3">
                <View className="h-8 w-8 items-center justify-center rounded-full bg-primary-soft">
                  <AppText variant="bodyStrong" tone="primary">
                    {i + 1}
                  </AppText>
                </View>
                <View className="flex-1 gap-0.5">
                  <AppText variant="bodyStrong" numberOfLines={2}>
                    {lesson.title}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {lesson.video_url ? 'Có video' : 'Không video'}
                    {lesson.quizzes?.length ? ` · ${lesson.quizzes.length} bài kiểm tra` : ''}
                  </AppText>
                </View>
                <View className="items-center">
                  <Switch value={lesson.is_preview} onValueChange={() => toggle.mutate(lesson)} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel={`Cho xem thử bài ${lesson.title}`} />
                  <AppText variant="caption" tone="muted" style={{ fontSize: 10 }}>
                    Xem thử
                  </AppText>
                </View>
                <IconButton icon={Pencil} label={`Sửa bài ${lesson.title}`} onPress={() => setEditing(lesson)} />
              </View>
            </View>
          ))}
        </AppCard>
        <AppText variant="caption" tone="muted">
          Bật "Xem thử" để sinh viên chưa ghi danh xem được bài.
        </AppText>
      </ScrollView>
      <LessonSheet course={course} lesson={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function LessonSheet({ course, lesson, onClose }: { course: CourseDetail; lesson: LessonSummary | 'new' | null; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const isNew = lesson === 'new';
  const current = lesson && lesson !== 'new' ? lesson : null;
  const [title, setTitle] = useState('');
  const [video, setVideo] = useState('');
  const [content, setContent] = useState('');
  // Chữ lúc mở: chỉ gửi nội dung mới khi người dùng sửa phần chữ (lưu tiêu đề không làm mất định dạng bài soạn trên web).
  const [initialContent, setInitialContent] = useState('');
  const [preview, setPreview] = useState(false);
  const [touched, setTouched] = useState(false);
  const { colors } = useTheme();

  useEffect(() => {
    if (!lesson) return;
    setTitle(current?.title ?? '');
    setVideo(current?.video_url ?? '');
    const text = htmlToEditableText(current?.content);
    setContent(text);
    setInitialContent(text);
    setPreview(current?.is_preview ?? false);
    setTouched(false);
  }, [lesson, current]);

  const save = useMutation({
    mutationFn: () => {
      const html = editableTextToHtml(content);
      const contentChanged = content.trim() !== initialContent.trim();
      return isNew
        ? teachingService.createLesson(course.id, { title: title.trim(), video_url: video.trim(), content: html, is_preview: preview, order_index: course.lessons.length + 1 })
        : teachingService.updateLesson(course.id, (current as LessonSummary).id, { title: title.trim(), video_url: video.trim(), is_preview: preview, ...(html && contentChanged ? { content: html } : {}) });
    },
    onSuccess: () => {
      toast(isNew ? 'Đã thêm bài học' : 'Đã lưu bài học', 'success');
      void queryClient.invalidateQueries({ queryKey: qk.course(course.id) });
      onClose();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const titleError = touched && title.trim().length < 2 ? 'Tiêu đề bài học tối thiểu 2 ký tự.' : null;
  const videoError = touched && video.trim() && !/^https?:\/\//i.test(video.trim()) ? 'Link video phải bắt đầu bằng http(s)://' : null;

  return (
    <BottomSheet
      visible={!!lesson}
      onClose={onClose}
      title={isNew ? 'Bài học mới' : 'Sửa bài học'}
      full
      footer={
        <AppButton
          label={isNew ? 'Thêm bài học' : 'Lưu bài học'}
          size="lg"
          fullWidth
          loading={save.isPending}
          onPress={() => {
            setTouched(true);
            if (title.trim().length >= 2 && (!video.trim() || /^https?:\/\//i.test(video.trim()))) save.mutate();
          }}
        />
      }
    >
      <View className="gap-4 pb-2">
        <AppInput label="Tiêu đề bài học" value={title} onChangeText={setTitle} error={titleError} onBlur={() => setTouched(true)} />
        <AppInput label="Link video (YouTube / Cloudinary)" value={video} onChangeText={setVideo} error={videoError} autoCapitalize="none" keyboardType="url" placeholder="https://…" />
        <AppInput label="Nội dung (đoạn văn, cách nhau bằng dòng trống)" value={content} onChangeText={setContent} multiline textAlignVertical="top" hint={hasRichFormatting(current?.content) ? 'Bài có tiêu đề/mã nguồn/ảnh/bảng: sửa phần chữ ở đây sẽ mất định dạng, nên chỉnh nội dung trên web. Chỉ đổi tiêu đề, video thì vẫn giữ nguyên.' : undefined} />
        <View className="flex-row items-center gap-3">
          <Eye size={18} color={colors.muted} />
          <AppText variant="body" className="flex-1">
            Cho phép xem thử khi chưa ghi danh
          </AppText>
          <Switch value={preview} onValueChange={setPreview} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Cho phép xem thử" />
        </View>
      </View>
    </BottomSheet>
  );
}

function StudentsTab({ courseId }: { courseId: string }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const search = useDebounced(q, 300);
  const [code, setCode] = useState('');
  const [removing, setRemoving] = useState<RosterStudent | null>(null);
  const roster = useQuery({ queryKey: qk.roster(courseId, search), queryFn: () => teachingService.roster(courseId, search) });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['roster', courseId] });
    void queryClient.invalidateQueries({ queryKey: qk.riskStudents(courseId) });
    void queryClient.invalidateQueries({ queryKey: qk.instructorOverview });
  };
  const add = useMutation({
    mutationFn: () => teachingService.addStudent(courseId, code),
    onSuccess: () => {
      toast(`Đã thêm học viên ${code.trim()}`, 'success');
      setCode('');
      invalidate();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const remove = useMutation({
    mutationFn: (studentId: string) => teachingService.removeStudent(courseId, studentId),
    onSuccess: () => {
      toast('Đã xóa học viên khỏi khóa học', 'success');
      setRemoving(null);
      invalidate();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const rows = roster.data ?? [];
  // Danh sách có thể vài trăm học viên (ảnh đại diện + thanh tiến độ): FlatList chỉ dựng các dòng đang thấy.
  return (
    <>
      <FlatList
        data={roster.isPending || (roster.isError && !roster.data) ? [] : rows}
        keyExtractor={(r) => r.enrollmentId}
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={roster.isRefetching} onRefresh={() => void roster.refetch()} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
          <AppCard className="gap-2">
            <AppText variant="bodyStrong">Thêm học viên bằng mã số</AppText>
            <View className="flex-row items-end gap-2">
              <View className="flex-1">
                <AppInput label="Mã sinh viên" value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="VD: 22695237" />
              </View>
              <AppButton label="Thêm" icon={UserPlus} disabled={code.trim().length < 6} loading={add.isPending} onPress={() => add.mutate()} />
            </View>
            <AppText variant="caption" tone="muted">
              Nhập danh sách nhiều sinh viên (CSV) trên bản web.
            </AppText>
          </AppCard>
          <SearchBar value={q} onChangeText={setQ} placeholder="Tên, MSSV hoặc email" label="Tìm học viên" />
          </View>
        }
        ListEmptyComponent={
          roster.isPending ? (
            <SkeletonList count={4} />
          ) : roster.isError && !roster.data ? (
            <ErrorState compact message={errorMessage(roster.error)} onRetry={() => void roster.refetch()} />
          ) : (
            <EmptyState compact icon={Users} title={search ? 'Không tìm thấy học viên' : 'Chưa có học viên'} body={search ? 'Thử từ khóa khác.' : 'Thêm học viên bằng mã số ở trên.'} />
          )
        }
        renderItem={({ item: r, index: i }) => (
          <View className={`border-x border-border bg-surface ${i === 0 ? 'rounded-t-card border-t' : ''} ${i === rows.length - 1 ? 'rounded-b-card border-b' : ''}`}>
            {i ? <Divider inset={68} /> : null}
            <ListItem
              left={<Avatar name={r.student.full_name} uri={r.student.avatar_url} size={40} />}
              title={r.student.full_name}
              subtitle={`${r.student.student_code ?? 'Chưa có MSSV'} · đã học ${Math.round(r.progressPercentage)}%`}
              onPress={() => router.push(`/manage/risk/${courseId}/${r.student.id}`)}
              accessibilityLabel={`${r.student.full_name}, xem nguy cơ và can thiệp`}
              right={<IconButton icon={Trash2} label={`Xóa ${r.student.full_name} khỏi khóa`} tone="danger" onPress={() => setRemoving(r)} />}
            />
            <View className="px-4 pb-3" style={{ paddingLeft: 68 }}>
              <ProgressBar value={r.progressPercentage} height={4} label={`Tiến độ ${Math.round(r.progressPercentage)}%`} />
            </View>
          </View>
        )}
      />
      <ConfirmSheet
        visible={!!removing}
        title="Xóa học viên khỏi khóa?"
        message={`${removing?.student.full_name ?? ''} sẽ không còn truy cập nội dung khóa học. Gõ lại mã số để xác nhận.`}
        typeToConfirm={removing?.student.student_code ?? removing?.student.full_name ?? ''}
        confirmLabel="Xóa học viên"
        tone="danger"
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.student.id)}
      />
    </>
  );
}

function QuizzesTab({ course }: { course: CourseDetail }) {
  const router = useRouter();
  return (
    <ScrollView contentContainerClassName="gap-3 p-4 pb-12">
      {course.quizzes.length === 0 ? (
        <EmptyState compact icon={FileQuestion} title="Chưa có bài kiểm tra" body="Soạn đề và ngân hàng câu hỏi trên bản web; trên điện thoại bạn xem lượt làm và chấm tự luận." />
      ) : (
        <AppCard padded={false}>
          {course.quizzes.map((quiz, i) => (
            <View key={quiz.id}>
              {i ? <Divider inset={68} /> : null}
              <ListItem icon={FileQuestion} iconTone="violet" title={quiz.title} subtitle={`${quiz.time_limit} phút · đạt từ ${quiz.pass_percentage}%${quiz._count ? ` · ${quiz._count.attempts} lượt làm` : ''}`} onPress={() => router.push(`/manage/quiz/${quiz.id}`)} chevron />
            </View>
          ))}
        </AppCard>
      )}
    </ScrollView>
  );
}
