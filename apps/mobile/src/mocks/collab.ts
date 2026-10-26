/**
 * "Máy chủ cộng tác" giả lập: dữ liệu hội thoại/nhóm/Kanban/bình chọn trong bộ nhớ và một transport
 * thay Socket.IO — gửi tin, bạn cùng nhóm "đang soạn tin" rồi trả lời, kéo thẻ Kanban, gọi họp…
 * để duyệt toàn bộ luồng cộng tác trên Expo Go không cần collab-service.
 */
import { applyVote, toggleReaction } from '@/lib/chat';
import { Emitter } from '@/lib/emitter';
import type { ConnectionState, RealtimeTransport } from '@/lib/realtime';
import { useAuth } from '@/stores/auth';
import type { ChatMessage, ChatUser, Conversation, Poll, WorkspaceDetail, WorkspaceTask } from '@/types/collab';
import { mockInstructor, mockStudent } from './users';
import { isoInDays, isoMinutesAgo, mockId } from './runtime';

const asChatUser = (u: { id: string; full_name: string; avatar_url?: string | null; role?: string; student_code?: string | null; instructor_code?: string | null; email?: string | null }): ChatUser => ({
  id: u.id,
  full_name: u.full_name,
  avatar_url: u.avatar_url ?? null,
  role: u.role,
  student_code: u.student_code ?? null,
  instructor_code: u.instructor_code ?? null,
  email: u.email ?? null,
});

export const people: ChatUser[] = [
  asChatUser(mockStudent),
  asChatUser(mockInstructor),
  { id: 'u-sv-2', full_name: 'Nguyễn Thảo Vy', role: 'STUDENT', student_code: '22690456', avatar_url: null },
  { id: 'u-sv-3', full_name: 'Lê Hoàng Phúc', role: 'STUDENT', student_code: '22691123', avatar_url: null },
  { id: 'u-sv-4', full_name: 'Phạm Gia Huy', role: 'STUDENT', student_code: '22693388', avatar_url: null },
  { id: 'u-sv-5', full_name: 'Đỗ Ngọc Anh', role: 'STUDENT', student_code: '22694512', avatar_url: null },
];

const person = (id: string) => people.find((p) => p.id === id) ?? people[0];
export const me = (): ChatUser => {
  const user = useAuth.getState().user;
  return user ? (people.find((p) => p.id === user.id) ?? asChatUser(user)) : people[0];
};

function msg(id: string, target: { conversation_id?: string; workspace_id?: string; channel_id?: string }, userId: string, text: string, minutesAgo: number, extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, ...target, user_id: userId, message: text, type: 'TEXT', sent_at: isoMinutesAgo(minutesAgo), user: person(userId), reactions: null, ...extra };
}

const W1 = { workspace_id: 'w-1', channel_id: 'ch-w1-general', conversation_id: 'cv-w1' };
const W2 = { workspace_id: 'w-2', channel_id: 'ch-w2-general', conversation_id: 'cv-w2' };

