import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePollInterval } from '@/hooks/usePolling';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Award, Bell, BellOff, BookOpen, CalendarClock, CheckCheck, ClipboardList, HeartHandshake, MessageSquare, Trash2, Users, Video, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { AppText, EmptyState, ErrorState, IconButton, Screen, Select, SkeletonList, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { resolveDeepLink } from '@/lib/deep-link';
import { relativeTime } from '@/lib/format';
import { groupByDay } from '@/lib/notification-groups';
import { qk } from '@/lib/query-keys';
import { notificationsService } from '@/services/engagement';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import type { AppNotification, NotificationType } from '@/types/domain';

type Filter = 'all' | 'unread' | 'study' | 'grades' | 'reminders' | 'social';

const FILTERS: { value: Filter; label: string; types?: NotificationType[] }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unread', label: 'Chưa đọc' },
  { value: 'study', label: 'Lịch & hạn', types: ['ASSIGNMENT_DUE', 'CLASS', 'CLASS_SESSION_REMINDER', 'QUIZ_AVAILABLE', 'COURSE_ENROLLMENT'] },
  { value: 'grades', label: 'Điểm', types: ['ASSIGNMENT_GRADED', 'ASSIGNMENT_SUBMITTED'] },
  { value: 'reminders', label: 'Lời nhắc', types: ['REMINDER', 'AI_ALERT', 'SYSTEM'] },
  { value: 'social', label: 'Nhóm & tin nhắn', types: ['WORKSPACE_INVITE', 'WORKSPACE_JOIN_REQUEST', 'WORKSPACE_MEMBER_APPROVED', 'TASK_ASSIGNED', 'MESSAGE_MENTION', 'MEETING_STARTED'] },
];

const TYPE_ICON: Partial<Record<NotificationType, { icon: LucideIcon; tone: keyof Palette }>> = {
  REMINDER: { icon: HeartHandshake, tone: 'violet' },
  ASSIGNMENT_GRADED: { icon: Award, tone: 'success' },
  ASSIGNMENT_SUBMITTED: { icon: ClipboardList, tone: 'primary' },
  ASSIGNMENT_DUE: { icon: ClipboardList, tone: 'warning' },
  CLASS_SESSION_REMINDER: { icon: CalendarClock, tone: 'cyan' },
  CLASS: { icon: CalendarClock, tone: 'cyan' },
  QUIZ_AVAILABLE: { icon: BookOpen, tone: 'primary' },
  COURSE_ENROLLMENT: { icon: BookOpen, tone: 'primary' },
  TASK_ASSIGNED: { icon: Users, tone: 'violet' },
  MEETING_STARTED: { icon: Video, tone: 'cyan' },
  MESSAGE_MENTION: { icon: MessageSquare, tone: 'primary' },
};

