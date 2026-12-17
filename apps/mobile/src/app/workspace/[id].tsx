import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { WORKSPACE_ROLE_META, type Tone } from '@khoaluanlms/ui-semantics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BarChart3, ExternalLink, FileText, MessageCircle, Plus, Video } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatRoom } from '@/components/collab/ChatRoom';
import { WORKSPACE_TYPE_LABEL } from '@/components/collab/CollabHome';
import { KanbanBoard, type TaskInput } from '@/components/collab/KanbanBoard';
import { CreatePollSheet, PollCard } from '@/components/collab/PollCard';
import { AppButton, AppCard, AppText, Avatar, Badge, Divider, EmptyState, ErrorState, Header, IconButton, ListItem, OfflineBanner, ProgressBar, Skeleton, SkeletonList, TopTabs, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { applyTaskEvent, applyVote, contributionShares, newRoomCode, taskProgress, type ChatTarget } from '@/lib/chat';
import { haptics } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { realtime } from '@/lib/realtime';
import { conversationsService, workspacesService } from '@/services/collab';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';
import type { Poll, TaskStatus, WorkspaceDetail, WorkspaceRole, WorkspaceTask } from '@/types/collab';

type Tab = 'chat' | 'kanban' | 'members' | 'polls' | 'docs';

const ROLE_META: Record<WorkspaceRole, { label: string; tone: Tone }> = WORKSPACE_ROLE_META;

export default function WorkspaceScreen() {
  const { id, tab: tabParam } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>(tabParam ?? 'chat');
  const [pollOpen, setPollOpen] = useState(false);
  const key = qk.workspace(id);
  const query = useQuery({ queryKey: key, queryFn: () => workspacesService.detail(id) });
  const ws = query.data;

  const patch = useCallback((fn: (w: WorkspaceDetail) => WorkspaceDetail) => queryClient.setQueryData<WorkspaceDetail>(key, (old) => (old ? fn(old) : old)), [queryClient, key]);

  // Đồng bộ Kanban & bình chọn theo thời gian thực.
  useEffect(() => {
    // Đếm tham chiếu: tab Chat cùng workspace đóng không kéo màn này ra khỏi phòng.
    const leave = realtime.join('workspace', id);
    const upsert = (task: WorkspaceTask) => task.workspace_id === id && patch((w) => ({ ...w, tasks: applyTaskEvent(w.tasks, { type: 'upsert', task }) }));
    const offs = [
      realtime.on('task_created_sync', upsert),
      realtime.on('task_moved_column', upsert),
      realtime.on('task_updated', upsert),
      realtime.on('task_deleted', (p: { taskId: string; workspaceId: string }) => p.workspaceId === id && patch((w) => ({ ...w, tasks: applyTaskEvent(w.tasks, { type: 'delete', taskId: p.taskId }) }))),
      realtime.on('poll_results_updated', (p: { poll: Poll }) => p.poll.workspace_id === id && patch((w) => ({ ...w, polls: w.polls.map((x) => (x.id === p.poll.id ? p.poll : x)) }))),
      realtime.on('poll_created', (poll: Poll) => poll.workspace_id === id && patch((w) => (w.polls.some((x) => x.id === poll.id) ? w : { ...w, polls: [poll, ...w.polls] }))),
    ];
    return () => {
      offs.forEach((off) => off());
      leave();
    };
  }, [id, patch]);

  const channel = ws?.channels.find((c) => c.is_default) ?? ws?.channels[0];
  const target = useMemo<ChatTarget | null>(() => (channel ? { kind: 'channel', workspaceId: id, channelId: channel.id } : null), [channel, id]);
  const myRole = ws?.members.find((m) => m.user_id === user?.id)?.role;
  const isManager = user?.role === 'ADMIN' || user?.role === 'INSTRUCTOR' || myRole === 'OWNER' || myRole === 'DEPUTY' || myRole === 'MENTOR';

  const taskRequest = async (event: string, payload: object) => {
    try {
      return await realtime.request<WorkspaceTask>(event, { workspaceId: id, ...payload });
    } catch (error) {
      toast(errorMessage(error), 'error');
      void query.refetch();
      throw error;
    }
  };
  const move = (task: WorkspaceTask, status: TaskStatus) => {
    patch((w) => ({ ...w, tasks: applyTaskEvent(w.tasks, { type: 'upsert', task: { ...task, status } }) }));
    if (status === 'DONE') haptics.success();
    void taskRequest('task_status_change', { taskId: task.id, newStatus: status }).catch(() => undefined);
  };

  const vote = useMutation({
    mutationFn: ({ pollId, optionId }: { pollId: string; optionId: string }) => workspacesService.vote(pollId, optionId),
    onMutate: ({ pollId, optionId }) => user && patch((w) => ({ ...w, polls: w.polls.map((p) => (p.id === pollId ? applyVote(p, optionId, user.id) : p)) })),
    onSuccess: (poll) => patch((w) => ({ ...w, polls: w.polls.map((p) => (p.id === poll.id ? poll : p)) })),
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void query.refetch();
    },
  });
  const createPoll = useMutation({
    mutationFn: (input: { question: string; options: string[]; is_multiple_choice: boolean }) => workspacesService.createPoll(id, input),
    onSuccess: (poll) => {
      setPollOpen(false);
      patch((w) => (w.polls.some((p) => p.id === poll.id) ? w : { ...w, polls: [poll, ...w.polls] }));
      toast('Đã đăng bình chọn', 'success');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const message = useMutation({
    mutationFn: conversationsService.openDirect,
    onSuccess: ({ id: conversationId }) => router.push(`/chat/${conversationId}`),
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const startMeeting = () => {
    if (!ws) return;
    const room = ws.jitsi_room_code ?? newRoomCode(ws.id);
    realtime.emit('meeting_call_initiate', { workspaceId: ws.id, roomCode: room });
    router.push(`/meeting/${room}?workspaceId=${ws.id}`);
  };

  const refresh = <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />;

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header back title={ws?.name ?? 'Nhóm học tập'} subtitle={ws ? `${WORKSPACE_TYPE_LABEL[ws.workspace_type]} · ${ws.members.length} thành viên` : undefined} right={<IconButton icon={Video} label="Bắt đầu họp nhóm" tone="primary" onPress={startMeeting} disabled={!ws} />} />
      <OfflineBanner />
      <TopTabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'chat', label: 'Trò chuyện' },
          { value: 'kanban', label: `Công việc${ws?.tasks.length ? ` (${ws.tasks.length})` : ''}` },
          { value: 'members', label: 'Thành viên' },
          { value: 'polls', label: 'Bình chọn' },
          { value: 'docs', label: 'Tài liệu' },
        ]}
      />
      {query.isPending ? (
        <View className="gap-3 p-4">
          <Skeleton height={60} radius={16} />
          <SkeletonList count={4} />
        </View>
      ) : query.isError && !ws ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      ) : !ws ? null : tab === 'chat' ? (
        <View className="flex-1" style={{ paddingBottom: insets.bottom }}>
          {target ? <ChatRoom target={target} readOnly={channel?.type === 'ANNOUNCEMENT' && !isManager} /> : <EmptyState icon={MessageCircle} title="Nhóm chưa có kênh trò chuyện" body="Trưởng nhóm có thể tạo kênh trên bản web." />}
        </View>
      ) : tab === 'kanban' ? (
        <ScrollView refreshControl={refresh} contentContainerStyle={{ paddingTop: 12 }}>
          <View className="gap-1 px-4 pb-3">
            <ProgressBar value={taskProgress(ws.tasks)} tone="success" label={`Hoàn thành ${taskProgress(ws.tasks)}%`} />
            <AppText variant="caption" tone="muted">
              Hoàn thành {taskProgress(ws.tasks)}% · vuốt ngang để xem các cột · giữ lâu thẻ để chuyển cột
            </AppText>
          </View>
          <KanbanBoard
            tasks={ws.tasks}
            members={ws.members}
            onMove={move}
            onCreate={(input: TaskInput) => taskRequest('create_task', { title: input.title, description: input.description || undefined, priority: input.priority, assigneeId: input.assigneeId ?? undefined, dueDate: input.dueDate ?? undefined, status: input.status })}
            onUpdate={(task, input) => taskRequest('update_task', { taskId: task.id, title: input.title, description: input.description, priority: input.priority, assigneeId: input.assigneeId, dueDate: input.dueDate })}
            onDelete={(task) => {
              patch((w) => ({ ...w, tasks: applyTaskEvent(w.tasks, { type: 'delete', taskId: task.id }) }));
              return taskRequest('delete_task', { taskId: task.id });
            }}
          />
        </ScrollView>
      ) : tab === 'members' ? (
        <ScrollView refreshControl={refresh} contentContainerClassName="gap-3 p-4 pb-10">
          {ws.description ? (
            <AppText variant="body" tone="fg2">
              {ws.description}
            </AppText>
          ) : null}
          {ws.assignment ? (
            <AppCard onPress={() => router.push(`/assignment/${ws.assignment?.id}`)}>
              <AppText variant="caption" tone="muted">
                Đồ án của nhóm
              </AppText>
              <AppText variant="bodyStrong">{ws.assignment.title}</AppText>
            </AppCard>
          ) : null}
          <View className="flex-row items-center gap-2">
            <BarChart3 size={16} color={colors.muted} />
            <AppText variant="h2">Mức đóng góp</AppText>
          </View>
          <AppCard padded={false}>
            {contributionShares(ws.members).map((m, i) => (
              <View key={m.id}>
                {i ? <Divider inset={68} /> : null}
                <View className="gap-2 px-4 py-3">
                  <View className="flex-row items-center gap-3">
                    <Avatar name={m.user.full_name} uri={m.user.avatar_url} size={40} />
                    <View className="flex-1 gap-0.5">
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {m.user.full_name}
                        {m.user_id === user?.id ? ' (bạn)' : ''}
                      </AppText>
                      <Badge label={ROLE_META[m.role].label} tone={ROLE_META[m.role].tone} />
                    </View>
                    {m.user_id !== user?.id ? <IconButton icon={MessageCircle} label={`Nhắn tin cho ${m.user.full_name}`} tone="primary" onPress={() => message.mutate(m.user_id)} /> : null}
                  </View>
                  {m.role !== 'MENTOR' ? (
                    <View className="gap-1">
                      <ProgressBar value={m.percent} height={6} label={`Đóng góp ${m.percent}%, ${m.points} điểm`} />
                      <AppText variant="caption" tone="muted">
                        {m.points} điểm · {m.percent}%
                      </AppText>
                    </View>
                  ) : null}
                </View>
              </View>
            ))}
          </AppCard>
        </ScrollView>
      ) : tab === 'polls' ? (
        <ScrollView refreshControl={refresh} contentContainerClassName="gap-3 p-4 pb-10">
          <AppButton label="Tạo bình chọn" icon={Plus} variant="soft" onPress={() => setPollOpen(true)} />
          {ws.polls.length === 0 ? <EmptyState compact icon={BarChart3} title="Chưa có bình chọn" body="Tạo bình chọn để cả nhóm chốt lịch họp hoặc phương án nhanh." /> : null}
          {ws.polls.map((poll) => (
            <PollCard key={poll.id} poll={poll} myId={user?.id ?? ''} voting={vote.isPending} onVote={(optionId) => vote.mutate({ pollId: poll.id, optionId })} />
          ))}
        </ScrollView>
      ) : (
        <ScrollView refreshControl={refresh} contentContainerClassName="gap-3 p-4 pb-10">
          {ws.notes.flatMap((n) => [...(n.doc_url ? [{ id: n.id, title: n.title, doc_url: n.doc_url, doc_type: n.doc_type }] : []), ...(n.links ?? [])]).length === 0 ? (
            <EmptyState compact icon={FileText} title="Chưa có tài liệu chung" body="Nhóm có thể gắn link Google Docs/Sheets/Slides trên bản web để cùng soạn." />
          ) : (
            <AppCard padded={false}>
              {ws.notes
                .flatMap((n) => [...(n.doc_url ? [{ id: n.id, title: n.title, doc_url: n.doc_url, doc_type: n.doc_type }] : []), ...(n.links ?? [])])
                .map((link, i) => (
                  <View key={link.id}>
                    {i ? <Divider inset={68} /> : null}
                    <ListItem icon={FileText} iconTone={link.doc_type === 'google_sheets' ? 'success' : link.doc_type === 'google_slides' ? 'warning' : 'primary'} title={link.title} subtitle="Mở trong Google Docs / trình duyệt" right={<ExternalLink size={16} color={colors.muted} />} onPress={() => void Linking.openURL(link.doc_url)} />
                  </View>
                ))}
            </AppCard>
          )}
        </ScrollView>
      )}
      <CreatePollSheet visible={pollOpen} onClose={() => setPollOpen(false)} creating={createPoll.isPending} onCreate={(input) => createPoll.mutate(input)} />
    </View>
  );
}
