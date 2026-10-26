import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, EyeOff, FolderTree, Pencil, Plus, Rocket, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { AppButton, AppInput, AppText, Badge, BottomSheet, Chip, ChipRow, ConfirmSheet, EmptyState, IconButton, QueryView, Screen, SegmentedControl, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { COURSE_STATUS_META } from '@/lib/instructor';
import { qk } from '@/lib/query-keys';
import { catalogAdminService } from '@/services/admin';
import { useTheme } from '@/theme/ThemeProvider';
import type { Category, Course, CourseStatus } from '@/types/domain';

type Segment = 'categories' | 'courses';

/** Danh mục (thêm/sửa/xóa) và kiểm duyệt khóa học toàn hệ thống (xuất bản/lưu trữ/ẩn). */
export default function CatalogScreen() {
  const [segment, setSegment] = useState<Segment>('categories');
  return (
    <Screen title="Danh mục & khóa học" subtitle="Chuyên ngành chuẩn hóa và kiểm duyệt khóa học" large scroll={false}>
      <View className="mb-3 border-b border-border px-4 pb-3">
        <SegmentedControl<Segment>
          segments={[
            { value: 'categories', label: 'Danh mục' },
            { value: 'courses', label: 'Khóa học' },
          ]}
          value={segment}
          onChange={setSegment}
        />
      </View>
      {segment === 'categories' ? <Categories /> : <Courses />}
    </Screen>
  );
}

function Categories() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: qk.categories, queryFn: catalogAdminService.categories });
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => catalogAdminService.deleteCategory(id),
    onSuccess: () => {
      toast('Đã xóa danh mục', 'success');
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: qk.categories });
    },
    onError: (error) => {
      setRemoving(null);
      toast(errorMessage(error), 'error');
    },
  });

  return (
    <>
      <QueryView query={query} empty={{ icon: FolderTree, title: 'Chưa có danh mục', body: 'Tạo danh mục để giảng viên phân loại khóa học.', actionLabel: 'Thêm danh mục', onAction: () => setEditing('new') }}>
        {(list) => (
          <FlatList
            data={list}
            keyExtractor={(c) => c.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
            ListHeaderComponent={<AppButton label="Thêm danh mục" icon={Plus} variant="soft" onPress={() => setEditing('new')} />}
            renderItem={({ item }) => (
              <View className="flex-row items-center gap-2 rounded-card border border-border bg-surface py-2 pl-4 pr-1">
                <View className="flex-1 gap-0.5">
                  <AppText variant="bodyStrong">{item.name}</AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {item._count?.courses ?? 0} khóa học{item.description ? ` · ${item.description}` : ''}
                  </AppText>
                </View>
                <IconButton icon={Pencil} label={`Sửa danh mục ${item.name}`} onPress={() => setEditing(item)} />
                <IconButton icon={Trash2} label={`Xóa danh mục ${item.name}`} tone="danger" onPress={() => setRemoving(item)} />
              </View>
            )}
          />
        )}
      </QueryView>
      <CategorySheet target={editing} onClose={() => setEditing(null)} />
      <ConfirmSheet
        visible={!!removing}
        title={`Xóa danh mục "${removing?.name ?? ''}"?`}
        message={removing?._count?.courses ? `Danh mục đang có ${removing._count.courses} khóa học — hãy chuyển khóa học sang danh mục khác trước.` : 'Danh mục trống sẽ bị xóa.'}
        confirmLabel="Xóa danh mục"
        tone="danger"
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </>
  );
}

