/**
 * Bong bóng nổi khi có tin nhắn mới / thông báo quan trọng (kiểu Messenger / Zalo).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HeadsUp } from '@/components/notify/HeadsUp';
import { messageHeadsUp, messagePreview, notificationHeadsUp, pushHeadsUp, HEADS_UP_MS } from '@/lib/heads-up';
import { qk } from '@/lib/query-keys';
import { realtime, setRealtimeTransport, type RealtimeTransport } from '@/lib/realtime';
import { conversationsService } from '@/services/collab';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';
import type { ChatMessage, Conversation } from '@/types/collab';
import type { AppNotification } from '@/types/domain';

const mockPush = jest.fn();
let mockPathname = '/';
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), usePathname: () => mockPathname }));

const msg = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  conversation_id: 'cv-1',
  user_id: 'u-2',
  message: 'Tối nay   họp nhóm nha',
  type: 'TEXT',
  sent_at: '2026-11-29T10:00:00Z',
  user: { id: 'u-2', full_name: 'Trần Vy' },
  ...over,
});
const group = { id: 'cv-g', type: 'GROUP', title: 'Nhóm đồ án', is_muted: false, avatar_url: null, workspace: null, otherUser: null } as unknown as Conversation;
const notification = (over: Partial<AppNotification> = {}): AppNotification => ({
  id: 'n1',
  title: 'Còn 12 giờ là hết hạn nộp bài tập',
  message: '"REST API" (Web) sắp hết hạn mà bạn chưa nộp bài.',
  type: 'ASSIGNMENT_DUE',
  link_url: '/courses/c1?tab=assignments&assignmentId=a1',
  is_read: false,
  created_at: '2026-11-29T00:00:00Z',
  ...over,
});
const ctx = { meId: 'u-1', pathname: '/', conversations: [group] };

describe('heads-up rules', () => {
  it('shows direct and group messages with a short preview', () => {
    expect(messageHeadsUp(msg(), ctx)).toMatchObject({ title: 'Trần Vy', body: 'Tối nay họp nhóm nha', href: '/chat/cv-1' });
    expect(messageHeadsUp(msg({ conversation_id: 'cv-g' }), ctx)).toMatchObject({ title: 'Nhóm đồ án', body: 'Trần Vy: Tối nay họp nhóm nha' });
    expect(messagePreview({ type: 'IMAGE', message: '', file_name: null })).toBe('Đã gửi một ảnh');
  });

  it('stays quiet for my own messages, the open chat, muted chats and system lines', () => {
    expect(messageHeadsUp(msg({ user_id: 'u-1' }), ctx)).toBeNull();
    expect(messageHeadsUp(msg(), { ...ctx, pathname: '/chat/cv-1' })).toBeNull();
    expect(messageHeadsUp(msg({ conversation_id: 'cv-g' }), { ...ctx, conversations: [{ ...group, is_muted: true }] })).toBeNull();
    expect(messageHeadsUp(msg({ type: 'SYSTEM' }), ctx)).toBeNull();
    expect(messageHeadsUp(msg({ conversation_id: null }), ctx)).toBeNull();
  });

  it('marks deadline reminders urgent and links them to the app screen', () => {
    expect(notificationHeadsUp(notification(), { pathname: '/' })).toMatchObject({ urgent: true, href: '/assignment/a1', notificationId: 'n1' });
    expect(notificationHeadsUp(notification({ type: 'ASSIGNMENT_GRADED' }), { pathname: '/' })?.urgent).toBe(false);
    expect(notificationHeadsUp(notification(), { pathname: '/notifications' })).toBeNull();
    expect(notificationHeadsUp(notification({ type: 'MEETING_STARTED' }), { pathname: '/' })).toBeNull();
  });

  it('keeps only the newest bubble per conversation and at most three', () => {
    const a = messageHeadsUp(msg(), ctx)!;
    const b = messageHeadsUp(msg({ message: 'Có ai không?' }), ctx)!;
    expect(pushHeadsUp([a], b)).toEqual([b]);
    const many = ['1', '2', '3', '4'].reduce((q, id) => pushHeadsUp(q, { ...a, key: id }), [] as ReturnType<typeof pushHeadsUp>);
    expect(many.map((i) => i.key)).toEqual(['2', '3', '4']);
  });
});

describe('<HeadsUp />', () => {
  const handlers = new Map<string, Set<(payload: any) => void>>();
  const fire = (event: string, payload: unknown) => act(async () => handlers.get(event)?.forEach((h) => h(payload)));
  const transport: RealtimeTransport = {
    connect: () => undefined,
    disconnect: () => undefined,
    emit: () => undefined,
    subscribe: (event, handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return () => handlers.get(event)!.delete(handler);
    },
    onState: () => () => undefined,
  };

  beforeEach(() => {
    jest.useFakeTimers();
    handlers.clear();
    mockPush.mockClear();
    mockPathname = '/';
    setRealtimeTransport(transport);
    usePrefs.setState({ pushEnabled: true });
    useAuth.setState({ status: 'signedIn', user: { id: 'u-1', full_name: 'Tôi', role: 'STUDENT' } as never, accessToken: 't', refreshToken: 'r' });
  });
  afterEach(() => {
    jest.useRealTimers();
    realtime.disconnect();
  });

  async function mount(cached = true) {
    const client = new QueryClient();
    if (cached) client.setQueryData(qk.conversations, [group]);
    await render(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 40, left: 0, right: 0, bottom: 0 } }}>
          <HeadsUp />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );
  }

  it('pops up for a new group message, opens the chat on tap', async () => {
    await mount();
    await fire('new_message', msg({ conversation_id: 'cv-g' }));
    expect(screen.getByText('Nhóm đồ án')).toBeTruthy();
    expect(screen.getByText('Trần Vy: Tối nay họp nhóm nha')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/Chạm để mở/));
    expect(mockPush).toHaveBeenCalledWith('/chat/cv-g');
  });

  it('loads the conversation list first so a group message shows the group name', async () => {
    const list = jest.spyOn(conversationsService, 'list').mockResolvedValue([group]);
    await mount(false);
    await fire('new_message', msg({ conversation_id: 'cv-g' }));
    expect(await screen.findByText('Nhóm đồ án')).toBeTruthy();
    expect(screen.getByText('Trần Vy: Tối nay họp nhóm nha')).toBeTruthy();
    list.mockRestore();
  });

  it('shows a deadline reminder and hides it after a while', async () => {
    await mount();
    await fire('notification:new', notification({ type: 'MESSAGE_MENTION', title: 'Bạn được nhắc tên', link_url: '/messages/cv-9' }));
    await fire('notification:new', notification());
    expect(screen.getByText('Bạn được nhắc tên')).toBeTruthy();
    expect(screen.getByText('+1')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(HEADS_UP_MS + 10));
    expect(screen.getByText('Còn 12 giờ là hết hạn nộp bài tập')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Ẩn thông báo'));
    expect(screen.queryByText('Còn 12 giờ là hết hạn nộp bài tập')).toBeNull();
  });

  it('respects the push notification switch', async () => {
    usePrefs.setState({ pushEnabled: false });
    await mount();
    await fire('new_message', msg());
    expect(screen.queryByText('Trần Vy')).toBeNull();
  });
});