export const messages: ChatMessage[] = [
  msg('m-1', { conversation_id: 'cv-vy' }, 'u-sv-2', 'Khoa ơi, bài REST API bạn làm tới đâu rồi?', 60 * 26),
  msg('m-2', { conversation_id: 'cv-vy' }, 'u-student-1', 'Mình xong phần CRUD rồi, còn validate dữ liệu thôi 😄', 60 * 25),
  msg('m-3', { conversation_id: 'cv-vy' }, 'u-sv-2', 'Ok, tối nay mình review chéo nhé', 45, { reactions: { '👍': ['u-student-1'] } }),
  msg('m-4', { conversation_id: 'cv-vy' }, 'u-sv-2', 'Nhớ thêm tài liệu Postman nữa nha', 44),
  msg('m-5', { conversation_id: 'cv-lan' }, 'u-instructor-1', 'Chào em, cô thấy em học đều lắm. Đồ án giữa kỳ nhóm em cần hỗ trợ gì không?', 60 * 50),
  msg('m-6', { conversation_id: 'cv-lan' }, 'u-student-1', 'Dạ em cảm ơn cô, nhóm em đang ổn ạ.', 60 * 49),
  msg('m-7', W1, 'u-sv-3', 'Mọi người ơi, mình đã tạo task trên Kanban rồi nhé', 60 * 5),
  msg('m-8', W1, 'u-sv-2', 'Mình nhận phần giao diện đăng nhập', 60 * 5 - 2),
  msg('m-9', W1, 'u-student-1', 'Mình làm API xác thực. @Lê Hoàng Phúc bạn làm phần triển khai nha', 60 * 4, { is_pinned: true }),
  msg('m-10', W1, 'u-sv-3', 'Ok luôn 👌', 60 * 4 - 3, { reactions: { '❤️': ['u-student-1', 'u-sv-2'] } }),
  msg('m-11', W1, 'u-sv-2', 'Bản thiết kế Figma', 30, { type: 'FILE', file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', file_name: 'thiet-ke-dang-nhap.pdf', file_size: 182_000 }),
  msg('m-12', W2, 'u-instructor-1', 'Thông báo: buổi học trực tuyến tối nay lúc 19:30, các em vào đúng giờ nhé.', 60 * 7),
  msg('m-13', W2, 'u-sv-4', 'Dạ em nhận được ạ', 60 * 6),
];

function lastOf(conversationId: string): ChatMessage | null {
  const list = messages.filter((m) => m.conversation_id === conversationId && !m.is_deleted);
  return list[list.length - 1] ?? null;
}

const member = (userId: string, role = 'MEMBER') => ({ id: `cm-${userId}`, user_id: userId, role, status: 'ACTIVE', user: person(userId) });

export const conversations: Conversation[] = [
  { id: 'cv-w1', type: 'GROUP', workspace_id: 'w-1', workspace: { id: 'w-1', name: 'Web Warriors', workspace_type: 'ASSIGNMENT_TEAM', jitsi_room_code: 'smartlms-web-warriors', avatar_url: null }, title: 'Web Warriors', avatar_url: null, otherUser: null, membersCount: 4, members: ['u-student-1', 'u-sv-2', 'u-sv-3', 'u-instructor-1'].map((id) => member(id)), is_pinned: true, is_muted: false, lastMessage: null, lastActivityAt: isoMinutesAgo(30) },
  { id: 'cv-vy', type: 'DIRECT', workspace_id: null, workspace: null, title: null, avatar_url: null, otherUser: person('u-sv-2'), membersCount: 2, members: [member('u-student-1'), member('u-sv-2')], is_pinned: false, is_muted: false, lastMessage: null, lastActivityAt: isoMinutesAgo(44) },
  { id: 'cv-w2', type: 'GROUP', workspace_id: 'w-2', workspace: { id: 'w-2', name: 'Lập trình Web nâng cao — Lớp chung', workspace_type: 'COURSE_GROUP', jitsi_room_code: 'smartlms-web-react', avatar_url: null }, title: 'Lập trình Web nâng cao — Lớp chung', avatar_url: null, otherUser: null, membersCount: 5, members: ['u-instructor-1', 'u-student-1', 'u-sv-2', 'u-sv-3', 'u-sv-4'].map((id) => member(id)), is_pinned: false, is_muted: true, lastMessage: null, lastActivityAt: isoMinutesAgo(60 * 6) },
  { id: 'cv-lan', type: 'DIRECT', workspace_id: null, workspace: null, title: null, avatar_url: null, otherUser: person('u-instructor-1'), membersCount: 2, members: [member('u-student-1'), member('u-instructor-1')], is_pinned: false, is_muted: false, lastMessage: null, lastActivityAt: isoMinutesAgo(60 * 49) },
];

const wsMember = (userId: string, role: WorkspaceDetail['members'][number]['role'], points: number, pct: number) => ({ id: `wm-${userId}`, user_id: userId, role, contribution_points: points, contribution_percentage: pct, last_active_at: isoMinutesAgo(points), user: person(userId) });

const task = (id: string, workspaceId: string, title: string, status: WorkspaceTask['status'], priority: WorkspaceTask['priority'], assigneeId: string | null, dueDays: number | null, order: number): WorkspaceTask => ({
  id,
  workspace_id: workspaceId,
  title,
  status,
  priority,
  assignee_id: assigneeId,
  assignee: assigneeId ? { id: assigneeId, full_name: person(assigneeId).full_name, avatar_url: null } : null,
  creator: { id: 'u-sv-3', full_name: person('u-sv-3').full_name },
  due_date: dueDays == null ? null : isoInDays(dueDays),
  order_index: order,
  description: null,
});

export const workspaces: WorkspaceDetail[] = [
  {
    id: 'w-1',
    name: 'Web Warriors',
    description: 'Nhóm đồ án giữa kỳ — Ứng dụng quản lý công việc.',
    workspace_type: 'ASSIGNMENT_TEAM',
    jitsi_room_code: 'smartlms-web-warriors',
    course: { id: 'c-web', title: 'Lập trình Web nâng cao', course_code: 'IT4409' },
    assignment: { id: 'a-3', title: 'Đồ án giữa kỳ: Ứng dụng quản lý công việc', due_date: isoInDays(12) },
    members: [wsMember('u-sv-3', 'OWNER', 46, 38), wsMember('u-student-1', 'DEPUTY', 41, 34), wsMember('u-sv-2', 'MEMBER', 33, 28), wsMember('u-instructor-1', 'MENTOR', 0, 0)],
    channels: [{ id: 'ch-w1-general', name: 'chung', type: 'TEXT', is_default: true }],
    tasks: [
      task('t-1', 'w-1', 'Thiết kế màn hình đăng nhập', 'IN_PROGRESS', 'HIGH', 'u-sv-2', 3, 0),
      task('t-2', 'w-1', 'API xác thực JWT', 'IN_PROGRESS', 'URGENT', 'u-student-1', 2, 1),
      task('t-3', 'w-1', 'Triển khai lên Render', 'TODO', 'MEDIUM', 'u-sv-3', 9, 0),
      task('t-4', 'w-1', 'Viết báo cáo tuần 1', 'DONE', 'LOW', 'u-student-1', -2, 0),
      task('t-5', 'w-1', 'Review mã nguồn module task', 'REVIEW', 'MEDIUM', 'u-sv-3', 1, 0),
      task('t-6', 'w-1', 'Viết test cho API', 'TODO', 'HIGH', null, 5, 1),
    ],
    polls: [
      { id: 'p-1', workspace_id: 'w-1', question: 'Họp nhóm vào lúc nào tuần này?', is_multiple_choice: false, created_at: isoMinutesAgo(120), creator: { id: 'u-sv-3', full_name: 'Lê Hoàng Phúc' }, options: [
        { id: 'po-1', option_text: 'Tối thứ Tư', votes: [{ user_id: 'u-sv-3' }, { user_id: 'u-sv-2' }] },
        { id: 'po-2', option_text: 'Chiều thứ Sáu', votes: [] },
        { id: 'po-3', option_text: 'Sáng Chủ nhật', votes: [] },
      ] },
    ],
    notes: [
      { id: 'note-1', title: 'Tài liệu dự án', updated_at: isoMinutesAgo(300), author: { id: 'u-sv-3', full_name: 'Lê Hoàng Phúc' }, links: [
        { id: 'nl-1', title: 'Đặc tả yêu cầu (Google Docs)', doc_url: 'https://docs.google.com/document/d/1', doc_type: 'google_docs' },
        { id: 'nl-2', title: 'Phân công (Google Sheets)', doc_url: 'https://docs.google.com/spreadsheets/d/1', doc_type: 'google_sheets' },
      ] },
    ],
    _count: { members: 4, tasks: 6, notes: 1 },
    updated_at: isoMinutesAgo(30),
  },
  {
    id: 'w-2',
    name: 'Lập trình Web nâng cao — Lớp chung',
    description: 'Không gian chung của lớp IT4409: thông báo, hỏi đáp và họp trực tuyến.',
    workspace_type: 'COURSE_GROUP',
    jitsi_room_code: 'smartlms-web-react',
    course: { id: 'c-web', title: 'Lập trình Web nâng cao', course_code: 'IT4409' },
    assignment: null,
    members: [wsMember('u-instructor-1', 'MENTOR', 0, 0), wsMember('u-student-1', 'MEMBER', 12, 40), wsMember('u-sv-2', 'MEMBER', 9, 30), wsMember('u-sv-3', 'MEMBER', 6, 20), wsMember('u-sv-4', 'MEMBER', 3, 10)],
    channels: [{ id: 'ch-w2-general', name: 'chung', type: 'TEXT', is_default: true }],
    tasks: [],
    polls: [],
    notes: [],
    _count: { members: 5, tasks: 0, notes: 0 },
    updated_at: isoMinutesAgo(60 * 6),
  },
];

/** Danh sách hội thoại của người đang đăng nhập (đã gắn tin cuối). */
export function listConversations(): Conversation[] {
  const myId = me().id;
  return conversations.filter((c) => c.members.some((m) => m.user_id === myId)).map((c) => ({ ...c, lastMessage: lastOf(c.id) }));
}

export function listWorkspaces(): WorkspaceDetail[] {
  const myId = me().id;
  // Giống GET /workspaces thật: chỉ có `_count`, không kèm mảng công việc / bình chọn.
  return workspaces
    .filter((w) => w.members.some((m) => m.user_id === myId))
    .map((w) => ({ ...w, tasks: [], polls: [], _count: { members: w.members.length, tasks: w.tasks.length, notes: w.notes.length } }));
}

export function findPoll(pollId: string): Poll | undefined {
  return workspaces.flatMap((w) => w.polls).find((p) => p.id === pollId);
}

export function vote(pollId: string, optionId: string): Poll {
  const ws = workspaces.find((w) => w.polls.some((p) => p.id === pollId));
  if (!ws) throw new Error('Không tìm thấy bình chọn.');
  ws.polls = ws.polls.map((p) => (p.id === pollId ? applyVote(p, optionId, me().id) : p));
  const updated = ws.polls.find((p) => p.id === pollId) as Poll;
  bus.emit('poll_results_updated', { poll: updated });
  return updated;
}

// ---------------- Transport giả lập ----------------

const bus = new Emitter();
const stateListeners = new Set<(state: ConnectionState) => void>();
let online = false;
const timers = new Set<ReturnType<typeof setTimeout>>();

function later(ms: number, run: () => void) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    if (online) run();
  }, ms);
  timers.add(timer);
}