function CategorySheet({ target, onClose }: { target: Category | 'new' | null; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const current = target && target !== 'new' ? target : null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!target) return;
    setName(current?.name ?? '');
    setDescription(current?.description ?? '');
    setTouched(false);
  }, [target, current]);

  const save = useMutation({
    mutationFn: () => (current ? catalogAdminService.updateCategory(current.id, { name, description }) : catalogAdminService.createCategory({ name, description })),
    onSuccess: () => {
      toast(current ? 'Đã lưu danh mục' : 'Đã thêm danh mục', 'success');
      void queryClient.invalidateQueries({ queryKey: qk.categories });
      onClose();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const error = touched && name.trim().length < 2 ? 'Tên danh mục tối thiểu 2 ký tự.' : null;

  return (
    <BottomSheet
      visible={!!target}
      onClose={onClose}
      title={current ? 'Sửa danh mục' : 'Danh mục mới'}
      footer={
        <AppButton
          label={current ? 'Lưu danh mục' : 'Thêm danh mục'}
          size="lg"
          fullWidth
          loading={save.isPending}
          onPress={() => {
            setTouched(true);
            if (name.trim().length >= 2) save.mutate();
          }}
        />
      }
    >
      <View className="gap-3 pb-2">
        <AppInput label="Tên danh mục" value={name} onChangeText={setName} onBlur={() => setTouched(true)} error={error} placeholder="VD: Trí tuệ nhân tạo" maxLength={100} />
        <AppInput label="Mô tả (không bắt buộc)" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />
      </View>
    </BottomSheet>
  );
}

const NEXT_ACTIONS: Record<CourseStatus, { status: CourseStatus; label: string; icon: typeof Rocket; tone: 'primary' | 'danger' }[]> = {
  PUBLISHED: [
    { status: 'DRAFT', label: 'Ẩn khỏi danh mục', icon: EyeOff, tone: 'primary' },
    { status: 'ARCHIVED', label: 'Lưu trữ', icon: Archive, tone: 'danger' },
  ],
  DRAFT: [{ status: 'PUBLISHED', label: 'Xuất bản', icon: Rocket, tone: 'primary' }],
  ARCHIVED: [{ status: 'PUBLISHED', label: 'Mở lại', icon: Rocket, tone: 'primary' }],
};

function Courses() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [status, setStatus] = useState<CourseStatus>('PUBLISHED');
  const [pending, setPending] = useState<{ course: Course; status: CourseStatus; label: string; tone: 'primary' | 'danger' } | null>(null);
  const query = useQuery({ queryKey: qk.adminCourses(status), queryFn: () => catalogAdminService.courses(status) });
  const change = useMutation({
    mutationFn: ({ id, next }: { id: string; next: CourseStatus }) => catalogAdminService.setCourseStatus(id, next),
    onSuccess: () => {
      toast('Đã cập nhật trạng thái khóa học', 'success');
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      void queryClient.invalidateQueries({ queryKey: qk.adminOverview });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <>
      <View className="mb-3 border-b border-border px-4 pb-3">
        <ChipRow>
          {(Object.keys(COURSE_STATUS_META) as CourseStatus[]).map((s) => (
            <Chip key={s} label={COURSE_STATUS_META[s].label} selected={status === s} onPress={() => setStatus(s)} />
          ))}
        </ChipRow>
      </View>
      <QueryView query={query} empty={{ icon: FolderTree, title: 'Không có khóa học', body: `Chưa có khóa học ở trạng thái "${COURSE_STATUS_META[status].label}".` }}>
        {(list) => (
          <FlatList
            data={list}
            keyExtractor={(c) => c.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
            refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}
            ListEmptyComponent={<EmptyState compact icon={FolderTree} title="Không có khóa học" body="Chọn trạng thái khác." />}
            renderItem={({ item }) => (
              <View className="gap-2 rounded-card border border-border bg-surface p-3">
                <View className="flex-row items-start gap-2">
                  <View className="flex-1 gap-0.5">
                    <AppText variant="bodyStrong" numberOfLines={2}>
                      {item.title}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {item.course_code ?? ''} · {item.instructor.full_name} · {item._count?.enrollments ?? 0} SV
                    </AppText>
                  </View>
                  <Badge label={COURSE_STATUS_META[item.status].label} tone={COURSE_STATUS_META[item.status].tone} />
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {NEXT_ACTIONS[item.status].map((a) => (
                    <AppButton key={a.status} label={a.label} icon={a.icon} size="sm" variant={a.tone === 'danger' ? 'ghost' : 'soft'} onPress={() => setPending({ course: item, status: a.status, label: a.label, tone: a.tone })} />
                  ))}
                </View>
              </View>
            )}
          />
        )}
      </QueryView>
      <ConfirmSheet
        visible={!!pending}
        title={`${pending?.label ?? ''} "${pending?.course.title ?? ''}"?`}
        message={pending?.status === 'ARCHIVED' ? 'Khóa học ẩn khỏi danh mục; sinh viên đã học vẫn xem lại được. Giảng viên phụ trách sẽ thấy trạng thái mới.' : pending?.status === 'DRAFT' ? 'Khóa học bị ẩn khỏi danh mục công khai cho tới khi xuất bản lại (dùng khi khóa có nội dung vi phạm).' : 'Sinh viên sẽ thấy và ghi danh được khóa học.'}
        confirmLabel={pending?.label ?? 'Xác nhận'}
        tone={pending?.tone ?? 'primary'}
        loading={change.isPending}
        onCancel={() => setPending(null)}
        onConfirm={() => pending && change.mutate({ id: pending.course.id, next: pending.status })}
      />
    </>
  );
}
