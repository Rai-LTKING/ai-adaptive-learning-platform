import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { BellOff, Check, EyeOff, MessageSquarePlus, MessagesSquare, Pin, PinOff, Users, UsersRound } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { AppButton, AppCard, AppInput, AppText, Avatar, Badge, BottomSheet, Divider, EmptyState, ErrorState, Fab, Header, ListItem, OfflineBanner, ProgressBar, SearchBar, SegmentedControl, SkeletonList, useDebounced, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { conversationSearch, isUnread, messagePreview, sortConversations, taskProgress } from '@/lib/chat';
import { relativeTime } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { ROLE_LABEL } from '@/lib/roles';
import { conversationsService, workspacesService } from '@/services/collab';
import { useAuth } from '@/stores/auth';
import { useChatRead } from '@/stores/chat-read';
import { useTheme } from '@/theme/ThemeProvider';
import type { Conversation, WorkspaceType } from '@/types/collab';
import { useRealtimeState } from './RealtimeBridge';

type Segment = 'chats' | 'groups';

export const WORKSPACE_TYPE_LABEL: Record<WorkspaceType, string> = {
  COURSE_GROUP: 'Nhóm lớp',
  ASSIGNMENT_TEAM: 'Nhóm đồ án',
  STUDY_POD: 'Nhóm học',
  SUBGROUP: 'Nhóm nhỏ',
};

function conversationName(c: Conversation): string {
  return c.type === 'DIRECT' ? c.otherUser?.full_name ?? 'Cuộc trò chuyện' : c.title ?? c.workspace?.name ?? 'Nhóm chat';
}

/** Tab "Nhóm & Chat": hội thoại (ghim/tắt tiếng/ẩn, chưa đọc) và các nhóm học tập. */
export function CollabHome({ back }: { back?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const myId = useAuth((s) => s.user?.id ?? '');
  const lastRead = useChatRead((s) => s.lastRead);
  const connection = useRealtimeState();
  const [segment, setSegment] = useState<Segment>('chats');
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState<Conversation | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);

  const conversations = useQuery({ queryKey: qk.conversations, queryFn: conversationsService.list, refetchInterval: connection === 'online' ? false : 20_000 });
  const workspaces = useQuery({ queryKey: qk.workspaces, queryFn: workspacesService.list, enabled: segment === 'groups' });

  const list = useMemo(() => conversationSearch(sortConversations(conversations.data ?? []), q), [conversations.data, q]);
  const unread = (conversations.data ?? []).filter((c) => !c.is_muted && isUnread(c, lastRead, myId)).length;

  const action = useMutation({
    mutationFn: ({ kind, id }: { kind: 'pin' | 'mute' | 'hide'; id: string }) => (kind === 'pin' ? conversationsService.togglePin(id) : kind === 'mute' ? conversationsService.toggleMute(id) : conversationsService.hide(id)),
    onSuccess: (_, { kind }) => {
      if (kind === 'hide') toast('Đã ẩn cuộc trò chuyện. Nhắn lại sẽ hiện ra.', 'info');
      void queryClient.invalidateQueries({ queryKey: qk.conversations });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const runMenu = (kind: 'pin' | 'mute' | 'hide') => {
    if (menu) action.mutate({ kind, id: menu.id });
    setMenu(null);
  };

  const active = segment === 'chats' ? conversations : workspaces;

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header title="Nhóm & Chat" large={!back} back={back} subtitle={connection === 'online' ? undefined : connection === 'connecting' ? 'Đang kết nối…' : 'Chưa kết nối trò chuyện trực tiếp'} right={<NotificationBell />} />
      <OfflineBanner />
      <View className="gap-3 px-4 pb-3">
        <SegmentedControl<Segment>
          segments={[
            { value: 'chats', label: unread ? `Tin nhắn (${unread})` : 'Tin nhắn' },
            { value: 'groups', label: 'Nhóm học tập' },
          ]}
          value={segment}
          onChange={setSegment}
        />
        {segment === 'chats' ? <SearchBar value={q} onChangeText={setQ} placeholder="Tìm theo tên, MSSV, mã GV" label="Tìm cuộc trò chuyện" /> : null}
      </View>

      {active.isPending ? (
        <View className="px-4">
          <SkeletonList count={6} />
        </View>
      ) : active.isError && !active.data ? (
        <ErrorState message={errorMessage(active.error)} onRetry={() => void active.refetch()} retrying={active.isRefetching} />
      ) : segment === 'chats' ? (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingBottom: 120 }}
          refreshControl={<RefreshControl refreshing={conversations.isRefetching} onRefresh={() => void conversations.refetch()} tintColor={colors.primary} />}
          ItemSeparatorComponent={() => <Divider inset={76} />}
          ListEmptyComponent={
            q ? (
              <EmptyState icon={MessagesSquare} title="Không tìm thấy" body={`Không có cuộc trò chuyện khớp "${q}".`} compact />
            ) : (
              <EmptyState icon={MessagesSquare} title="Chưa có cuộc trò chuyện" body="Nhắn tin cho bạn học hoặc giảng viên để trao đổi bài." actionLabel="Bắt đầu trò chuyện" onAction={() => setComposeOpen(true)} />
            )
          }
          renderItem={({ item }) => {
            const name = conversationName(item);
            const unreadItem = isUnread(item, lastRead, myId);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${name}${unreadItem ? ', có tin chưa đọc' : ''}. ${messagePreview(item.lastMessage, myId, item.type === 'GROUP')}`}
                accessibilityHint="Chạm giữ để ghim, tắt thông báo hoặc ẩn"
                onPress={() => router.push(`/chat/${item.id}`)}
                onLongPress={() => setMenu(item)}
                className="flex-row items-center gap-3 bg-bg px-4 py-3 active:bg-surface"
              >
                <Avatar name={name} uri={item.avatar_url ?? item.otherUser?.avatar_url} size={48} />
                <View className="flex-1 gap-0.5">
                  <View className="flex-row items-center gap-1.5">
                    {item.type === 'GROUP' ? <UsersRound size={14} color={colors.muted} /> : null}
                    <AppText variant={unreadItem ? 'bodyStrong' : 'bodyL'} numberOfLines={1} className="flex-1">
                      {name}
                    </AppText>
                    <AppText variant="caption" tone={unreadItem ? 'primary' : 'muted'}>
                      {relativeTime(item.lastMessage?.sent_at ?? item.lastActivityAt)}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <AppText variant="body" tone={unreadItem ? 'fg' : 'muted'} numberOfLines={1} className="flex-1">
                      {messagePreview(item.lastMessage, myId, item.type === 'GROUP')}
                    </AppText>
                    {item.is_muted ? <BellOff size={14} color={colors.muted} /> : null}
                    {item.is_pinned ? <Pin size={14} color={colors.warning} /> : null}
                    {unreadItem ? <View className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          data={workspaces.data ?? []}
          keyExtractor={(w) => w.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }}
          refreshControl={<RefreshControl refreshing={workspaces.isRefetching} onRefresh={() => void workspaces.refetch()} tintColor={colors.primary} />}
          ListEmptyComponent={<EmptyState icon={Users} title="Chưa tham gia nhóm nào" body="Nhóm lớp được tạo tự động khi bạn ghi danh; nhóm đồ án do giảng viên hoặc trưởng nhóm mời." />}
          renderItem={({ item }) => {
            const progress = taskProgress(item.tasks ?? []);
            return (
              <AppCard onPress={() => router.push(`/workspace/${item.id}`)} className="gap-3" accessibilityLabel={`${item.name}, ${item.members.length} thành viên`}>
                <View className="flex-row items-start gap-3">
                  <Avatar name={item.name} uri={item.avatar_url} size={44} />
                  <View className="flex-1 gap-1">
                    <AppText variant="bodyStrong" numberOfLines={2}>
                      {item.name}
                    </AppText>
                    <View className="flex-row flex-wrap gap-1.5">
                      <Badge label={WORKSPACE_TYPE_LABEL[item.workspace_type]} tone="primary" />
                      {item.course ? <Badge label={item.course.course_code ?? item.course.title} /> : null}
                    </View>
                  </View>
                </View>
                {item.assignment ? (
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    Đồ án: {item.assignment.title}
                  </AppText>
                ) : null}
                <View className="flex-row items-center gap-2">
                  <View className="flex-row">
                    {item.members.slice(0, 4).map((m, i) => (
                      <View key={m.id} style={{ marginLeft: i ? -8 : 0 }} className="rounded-full border-2 border-surface">
                        <Avatar name={m.user.full_name} uri={m.user.avatar_url} size={26} />
                      </View>
                    ))}
                  </View>
                  <AppText variant="caption" tone="muted" className="flex-1">
                    {item.members.length} thành viên{item._count?.tasks ? ` · ${item._count.tasks} công việc` : ''}
                  </AppText>
                </View>
                {item.tasks?.length ? <ProgressBar value={progress} height={6} tone="success" label={`Hoàn thành ${progress}% công việc`} /> : null}
              </AppCard>
            );
          }}
        />
      )}

      {segment === 'chats' ? <Fab icon={MessageSquarePlus} label="Tin nhắn mới" tone="primary" onPress={() => setComposeOpen(true)} /> : null}

      <BottomSheet visible={!!menu} onClose={() => setMenu(null)} title={menu ? conversationName(menu) : undefined}>
        {menu ? (
          <View className="rounded-card border border-border bg-surface">
            <ListItem icon={menu.is_pinned ? PinOff : Pin} iconTone="warning" title={menu.is_pinned ? 'Bỏ ghim' : 'Ghim lên đầu'} onPress={() => runMenu('pin')} />
            <Divider inset={68} />
            <ListItem icon={BellOff} title={menu.is_muted ? 'Bật lại thông báo' : 'Tắt thông báo'} onPress={() => runMenu('mute')} />
            <Divider inset={68} />
            <ListItem icon={EyeOff} title="Ẩn cuộc trò chuyện" subtitle="Tin nhắn mới sẽ làm hiện lại" destructive onPress={() => runMenu('hide')} />
          </View>
        ) : null}
      </BottomSheet>

      <NewChatSheet visible={composeOpen} onClose={() => setComposeOpen(false)} />
    </View>
  );
}

/** Tìm người theo tên/MSSV/mã GV để nhắn 1-1, hoặc chọn nhiều người để tạo nhóm. */
function NewChatSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [groupMode, setGroupMode] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const debounced = useDebounced(q, 300);
  const users = useQuery({ queryKey: ['chat-user-search', debounced], queryFn: () => conversationsService.searchUsers(debounced), enabled: visible });

  const reset = () => {
    setQ('');
    setGroupMode(false);
    setPicked([]);
    setTitle('');
  };
  const done = (id: string) => {
    reset();
    onClose();
    void queryClient.invalidateQueries({ queryKey: qk.conversations });
    router.push(`/chat/${id}`);
  };

  const direct = useMutation({ mutationFn: conversationsService.openDirect, onSuccess: ({ id }) => done(id), onError: (e) => toast(errorMessage(e), 'error') });
  const group = useMutation({ mutationFn: () => conversationsService.createGroup(title, picked), onSuccess: ({ id }) => done(id), onError: (e) => toast(errorMessage(e), 'error') });

  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      title={groupMode ? 'Tạo nhóm chat' : 'Tin nhắn mới'}
      full
      footer={
        groupMode ? (
          <AppButton label={`Tạo nhóm (${picked.length + 1} người)`} fullWidth size="lg" disabled={!title.trim() || picked.length < 2} loading={group.isPending} onPress={() => group.mutate()} />
        ) : (
          <AppButton label="Tạo nhóm chat" icon={UsersRound} variant="secondary" fullWidth onPress={() => setGroupMode(true)} />
        )
      }
    >
      <View className="gap-3">
        {groupMode ? <AppInput label="Tên nhóm" placeholder="VD: Ôn thi cuối kỳ Web" value={title} onChangeText={setTitle} maxLength={80} hint="Chọn ít nhất 2 người" /> : null}
        <SearchBar value={q} onChangeText={setQ} placeholder="Tên, email, MSSV hoặc mã GV" label="Tìm người dùng" />
        {users.isPending ? (
          <SkeletonList count={4} />
        ) : users.isError ? (
          <ErrorState compact message={errorMessage(users.error)} onRetry={() => void users.refetch()} />
        ) : (users.data ?? []).length === 0 ? (
          <EmptyState compact icon={Users} title="Không tìm thấy người dùng" body="Kiểm tra lại tên hoặc mã số." />
        ) : (
          <View className="rounded-card border border-border bg-surface">
            {(users.data ?? []).map((u, i) => {
              const checked = picked.includes(u.id);
              return (
                <View key={u.id}>
                  {i ? <Divider inset={68} /> : null}
                  <ListItem
                    left={<Avatar name={u.full_name} uri={u.avatar_url} size={40} />}
                    title={u.full_name}
                    subtitle={[u.role ? ROLE_LABEL[u.role as keyof typeof ROLE_LABEL] : null, u.student_code ?? u.instructor_code].filter(Boolean).join(' · ')}
                    right={groupMode ? <View className={`h-6 w-6 items-center justify-center rounded-md border ${checked ? 'border-primary bg-primary' : 'border-border'}`}>{checked ? <Check size={14} color={colors.onPrimary} /> : null}</View> : undefined}
                    onPress={() => (groupMode ? setPicked((p) => (checked ? p.filter((id) => id !== u.id) : [...p, u.id])) : direct.mutate(u.id))}
                  />
                </View>
              );
            })}
          </View>
        )}
      </View>
    </BottomSheet>
  );
}