const REPLIES = ['Ok bạn 👍', 'Để mình xem lại rồi báo nhé', 'Hay đó! Mình đồng ý', 'Mai họp nhóm chốt luôn nha', 'Cảm ơn bạn nhiều 🙏'];

function linkedTargets(data: { workspaceId?: string; channelId?: string; conversationId?: string }) {
  if (data.workspaceId) {
    const ws = workspaces.find((w) => w.id === data.workspaceId);
    const conv = conversations.find((c) => c.workspace_id === data.workspaceId);
    return { workspace_id: data.workspaceId, channel_id: data.channelId ?? ws?.channels[0]?.id ?? null, conversation_id: conv?.id ?? null };
  }
  const conv = conversations.find((c) => c.id === data.conversationId);
  const ws = conv?.workspace_id ? workspaces.find((w) => w.id === conv.workspace_id) : null;
  return { workspace_id: ws?.id ?? null, channel_id: ws?.channels[0]?.id ?? null, conversation_id: data.conversationId ?? null };
}

function deliver(message: ChatMessage) {
  messages.push(message);
  const conv = conversations.find((c) => c.id === message.conversation_id);
  if (conv) conv.lastActivityAt = message.sent_at;
  bus.emit('new_message', message);
}

/** Một bạn trong phòng "đang soạn tin" rồi trả lời — giúp thấy rõ realtime trên Expo Go. */
function simulateReply(targets: ReturnType<typeof linkedTargets>) {
  const conv = conversations.find((c) => c.id === targets.conversation_id);
  const myId = me().id;
  const candidates = (conv?.members ?? []).map((m) => m.user_id).filter((id) => id !== myId);
  const replierId = candidates[Math.floor(Math.random() * candidates.length)];
  if (!replierId) return;
  const replier = person(replierId);
  const typing = { userId: replier.id, userName: replier.full_name, workspaceId: targets.workspace_id, conversationId: targets.conversation_id };
  later(700, () => bus.emit('user_typing_status', { ...typing, isTyping: true }));
  later(2200, () => {
    bus.emit('user_typing_status', { ...typing, isTyping: false });
    deliver({ id: mockId('msg'), ...targets, user_id: replier.id, message: REPLIES[Math.floor(Math.random() * REPLIES.length)], type: 'TEXT', sent_at: new Date().toISOString(), user: replier, reactions: null });
  });
}

