import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { pubClient, subClient, redisAvailable } from '../redis';
import { verifyJwtToken } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';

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
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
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

  // Socket Auth Middleware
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
        },
      });

      if (!user || user.is_locked) {
        return next(new Error('User account not found or locked'));
      }

      socket.data.user = user as SocketUser;
      next();
    } catch (err: any) {
      next(new Error(`Socket authentication failed: ${err.message}`));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as SocketUser;
    console.log(`🔌 [Socket Connected] ${user.full_name} (${user.id}) - Socket: ${socket.id}`);

    // Join personal room for 1-1 notifications and invites
    socket.join(`user:${user.id}`);

    // -------------------------------------------------------------
    // ROOM JOIN & LEAVE
    // -------------------------------------------------------------
    socket.on('join_workspace', async (data: { workspaceId: string }) => {
      const { workspaceId } = data;
      if (!workspaceId) return;

      socket.join(`workspace:${workspaceId}`);
      socket.to(`workspace:${workspaceId}`).emit('member_presence_update', {
        userId: user.id,
        user,
        status: 'ONLINE',
        joinedAt: new Date(),
      });
      console.log(`👥 User ${user.full_name} joined workspace:${workspaceId}`);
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

    socket.on('join_conversation', (data: { conversationId: string }) => {
      const { conversationId } = data;
      if (!conversationId) return;
      socket.join(`conv:${conversationId}`);
    });

    socket.on('leave_conversation', (data: { conversationId: string }) => {
      const { conversationId } = data;
      if (!conversationId) return;
      socket.leave(`conv:${conversationId}`);
    });

    // -------------------------------------------------------------
    // CHAT & MESSAGING
    // -------------------------------------------------------------
    socket.on('send_message', async (data: {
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
    }, ack?: (response: any) => void) => {
      try {
        const { workspaceId, channelId, conversationId, message, type, fileUrl, fileName, fileSize, mimeType, replyToId } = data;

        if (!message && !fileUrl) {
          if (ack) ack({ success: false, error: 'Message content or file required' });
          return;
        }

        const newMsg = await prisma.chat_Messages.create({
          data: {
            workspace_id: workspaceId || null,
            channel_id: channelId || null,
            conversation_id: conversationId || null,
            user_id: user.id,
            message: message || '',
            type: type || (fileUrl ? 'FILE' : 'TEXT'),
            file_url: fileUrl || null,
            file_name: fileName || null,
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
                user: {
                  select: {
                    id: true,
                    full_name: true,
                  },
                },
              },
            },
          },
        });

        // Determine destination room
        const room = workspaceId
          ? `workspace:${workspaceId}`
          : conversationId
          ? `conv:${conversationId}`
          : null;

        if (room) {
          io.to(room).emit('new_message', newMsg);
        }

        // If direct conversation, update last_activity_at
        if (conversationId) {
          await prisma.direct_Conversations.update({
            where: { id: conversationId },
            data: {
              last_message_id: newMsg.id,
              last_activity_at: new Date(),
            },
          }).catch(() => {});
        }

        if (ack) ack({ success: true, data: newMsg });
      } catch (err: any) {
        console.error('Error sending message:', err);
        if (ack) ack({ success: false, error: err.message });
      }
    });

    socket.on('typing_start', (data: { workspaceId?: string; conversationId?: string }) => {
      const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
      if (room) {
        socket.to(room).emit('user_typing_status', {
          userId: user.id,
          userName: user.full_name,
          avatarUrl: user.avatar_url,
          isTyping: true,
        });
      }
    });

    socket.on('typing_stop', (data: { workspaceId?: string; conversationId?: string }) => {
      const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
      if (room) {
        socket.to(room).emit('user_typing_status', {
          userId: user.id,
          userName: user.full_name,
          isTyping: false,
        });
      }
    });

    socket.on('pin_message', async (data: { messageId: string; workspaceId?: string; conversationId?: string; isPinned: boolean }) => {
      try {
        const updated = await prisma.chat_Messages.update({
          where: { id: data.messageId },
          data: {
            is_pinned: data.isPinned,
            pinned_at: data.isPinned ? new Date() : null,
            pinned_by: data.isPinned ? user.id : null,
          },
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true },
            },
          },
        });

        const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
        if (room) {
          io.to(room).emit('message_pinned_banner', updated);
        }
      } catch (err: any) {
        console.error('Error pinning message:', err);
      }
    });

    socket.on('delete_message', async (data: { messageId: string; workspaceId?: string; conversationId?: string }) => {
      try {
        await prisma.chat_Messages.update({
          where: { id: data.messageId },
          data: { is_deleted: true },
        });

        const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
        if (room) {
          io.to(room).emit('message_deleted', { messageId: data.messageId });
        }
      } catch (err: any) {
        console.error('Error deleting message:', err);
      }
    });

    socket.on('react_message', async (data: { messageId: string; emoji: string; workspaceId?: string; conversationId?: string }) => {
      try {
        const msg = await prisma.chat_Messages.findUnique({
          where: { id: data.messageId },
        });
        if (!msg) return;

        let reactions = (msg.reactions as Record<string, string[]>) || {};
        if (typeof reactions !== 'object' || Array.isArray(reactions)) reactions = {};

        const userList = reactions[data.emoji] || [];
        const index = userList.indexOf(user.id);
        if (index > -1) {
          userList.splice(index, 1);
        } else {
          userList.push(user.id);
        }
        reactions[data.emoji] = userList;

        const updated = await prisma.chat_Messages.update({
          where: { id: data.messageId },
          data: { reactions },
        });

        const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
        if (room) {
          io.to(room).emit('message_reaction_updated', {
            messageId: data.messageId,
            reactions: updated.reactions,
          });
        }
      } catch (err: any) {
        console.error('Error reacting to message:', err);
      }
    });

    socket.on('cast_vote', async (data: { pollId: string; optionId: string; workspaceId?: string; conversationId?: string }) => {
      try {
        const existingVote = await prisma.poll_Votes.findUnique({
          where: {
            option_id_user_id: {
              option_id: data.optionId,
              user_id: user.id,
            },
          },
        });

        if (existingVote) {
          await prisma.poll_Votes.delete({
            where: { id: existingVote.id },
          });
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
            creator: {
              select: { id: true, full_name: true },
            },
          },
        });

        const room = data.workspaceId ? `workspace:${data.workspaceId}` : data.conversationId ? `conv:${data.conversationId}` : null;
        if (room && poll) {
          io.to(room).emit('poll_results_updated', poll);
        }
      } catch (err: any) {
        console.error('Error casting vote:', err);
      }
    });

    // -------------------------------------------------------------
    // PRESENCE & LIVE CURSORS (Transient - In-Memory only)
    // -------------------------------------------------------------
    socket.on('cursor_move', (data: { workspaceId: string; x: number; y: number }) => {
      if (!data.workspaceId) return;
      socket.to(`workspace:${data.workspaceId}`).emit('remote_cursors', {
        userId: user.id,
        userName: user.full_name,
        avatarUrl: user.avatar_url,
        x: data.x,
        y: data.y,
      });
    });

    // -------------------------------------------------------------
    // INTERACTIVE WHITEBOARD (Performance Optimized)
    // -------------------------------------------------------------
    // Live strokes: transient broadcast directly to room without touching DB
    socket.on('wb_draw_stroke', (data: { workspaceId: string; stroke: any }) => {
      if (!data.workspaceId) return;
      socket.to(`workspace:${data.workspaceId}`).emit('wb_stroke_broadcast', {
        userId: user.id,
        stroke: data.stroke,
      });
    });

    socket.on('wb_object_change', (data: { workspaceId: string; object: any; action: 'add' | 'update' | 'delete' }) => {
      if (!data.workspaceId) return;
      socket.to(`workspace:${data.workspaceId}`).emit('wb_object_updated', {
        userId: user.id,
        object: data.object,
        action: data.action,
      });
    });

    // Debounced or on-demand snapshot save to PostgreSQL
    socket.on('wb_save_snapshot', async (data: { workspaceId: string; canvasData: any }, ack?: (res: any) => void) => {
      try {
        if (!data.workspaceId) return;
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

        socket.to(`workspace:${data.workspaceId}`).emit('wb_snapshot_persisted', updatedCanvas);
        if (ack) ack({ success: true, data: updatedCanvas });
      } catch (err: any) {
        console.error('Error saving whiteboard snapshot:', err);
        if (ack) ack({ success: false, error: err.message });
      }
    });

    // -------------------------------------------------------------
    // COLLABORATIVE LIVE DOCS
    // -------------------------------------------------------------
    socket.on('doc_delta_update', (data: { workspaceId: string; noteId: string; delta: any; content: string }) => {
      if (!data.workspaceId) return;
      socket.to(`workspace:${data.workspaceId}`).emit('doc_remote_delta', {
        userId: user.id,
        userName: user.full_name,
        noteId: data.noteId,
        delta: data.delta,
        content: data.content,
      });
    });

    socket.on('doc_save', async (data: { noteId: string; title: string; content: string; contentState?: any }, ack?: (res: any) => void) => {
      try {
        const updated = await prisma.shared_Notes.update({
          where: { id: data.noteId },
          data: {
            title: data.title,
            content: data.content,
            content_state: data.contentState || null,
            last_edited_by: user.id,
          },
        });
        if (ack) ack({ success: true, data: updated });
      } catch (err: any) {
        console.error('Error saving doc:', err);
        if (ack) ack({ success: false, error: err.message });
      }
    });

    // -------------------------------------------------------------
    // KANBAN TASKS
    // -------------------------------------------------------------
    socket.on('create_task', async (data: {
      workspaceId: string;
      title: string;
      description?: string;
      status?: any;
      priority?: any;
      assigneeId?: string;
      dueDate?: string;
    }, ack?: (res: any) => void) => {
      try {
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
            assignee: {
              select: { id: true, full_name: true, avatar_url: true },
            },
            creator: {
              select: { id: true, full_name: true },
            },
          },
        });

        io.to(`workspace:${data.workspaceId}`).emit('task_created_sync', newTask);
        if (ack) ack({ success: true, data: newTask });
      } catch (err: any) {
        console.error('Error creating task:', err);
        if (ack) ack({ success: false, error: err.message });
      }
    });

    socket.on('task_status_change', async (data: { workspaceId: string; taskId: string; newStatus: any }, ack?: (res: any) => void) => {
      try {
        const updatedTask = await prisma.workspace_Tasks.update({
          where: { id: data.taskId },
          data: {
            status: data.newStatus,
            completed_at: data.newStatus === 'DONE' ? new Date() : null,
          },
          include: {
            assignee: {
              select: { id: true, full_name: true, avatar_url: true },
            },
          },
        });

        io.to(`workspace:${data.workspaceId}`).emit('task_moved_column', updatedTask);
        if (ack) ack({ success: true, data: updatedTask });
      } catch (err: any) {
        console.error('Error moving task:', err);
        if (ack) ack({ success: false, error: err.message });
      }
    });

    // -------------------------------------------------------------
    // JITSI MEET IN-APP NOTIFICATION
    // -------------------------------------------------------------
    socket.on('meeting_call_initiate', (data: { workspaceId: string; roomCode: string }) => {
      if (!data.workspaceId) return;
      socket.to(`workspace:${data.workspaceId}`).emit('meeting_incoming_banner', {
        caller: user,
        roomCode: data.roomCode,
        startedAt: new Date(),
      });
    });

    // -------------------------------------------------------------
    // DISCONNECT
    // -------------------------------------------------------------
    socket.on('disconnect', () => {
      console.log(`🔌 [Socket Disconnected] ${user.full_name} (${user.id})`);
    });
  });

  return io;
}
