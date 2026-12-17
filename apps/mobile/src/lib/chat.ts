/** Logic thuần cho chat, Kanban, bình chọn và phòng họp — test được, không phụ thuộc UI. */
import { TASK_PRIORITY_META, TASK_STATUS_META, TASK_STATUS_ORDER, type Tone } from '@khoaluanlms/ui-semantics';
import type { ChatMessage, Conversation, Poll, TaskPriority, TaskStatus, WorkspaceMember, WorkspaceTask } from '@/types/collab';
import { formatDate, isSameDay, parseServerDate } from './format';
import { matchesSearch } from '@/lib/search';

/** Phòng chat: hội thoại (1-1/nhóm) hoặc kênh của workspace. */
export type ChatTarget = { kind: 'conversation'; conversationId: string } | { kind: 'channel'; workspaceId: string; channelId: string };

export function messageInTarget(message: Pick<ChatMessage, 'conversation_id' | 'channel_id'>, target: ChatTarget): boolean {
  return target.kind === 'conversation' ? message.conversation_id === target.conversationId : message.channel_id === target.channelId;
}

export type ChatRow =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'message'; key: string; message: ChatMessage; mine: boolean; showAuthor: boolean; showAvatar: boolean };

const GROUP_GAP_MS = 5 * 60_000;

function dayLabel(date: Date, now: Date): string {
  if (isSameDay(date, now)) return 'Hôm nay';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return 'Hôm qua';
  return formatDate(date);
}

/**
 * Dải phân cách theo ngày + gom bong bóng liên tiếp của cùng người (cách nhau < 5 phút):
 * chỉ tin đầu nhóm hiện tên, tin cuối nhóm hiện avatar.
 */
export function chatRows(messages: ChatMessage[], myId: string, now: Date = new Date()): ChatRow[] {
  const rows: ChatRow[] = [];
  messages.forEach((message, index) => {
    const date = parseServerDate(message.sent_at) ?? now;
    const prev = messages[index - 1];
    const next = messages[index + 1];
    const prevDate = prev ? parseServerDate(prev.sent_at) : null;
    const nextDate = next ? parseServerDate(next.sent_at) : null;
    if (!prevDate || !isSameDay(prevDate, date)) rows.push({ kind: 'day', key: `day-${date.toDateString()}`, label: dayLabel(date, now) });
    const system = message.type === 'SYSTEM';
    const joinsPrev = !!prev && !!prevDate && prev.user_id === message.user_id && prev.type !== 'SYSTEM' && isSameDay(prevDate, date) && date.getTime() - prevDate.getTime() < GROUP_GAP_MS;
    const joinsNext = !!next && !!nextDate && next.user_id === message.user_id && next.type !== 'SYSTEM' && isSameDay(nextDate, date) && nextDate.getTime() - date.getTime() < GROUP_GAP_MS;
    const mine = message.user_id === myId;
    rows.push({ kind: 'message', key: message.id, message, mine, showAuthor: !mine && !system && !joinsPrev, showAvatar: !mine && !system && !joinsNext });
  });
  return rows;
}

/**
 * Gộp tin nhắn mới (socket `new_message` hoặc ack) vào danh sách:
 * thay bản tạm "đang gửi" tương ứng, bỏ trùng theo id, giữ thứ tự thời gian.
 */
export function mergeMessage(list: ChatMessage[], incoming: ChatMessage, tempId?: string): ChatMessage[] {
  const withoutTemp = tempId
    ? list.filter((m) => m.id !== tempId)
    : (() => {
        const tempIndex = list.findIndex((m) => m.local_status === 'sending' && m.user_id === incoming.user_id && m.message === incoming.message && (m.file_url ?? null) === (incoming.file_url ?? null));
        return tempIndex >= 0 ? list.filter((_, i) => i !== tempIndex) : list;
      })();
  const existing = withoutTemp.findIndex((m) => m.id === incoming.id);
  const next = existing >= 0 ? withoutTemp.map((m, i) => (i === existing ? { ...m, ...incoming, local_status: undefined } : m)) : [...withoutTemp, incoming];
  return next.sort((a, b) => (parseServerDate(a.sent_at)?.getTime() ?? 0) - (parseServerDate(b.sent_at)?.getTime() ?? 0));
}

/** Bật/tắt cảm xúc của một người (giống collab-service: xóa hẳn emoji khi không còn ai). */
export function toggleReaction(reactions: Record<string, string[]> | null | undefined, emoji: string, userId: string): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  Object.entries(reactions ?? {}).forEach(([key, users]) => (next[key] = [...users]));
  const users = next[emoji] ?? [];
  next[emoji] = users.includes(userId) ? users.filter((u) => u !== userId) : [...users, userId];
  if (next[emoji].length === 0) delete next[emoji];
  return next;
}