type Ack = ((response: unknown) => void) | undefined;
const ok = (ack: Ack, data?: unknown) => ack?.({ success: true, data });
const fail = (ack: Ack, error: string) => ack?.({ success: false, error });

function findTask(taskId: string) {
  for (const ws of workspaces) {
    const found = ws.tasks.find((t) => t.id === taskId);
    if (found) return { ws, task: found };
  }
  return null;
}

const handlers: Record<string, (data: any, ack: Ack) => void> = {
  send_message(data, ack) {
    if (!data.message && !data.fileUrl) return fail(ack, 'Message content or file required');
    const targets = linkedTargets(data);
    const author = me();
    const replyTo = data.replyToId ? messages.find((m) => m.id === data.replyToId) : null;
    const message: ChatMessage = {
      id: mockId('msg'),
      ...targets,
      user_id: author.id,
      message: data.message ?? '',
      type: data.type ?? (data.fileUrl ? (String(data.mimeType ?? '').startsWith('image/') ? 'IMAGE' : 'FILE') : 'TEXT'),
      file_url: data.fileUrl ?? null,
      file_name: data.fileName ?? null,
      file_size: data.fileSize ?? null,
      mime_type: data.mimeType ?? null,
      reply_to_id: data.replyToId ?? null,
      reply_to: replyTo ? { id: replyTo.id, message: replyTo.message, user: replyTo.user ? { id: replyTo.user.id, full_name: replyTo.user.full_name } : null } : null,
      sent_at: new Date().toISOString(),
      user: author,
      reactions: null,
    };
    later(250, () => {
      deliver(message);
      ok(ack, message);
      simulateReply(targets);
    });
  },
  react_message(data) {
    const target = messages.find((m) => m.id === data.messageId);
    if (!target) return;
    target.reactions = toggleReaction(target.reactions, data.emoji, me().id);
    later(120, () => bus.emit('message_reaction_updated', { messageId: target.id, reactions: target.reactions, conversationId: target.conversation_id, workspaceId: target.workspace_id }));
  },
  pin_message(data) {
    const target = messages.find((m) => m.id === data.messageId);
    if (!target) return;
    target.is_pinned = data.isPinned;
    later(120, () => bus.emit('message_pinned_banner', { ...target, conversationId: target.conversation_id, workspaceId: target.workspace_id }));
  },
  delete_message(data) {
    const target = messages.find((m) => m.id === data.messageId);
    if (!target) return;
    target.is_deleted = true;
    later(120, () => bus.emit('message_deleted', { messageId: target.id, conversationId: target.conversation_id, workspaceId: target.workspace_id }));
  },
  delete_message_for_me(data) {
    const index = messages.findIndex((m) => m.id === data.messageId);
    if (index >= 0) messages.splice(index, 1);
  },
  create_task(data, ack) {
    const ws = workspaces.find((w) => w.id === data.workspaceId);
    if (!ws) return fail(ack, 'Không tìm thấy nhóm.');
    const assignee = data.assigneeId ? person(data.assigneeId) : null;
    const created: WorkspaceTask = {
      id: mockId('task'),
      workspace_id: ws.id,
      title: data.title,
      description: data.description ?? null,
      status: data.status ?? 'TODO',
      priority: data.priority ?? 'MEDIUM',
      assignee_id: assignee?.id ?? null,
      assignee: assignee ? { id: assignee.id, full_name: assignee.full_name, avatar_url: null } : null,
      creator: { id: me().id, full_name: me().full_name },
      due_date: data.dueDate ?? null,
      order_index: ws.tasks.length,
    };
    ws.tasks.push(created);
    later(200, () => {
      bus.emit('task_created_sync', created);
      ok(ack, created);
    });
  },
  task_status_change(data, ack) {
    const found = findTask(data.taskId);
    if (!found) return fail(ack, 'Không tìm thấy công việc.');
    Object.assign(found.task, { status: data.newStatus, completed_at: data.newStatus === 'DONE' ? new Date().toISOString() : null });
    later(200, () => {
      bus.emit('task_moved_column', { ...found.task });
      ok(ack, { ...found.task });
    });
  },
  update_task(data, ack) {
    const found = findTask(data.taskId);
    if (!found) return fail(ack, 'Không tìm thấy công việc.');
    const { title, description, priority, assigneeId, dueDate } = data;
    if (title !== undefined) found.task.title = title;
    if (description !== undefined) found.task.description = description;
    if (priority !== undefined) found.task.priority = priority;
    if (assigneeId !== undefined) {
      const assignee = assigneeId ? person(assigneeId) : null;
      found.task.assignee_id = assignee?.id ?? null;
      found.task.assignee = assignee ? { id: assignee.id, full_name: assignee.full_name, avatar_url: null } : null;
    }
    if (dueDate !== undefined) found.task.due_date = dueDate;
    later(200, () => {
      bus.emit('task_updated', { ...found.task });
      ok(ack, { ...found.task });
    });
  },
  delete_task(data, ack) {
    const found = findTask(data.taskId);
    if (!found) return fail(ack, 'Không tìm thấy công việc.');
    found.ws.tasks = found.ws.tasks.filter((t) => t.id !== data.taskId);
    later(150, () => {
      bus.emit('task_deleted', { taskId: data.taskId, workspaceId: found.ws.id });
      ok(ack);
    });
  },
};

