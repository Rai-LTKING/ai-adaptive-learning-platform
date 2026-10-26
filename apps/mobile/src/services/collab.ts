import { collabApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { ChatTarget } from '@/lib/chat';
import { config } from '@/lib/config';
import * as db from '@/mocks/collab';
import { mockId, mockMutation, mockQuery } from '@/mocks/runtime';
import type { ChatMessage, ChatUser, Conversation, Poll, Workspace, WorkspaceDetail } from '@/types/collab';

/** Hội thoại 1-1 / nhóm chat (`/api/conversations`). */
export const conversationsService = {
  list: async (): Promise<Conversation[]> => {
    if (config.useMock) return mockQuery(db.listConversations, () => []);
    return collabApi.get<Conversation[]>('/conversations');
  },

  searchUsers: async (q: string): Promise<ChatUser[]> => {
    if (config.useMock) {
      return mockQuery(() => {
        const needle = q.trim().toLowerCase();
        return db.people.filter((p) => p.id !== db.me().id && (!needle || [p.full_name, p.student_code, p.instructor_code, p.email].some((v) => v?.toLowerCase().includes(needle))));
      });
    }
    return collabApi.get<ChatUser[]>('/conversations/users/search', { query: { q } });
  },

  /** Lấy hoặc tạo hội thoại 1-1. */
  openDirect: async (targetUserId: string): Promise<{ id: string }> => {
    if (config.useMock) {
      return mockMutation(() => {
        const myId = db.me().id;
        const existing = db.conversations.find((c) => c.type === 'DIRECT' && c.members.some((m) => m.user_id === targetUserId) && c.members.some((m) => m.user_id === myId));
        if (existing) return { id: existing.id };
        const other = db.people.find((p) => p.id === targetUserId);
        if (!other) throw new ApiError('Không tìm thấy người dùng.', 404);
        const id = mockId('cv');
        db.conversations.push({
          id,
          type: 'DIRECT',
          workspace_id: null,
          workspace: null,
          title: null,
          avatar_url: null,
          otherUser: other,
          membersCount: 2,
          members: [db.me(), other].map((u) => ({ id: `cm-${id}-${u.id}`, user_id: u.id, role: 'MEMBER', status: 'ACTIVE', user: u })),
          is_pinned: false,
          is_muted: false,
          lastMessage: null,
          lastActivityAt: new Date().toISOString(),
        });
        return { id };
      });
    }
    const data = await collabApi.post<{ id?: string; conversation?: { id: string } }>('/conversations', { targetUserId });
    return { id: data.id ?? data.conversation?.id ?? '' };
  },

  createGroup: async (title: string, memberIds: string[]): Promise<{ id: string }> => {
    if (config.useMock) {
      return mockMutation(() => {
        const id = mockId('cv');
        const users = [db.me(), ...db.people.filter((p) => memberIds.includes(p.id))];
        db.conversations.push({
          id,
          type: 'GROUP',
          workspace_id: null,
          workspace: null,
          title: title.trim(),
          avatar_url: null,
          otherUser: null,
          membersCount: users.length,
          members: users.map((u, i) => ({ id: `cm-${id}-${u.id}`, user_id: u.id, role: i === 0 ? 'OWNER' : 'MEMBER', status: 'ACTIVE', user: u })),
          is_pinned: false,
          is_muted: false,
          lastMessage: null,
          lastActivityAt: new Date().toISOString(),
        });
        return { id };
      });
    }
    const data = await collabApi.post<{ id?: string; conversation?: { id: string } }>('/conversations/group', { title, memberIds });
    return { id: data.id ?? data.conversation?.id ?? '' };
  },

  togglePin: async (id: string) => {
    if (config.useMock) return mockMutation(() => db.conversations.filter((c) => c.id === id).forEach((c) => (c.is_pinned = !c.is_pinned)));
    return collabApi.post(`/conversations/${id}/pin`);
  },
  /** Bật/tắt thông báo (máy chủ tự đảo trạng thái). */
  toggleMute: async (id: string) => {
    if (config.useMock) return mockMutation(() => db.conversations.filter((c) => c.id === id).forEach((c) => (c.is_muted = !c.is_muted)));
    return collabApi.post(`/conversations/${id}/mute`, {});
  },
  hide: async (id: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const index = db.conversations.findIndex((c) => c.id === id);
        if (index >= 0) db.conversations.splice(index, 1);
      });
    }
    return collabApi.post(`/conversations/${id}/hide`);
  },
};