export function reactionSummary(reactions: Record<string, string[]> | null | undefined, myId: string): { emoji: string; count: number; mine: boolean }[] {
  return Object.entries(reactions ?? {})
    .filter(([, users]) => users.length > 0)
    .map(([emoji, users]) => ({ emoji, count: users.length, mine: users.includes(myId) }))
    .sort((a, b) => b.count - a.count);
}

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉'] as const;

/** Xem trước tin cuối trong danh sách hội thoại. */
export function messagePreview(message: Pick<ChatMessage, 'type' | 'message' | 'file_name' | 'is_deleted' | 'user_id' | 'user'> | null | undefined, myId: string, isGroup: boolean): string {
  if (!message) return 'Chưa có tin nhắn';
  const body = message.is_deleted
    ? 'Tin nhắn đã bị thu hồi'
    : message.type === 'IMAGE'
      ? '📷 Hình ảnh'
      : message.type === 'FILE'
        ? `📎 ${message.file_name ?? 'Tệp đính kèm'}`
        : message.type === 'AUDIO'
          ? '🎤 Tin nhắn thoại'
          : message.message;
  if (message.type === 'SYSTEM') return body;
  if (message.user_id === myId) return `Bạn: ${body}`;
  if (isGroup && message.user?.full_name) return `${message.user.full_name.split(/\s+/).pop()}: ${body}`;
  return body;
}

/** Ghim trước, sau đó theo hoạt động gần nhất. */
export function sortConversations<T extends Pick<Conversation, 'is_pinned' | 'lastActivityAt'>>(list: T[]): T[] {
  return [...list].sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || (parseServerDate(b.lastActivityAt)?.getTime() ?? 0) - (parseServerDate(a.lastActivityAt)?.getTime() ?? 0));
}

/** Chưa đọc = tin cuối của người khác, mới hơn mốc đã đọc lưu trên máy (backend chưa có read receipt). */
export function isUnread(conversation: Pick<Conversation, 'id' | 'lastMessage'>, lastRead: Record<string, string>, myId: string): boolean {
  const last = conversation.lastMessage;
  if (!last || last.user_id === myId) return false;
  const readAt = lastRead[conversation.id];
  if (!readAt) return true;
  return (parseServerDate(last.sent_at)?.getTime() ?? 0) > (parseServerDate(readAt)?.getTime() ?? 0);
}

export function conversationSearch<T extends Pick<Conversation, 'title' | 'otherUser'>>(list: T[], q: string): T[] {
  if (!q.trim()) return list;
  return list.filter((c) => [c.title, c.otherUser?.full_name, c.otherUser?.student_code, c.otherUser?.instructor_code].some((v) => !!v && matchesSearch([v], q)));
}

