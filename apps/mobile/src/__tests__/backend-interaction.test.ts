/**
 * Tương tác mobile ↔ backend (P1): phòng realtime đếm tham chiếu + vào lại khi nối lại + hàng đợi,
 * xoay vòng refresh token, AI Tutor làm mới token rồi gửi lại, phân loại lỗi, và các mapper theo shape thật.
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

describe('auth errors and messages', () => {
  const { classifyAuthFailure, payloadMessage, ACCOUNT_DISABLED_MESSAGE } = require('@/lib/api/errors') as typeof import('@/lib/api/errors');

  it('treats a deleted or disabled account as its own failure, not as an expired token', () => {
    expect(classifyAuthFailure(401, { message: ACCOUNT_DISABLED_MESSAGE })).toBe('DISABLED');
    expect(classifyAuthFailure(401, { code: 'SESSION_REVOKED', message: 'Phiên đăng nhập đã hết hiệu lực.' })).toBe('EXPIRED');
    expect(classifyAuthFailure(401, { message: 'Không có token xác thực. Vui lòng đăng nhập.' })).toBe('EXPIRED');
  });

  it('reads messages from Node envelopes and FastAPI validation errors', () => {
    expect(payloadMessage({ success: false, message: 'Tiêu đề khóa học tối thiểu 3 ký tự' })).toBe('Tiêu đề khóa học tối thiểu 3 ký tự');
    expect(payloadMessage({ detail: 'Not found' })).toBe('Not found');
    expect(payloadMessage({ detail: [{ loc: ['body', 'count'], msg: 'Input should be less than or equal to 10' }] })).toBe('Dữ liệu không hợp lệ (count): Input should be less than or equal to 10');
    expect(payloadMessage(null)).toBeNull();
  });
});

describe('token refresh', () => {
  afterEach(() => {
    jest.resetModules();
  });

  it('stores the rotated refresh token and updates the biometric copy', async () => {
    const updateBiometricRefreshToken = jest.fn(async () => undefined);
    let client!: typeof import('@/lib/api/client');
    let auth!: typeof import('@/stores/auth');
    jest.isolateModules(() => {
      jest.doMock('@/lib/config', () => ({ config: { apiUrl: 'http://x/api', analyticsUrl: 'http://a', aiUrl: 'http://ai', collabUrl: 'http://c', useMock: false }, collabApiUrl: 'http://c/api' }));
      jest.doMock('@/lib/biometric', () => ({ updateBiometricRefreshToken }));
      auth = require('@/stores/auth');
      client = require('@/lib/api/client');
    });
    await auth.useAuth.getState().signIn({ user: { id: 'u1', full_name: 'A', role: 'STUDENT' } as never, accessToken: 'a1', refreshToken: 'r1' });
    const fetchMock = jest.fn(async () => ({ ok: true, json: async () => ({ success: true, data: { accessToken: 'a2', refreshToken: 'r2' } }) }));
    (globalThis as unknown as { fetch: unknown }).fetch = fetchMock;
    await expect(client.refreshAccessToken()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('http://x/api/auth/refresh', expect.objectContaining({ body: JSON.stringify({ refreshToken: 'r1' }) }));
    expect(auth.useAuth.getState()).toMatchObject({ accessToken: 'a2', refreshToken: 'r2' });
    expect(updateBiometricRefreshToken).toHaveBeenCalledWith('r2');
  });

  it('keeps profile fields when /auth/me returns a partial user for the same account', async () => {
    const { useAuth } = require('@/stores/auth') as typeof import('@/stores/auth');
    await useAuth.getState().signIn({ user: { id: 'u1', full_name: 'A', role: 'STUDENT', phone: '0900' } as never, accessToken: 'a', refreshToken: 'r' });
    useAuth.getState().setUser({ id: 'u1', full_name: 'A B', role: 'STUDENT' } as never);
    expect(useAuth.getState().user).toMatchObject({ full_name: 'A B', phone: '0900' });
    useAuth.getState().setUser({ id: 'u2', full_name: 'C', role: 'ADMIN' } as never);
    expect(useAuth.getState().user).toEqual({ id: 'u2', full_name: 'C', role: 'ADMIN' });
  });
});

describe('AI Tutor stream', () => {
  afterEach(() => {
    jest.resetModules();
  });

  function streamBody(text: string) {
    const bytes = new TextEncoder().encode(text);
    let done = false;
    return { getReader: () => ({ read: async () => (done ? { done: true, value: undefined } : ((done = true), { done: false, value: bytes })) }) };
  }

  it('refreshes an expired token and resends the question once instead of signing out', async () => {
    const responses = [
      { ok: false, status: 403, body: null, json: async () => ({ success: false, message: 'Token không hợp lệ hoặc đã hết hạn.' }) },
      { ok: true, status: 200, body: streamBody('event: token\ndata: {"text":"Xin chào"}\n\n'), json: async () => ({}) },
    ];
    const expoFetch = jest.fn(async () => responses.shift());
    const refreshAccessToken = jest.fn(async () => true);
    const endSessionFor = jest.fn(async () => undefined);
    let ai!: typeof import('@/services/ai');
    jest.isolateModules(() => {
      jest.doMock('expo/fetch', () => ({ fetch: expoFetch }));
      jest.doMock('@/lib/config', () => ({ config: { useMock: false, aiUrl: 'http://ai/api/ai' } }));
      jest.doMock('@/lib/api/client', () => ({ aiApi: {}, refreshAccessToken, endSessionFor }));
      ai = require('@/services/ai');
    });
    const events: unknown[] = [];
    await ai.tutorService.stream('cv1', { question: 'Hỏi' }, (e) => events.push(e));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(expoFetch).toHaveBeenCalledTimes(2);
    expect(endSessionFor).not.toHaveBeenCalled();
    expect(events).toContainEqual(expect.objectContaining({ event: 'token' }));
  });

  it('ends the session as locked when the account is locked mid-conversation', async () => {
    const expoFetch = jest.fn(async () => ({ ok: false, status: 403, body: null, json: async () => ({ success: false, code: 'ACCOUNT_LOCKED', message: 'Tài khoản bị khóa' }) }));
    const endSessionFor = jest.fn(async () => undefined);
    let ai!: typeof import('@/services/ai');
    jest.isolateModules(() => {
      jest.doMock('expo/fetch', () => ({ fetch: expoFetch }));
      jest.doMock('@/lib/config', () => ({ config: { useMock: false, aiUrl: 'http://ai/api/ai' } }));
      jest.doMock('@/lib/api/client', () => ({ aiApi: {}, refreshAccessToken: jest.fn(), endSessionFor }));
      ai = require('@/services/ai');
    });
    await expect(ai.tutorService.stream('cv1', { question: 'Hỏi' }, () => undefined)).rejects.toMatchObject({ status: 403 });
    expect(endSessionFor).toHaveBeenCalledWith('LOCKED', expect.objectContaining({ code: 'ACCOUNT_LOCKED' }));
  });
});

describe('mappers for real backend shapes', () => {
  it('splits calendar meeting links from classroom locations and rebuilds the course', () => {
    const { mapCalendarEvent } = require('@/services/engagement') as typeof import('@/services/engagement');
    const base = { id: 'e1', course_id: 'c1', title: 'Buổi 3', event_type: 'CLASS_SESSION' as const, start_time: '2026-10-28T01:00:00Z', end_time: '2026-10-28T03:00:00Z' };
    const inClass = mapCalendarEvent({ ...base, course_title: 'Cơ sở dữ liệu', meeting_url: 'Phòng A1.203' });
    expect(inClass).toMatchObject({ meeting_url: null, location_or_url: 'Phòng A1.203', course: { id: 'c1', title: 'Cơ sở dữ liệu' } });
    const online = mapCalendarEvent({ ...base, course_title: null, meeting_url: 'https://meet.jit.si/lms-c1' });
    expect(online).toMatchObject({ meeting_url: 'https://meet.jit.si/lms-c1', location_or_url: null });
    expect(online.course).toBeUndefined();
    expect('course_title' in inClass).toBe(false);
  });

  it('flattens lesson topic join rows', () => {
    const { mapLesson } = require('@/services/lessons') as typeof import('@/services/lessons');
    const lesson = mapLesson({ id: 'l1', title: 'B1', topics: [{ topic_id: 't1', topic: { id: 't1', name: 'SQL JOIN' } }, { id: 't2', name: 'Index' }, { topic_id: 'x', topic: null }] } as never);
    expect(lesson.topics).toEqual([{ id: 't1', name: 'SQL JOIN' }, { id: 't2', name: 'Index' }]);
  });

  it('fills the fields missing from admin create replies', () => {
    const { normalizeAdminUser } = require('@/services/admin') as typeof import('@/services/admin');
    const user = normalizeAdminUser({ id: 'u9', full_name: 'Sinh viên mới', role: 'STUDENT', student_code: '26000001' });
    expect(user).toMatchObject({ student_code: '26000001', is_locked: false, lock_reason: null, last_login_at: null, _count: { enrollments: 0, instructed_courses: 0 } });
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
