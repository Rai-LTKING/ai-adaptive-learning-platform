import { fireEvent, render, screen } from '@testing-library/react-native';
import { PollCard } from '@/components/collab/PollCard';
import {
  applyTaskEvent,
  applyVote,
  chatRows,
  conversationSearch,
  groupTasks,
  isUnread,
  contributionShares,
  isMeetingEndUrl,
  jitsiUrl,
  mergeMessage,
  messageInTarget,
  messagePreview,
  pollStats,
  reactionSummary,
  sanitizeRoomCode,
  sortConversations,
  taskProgress,
  toggleReaction,
  typingLabel,
} from '@/lib/chat';
import { resolveDeepLink } from '@/lib/deep-link';
import { realtime } from '@/lib/realtime';
import * as db from '@/mocks/collab';
import { conversationsService, workspacesService } from '@/services/collab';
import { useAuth } from '@/stores/auth';
import { mockStudent } from '@/mocks/users';
import type { ChatMessage, Poll, WorkspaceTask } from '@/types/collab';

jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));

const at = (h: number, m = 0, day = 26) => new Date(2026, 9, day, h, m).toISOString();
const message = (id: string, user: string, sent: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({ id, user_id: user, message: id, type: 'TEXT', sent_at: sent, conversation_id: 'c1', ...extra });

describe('chat rows', () => {
  it('adds day separators and groups consecutive bubbles of the same sender', () => {
    const now = new Date(2026, 9, 26, 12);
    const rows = chatRows([message('a', 'u2', at(9, 0, 25)), message('b', 'u2', at(9, 0)), message('c', 'u2', at(9, 2)), message('d', 'me', at(9, 3)), message('e', 'u2', at(9, 30))], 'me', now);
    expect(rows.filter((r) => r.kind === 'day').map((r) => (r.kind === 'day' ? r.label : ''))).toEqual(['Hôm qua', 'Hôm nay']);
    const msgs = rows.filter((r): r is Extract<typeof r, { kind: 'message' }> => r.kind === 'message');
    expect(msgs.map((r) => [r.message.id, r.showAuthor, r.showAvatar, r.mine])).toEqual([
      ['a', true, true, false],
      ['b', true, false, false],
      ['c', false, true, false],
      ['d', false, false, true],
      ['e', true, true, false],
    ]);
  });

  it('replaces the optimistic copy when the server echoes the message', () => {
    const temp = message('temp-1', 'me', at(10), { message: 'Xin chào', local_status: 'sending' });
    const saved = message('m-9', 'me', at(10, 0), { message: 'Xin chào' });
    expect(mergeMessage([temp], saved).map((m) => m.id)).toEqual(['m-9']);
    expect(mergeMessage([temp], saved, 'temp-1')).toHaveLength(1);
    // Ack và socket cùng tới: không nhân đôi.
    expect(mergeMessage(mergeMessage([temp], saved, 'temp-1'), saved)).toHaveLength(1);
  });

  it('routes messages to the right room', () => {
    expect(messageInTarget({ conversation_id: 'c1', channel_id: null }, { kind: 'conversation', conversationId: 'c1' })).toBe(true);
    expect(messageInTarget({ conversation_id: 'c1', channel_id: 'ch' }, { kind: 'channel', workspaceId: 'w', channelId: 'ch' })).toBe(true);
    expect(messageInTarget({ conversation_id: 'c2', channel_id: null }, { kind: 'conversation', conversationId: 'c1' })).toBe(false);
  });

  it('toggles reactions like collab-service and summarises them', () => {
    const once = toggleReaction({ '👍': ['u2'] }, '👍', 'me');
    expect(once).toEqual({ '👍': ['u2', 'me'] });
    expect(toggleReaction({ '👍': ['me'] }, '👍', 'me')).toEqual({});
    expect(reactionSummary({ '❤️': ['u2'], '👍': ['u2', 'me'] }, 'me')).toEqual([
      { emoji: '👍', count: 2, mine: true },
      { emoji: '❤️', count: 1, mine: false },
    ]);
  });

  it('previews the last message per type', () => {
    expect(messagePreview(null, 'me', false)).toBe('Chưa có tin nhắn');
    expect(messagePreview({ type: 'TEXT', message: 'Hi', user_id: 'me' }, 'me', false)).toBe('Bạn: Hi');
    expect(messagePreview({ type: 'FILE', message: '', file_name: 'a.pdf', user_id: 'u2', user: { id: 'u2', full_name: 'Nguyễn Thảo Vy' } }, 'me', true)).toBe('Vy: 📎 a.pdf');
    expect(messagePreview({ type: 'TEXT', message: 'x', is_deleted: true, user_id: 'u2' }, 'me', false)).toBe('Tin nhắn đã bị thu hồi');
  });

  it('sorts pinned first, tracks unread locally and searches by code', () => {
    const list = [
      { id: 'a', is_pinned: false, lastActivityAt: at(11), title: 'A', otherUser: null },
      { id: 'b', is_pinned: true, lastActivityAt: at(8), title: 'B', otherUser: null },
      { id: 'c', is_pinned: false, lastActivityAt: at(12), title: null, otherUser: { id: 'u', full_name: 'Vy', student_code: '22690456' } },
    ];
    expect(sortConversations(list).map((c) => c.id)).toEqual(['b', 'c', 'a']);
    expect(conversationSearch(list, '2269').map((c) => c.id)).toEqual(['c']);
    const conv = { id: 'a', lastMessage: message('m', 'u2', at(11)) };
    expect(isUnread(conv, {}, 'me')).toBe(true);
    expect(isUnread(conv, { a: at(11, 5) }, 'me')).toBe(false);
    expect(isUnread({ id: 'a', lastMessage: message('m', 'me', at(11)) }, {}, 'me')).toBe(false);
  });

  it('describes who is typing', () => {
    expect(typingLabel([])).toBeNull();
    expect(typingLabel(['Vy'])).toBe('Vy đang soạn tin…');
    expect(typingLabel(['Vy', 'Phúc', 'Huy'])).toBe('3 người đang soạn tin…');
  });
});

describe('kanban & polls', () => {
  const task = (id: string, status: WorkspaceTask['status'], priority: WorkspaceTask['priority'], order = 0): WorkspaceTask => ({ id, workspace_id: 'w', title: id, status, priority, order_index: order });

  it('groups tasks into columns ordered by position then priority', () => {
    const groups = groupTasks([task('a', 'TODO', 'LOW'), task('b', 'TODO', 'URGENT'), task('c', 'DONE', 'LOW'), task('d', 'TODO', 'HIGH', 1)]);
    expect(groups.TODO.map((t) => t.id)).toEqual(['b', 'a', 'd']);
    expect(groups.DONE).toHaveLength(1);
    expect(taskProgress([task('a', 'DONE', 'LOW'), task('b', 'TODO', 'LOW')])).toBe(50);
  });

  it('applies realtime task events', () => {
    const list = [task('a', 'TODO', 'LOW')];
    expect(applyTaskEvent(list, { type: 'upsert', task: { ...list[0], status: 'DONE' } })[0].status).toBe('DONE');
    expect(applyTaskEvent(list, { type: 'upsert', task: task('b', 'TODO', 'LOW') })).toHaveLength(2);
    expect(applyTaskEvent(list, { type: 'delete', taskId: 'a' })).toEqual([]);
  });

  const poll: Poll = { id: 'p', question: 'Q', is_multiple_choice: false, created_at: at(9), options: [
    { id: 'o1', option_text: 'Một', votes: [{ user_id: 'u2' }, { user_id: 'u3' }] },
    { id: 'o2', option_text: 'Hai', votes: [{ user_id: 'me' }] },
  ] };

  it('computes poll percentages over distinct voters', () => {
    const stats = pollStats(poll, 'me');
    expect(stats.voters).toBe(3);
    expect(stats.options.map((o) => [o.percent, o.mine])).toEqual([[67, false], [33, true]]);
  });

  it('switches a single-choice vote and toggles multiple-choice votes', () => {
    const switched = applyVote(poll, 'o1', 'me');
    expect(pollStats(switched, 'me').options.map((o) => o.mine)).toEqual([true, false]);
    const multi = applyVote({ ...poll, is_multiple_choice: true }, 'o1', 'me');
    expect(pollStats(multi, 'me').options.map((o) => o.mine)).toEqual([true, true]);
    expect(pollStats(applyVote(poll, 'o2', 'me'), 'me').votedByMe).toBe(false);
  });

  it('votes from the poll card', async () => {
    const onVote = jest.fn();
    await render(<PollCard poll={poll} myId="me" onVote={onVote} />);
    expect(screen.getByText(/3 người đã bình chọn/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: /Một, 2 phiếu, 67%/ }));
    expect(onVote).toHaveBeenCalledWith('o1');
  });
});