export function typingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} đang soạn tin…`;
  if (names.length === 2) return `${names[0]} và ${names[1]} đang soạn tin…`;
  return `${names.length} người đang soạn tin…`;
}

// ---------- Kanban ----------

export const TASK_COLUMNS: { status: TaskStatus; label: string; tone: Tone }[] = TASK_STATUS_ORDER.map((status) => ({ status, label: TASK_STATUS_META[status].label, tone: TASK_STATUS_META[status].tone }));

export const PRIORITY_META: Record<TaskPriority, { label: string; tone: Tone }> = TASK_PRIORITY_META;

const PRIORITY_RANK: Record<TaskPriority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Chia task theo cột; trong cột: thứ tự thủ công rồi tới mức ưu tiên. */
export function groupTasks(tasks: WorkspaceTask[]): Record<TaskStatus, WorkspaceTask[]> {
  const groups: Record<TaskStatus, WorkspaceTask[]> = { TODO: [], IN_PROGRESS: [], REVIEW: [], DONE: [] };
  tasks.forEach((task) => groups[task.status]?.push(task));
  (Object.keys(groups) as TaskStatus[]).forEach((status) =>
    groups[status].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]),
  );
  return groups;
}

/** Áp sự kiện socket (`task_created_sync`, `task_moved_column`, `task_updated`, `task_deleted`) vào danh sách. */
export function applyTaskEvent(tasks: WorkspaceTask[], event: { type: 'upsert'; task: WorkspaceTask } | { type: 'delete'; taskId: string }): WorkspaceTask[] {
  if (event.type === 'delete') return tasks.filter((t) => t.id !== event.taskId);
  const index = tasks.findIndex((t) => t.id === event.task.id);
  return index >= 0 ? tasks.map((t, i) => (i === index ? { ...t, ...event.task } : t)) : [...tasks, event.task];
}

export function taskProgress(tasks: Pick<WorkspaceTask, 'status'>[]): number {
  if (tasks.length === 0) return 0;
  return Math.round((tasks.filter((t) => t.status === 'DONE').length / tasks.length) * 100);
}

// ---------- Bình chọn ----------

export function pollStats(poll: Pick<Poll, 'options'>, myId: string): { voters: number; options: { id: string; text: string; count: number; percent: number; mine: boolean }[]; votedByMe: boolean } {
  const voters = new Set(poll.options.flatMap((o) => o.votes.map((v) => v.user_id))).size;
  const options = poll.options.map((o) => ({
    id: o.id,
    text: o.option_text,
    count: o.votes.length,
    percent: voters ? Math.round((o.votes.length / voters) * 100) : 0,
    mine: o.votes.some((v) => v.user_id === myId),
  }));
  return { voters, options, votedByMe: options.some((o) => o.mine) };
}

/** Bỏ phiếu cục bộ (lạc quan): chọn một → bỏ các lựa chọn khác; chọn nhiều → bật/tắt. */
export function applyVote(poll: Poll, optionId: string, myId: string): Poll {
  return {
    ...poll,
    options: poll.options.map((o) => {
      const has = o.votes.some((v) => v.user_id === myId);
      if (o.id === optionId) return { ...o, votes: has ? o.votes.filter((v) => v.user_id !== myId) : [...o.votes, { user_id: myId }] };
      if (!poll.is_multiple_choice && has) return { ...o, votes: o.votes.filter((v) => v.user_id !== myId) };
      return o;
    }),
  };
}

// ---------- Họp trực tuyến ----------

/** Mã phòng Jitsi hợp lệ (chữ, số, gạch). */
export function sanitizeRoomCode(room: string): string {
  return room.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100);
}

/** Link Jitsi tắt màn chờ & lời mời mở app để chạy gọn trong WebView. */
export function jitsiUrl(room: string, displayName?: string): string {
  // meet.jit.si bản mới đọc `prejoinConfig.enabled` (bỏ qua `prejoinPageEnabled` cũ) — thiếu thì vẫn hiện màn "Join meeting".
  const params = [
    'config.prejoinPageEnabled=false',
    'config.prejoinConfig.enabled=false',
    'config.disableDeepLinking=true',
    'config.startWithAudioMuted=true',
    `config.defaultLanguage=${encodeURIComponent('"vi"')}`,
  ];
  if (displayName) params.push(`userInfo.displayName=${encodeURIComponent(JSON.stringify(displayName))}`);
  // `?lang=vi` (query) mới đổi được ngôn ngữ giao diện; `config.defaultLanguage` bị meet.jit.si bỏ qua.
  return `https://meet.jit.si/${sanitizeRoomCode(room)}?lang=vi#${params.join('&')}`;
}

/**
 * Bấm nút cúp máy của Jitsi thì trang chuyển sang trang "đã rời" (`/static/close*.html`, quảng cáo jitsi.org) hoặc trang
 * chủ meet.jit.si. Trong app đó là lúc quay về màn trước thay vì để người dùng kẹt ở trang quảng cáo.
 */
export function isMeetingEndUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'jitsi.org' || host.endsWith('.jitsi.org') || host === '8x8.vc' || host.endsWith('.8x8.vc')) return true;
  if (host !== 'meet.jit.si') return false;
  return parsed.pathname === '/' || parsed.pathname.startsWith('/static/close');
}

/** Mã phòng mới cho nhóm chưa có phòng họp. */
export function newRoomCode(seed: string): string {
  return sanitizeRoomCode(`smartlms-${seed.slice(0, 8)}-${Math.random().toString(36).slice(2, 8)}`);
}

/**
 * Mức đóng góp trong nhóm, tính từ điểm đóng góp như bản web: máy chủ không cập nhật `contribution_percentage` (luôn 0),
 * nên dùng nó làm mọi người hiện "0%". Nhóm trưởng đứng đầu, sau đó người nhiều điểm nhất.
 */
export function contributionShares<T extends Pick<WorkspaceMember, 'role' | 'contribution_points'>>(members: T[]): (T & { points: number; percent: number })[] {
  const total = members.reduce((sum, m) => sum + (m.contribution_points ?? 0), 0);
  return members
    .map((m) => {
      const points = m.contribution_points ?? 0;
      return { ...m, points, percent: total > 0 ? Math.round((points / total) * 100) : 0 };
    })
    .sort((a, b) => Number(b.role === 'OWNER') - Number(a.role === 'OWNER') || b.points - a.points);
}