export default function NotificationsScreen() {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const refetchInterval = usePollInterval(30_000, true);
  const listKey = [...qk.notifications, 'list'] as const;
  const query = useQuery({ queryKey: listKey, queryFn: notificationsService.list, refetchInterval });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.notifications });
  // Đánh dấu đã đọc: cập nhật ngay trên máy (không tải lại cả danh sách), máy chủ lỗi thì tải lại.
  const markRead = useMutation({
    mutationFn: notificationsService.markRead,
    onMutate: (id: string) => {
      queryClient.setQueryData<{ notifications: AppNotification[]; unreadCount: number }>(listKey, (old) =>
        old ? { notifications: old.notifications.map((n) => (n.id === id ? { ...n, is_read: true } : n)), unreadCount: Math.max(0, old.unreadCount - (old.notifications.some((n) => n.id === id && !n.is_read) ? 1 : 0)) } : old,
      );
      queryClient.setQueryData<number>(qk.unreadCount, (old) => (old ? Math.max(0, old - 1) : old));
    },
    onError: invalidate,
  });
  const markAll = useMutation({ mutationFn: notificationsService.markAllRead, onSuccess: () => (invalidate(), toast('Đã đánh dấu tất cả là đã đọc', 'success')), onError: (e) => toast(errorMessage(e), 'error') });
  const remove = useMutation({ mutationFn: notificationsService.remove, onSuccess: invalidate, onError: (e) => toast(errorMessage(e), 'error') });

  const sections = useMemo(() => {
    const config = FILTERS.find((f) => f.value === filter);
    const items = (query.data?.notifications ?? []).filter((n) => (filter === 'unread' ? !n.is_read : !config?.types || config.types.includes(n.type)));
    return groupByDay(items);
  }, [query.data, filter]);

  const open = (item: AppNotification) => {
    if (!item.is_read) markRead.mutate(item.id);
    const target = resolveDeepLink(item.link_url);
    if (target?.kind === 'route') router.push(target.href as never);
    else if (target?.kind === 'external') void Linking.openURL(target.url);
  };

  const unread = query.data?.unreadCount ?? 0;

  return (
    <Screen title="Thông báo" subtitle={unread ? `${unread} chưa đọc` : 'Đã đọc hết'} back scroll={false} right={unread ? <IconButton icon={CheckCheck} label="Đánh dấu tất cả đã đọc" onPress={() => markAll.mutate()} /> : null}>
      <View className="py-2">
        <View className="px-4">
          <Select<Filter> label="Loại thông báo" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ value: f.value, label: f.label }))} />
        </View>
      </View>
      {query.isPending ? (
        <SkeletonList count={6} />
      ) : query.isError && !query.data ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 32, flexGrow: 1 }}
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          ListEmptyComponent={
            filter === 'all' ? (
              <EmptyState icon={Bell} title="Chưa có thông báo" body="Thông báo về bài tập, điểm, lịch học và lời nhắc của giảng viên sẽ xuất hiện ở đây." />
            ) : (
              <EmptyState icon={BellOff} title="Không có thông báo phù hợp" body="Thử chọn bộ lọc khác." actionLabel="Xem tất cả" onAction={() => setFilter('all')} />
            )
          }
          renderSectionHeader={({ section }) => (
            <AppText variant="label" tone="muted" className="bg-bg px-4 pb-1 pt-4">
              {section.title.toUpperCase()}
            </AppText>
          )}
          renderItem={({ item }) => {
            const meta = TYPE_ICON[item.type] ?? { icon: Bell, tone: 'primary' as const };
            const Icon = meta.icon;
            return (
              <Swipeable
                renderRightActions={() => (
                  <View className="flex-row">
                    {!item.is_read ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Đánh dấu đã đọc" onPress={() => markRead.mutate(item.id)} className="w-20 items-center justify-center bg-primary">
                        <CheckCheck size={20} color={colors.onPrimary} />
                      </Pressable>
                    ) : null}
                    <Pressable accessibilityRole="button" accessibilityLabel="Xóa thông báo" onPress={() => remove.mutate(item.id)} className="w-20 items-center justify-center bg-danger">
                      <Trash2 size={20} color={colors.onPrimary} />
                    </Pressable>
                  </View>
                )}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.is_read ? '' : 'Chưa đọc. '}${item.title}. ${item.message}`}
                  accessibilityHint="Vuốt sang trái để đánh dấu đã đọc hoặc xóa"
                  onPress={() => open(item)}
                  className={`flex-row gap-3 px-4 py-3 ${item.is_read ? 'bg-bg' : 'bg-primary-soft'}`}
                >
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-surface">
                    <Icon size={18} color={colors[meta.tone]} />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row items-start gap-2">
                      <AppText variant="bodyStrong" className="flex-1" numberOfLines={2}>
                        {item.title}
                      </AppText>
                      {!item.is_read ? <View className="mt-1.5 h-2 w-2 rounded-full bg-primary" /> : null}
                    </View>
                    <AppText variant="body" tone="fg2" numberOfLines={3}>
                      {item.message}
                    </AppText>
                    <AppText variant="caption" tone="muted">
                      {relativeTime(item.created_at)}
                    </AppText>
                  </View>
                </Pressable>
              </Swipeable>
            );
          }}
        />
      )}
    </Screen>
  );
}