describe('meetings', () => {
  it('builds an in-app Jitsi link without the app prompt', () => {
    expect(sanitizeRoomCode('smart lms/room?x')).toBe('smartlmsroomx');
    const url = jitsiUrl('smartlms-web', 'Trần Minh Khoa');
    expect(url.startsWith('https://meet.jit.si/smartlms-web?lang=vi#')).toBe(true);
    expect(url).toContain('config.disableDeepLinking=true');
    expect(url).toContain('config.prejoinConfig.enabled=false');
    expect(url).toContain(`config.defaultLanguage=${encodeURIComponent('"vi"')}`);
    expect(url).toContain(`userInfo.displayName=${encodeURIComponent('"Trần Minh Khoa"')}`);
  });

  it('treats Jitsi hang-up pages as leaving the meeting, but not the room itself', () => {
    expect(isMeetingEndUrl('https://meet.jit.si/static/close3.html')).toBe(true);
    expect(isMeetingEndUrl('https://jitsi.org/jitsi-meet/')).toBe(true);
    expect(isMeetingEndUrl('https://meet.jit.si/')).toBe(true);
    expect(isMeetingEndUrl(jitsiUrl('LMS-428f11-9054', 'GV'))).toBe(false);
    expect(isMeetingEndUrl('https://github.com/login')).toBe(false);
    expect(isMeetingEndUrl('not a url')).toBe(false);
  });

  it('opens meeting links from notifications inside the app', () => {
    expect(resolveDeepLink('https://meet.jit.si/smartlms-web-react')).toEqual({ kind: 'route', href: '/meeting/smartlms-web-react' });
    expect(resolveDeepLink('/workspaces/w-1')).toEqual({ kind: 'route', href: '/workspace/w-1' });
    // collab-service gửi link nhắc tên dạng /messages?conversation=<id>
    expect(resolveDeepLink('/messages?conversation=cv-1')).toEqual({ kind: 'route', href: '/chat/cv-1' });
    expect(resolveDeepLink('/messages')).toEqual({ kind: 'route', href: '/inbox' });
  });
});

