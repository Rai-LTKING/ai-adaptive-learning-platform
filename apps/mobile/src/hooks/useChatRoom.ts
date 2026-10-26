import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mergeMessage, messageInTarget, toggleReaction, type ChatTarget } from '@/lib/chat';
import { qk } from '@/lib/query-keys';
import { realtime } from '@/lib/realtime';
import { messagesService } from '@/services/collab';
import type { UploadedFile } from '@/services/uploads';
import { useAuth } from '@/stores/auth';
import { useChatRead } from '@/stores/chat-read';
import type { ChatMessage } from '@/types/collab';

export function targetKey(target: ChatTarget): string {
  return target.kind === 'conversation' ? `conv:${target.conversationId}` : `channel:${target.channelId}`;
}

function roomPayload(target: ChatTarget) {
  return target.kind === 'conversation' ? { conversationId: target.conversationId } : { workspaceId: target.workspaceId, channelId: target.channelId };
}

/**
 * Dữ liệu + realtime của một phòng chat: tải lịch sử, gửi tin lạc quan (bản tạm → ack),
 * nhận tin/cảm xúc/ghim/thu hồi qua socket, "đang soạn tin" và đánh dấu đã đọc.
 */
export function useChatRoom(target: ChatTarget) {
  const queryClient = useQueryClient();
  const me = useAuth((s) => s.user);
  const markRead = useChatRead((s) => s.markRead);
  const key = useMemo(() => qk.messages(targetKey(target)), [target]);
  const query = useQuery({ queryKey: key, queryFn: () => messagesService.list(target) });
  const [typing, setTyping] = useState<Record<string, string>>({});
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const update = useCallback((fn: (list: ChatMessage[]) => ChatMessage[]) => queryClient.setQueryData<ChatMessage[]>(key, (old) => fn(old ?? [])), [queryClient, key]);

  useEffect(() => {
    const room = roomPayload(target);
    if (target.kind === 'conversation') realtime.emit('join_conversation', room);
    else realtime.emit('join_workspace', { workspaceId: target.workspaceId });

    const sameRoom = (p: { conversationId?: string | null; workspaceId?: string | null }) => (target.kind === 'conversation' ? p.conversationId === target.conversationId : p.workspaceId === target.workspaceId);
    const offs = [
      realtime.on('new_message', (message: ChatMessage) => {
        if (!messageInTarget(message, target)) return;
        update((list) => mergeMessage(list, message));
        setTyping((t) => {
          if (!t[message.user_id]) return t;
          const next = { ...t };
          delete next[message.user_id];
          return next;
        });
      }),
      realtime.on('message_reaction_updated', (p: { messageId: string; reactions: Record<string, string[]> | null }) => update((list) => list.map((m) => (m.id === p.messageId ? { ...m, reactions: p.reactions } : m)))),
      realtime.on('message_deleted', (p: { messageId: string }) => update((list) => list.map((m) => (m.id === p.messageId ? { ...m, is_deleted: true } : m)))),
      realtime.on('message_pinned_banner', (p: ChatMessage) => update((list) => list.map((m) => (m.id === p.id ? { ...m, is_pinned: p.is_pinned } : m)))),
      realtime.on('user_typing_status', (p: { userId: string; userName: string; isTyping: boolean; conversationId?: string | null; workspaceId?: string | null }) => {
        if (!sameRoom(p) || p.userId === me?.id) return;
        const timers = typingTimers.current;
        clearTimeout(timers.get(p.userId));
        setTyping((t) => {
          const next = { ...t };
          if (p.isTyping) next[p.userId] = p.userName;
          else delete next[p.userId];
          return next;
        });
        // Tự tắt sau 6s phòng khi mất sự kiện typing_stop.
        if (p.isTyping) timers.set(p.userId, setTimeout(() => setTyping((t) => { const next = { ...t }; delete next[p.userId]; return next; }), 6000));
      }),
    ];
    const timers = typingTimers.current;
    return () => {
      offs.forEach((off) => off());
      timers.forEach(clearTimeout);
      if (target.kind === 'conversation') realtime.emit('leave_conversation', room);
      else realtime.emit('leave_workspace', { workspaceId: target.workspaceId });
    };
  }, [target, update, me?.id]);

  // Đánh dấu đã đọc khi mở phòng và khi có tin mới.
  const last = query.data?.[query.data.length - 1];
  useEffect(() => {
    if (target.kind === 'conversation' && last) markRead(target.conversationId, last.sent_at);
  }, [target, last, markRead]);

  const send = useCallback(
    async (input: { text: string; replyTo?: ChatMessage | null; file?: UploadedFile | null; retryOf?: ChatMessage }) => {
      if (!me) return;
      const tempId = input.retryOf?.id ?? `temp-${Date.now()}`;
      const isImage = input.file?.mimeType.startsWith('image/');
      const temp: ChatMessage = {
        id: tempId,
        conversation_id: target.kind === 'conversation' ? target.conversationId : null,
        channel_id: target.kind === 'channel' ? target.channelId : null,
        workspace_id: target.kind === 'channel' ? target.workspaceId : null,
        user_id: me.id,
        message: input.text,
        type: input.file ? (isImage ? 'IMAGE' : 'FILE') : 'TEXT',
        file_url: input.file?.url ?? null,
        file_name: input.file?.name ?? null,
        file_size: input.file?.size ?? null,
        mime_type: input.file?.mimeType ?? null,
        reply_to_id: input.replyTo?.id ?? null,
        reply_to: input.replyTo ? { id: input.replyTo.id, message: input.replyTo.message, user: input.replyTo.user ? { id: input.replyTo.user.id, full_name: input.replyTo.user.full_name } : null } : null,
        sent_at: new Date().toISOString(),
        user: { id: me.id, full_name: me.full_name, avatar_url: me.avatar_url },
        local_status: 'sending',
      };
      update((list) => [...list.filter((m) => m.id !== tempId), temp]);
      try {
        const saved = await realtime.request<ChatMessage>('send_message', {
          ...roomPayload(target),
          message: input.text,
          type: temp.type,
          fileUrl: temp.file_url ?? undefined,
          fileName: temp.file_name ?? undefined,
          fileSize: temp.file_size ?? undefined,
          mimeType: temp.mime_type ?? undefined,
          replyToId: temp.reply_to_id ?? undefined,
        });
        update((list) => mergeMessage(list, saved, tempId));
      } catch {
        update((list) => list.map((m) => (m.id === tempId ? { ...m, local_status: 'failed' } : m)));
      }
    },
    [me, target, update],
  );

  const react = useCallback(
    (message: ChatMessage, emoji: string) => {
      if (!me) return;
      update((list) => list.map((m) => (m.id === message.id ? { ...m, reactions: toggleReaction(m.reactions, emoji, me.id) } : m)));
      realtime.emit('react_message', { messageId: message.id, emoji, ...roomPayload(target) });
    },
    [me, target, update],
  );

  const pin = useCallback(
    (message: ChatMessage) => {
      update((list) => list.map((m) => (m.id === message.id ? { ...m, is_pinned: !m.is_pinned } : m)));
      realtime.emit('pin_message', { messageId: message.id, isPinned: !message.is_pinned, ...roomPayload(target) });
    },
    [target, update],
  );

  const recall = useCallback(
    (message: ChatMessage) => {
      update((list) => list.map((m) => (m.id === message.id ? { ...m, is_deleted: true } : m)));
      realtime.emit('delete_message', { messageId: message.id, ...roomPayload(target) });
    },
    [target, update],
  );

  const removeForMe = useCallback(
    (message: ChatMessage) => {
      update((list) => list.filter((m) => m.id !== message.id));
      if (!message.local_status) realtime.emit('delete_message_for_me', { messageId: message.id });
    },
    [update],
  );

  const typingStart = useCallback(() => realtime.emit('typing_start', target.kind === 'conversation' ? { conversationId: target.conversationId } : { workspaceId: target.workspaceId }), [target]);
  const typingStop = useCallback(() => realtime.emit('typing_stop', target.kind === 'conversation' ? { conversationId: target.conversationId } : { workspaceId: target.workspaceId }), [target]);

  return { query, me, typingNames: Object.values(typing), send, react, pin, recall, removeForMe, typingStart, typingStop };
}