/** Tin nhắn của một phòng chat (hội thoại hoặc kênh workspace). */
export const messagesService = {
  list: async (target: ChatTarget): Promise<ChatMessage[]> => {
    if (config.useMock) {
      return mockQuery(
        () => db.messages.filter((m) => (target.kind === 'conversation' ? m.conversation_id === target.conversationId : m.channel_id === target.channelId)),
        () => [],
      );
    }
    return target.kind === 'conversation'
      ? collabApi.get<ChatMessage[]>(`/conversations/${target.conversationId}/messages`, { query: { limit: 60 } })
      : collabApi.get<ChatMessage[]>(`/workspaces/${target.workspaceId}/channels/${target.channelId}/messages`, { query: { limit: 60 } });
  },
};

export const workspacesService = {
  list: async (): Promise<WorkspaceDetail[]> => {
    if (config.useMock) return mockQuery(db.listWorkspaces, () => []);
    // Danh sách thật không kèm mảng tasks/polls (chỉ `_count`): chuẩn hóa để màn hình không đọc phải undefined.
    const list = await collabApi.get<Array<Partial<WorkspaceDetail> & Workspace>>('/workspaces');
    return list.map((w) => ({ ...w, members: w.members ?? [], tasks: w.tasks ?? [], polls: w.polls ?? [], notes: w.notes ?? [], channels: w.channels ?? [] }));
  },
  detail: async (id: string): Promise<WorkspaceDetail> => {
    if (config.useMock) {
      return mockQuery(() => {
        const found = db.workspaces.find((w) => w.id === id);
        if (!found) throw new ApiError('Không tìm thấy không gian làm việc này.', 404);
        return found;
      });
    }
    const data = await collabApi.get<WorkspaceDetail>(`/workspaces/${id}`);
    return { ...data, tasks: data.tasks ?? [], polls: data.polls ?? [], notes: data.notes ?? [], channels: data.channels ?? [] };
  },
  polls: async (id: string): Promise<Poll[]> => {
    if (config.useMock) return mockQuery(() => db.workspaces.find((w) => w.id === id)?.polls ?? [], () => []);
    return collabApi.get<Poll[]>(`/workspaces/${id}/polls`);
  },
  createPoll: async (id: string, input: { question: string; options: string[]; is_multiple_choice: boolean }): Promise<Poll> => {
    if (config.useMock) {
      return mockMutation(() => {
        const ws = db.workspaces.find((w) => w.id === id);
        if (!ws) throw new ApiError('Không tìm thấy nhóm.', 404);
        const poll: Poll = {
          id: mockId('poll'),
          workspace_id: id,
          question: input.question.trim(),
          is_multiple_choice: input.is_multiple_choice,
          created_at: new Date().toISOString(),
          creator: { id: db.me().id, full_name: db.me().full_name },
          options: input.options.map((text) => ({ id: mockId('po'), option_text: text.trim(), votes: [] })),
        };
        ws.polls.unshift(poll);
        return poll;
      });
    }
    return collabApi.post<Poll>(`/workspaces/${id}/polls`, input);
  },
  vote: async (pollId: string, optionId: string): Promise<Poll> => {
    if (config.useMock) return mockMutation(() => db.vote(pollId, optionId));
    return collabApi.post<Poll>(`/conversations/polls/${pollId}/vote`, { optionId });
  },
};