describe('mock collab server', () => {
  beforeAll(() => {
    useAuth.setState({ status: 'signedIn', user: mockStudent, accessToken: 't', refreshToken: 'r' });
    jest.useFakeTimers();
    realtime.connect('t');
  });
  afterAll(() => {
    realtime.disconnect();
    jest.useRealTimers();
  });

  it('acks a sent message, broadcasts it and simulates a reply with typing', async () => {
    const seen: string[] = [];
    const typing: boolean[] = [];
    const offs = [realtime.on('new_message', (m: ChatMessage) => m.conversation_id === 'cv-vy' && seen.push(m.message)), realtime.on('user_typing_status', (p: { isTyping: boolean }) => typing.push(p.isTyping))];
    const sent = realtime.request<ChatMessage>('send_message', { conversationId: 'cv-vy', message: 'Tối nay review nhé' });
    jest.advanceTimersByTime(300);
    await expect(sent).resolves.toMatchObject({ conversation_id: 'cv-vy', user_id: mockStudent.id, type: 'TEXT' });
    jest.advanceTimersByTime(2500);
    expect(seen[0]).toBe('Tối nay review nhé');
    expect(seen).toHaveLength(2);
    expect(typing).toEqual([true, false]);
    offs.forEach((off) => off());
  });

  it('mirrors workspace channel messages into the linked group chat', async () => {
    const sent = realtime.request<ChatMessage>('send_message', { workspaceId: 'w-1', channelId: 'ch-w1-general', message: 'Chào nhóm' });
    jest.advanceTimersByTime(300);
    await expect(sent).resolves.toMatchObject({ workspace_id: 'w-1', channel_id: 'ch-w1-general', conversation_id: 'cv-w1' });
  });

  it('moves a kanban task and rejects unknown ones', async () => {
    const moved = realtime.request<WorkspaceTask>('task_status_change', { workspaceId: 'w-1', taskId: 't-3', newStatus: 'DONE' });
    jest.advanceTimersByTime(250);
    await expect(moved).resolves.toMatchObject({ id: 't-3', status: 'DONE' });
    await expect(realtime.request('task_status_change', { workspaceId: 'w-1', taskId: 'nope', newStatus: 'DONE' })).rejects.toThrow('Không tìm thấy công việc.');
  });

  it('opens direct chats once and creates groups', async () => {
    const first = conversationsService.openDirect('u-sv-5');
    jest.advanceTimersByTime(400);
    const { id } = await first;
    const again = conversationsService.openDirect('u-sv-5');
    jest.advanceTimersByTime(400);
    expect((await again).id).toBe(id);
    const group = conversationsService.createGroup('Ôn thi', ['u-sv-2', 'u-sv-3']);
    jest.advanceTimersByTime(400);
    const groupId = (await group).id;
    expect(db.conversations.find((c) => c.id === groupId)).toMatchObject({ type: 'GROUP', title: 'Ôn thi', membersCount: 3 });
  });

  it('records poll votes and lists only my workspaces', async () => {
    const voted = workspacesService.vote('p-1', 'po-2');
    jest.advanceTimersByTime(400);
    const poll = await voted;
    expect(pollStats(poll, mockStudent.id).options.find((o) => o.id === 'po-2')?.mine).toBe(true);
    const list = workspacesService.list();
    jest.advanceTimersByTime(500);
    expect((await list).map((w) => w.id)).toEqual(['w-1', 'w-2']);
  });
});

describe('contribution shares', () => {
  it('derives percentages from points (the server leaves contribution_percentage at 0)', () => {
    const shares = contributionShares([
      { id: 'a', role: 'MEMBER' as const, contribution_points: 2, contribution_percentage: 0 },
      { id: 'b', role: 'OWNER' as const, contribution_points: 1, contribution_percentage: 0 },
      { id: 'c', role: 'MEMBER' as const, contribution_points: 7, contribution_percentage: 0 },
    ]);
    expect(shares.map((m) => [m.id, m.points, m.percent])).toEqual([
      ['b', 1, 10],
      ['c', 7, 70],
      ['a', 2, 20],
    ]);
    expect(contributionShares([{ role: 'MEMBER' as const }])[0].percent).toBe(0);
  });
});
