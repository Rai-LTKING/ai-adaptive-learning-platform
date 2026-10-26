/**
 * Tương tác mobile ↔ backend (P1): phòng realtime đếm tham chiếu + vào lại khi nối lại + hàng đợi,
 * và quy tắc gửi learning:ping.
 */
import type { ConnectionState, RealtimeTransport } from '@/lib/realtime';

function fakeTransport() {
  const sent: Array<[string, unknown]> = [];
  const stateListeners = new Set<(s: ConnectionState) => void>();
  const transport: RealtimeTransport & { go: (s: ConnectionState) => void; sent: typeof sent; tokens: string[] } = {
    sent,
    tokens: [],
    connect: (token) => transport.tokens.push(`connect:${token}`),
    disconnect: () => undefined,
    setToken: (token) => transport.tokens.push(`set:${token}`),
    emit: (event, payload, ack) => {
      sent.push([event, payload]);
      ack?.({ success: true, data: null });
    },
    subscribe: () => () => undefined,
    onState: (listener) => {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    go: (s) => stateListeners.forEach((l) => l(s)),
  };
  return transport;
}

function loadRealtime() {
  let mod!: typeof import('@/lib/realtime');
  jest.isolateModules(() => {
    mod = require('@/lib/realtime');
  });
  const transport = fakeTransport();
  mod.setRealtimeTransport(transport);
  return { realtime: mod.realtime, transport, isAuthConnectError: mod.isAuthConnectError };
}

describe('realtime rooms and queue', () => {
  it('ref-counts rooms: a second screen on the same workspace keeps the room joined', () => {
    const { realtime, transport } = loadRealtime();
    realtime.connect('tok');
    transport.go('online');
    const leaveChat = realtime.join('workspace', 'w1');
    const leaveKanban = realtime.join('workspace', 'w1');
    expect(transport.sent).toEqual([['join_workspace', { workspaceId: 'w1' }]]);
    leaveChat();
    leaveChat(); // gọi hai lần không trừ hai lần
    expect(transport.sent.filter(([e]) => e === 'leave_workspace')).toHaveLength(0);
    leaveKanban();
    expect(transport.sent.at(-1)).toEqual(['leave_workspace', { workspaceId: 'w1' }]);
    expect(realtime.debug().rooms).toEqual([]);
  });

  it('re-joins every open room after a reconnect and joins rooms opened while offline', () => {
    const { realtime, transport } = loadRealtime();
    realtime.connect('tok');
    realtime.join('conversation', 'c1'); // chưa online: chưa gửi
    expect(transport.sent).toEqual([]);
    transport.go('online');
    realtime.join('workspace', 'w2');
    transport.go('offline');
    transport.go('connecting');
    transport.go('online');
    const joins = transport.sent.filter(([e]) => e.startsWith('join_'));
    expect(joins).toEqual([
      ['join_conversation', { conversationId: 'c1' }],
      ['join_workspace', { workspaceId: 'w2' }],
      ['join_conversation', { conversationId: 'c1' }],
      ['join_workspace', { workspaceId: 'w2' }],
    ]);
  });

  it('queues fire-and-forget events while offline, drops volatile ones, and caps the queue', () => {
    const { realtime, transport } = loadRealtime();
    realtime.connect('tok');
    realtime.emit('react_message', { messageId: 'm1', emoji: '👍' });
    realtime.emit('typing_start', { conversationId: 'c1' });
    realtime.emit('learning:ping', { courseId: 'k' });
    expect(realtime.debug().queued).toBe(1);
    transport.go('online');
    expect(transport.sent).toEqual([['react_message', { messageId: 'm1', emoji: '👍' }]]);
    transport.go('offline');
    for (let i = 0; i < 60; i += 1) realtime.emit('pin_message', { messageId: `m${i}` });
    expect(realtime.debug().queued).toBe(50);
  });

  it('updates the token in place and recognises handshake auth errors', () => {
    const { realtime, transport, isAuthConnectError } = loadRealtime();
    realtime.connect('old');
    realtime.setToken('new');
    expect(transport.tokens).toEqual(['connect:old', 'set:new']);
    expect(isAuthConnectError('Invalid or expired token')).toBe(true);
    expect(isAuthConnectError('xhr poll error')).toBe(false);
  });
});

describe('learning presence', () => {
  it('pings only in the foreground with activity in the last two minutes', () => {
    const { isActivelyLearning, PRESENCE_IDLE_AFTER_MS } = require('@/lib/learning-presence') as typeof import('@/lib/learning-presence');
    expect(isActivelyLearning({ foreground: true, lastActivityAt: 0 }, PRESENCE_IDLE_AFTER_MS)).toBe(true);
    expect(isActivelyLearning({ foreground: true, lastActivityAt: 0 }, PRESENCE_IDLE_AFTER_MS + 1)).toBe(false);
    expect(isActivelyLearning({ foreground: false, lastActivityAt: 0 }, 1)).toBe(false);
  });
});
