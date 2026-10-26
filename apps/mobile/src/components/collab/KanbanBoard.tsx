import { ArrowRightLeft, CalendarClock, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { AppButton, AppInput, AppText, Avatar, Badge, BottomSheet, Chip, ChipRow, ConfirmSheet, Divider, ListItem, PressableScale } from '@/components/ui';
import { PRIORITY_META, TASK_COLUMNS, groupTasks } from '@/lib/chat';
import { dueLabel, dueUrgency, formatDate } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { TaskPriority, TaskStatus, WorkspaceMember, WorkspaceTask } from '@/types/collab';

export interface TaskInput {
  title: string;
  description: string;
  priority: TaskPriority;
  assigneeId: string | null;
  dueDate: string | null;
  status?: TaskStatus;
}

const DUE_PRESETS: { label: string; days: number | null }[] = [
  { label: 'Không hạn', days: null },
  { label: 'Ngày mai', days: 1 },
  { label: '3 ngày', days: 3 },
  { label: '1 tuần', days: 7 },
  { label: '2 tuần', days: 14 },
];

function dueFromDays(days: number | null): string | null {
  if (days == null) return null;
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

function TaskCard({ task, onPress, onLongPress }: { task: WorkspaceTask; onPress: () => void; onLongPress: () => void }) {
  const { colors } = useTheme();
  const priority = PRIORITY_META[task.priority];
  const urgency = task.due_date && task.status !== 'DONE' ? dueUrgency(task.due_date) : 'later';
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={() => {
        haptics.selection();
        onLongPress();
      }}
      delayLongPress={350}
      accessibilityLabel={`${task.title}, ưu tiên ${priority.label}${task.assignee ? `, giao cho ${task.assignee.full_name}` : ''}`}
      accessibilityHint="Chạm để sửa, chạm giữ để chuyển cột"
      className="gap-2 rounded-card border border-border bg-surface p-3"
    >
      <View className="flex-row items-start gap-2">
        <AppText variant="bodyStrong" className="flex-1" style={task.status === 'DONE' ? { textDecorationLine: 'line-through', opacity: 0.7 } : undefined}>
          {task.title}
        </AppText>
        <Badge label={priority.label} tone={priority.tone} />
      </View>
      {task.description ? (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {task.description}
        </AppText>
      ) : null}
      <View className="flex-row items-center gap-2">
        {task.due_date ? (
          <View className="flex-1 flex-row items-center gap-1">
            <CalendarClock size={13} color={urgency === 'overdue' || urgency === 'urgent' ? colors.danger : colors.muted} />
            <AppText variant="caption" tone={urgency === 'overdue' || urgency === 'urgent' ? 'danger' : 'muted'}>
              {task.status === 'DONE' ? formatDate(task.due_date) : dueLabel(task.due_date)}
            </AppText>
          </View>
        ) : (
          <View className="flex-1" />
        )}
        {task.assignee ? <Avatar name={task.assignee.full_name} uri={task.assignee.avatar_url} size={24} /> : <AppText variant="caption" tone="muted">Chưa giao</AppText>}
      </View>
    </PressableScale>
  );
}

/** Kanban 4 cột dạng swimlane vuốt ngang; giữ lâu một thẻ → sheet "Chuyển cột" (thay cho kéo thả trên màn nhỏ). */
export function KanbanBoard({
  tasks,
  members,
  onCreate,
  onUpdate,
  onMove,
  onDelete,
}: {
  tasks: WorkspaceTask[];
  members: WorkspaceMember[];
  onCreate: (input: TaskInput) => Promise<unknown>;
  onUpdate: (task: WorkspaceTask, input: TaskInput) => Promise<unknown>;
  onMove: (task: WorkspaceTask, status: TaskStatus) => void;
  onDelete: (task: WorkspaceTask) => Promise<unknown>;
}) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const columnWidth = Math.min(340, width * 0.82);
  const groups = groupTasks(tasks);
  const [moving, setMoving] = useState<WorkspaceTask | null>(null);
  const [editing, setEditing] = useState<{ task: WorkspaceTask | null; status: TaskStatus } | null>(null);

  return (
    <>
      <ScrollView horizontal snapToInterval={columnWidth + 12} decelerationRate="fast" showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 24 }}>
        {TASK_COLUMNS.map((column) => (
          <View key={column.status} style={{ width: columnWidth }} className="gap-2 rounded-card bg-surface/60 p-2" accessibilityLabel={`Cột ${column.label}, ${groups[column.status].length} công việc`}>
            <View className="flex-row items-center gap-2 px-1 py-1">
              <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors[column.tone] }} />
              <AppText variant="h2" className="flex-1">
                {column.label}
              </AppText>
              <Badge label={String(groups[column.status].length)} />
            </View>
            {groups[column.status].map((task) => (
              <TaskCard key={task.id} task={task} onPress={() => setEditing({ task, status: task.status })} onLongPress={() => setMoving(task)} />
            ))}
            {groups[column.status].length === 0 ? (
              <View className="items-center rounded-card border border-dashed border-border py-6">
                <AppText variant="caption" tone="muted">
                  Chưa có công việc
                </AppText>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Thêm công việc vào cột ${column.label}`} onPress={() => setEditing({ task: null, status: column.status })} className="flex-row items-center justify-center gap-1.5 rounded-card py-3" style={{ minHeight: 44 }}>
              <Plus size={16} color={colors.primary} />
              <AppText variant="bodyStrong" tone="primary">
                Thêm công việc
              </AppText>
            </Pressable>
          </View>
        ))}
      </ScrollView>

      <BottomSheet visible={!!moving} onClose={() => setMoving(null)} title="Chuyển sang cột" subtitle={moving?.title}>
        <View className="rounded-card border border-border bg-surface">
          {TASK_COLUMNS.map((column, i) => (
            <View key={column.status}>
              {i ? <Divider inset={68} /> : null}
              <ListItem
                icon={ArrowRightLeft}
                iconTone={column.tone === 'muted' ? 'primary' : column.tone}
                title={column.label}
                meta={moving?.status === column.status ? 'Hiện tại' : undefined}
                onPress={() => {
                  if (moving && moving.status !== column.status) onMove(moving, column.status);
                  setMoving(null);
                }}
              />
            </View>
          ))}
        </View>
      </BottomSheet>

      <TaskSheet
        state={editing}
        members={members}
        onClose={() => setEditing(null)}
        onSave={async (input) => {
          if (editing?.task) await onUpdate(editing.task, input);
          else await onCreate({ ...input, status: editing?.status });
          setEditing(null);
        }}
        onDelete={async () => {
          if (editing?.task) await onDelete(editing.task);
          setEditing(null);
        }}
      />
    </>
  );
}

function TaskSheet({ state, members, onClose, onSave, onDelete }: { state: { task: WorkspaceTask | null; status: TaskStatus } | null; members: WorkspaceMember[]; onClose: () => void; onSave: (input: TaskInput) => Promise<void>; onDelete: () => Promise<void> }) {
  const task = state?.task ?? null;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!state) return;
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setPriority(task?.priority ?? 'MEDIUM');
    setAssigneeId(task?.assignee_id ?? null);
    setDueDate(task?.due_date ?? null);
    setTouched(false);
  }, [state, task]);

  const error = touched && !title.trim() ? 'Nhập tên công việc' : null;
  const save = async () => {
    setTouched(true);
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({ title: title.trim(), description: description.trim(), priority, assigneeId, dueDate });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      visible={!!state}
      onClose={onClose}
      title={task ? 'Sửa công việc' : 'Công việc mới'}
      subtitle={state ? TASK_COLUMNS.find((c) => c.status === (task?.status ?? state.status))?.label : undefined}
      footer={<AppButton label={task ? 'Lưu thay đổi' : 'Tạo công việc'} fullWidth size="lg" loading={saving} onPress={() => void save()} />}
    >
      <View className="gap-4 pb-2">
        <AppInput label="Tên công việc" placeholder="VD: Thiết kế màn hình đăng nhập" value={title} onChangeText={setTitle} onBlur={() => setTouched(true)} error={error} maxLength={255} />
        <AppInput label="Mô tả (không bắt buộc)" value={description} onChangeText={setDescription} multiline textAlignVertical="top" />
        <View className="gap-2">
          <AppText variant="label" tone="fg2">
            Mức ưu tiên
          </AppText>
          <ChipRow>
            {(Object.keys(PRIORITY_META) as TaskPriority[]).map((p) => (
              <Chip key={p} label={PRIORITY_META[p].label} selected={priority === p} onPress={() => setPriority(p)} />
            ))}
          </ChipRow>
        </View>
        <View className="gap-2">
          <AppText variant="label" tone="fg2">
            Người thực hiện
          </AppText>
          <ChipRow>
            <Chip label="Chưa giao" selected={!assigneeId} onPress={() => setAssigneeId(null)} />
            {members.map((m) => (
              <Chip key={m.user_id} label={m.user.full_name} selected={assigneeId === m.user_id} onPress={() => setAssigneeId(m.user_id)} />
            ))}
          </ChipRow>
        </View>
        <View className="gap-2">
          <AppText variant="label" tone="fg2">
            Hạn hoàn thành{dueDate ? ` · ${formatDate(dueDate)}` : ''}
          </AppText>
          <ChipRow>
            {DUE_PRESETS.map((preset) => (
              <Chip key={preset.label} label={preset.label} selected={preset.days == null ? !dueDate : false} onPress={() => setDueDate(dueFromDays(preset.days))} />
            ))}
          </ChipRow>
        </View>
        {task ? <AppButton label="Xóa công việc" icon={Trash2} variant="ghost" onPress={() => setConfirmDelete(true)} /> : null}
      </View>
      <ConfirmSheet
        visible={confirmDelete}
        title="Xóa công việc này?"
        message={`"${task?.title ?? ''}" sẽ bị xóa khỏi bảng của cả nhóm.`}
        confirmLabel="Xóa công việc"
        tone="danger"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void onDelete();
        }}
      />
    </BottomSheet>
  );
}