export const mockTransport: RealtimeTransport = {
  connect() {
    online = true;
    stateListeners.forEach((l) => l('connecting'));
    setTimeout(() => stateListeners.forEach((l) => l(online ? 'online' : 'offline')), 300);
  },
  disconnect() {
    online = false;
    timers.forEach(clearTimeout);
    timers.clear();
    stateListeners.forEach((l) => l('offline'));
  },
  emit(event, payload, ack) {
    if (!online) {
      ack?.({ success: false, error: 'Mất kết nối máy chủ trò chuyện. Đang thử kết nối lại…' });
      return;
    }
    handlers[event]?.(payload, ack);
  },
  subscribe: (event, handler) => bus.on(event, handler),
  onState(listener) {
    stateListeners.add(listener);
    listener(online ? 'online' : 'offline');
    return () => stateListeners.delete(listener);
  },
};

/** Giả lập một bạn trong nhóm bắt đầu cuộc họp (nút trong Component Gallery / màn nhóm). */
export function simulateIncomingMeeting(workspaceId = 'w-1') {
  const ws = workspaces.find((w) => w.id === workspaceId) ?? workspaces[0];
  const caller = person('u-sv-3');
  bus.emit('meeting_incoming_banner', { caller: { id: caller.id, full_name: caller.full_name, avatar_url: null }, roomCode: ws.jitsi_room_code ?? 'smartlms-demo', workspaceId: ws.id, startedAt: new Date().toISOString() });
}
