import { Server as HttpServer } from 'http';
import { revokeRoomAccess, roomsRevokedBySync, trackAccessCache } from '../services/room-access';
import { checkOutgoingMessage, replyInSameRoom } from '../services/message-rules';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { pubClient, subClient, redisAvailable, subscribeToCollabSync } from '../redis';
import { pushForMessage, pushForRoomEvent } from '../services/push.service';
import { tokenVersionOf, verifyJwtToken } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { createNotification } from '../services/notification.service';
import { addContributionPoints } from '../services/contribution.service';
import { publishCollabEvent } from '../rabbitmq';
import { registerLearningAnalyticsHandlers, startPresenceSweeper } from './learning-analytics';
import { createAccessCache } from '../services/access.service';
import { isAllowedOrigin, parseOrigins } from '../middlewares/security';

export interface SocketUser {
  id: string;
  email?: string | null;
  full_name: string;
  role: string;
  avatar_url?: string | null;
  student_code?: string | null;
  instructor_code?: string | null;
}

export function initSocketIO(httpServer: HttpServer): Server {
  const allowedOrigins = parseOrigins(process.env.CORS_ORIGINS);
  const io = new Server(httpServer, {
    // Cùng quy tắc origin với REST (CORS_ORIGINS); app mobile native không gửi Origin nên luôn được nhận.
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin, allowedOrigins)),
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    // Increase ping timeout for stable connections
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // Attach Redis adapter if Redis is available
  if (redisAvailable && pubClient && subClient) {
    try {
      io.adapter(createAdapter(pubClient, subClient));
      console.log('✅ [Socket.IO] Redis adapter enabled for multi-instance scaling.');
    } catch (err: any) {
      console.warn('⚠️ [Socket.IO] Redis adapter error, using memory adapter:', err.message);
    }
  }

  // Cross-service bridge: re-broadcast events published by other services (e.g. lms-api
  // auto-provisioning a course workspace or syncing an enrollment) to the right room.
  // Mỗi bản collab-service đều nhận tin collab:sync, nên chỉ phát cho socket của chính bản đó (io.local):
  // io.to() đi qua Redis adapter tới cả các bản khác, chạy N bản thì client nhận N lần.
  subscribeToCollabSync(({ room, event, data }) => {
    io.local.to(room).emit(event, data);
    // Thông báo từ lms-api / ai-service / analytics: đẩy tới điện thoại kể cả khi app đã tắt.
    pushForRoomEvent(room, event, data);
    // lms-api xóa thành viên (sinh viên rời khóa): ra khỏi phòng ngay, không đợi cache quyền hết hạn.
    const revoked = roomsRevokedBySync(event, data);
    if (revoked) revokeRoomAccess(io, revoked.userId, revoked.rooms);
    // lms-api thu hồi phiên (đặt lại mật khẩu, khóa, xóa): báo client rồi ngắt mọi socket của người đó.
    if (event === 'session_revoked' && room.startsWith('user:')) io.local.in(room).disconnectSockets(true);
  });
  startPresenceSweeper(io);

  // ─────────────────────────────────────────────
  // JWT Auth Middleware
  // ─────────────────────────────────────────────
  io.use(async (socket: Socket, next: (err?: any) => void) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.split(' ')[1]
          : null);

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = verifyJwtToken(token);
      if (!decoded) {
        return next(new Error('Invalid or expired token'));
      }

      const user = await prisma.users.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          email: true,
          full_name: true,
          role: true,
          avatar_url: true,
          student_code: true,
          instructor_code: true,
          is_locked: true,
          token_version: true,
        },
      });

      if (!user || user.is_locked) {
        return next(new Error('User account not found or locked'));
      }
      if (tokenVersionOf(decoded) !== user.token_version) {
        return next(new Error('Session revoked'));
      }

      const { token_version: _version, ...socketUser } = user;
      socket.data.user = socketUser as SocketUser;
      next();
    } catch (err: any) {
      next(new Error(`Socket authentication failed: ${err.message}`));
    }
  });

  // ─────────────────────────────────────────────
  // Connection Handler
  // ─────────────────────────────────────────────
  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as SocketUser;
    console.log(`🔌 [Socket Connected] ${user.full_name} (${user.id}) - Socket: ${socket.id}`);

    // Join personal room for 1-1 notifications
    socket.join(`user:${user.id}`);

    // Quyền theo từng sự kiện: mọi thao tác trên tin nhắn / Kanban / bình chọn / bảng trắng / cuộc họp đều phải
    // thuộc workspace hoặc cuộc trò chuyện mà người dùng có quyền (trước đây chỉ join_* mới kiểm tra).
    const access = createAccessCache(user);
    const untrackAccess = trackAccessCache(user.id, access);
    const deny = (ack: ((res: any) => void) | undefined, error = 'Bạn không có quyền thực hiện thao tác này.') => {
      if (ack) ack({ success: false, error });
      else socket.emit('error_event', { message: error });
    };
    /** Chỉ chuyển tiếp sự kiện tạm thời (gõ phím, con trỏ, nét vẽ) tới phòng mà socket đã được phép vào. */
    const inRoom = (room: string | null) => !!room && socket.rooms.has(room);

    // Learning Analytics: room course:<id>:staff + theo dõi sinh viên đang học
    registerLearningAnalyticsHandlers(io, socket, user);

    // Auto-join all conversation rooms the user belongs to (so they receive
    // messages even if they haven't manually called join_conversation).
    // Không `await` ở đây: mọi handler bên dưới phải được đăng ký đồng bộ ngay khi kết nối, nếu không sự kiện
    // client gửi liền sau `connect` (vd. send_message, join_workspace sau khi reconnect) bị bỏ mất.
    void prisma.direct_Conversation_Members
      .findMany({
        where: { user_id: user.id, is_hidden: false, status: 'ACTIVE' },
        select: { conversation_id: true },
      })
      .then((memberships) => {
        for (const m of memberships) socket.join(`conv:${m.conversation_id}`);
      })
      .catch(() => {
        // Non-critical: best-effort
      });

    // ─────────────────────────────────────────────
    // ROOM JOIN & LEAVE
    // ─────────────────────────────────────────────

    socket.on('join_workspace', async (data: { workspaceId: string }) => {
      const { workspaceId } = data;
      if (!workspaceId) return;

      try {
        // Security: member, course instructor, creator, admin or parent-workspace manager (access.service).
        const workspace = await prisma.workspaces.findUnique({ where: { id: workspaceId }, select: { id: true } });

        if (!workspace) {
          socket.emit('workspace_error', { message: 'Workspace not found.' });
          return;
        }

        if (!(await access.workspace(workspaceId))) {
          socket.emit('workspace_error', { message: 'Access denied: You are not a member of this workspace.' });
          return;
        }

        const membership = await prisma.workspace_Members.findUnique({
          where: {
            workspace_id_user_id: { workspace_id: workspaceId, user_id: user.id },
          },
        });
        const isMember = membership && membership.status === 'ACTIVE';

        socket.join(`workspace:${workspaceId}`);

        // Update last_active_at for member
        if (isMember && membership) {
          await prisma.workspace_Members.update({
            where: { id: membership.id },
            data: { last_active_at: new Date() },
          }).catch(() => {});
        }

        socket.to(`workspace:${workspaceId}`).emit('member_presence_update', {
          userId: user.id,
          user,
          status: 'ONLINE',
          joinedAt: new Date(),
        });
        console.log(`👥 User ${user.full_name} joined workspace:${workspaceId}`);
      } catch (err: any) {
        console.error('Error in join_workspace:', err);
      }
    });

    socket.on('leave_workspace', (data: { workspaceId: string }) => {
      const { workspaceId } = data;
      if (!workspaceId) return;

      socket.leave(`workspace:${workspaceId}`);
      socket.to(`workspace:${workspaceId}`).emit('member_presence_update', {
        userId: user.id,
        user,
        status: 'OFFLINE',
      });
    });

    socket.on('join_conversation', async (data: { conversationId: string }) => {
      const { conversationId } = data;
      if (!conversationId) return;

      try {
        if (!(await access.conversation(conversationId))) {
          socket.emit('conversation_error', { message: 'Access denied: You are not a member of this conversation.' });
          return;
        }

        socket.join(`conv:${conversationId}`);
      } catch (err: any) {
        console.error('Error in join_conversation:', err);
      }
    });

    socket.on('leave_conversation', (data: { conversationId: string }) => {
      const { conversationId } = data;
      if (!conversationId) return;
      socket.leave(`conv:${conversationId}`);
    });

    // ─────────────────────────────────────────────
    // CHAT & MESSAGING
    // ─────────────────────────────────────────────
    socket.on(
      'send_message',
      async (
        data: {
          workspaceId?: string;
          channelId?: string;
          conversationId?: string;
          message: string;
          type?: any;
          fileUrl?: string;
          fileName?: string;
          fileSize?: number;
          mimeType?: string;
          replyToId?: string;
        },
        ack?: (response: any) => void
      ) => {
        try {
          const { workspaceId, channelId, conversationId, message, type, fileUrl, fileName, fileSize, mimeType, replyToId } = data;

          const checked = checkOutgoingMessage({ message, type, fileUrl, fileName });
          if (!checked.ok) {
            if (ack) ack({ success: false, error: checked.error });
            return;
          }
          if (!conversationId && !workspaceId) {
            if (ack) ack({ success: false, error: 'conversationId or workspaceId required' });
            return;
          }
          if (conversationId && !(await access.conversation(conversationId))) {
            return deny(ack, 'Bạn không phải thành viên của cuộc trò chuyện này.');
          }
          if (workspaceId && !(await access.workspace(workspaceId))) {
            return deny(ack, 'Bạn không phải thành viên của không gian học tập này.');
          }

          // RBAC: ANNOUNCEMENT channels only allow leaders/mentors/instructor/admin to post.
          // Also resolve whether this is the workspace's DEFAULT channel, which mirrors 1:1 with
          // its linked Direct_Conversation group chat (see mirroring block below).
          let channelInfo: { type: string; workspace_id: string; is_default: boolean } | null = null;
          if (channelId) {
            channelInfo = await prisma.workspace_Channels.findUnique({
              where: { id: channelId },
              select: { type: true, workspace_id: true, is_default: true },
            });
            if (!channelInfo || channelInfo.workspace_id !== workspaceId) {
              return deny(ack, 'Kênh không thuộc không gian học tập này.');
            }

            if (channelInfo?.type === 'ANNOUNCEMENT') {
              const membership = await prisma.workspace_Members.findUnique({
                where: {
                  workspace_id_user_id: { workspace_id: channelInfo.workspace_id, user_id: user.id },
                },
              });
              const canPostAnnouncement =
                user.role === 'ADMIN' ||
                membership?.role === 'OWNER' ||
                membership?.role === 'DEPUTY' ||
                membership?.role === 'MENTOR';

              if (!canPostAnnouncement) {
                if (ack) ack({ success: false, error: 'Chỉ Nhóm trưởng, Nhóm phó hoặc Giảng viên mới được đăng bài trong kênh thông báo.' });
                return;
              }
            }
          }

          // Business rule: a Workspace's default ("chung") channel and its linked group chat
          // are the same discussion — a message sent from either side shows up in both. A
          // single Chat_Messages row can carry both sets of foreign keys since the columns are
          // independently nullable, so we just resolve the "other side" ID and populate it too.
          let mirrorConversationId: string | null = null;
          let mirrorWorkspaceId: string | null = null;
          let mirrorChannelId: string | null = null;

          if (workspaceId && channelInfo?.is_default) {
            const linkedConv = await prisma.direct_Conversations.findFirst({
              where: { workspace_id: workspaceId },
              select: { id: true },
            });
            if (linkedConv) mirrorConversationId = linkedConv.id;
          } else if (conversationId && !workspaceId) {
            const conv = await prisma.direct_Conversations.findUnique({
              where: { id: conversationId },
              select: { workspace_id: true },
            });
            if (conv?.workspace_id) {
              const defaultChannel = await prisma.workspace_Channels.findFirst({
                where: { workspace_id: conv.workspace_id, is_default: true },
                select: { id: true },
              });
              if (defaultChannel) {
                mirrorWorkspaceId = conv.workspace_id;
                mirrorChannelId = defaultChannel.id;
              }
            }
          }

          if (replyToId) {
            const reply = await prisma.chat_Messages.findUnique({ where: { id: replyToId }, select: { conversation_id: true, workspace_id: true, channel_id: true } });
            if (!replyInSameRoom(reply, { conversationId, workspaceId, channelId })) {
              return deny(ack, 'Tin nhắn được trả lời không thuộc cuộc trò chuyện này.');
            }
          }

          const finalWorkspaceId = workspaceId || mirrorWorkspaceId || null;
          const finalChannelId = channelId || mirrorChannelId || null;
          const finalConversationId = conversationId || mirrorConversationId || null;

          const newMsg = await prisma.chat_Messages.create({
            data: {
              workspace_id: finalWorkspaceId,
              channel_id: finalChannelId,
              conversation_id: finalConversationId,
              user_id: user.id,
              message: message || '',
              type: checked.type,
              file_url: fileUrl || null,
              file_name: typeof fileName === 'string' ? fileName : null,
              file_size: fileSize || null,
              mime_type: mimeType || null,
              reply_to_id: replyToId || null,
            },
            include: {
              user: {
                select: {
                  id: true,
                  full_name: true,
                  avatar_url: true,
                  role: true,
                  student_code: true,
                  instructor_code: true,
                },
              },
              reply_to: {
                include: {
                  user: { select: { id: true, full_name: true } },
                },
              },
            },
          });

          // Broadcast to every room this message is visible in (workspace and/or conversation).
          // A single chained .to([...]) call is required here, not two separate .emit() calls —
          // a socket that has joined both rooms (e.g. every socket auto-joins all of the user's
          // conversation rooms on connect, then also joins the workspace room) would otherwise
          // receive the same event twice and render the message twice.
          const newMsgRooms: string[] = [];
          if (finalWorkspaceId) newMsgRooms.push(`workspace:${finalWorkspaceId}`);
          if (finalConversationId) newMsgRooms.push(`conv:${finalConversationId}`);
          if (newMsgRooms.length) io.to(newMsgRooms).emit('new_message', newMsg);
          // Người nhận đang tắt app vẫn thấy tin mới (thông báo đẩy).
          if (finalConversationId) void pushForMessage(newMsg);

          // Update conversation last_activity_at
          if (finalConversationId) {
            await prisma.direct_Conversations.update({
              where: { id: finalConversationId },
              data: {
                last_message_id: newMsg.id,
                last_activity_at: new Date(),
              },
            }).catch(() => {});
          }

          // Contribution tracking: +1 point per meaningful message (> 10 chars) in workspace.
          // Uses the resolved (possibly mirrored) workspace id, so a message sent from the
          // messages-page side of a synced group still counts toward workspace contribution.
          if (finalWorkspaceId && message && message.trim().length > 10) {
            await addContributionPoints(finalWorkspaceId, user.id, 1);
            void publishCollabEvent('MESSAGE_SENT', {
              userId: user.id,
              workspaceId: finalWorkspaceId,
              entityId: newMsg.id,
              metadata: { channel_id: finalChannelId },
            });
          }

          // @mention detection: notify members whose full name is mentioned in the message text
          if (message && message.includes('@')) {
            try {
              const roomMembers = finalWorkspaceId
                ? (
                    await prisma.workspace_Members.findMany({
                      where: { workspace_id: finalWorkspaceId, status: 'ACTIVE', user_id: { not: user.id } },
                      include: { user: { select: { id: true, full_name: true } } },
                    })
                  ).map((m) => m.user)
                : finalConversationId
                ? (
                    await prisma.direct_Conversation_Members.findMany({
                      where: { conversation_id: finalConversationId, user_id: { not: user.id } },
                      include: { user: { select: { id: true, full_name: true } } },
                    })
                  ).map((m) => m.user)
                : [];

              const lowerMessage = message.toLowerCase();
              const mentioned = roomMembers.filter(
                (m) => m.full_name && lowerMessage.includes(`@${m.full_name.toLowerCase()}`)
              );

              await Promise.all(
                mentioned.map((m) =>
                  createNotification(io, {
                    userId: m.id,
                    title: `${user.full_name} đã nhắc đến bạn`,
                    message: message.length > 140 ? `${message.slice(0, 140)}...` : message,
                    type: 'MESSAGE_MENTION',
                    linkUrl: finalWorkspaceId ? `/workspaces/${finalWorkspaceId}` : `/messages?conversation=${finalConversationId}`,
                  })
                )
              );
            } catch (err: any) {
              console.error('Error processing @mentions:', err);
            }
          }

          if (ack) ack({ success: true, data: newMsg });
        } catch (err: any) {
          console.error('Error sending message:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    // ─── TYPING INDICATORS ─────────────────────────────
    // FIX: Include conversationId/workspaceId in emitted payload so frontend can match
    socket.on('typing_start', (data: { workspaceId?: string; conversationId?: string }) => {
      const room = data.workspaceId
        ? `workspace:${data.workspaceId}`
        : data.conversationId
        ? `conv:${data.conversationId}`
        : null;

      if (inRoom(room)) {
        socket.to(room as string).emit('user_typing_status', {
          userId: user.id,
          userName: user.full_name,
          avatarUrl: user.avatar_url,
          isTyping: true,
          workspaceId: data.workspaceId || null,
          conversationId: data.conversationId || null,
        });
      }
    });

    socket.on('typing_stop', (data: { workspaceId?: string; conversationId?: string }) => {
      const room = data.workspaceId
        ? `workspace:${data.workspaceId}`
        : data.conversationId
        ? `conv:${data.conversationId}`
        : null;

      if (inRoom(room)) {
        socket.to(room as string).emit('user_typing_status', {
          userId: user.id,
          userName: user.full_name,
          isTyping: false,
          workspaceId: data.workspaceId || null,
          conversationId: data.conversationId || null,
        });
      }
    });

    // ─── PIN MESSAGE ─────────────────────────────────
    // FIX: Include conversationId/workspaceId in emitted payload
    socket.on(
      'pin_message',
      async (data: {
        messageId: string;
        workspaceId?: string;
        conversationId?: string;
        isPinned: boolean;
      }) => {
        try {
          const target = await prisma.chat_Messages.findUnique({
            where: { id: data.messageId },
            select: { workspace_id: true, conversation_id: true },
          });
          if (!(await access.room(target))) return deny(undefined);
          const updated = await prisma.chat_Messages.update({
            where: { id: data.messageId },
            data: {
              is_pinned: data.isPinned,
              pinned_at: data.isPinned ? new Date() : null,
              pinned_by: data.isPinned ? user.id : null,
            },
            include: {
              user: { select: { id: true, full_name: true, avatar_url: true, role: true } },
            },
          });

          // Broadcast to every room this message is visible in — a message mirrored between a
          // synced workspace channel and its group chat has both fields set on the same row.
          // Chained into a single .to([...]) call so a socket in both rooms isn't double-fired.
          const payload = { ...updated, conversationId: updated.conversation_id, workspaceId: updated.workspace_id };
          const pinRooms: string[] = [];
          if (updated.workspace_id) pinRooms.push(`workspace:${updated.workspace_id}`);
          if (updated.conversation_id) pinRooms.push(`conv:${updated.conversation_id}`);
          if (pinRooms.length) io.to(pinRooms).emit('message_pinned_banner', payload);
        } catch (err: any) {
          console.error('Error pinning message:', err);
        }
      }
    );

    // ─── DELETE MESSAGE ───────────────────────────────
    // FIX: Include conversationId in emitted payload
    socket.on(
      'delete_message',
      async (data: { messageId: string; workspaceId?: string; conversationId?: string }) => {
        try {
          const msg = await prisma.chat_Messages.findUnique({
            where: { id: data.messageId },
            select: { user_id: true, workspace_id: true, conversation_id: true },
          });

          if (!msg) return;
          // Permission check: only message author or admin
          if (msg.user_id !== user.id && user.role !== 'ADMIN') {
            socket.emit('error_event', { message: 'Permission denied: cannot delete another user\'s message' });
            return;
          }

          await prisma.chat_Messages.update({
            where: { id: data.messageId },
            data: { is_deleted: true },
          });

          const payload = {
            messageId: data.messageId,
            conversationId: msg?.conversation_id || null,
            workspaceId: msg?.workspace_id || null,
          };
          const deleteRooms: string[] = [];
          if (msg?.workspace_id) deleteRooms.push(`workspace:${msg.workspace_id}`);
          if (msg?.conversation_id) deleteRooms.push(`conv:${msg.conversation_id}`);
          if (deleteRooms.length) io.to(deleteRooms).emit('message_deleted', payload);
        } catch (err: any) {
          console.error('Error deleting message:', err);
        }
      }
    );

    // ─── DELETE MESSAGE FOR ME ONLY ───────────────────
    // Unlike delete_message (recall for everyone, author/admin only), this hides the message
    // from just the caller's own view — anyone can do this to any message, including ones
    // they didn't send, since it never touches what other members see. No broadcast: it's not
    // a shared-state change, so the caller applies it to their own local state directly.
    socket.on('delete_message_for_me', async (data: { messageId: string }) => {
      try {
        const target = await prisma.chat_Messages.findUnique({
          where: { id: data.messageId },
          select: { workspace_id: true, conversation_id: true },
        });
        if (!(await access.room(target))) return deny(undefined);
        await prisma.chat_Messages.update({
          where: { id: data.messageId },
          data: { deleted_for_ids: { push: user.id } },
        });
      } catch (err: any) {
        console.error('Error deleting message for me:', err);
      }
    });

    // ─── REACT TO MESSAGE ─────────────────────────────
    // FIX: Include conversationId in emitted payload
    socket.on(
      'react_message',
      async (data: {
        messageId: string;
        emoji: string;
        workspaceId?: string;
        conversationId?: string;
      }) => {
        try {
          const msg = await prisma.chat_Messages.findUnique({
            where: { id: data.messageId },
          });
          if (!msg) return;
          if (!(await access.room(msg))) return deny(undefined);

          let reactions = (msg.reactions as Record<string, string[]>) || {};
          if (typeof reactions !== 'object' || Array.isArray(reactions)) reactions = {};

          const userList = reactions[data.emoji] || [];
          const index = userList.indexOf(user.id);
          if (index > -1) {
            userList.splice(index, 1);
          } else {
            userList.push(user.id);
          }
          // Drop the emoji key entirely once its user list is empty, instead of leaving a
          // "0" badge behind — an emoji with nobody reacting shouldn't still render.
          if (userList.length > 0) {
            reactions[data.emoji] = userList;
          } else {
            delete reactions[data.emoji];
          }

          const updated = await prisma.chat_Messages.update({
            where: { id: data.messageId },
            data: { reactions },
          });

          const payload = {
            messageId: data.messageId,
            reactions: updated.reactions,
            conversationId: updated.conversation_id,
            workspaceId: updated.workspace_id,
          };
          const reactRooms: string[] = [];
          if (updated.workspace_id) reactRooms.push(`workspace:${updated.workspace_id}`);
          if (updated.conversation_id) reactRooms.push(`conv:${updated.conversation_id}`);
          if (reactRooms.length) io.to(reactRooms).emit('message_reaction_updated', payload);
        } catch (err: any) {
          console.error('Error reacting to message:', err);
        }
      }
    );

    // ─── CAST VOTE ────────────────────────────────────
    // FIX: Wrap result as { poll } matching frontend handler
    socket.on(
      'cast_vote',
      async (data: {
        pollId: string;
        optionId: string;
        workspaceId?: string;
        conversationId?: string;
      }) => {
        try {
          const option = await prisma.poll_Options.findUnique({
            where: { id: data.optionId },
            select: { poll: { select: { id: true, workspace_id: true, conversation_id: true } } },
          });
          if (!option || option.poll.id !== data.pollId || !(await access.room(option.poll))) return deny(undefined);
          const existingVote = await prisma.poll_Votes.findUnique({
            where: {
              option_id_user_id: {
                option_id: data.optionId,
                user_id: user.id,
              },
            },
          });

          if (existingVote) {
            await prisma.poll_Votes.delete({ where: { id: existingVote.id } });
          } else {
            await prisma.poll_Votes.create({
              data: {
                option_id: data.optionId,
                user_id: user.id,
              },
            });
          }

          const poll = await prisma.polls.findUnique({
            where: { id: data.pollId },
            include: {
              options: {
                include: {
                  votes: { select: { user_id: true } },
                },
              },
              creator: { select: { id: true, full_name: true } },
            },
          });

          const room = data.workspaceId
            ? `workspace:${data.workspaceId}`
            : data.conversationId
            ? `conv:${data.conversationId}`
            : null;

          if (room && poll) {
            // FIX: wrap in { poll } object so frontend can destructure `data.poll`
            io.to(room).emit('poll_results_updated', { poll });
          }
          if (!existingVote && poll?.workspace_id) {
            void publishCollabEvent('POLL_VOTED', { userId: user.id, workspaceId: poll.workspace_id, entityId: poll.id });
          }
        } catch (err: any) {
          console.error('Error casting vote:', err);
        }
      }
    );

    // ─────────────────────────────────────────────
    // PRESENCE & LIVE CURSORS (Transient)
    // ─────────────────────────────────────────────
    socket.on('cursor_move', (data: { workspaceId: string; x: number; y: number }) => {
      if (!inRoom(`workspace:${data.workspaceId}`)) return;
      // Throttle is handled on client; relay directly (no DB write)
      socket.to(`workspace:${data.workspaceId}`).emit('remote_cursors', {
        userId: user.id,
        userName: user.full_name,
        avatarUrl: user.avatar_url,
        x: data.x,
        y: data.y,
      });
    });

    // ─────────────────────────────────────────────
    // INTERACTIVE WHITEBOARD (Performance Optimized)
    // ─────────────────────────────────────────────

    // Live freehand strokes: transient, never written to DB
    socket.on('wb_draw_stroke', (data: { workspaceId: string; stroke: any }) => {
      if (!inRoom(`workspace:${data.workspaceId}`)) return;
      socket.to(`workspace:${data.workspaceId}`).emit('wb_stroke_broadcast', {
        userId: user.id,
        stroke: data.stroke,
      });
    });

    // Object mutations (shapes, sticky notes, etc.): transient broadcast
    socket.on(
      'wb_object_change',
      (data: { workspaceId: string; object: any; action: 'add' | 'update' | 'delete' }) => {
        if (!inRoom(`workspace:${data.workspaceId}`)) return;
        socket.to(`workspace:${data.workspaceId}`).emit('wb_object_updated', {
          userId: user.id,
          object: data.object,
          action: data.action,
        });
      }
    );

    // Debounced/on-demand snapshot save to PostgreSQL
    socket.on(
      'wb_save_snapshot',
      async (data: { workspaceId: string; canvasData: any }, ack?: (res: any) => void) => {
        try {
          if (!(await access.workspace(data.workspaceId))) return deny(ack);
          const updatedCanvas = await prisma.workspace_Canvas.upsert({
            where: { workspace_id: data.workspaceId },
            update: {
              canvas_data: data.canvasData,
              last_modified_by: user.id,
            },
            create: {
              workspace_id: data.workspaceId,
              canvas_data: data.canvasData,
              last_modified_by: user.id,
            },
          });

          // Notify other clients that snapshot was saved
          socket.to(`workspace:${data.workspaceId}`).emit('wb_snapshot_persisted', updatedCanvas);

          // Contribution: +5 for whiteboard contribution
          await addContributionPoints(data.workspaceId, user.id, 5);
          void publishCollabEvent('WHITEBOARD_SAVED', { userId: user.id, workspaceId: data.workspaceId });

          if (ack) ack({ success: true, data: updatedCanvas });
        } catch (err: any) {
          console.error('Error saving whiteboard snapshot:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    // Live Docs is intentionally just a pasted Google Docs/Sheets/Slides link (see
    // workspace.routes.ts PUT /:id/notes/:noteId) — Google already handles realtime
    // co-editing, so there's no per-keystroke delta/selection broadcast to maintain here.

    // ─────────────────────────────────────────────
    // KANBAN TASKS
    // ─────────────────────────────────────────────
    /** Thẻ phải thuộc đúng workspace gửi kèm, và người dùng phải có quyền vào workspace đó. */
    const taskInWorkspace = async (taskId: string, workspaceId: string) => {
      if (!(await access.workspace(workspaceId))) return false;
      const task = await prisma.workspace_Tasks.findUnique({ where: { id: taskId }, select: { workspace_id: true } });
      return task?.workspace_id === workspaceId;
    };
    socket.on(
      'create_task',
      async (
        data: {
          workspaceId: string;
          title: string;
          description?: string;
          status?: any;
          priority?: any;
          assigneeId?: string;
          dueDate?: string;
        },
        ack?: (res: any) => void
      ) => {
        try {
          if (!(await access.workspace(data.workspaceId))) return deny(ack);
          const newTask = await prisma.workspace_Tasks.create({
            data: {
              workspace_id: data.workspaceId,
              title: data.title,
              description: data.description || null,
              status: data.status || 'TODO',
              priority: data.priority || 'MEDIUM',
              assignee_id: data.assigneeId || null,
              due_date: data.dueDate ? new Date(data.dueDate) : null,
              created_by: user.id,
            },
            include: {
              assignee: { select: { id: true, full_name: true, avatar_url: true } },
              creator: { select: { id: true, full_name: true } },
            },
          });

          io.to(`workspace:${data.workspaceId}`).emit('task_created_sync', newTask);
          // Trả lời người tạo ngay; thông báo cho người được giao chạy sau, lỗi của nó không làm hỏng việc tạo thẻ.
          if (ack) ack({ success: true, data: newTask });

          // Notify the assigned user personally (ephemeral banner + persisted notification)
          if (data.assigneeId && data.assigneeId !== user.id) {
            io.to(`user:${data.assigneeId}`).emit('task_assigned_to_me', {
              task: newTask,
              assignedBy: { id: user.id, full_name: user.full_name },
            });
            try {
              await createNotification(io, {
                userId: data.assigneeId,
                title: 'Bạn được giao một công việc mới',
                message: `${user.full_name} đã giao cho bạn công việc "${data.title}".`,
                type: 'TASK_ASSIGNED',
                linkUrl: `/workspaces/${data.workspaceId}`,
              });
            } catch (notifyErr) {
              console.error('Error notifying task assignee:', notifyErr);
            }
          }
        } catch (err: any) {
          console.error('Error creating task:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    socket.on(
      'task_status_change',
      async (
        data: { workspaceId: string; taskId: string; newStatus: any },
        ack?: (res: any) => void
      ) => {
        try {
          if (!(await taskInWorkspace(data.taskId, data.workspaceId))) return deny(ack);
          const updatedTask = await prisma.workspace_Tasks.update({
            where: { id: data.taskId },
            data: {
              status: data.newStatus,
              completed_at: data.newStatus === 'DONE' ? new Date() : null,
            },
            include: {
              assignee: { select: { id: true, full_name: true, avatar_url: true } },
              creator: { select: { id: true, full_name: true } },
            },
          });

          io.to(`workspace:${data.workspaceId}`).emit('task_moved_column', updatedTask);

          // Contribution: +15 for completing a task on time
          if (data.newStatus === 'DONE') {
            const assigneeId = updatedTask.assignee?.id || user.id;
            await addContributionPoints(data.workspaceId, assigneeId, 15);
            void publishCollabEvent('TASK_COMPLETED', { userId: assigneeId, workspaceId: data.workspaceId, entityId: data.taskId });
          }

          if (ack) ack({ success: true, data: updatedTask });
        } catch (err: any) {
          console.error('Error moving task:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    // Update task fields (title, description, priority, assignee, dueDate)
    socket.on(
      'update_task',
      async (
        data: {
          workspaceId: string;
          taskId: string;
          title?: string;
          description?: string;
          priority?: any;
          assigneeId?: string | null;
          dueDate?: string | null;
        },
        ack?: (res: any) => void
      ) => {
        try {
          if (!(await taskInWorkspace(data.taskId, data.workspaceId))) return deny(ack);
          const updatedTask = await prisma.workspace_Tasks.update({
            where: { id: data.taskId },
            data: {
              ...(data.title !== undefined && { title: data.title }),
              ...(data.description !== undefined && { description: data.description }),
              ...(data.priority !== undefined && { priority: data.priority }),
              ...(data.assigneeId !== undefined && { assignee_id: data.assigneeId }),
              ...(data.dueDate !== undefined && {
                due_date: data.dueDate ? new Date(data.dueDate) : null,
              }),
            },
            include: {
              assignee: { select: { id: true, full_name: true, avatar_url: true } },
              creator: { select: { id: true, full_name: true } },
            },
          });

          io.to(`workspace:${data.workspaceId}`).emit('task_updated', updatedTask);
          if (ack) ack({ success: true, data: updatedTask });
        } catch (err: any) {
          console.error('Error updating task:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    // Delete a Kanban task
    socket.on(
      'delete_task',
      async (data: { workspaceId: string; taskId: string }, ack?: (res: any) => void) => {
        try {
          if (!(await taskInWorkspace(data.taskId, data.workspaceId))) return deny(ack);
          await prisma.workspace_Tasks.delete({ where: { id: data.taskId } });
          io.to(`workspace:${data.workspaceId}`).emit('task_deleted', { taskId: data.taskId, workspaceId: data.workspaceId });
          if (ack) ack({ success: true });
        } catch (err: any) {
          console.error('Error deleting task:', err);
          if (ack) ack({ success: false, error: err.message });
        }
      }
    );

    // ─────────────────────────────────────────────
    // JITSI MEET IN-APP NOTIFICATION
    // ─────────────────────────────────────────────
    socket.on('meeting_call_initiate', async (data: { workspaceId: string; roomCode: string }) => {
      if (!(await access.workspace(data.workspaceId))) return deny(undefined);

      const payload = {
        caller: {
          id: user.id,
          full_name: user.full_name,
          avatar_url: user.avatar_url,
        },
        roomCode: data.roomCode,
        workspaceId: data.workspaceId,
        startedAt: new Date(),
      };

      void publishCollabEvent('MEETING_JOINED', { userId: user.id, workspaceId: data.workspaceId, metadata: { initiator: true } });

      // Persist a notification for every member so offline/inactive members see it on reconnect too
      try {
        const members = await prisma.workspace_Members.findMany({
          where: { workspace_id: data.workspaceId, status: 'ACTIVE', user_id: { not: user.id } },
          select: { user_id: true },
        });
        // Banner tới mọi thành viên đang online (phòng cá nhân user:<id>), không chỉ người đang mở workspace;
        // gộp vào một lệnh .to([...]) để socket ở cả hai phòng không nhận trùng.
        socket.to([`workspace:${data.workspaceId}`, ...members.map((m) => `user:${m.user_id}`)]).emit('meeting_incoming_banner', payload);
        const workspace = await prisma.workspaces.findUnique({
          where: { id: data.workspaceId },
          select: { name: true },
        });
        await Promise.all(
          members.map((m) =>
            createNotification(io, {
              userId: m.user_id,
              title: 'Cuộc họp nhóm đang diễn ra',
              message: `${user.full_name} vừa bắt đầu cuộc họp trong nhóm "${workspace?.name || ''}".`,
              type: 'MEETING_STARTED',
              linkUrl: `/workspaces/${data.workspaceId}`,
            })
          )
        );
      } catch (err: any) {
        console.error('Error persisting meeting notifications:', err);
      }
    });

    // ─────────────────────────────────────────────
    // DISCONNECT
    // ─────────────────────────────────────────────
    socket.on('disconnect', () => {
      untrackAccess();
      console.log(`🔌 [Socket Disconnected] ${user.full_name} (${user.id})`);
    });
  });

  return io;
}
