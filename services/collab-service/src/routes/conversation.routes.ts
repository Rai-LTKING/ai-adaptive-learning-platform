import { Router, Response } from 'express';
import { Server } from 'socket.io';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { createWorkspaceBundle } from '../services/workspace-sync.service';

const router = Router();
router.use(authenticateToken);

// Retrieve the shared Socket.IO instance so REST-triggered mutations can broadcast realtime too.
function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.get('io');
}

// 1. GET /api/conversations - List conversations (Direct & Group)
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    const memberships = await prisma.direct_Conversation_Members.findMany({
      where: {
        user_id: userId,
        is_hidden: false,
      },
      include: {
        conversation: {
          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                workspace_type: true,
                jitsi_room_code: true,
                avatar_url: true,
              },
            },
            members: {
              include: {
                user: {
                  select: {
                    id: true,
                    full_name: true,
                    avatar_url: true,
                    role: true,
                    student_code: true,
                    instructor_code: true,
                    email: true,
                    department: true,
                  },
                },
              },
            },
            messages: {
              take: 1,
              orderBy: { sent_at: 'desc' },
              include: {
                user: { select: { id: true, full_name: true } },
              },
            },
          },
        },
      },
      orderBy: [
        { is_pinned: 'desc' },
        { conversation: { last_activity_at: 'desc' } },
      ],
    });

    const formatted = memberships.map((m) => {
      const conv = m.conversation;
      const otherMember = conv.members.find((other) => other.user_id !== userId);
      const lastMsg = conv.messages[0] || null;

      let title = conv.title;
      let avatarUrl = conv.avatar_url;

      if (conv.type === 'DIRECT') {
        title = otherMember?.user.full_name || 'Cuộc trò chuyện';
        avatarUrl = otherMember?.user.avatar_url || null;
      } else {
        if (!title) {
          title = conv.workspace?.name || 'Nhóm học tập';
        }
        if (!avatarUrl && conv.workspace?.avatar_url) {
          avatarUrl = conv.workspace.avatar_url;
        }
      }

      return {
        id: conv.id,
        type: conv.type,
        workspace_id: conv.workspace_id,
        workspace: conv.workspace || null,
        title,
        avatar_url: avatarUrl,
        otherUser: otherMember?.user || null,
        membersCount: conv.members.length,
        members: conv.members.map((mem) => ({
          role: mem.role,
          user: mem.user,
        })),
        is_pinned: m.is_pinned,
        is_muted: m.is_muted,
        lastMessage: lastMsg,
        lastActivityAt: conv.last_activity_at,
      };
    });

    res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error('Error fetching conversations:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 1.1. GET /api/conversations/users/search - Live search users
router.get('/users/search', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const q = ((req.query.q as string) || '').trim();

    if (!q) {
      const topUsers = await prisma.users.findMany({
        where: {
          id: { not: userId },
          is_locked: false,
        },
        take: 15,
        select: {
          id: true,
          full_name: true,
          email: true,
          role: true,
          avatar_url: true,
          student_code: true,
          instructor_code: true,
          department: true,
        },
        orderBy: { full_name: 'asc' },
      });
      return res.json({ success: true, data: topUsers });
    }

    const matchedUsers = await prisma.users.findMany({
      where: {
        id: { not: userId },
        is_locked: false,
        OR: [
          { full_name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { student_code: { contains: q, mode: 'insensitive' } },
          { instructor_code: { contains: q, mode: 'insensitive' } },
        ],
      },
      take: 20,
      select: {
        id: true,
        full_name: true,
        email: true,
        role: true,
        avatar_url: true,
        student_code: true,
        instructor_code: true,
        department: true,
      },
      orderBy: { full_name: 'asc' },
    });

    res.json({ success: true, data: matchedUsers });
  } catch (err: any) {
    console.error('Error searching users for conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. POST /api/conversations - Get or create 1-1 direct conversation
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { targetUserId, targetIdentifier } = req.body;

    let otherUserId = targetUserId;

    if (!otherUserId && targetIdentifier) {
      const found = await prisma.users.findFirst({
        where: {
          OR: [
            { email: targetIdentifier.trim() },
            { student_code: targetIdentifier.trim() },
            { instructor_code: targetIdentifier.trim() },
          ],
        },
        select: { id: true },
      });
      if (found) {
        otherUserId = found.id;
      }
    }

    if (!otherUserId) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp người nhận hợp lệ.' });
    }

    if (otherUserId === userId) {
      return res.status(400).json({ success: false, message: 'Không thể tạo cuộc trò chuyện với chính mình.' });
    }

    // Check if 1-1 conversation already exists
    const existingConv = await prisma.direct_Conversations.findFirst({
      where: {
        type: 'DIRECT',
        AND: [
          { members: { some: { user_id: userId } } },
          { members: { some: { user_id: otherUserId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, instructor_code: true },
            },
          },
        },
      },
    });

    if (existingConv) {
      return res.json({ success: true, data: existingConv });
    }

    // Create new 1-1 conversation
    const newConv = await prisma.direct_Conversations.create({
      data: {
        type: 'DIRECT',
        created_by: userId,
        members: {
          create: [
            { user_id: userId, role: 'OWNER' },
            { user_id: otherUserId, role: 'MEMBER' },
          ],
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, instructor_code: true },
            },
          },
        },
      },
    });

    res.status(201).json({ success: true, data: newConv });
  } catch (err: any) {
    console.error('Error creating 1-1 conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.1. POST /api/conversations/group - Create new Group Chat (with optional Workspace sync)
router.post('/group', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { title, avatar_url, memberIds, createWorkspace, courseId, description } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên nhóm chat.' });
    }

    const uniqueMemberIds: string[] = Array.from(new Set(Array.isArray(memberIds) ? memberIds : []));
    // Filter out current user from array if included
    const otherMembers = uniqueMemberIds.filter((id) => id !== userId);

    let workspaceId: string | null = null;

    // Optional: Synchronize with Collaborative Workspace
    if (createWorkspace) {
      // Reuse the course's existing workspace instead of creating a duplicate.
      const existingCourseWs = courseId
        ? await prisma.workspaces.findFirst({ where: { course_id: courseId, workspace_type: 'COURSE_GROUP' } })
        : null;

      if (existingCourseWs) {
        workspaceId = existingCourseWs.id;
      } else {
        const newWs = await createWorkspaceBundle({
          name: title.trim(),
          description: description || `Không gian cộng tác nhóm "${title.trim()}"`,
          courseId,
          createdBy: userId,
          memberIds: otherMembers,
        });
        workspaceId = newWs.id;
      }
    }

    // Create Group Conversation
    const newConv = await prisma.direct_Conversations.create({
      data: {
        type: 'GROUP',
        title: title.trim(),
        avatar_url: avatar_url || null,
        created_by: userId,
        workspace_id: workspaceId,
        members: {
          create: [
            { user_id: userId, role: 'OWNER' },
            ...otherMembers.map((id) => ({
              user_id: id,
              role: 'MEMBER' as const,
            })),
          ],
        },
      },
      include: {
        workspace: true,
        members: {
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, instructor_code: true },
            },
          },
        },
      },
    });

    // Create system message welcoming group
    await prisma.chat_Messages.create({
      data: {
        conversation_id: newConv.id,
        user_id: userId,
        type: 'SYSTEM',
        message: `${req.user!.full_name || 'Người dùng'} đã tạo nhóm chat "${title.trim()}".`,
      },
    });

    res.status(201).json({ success: true, data: newConv });
  } catch (err: any) {
    console.error('Error creating group conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.2. PUT /api/conversations/:id - Update group details
router.put('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { title, avatar_url } = req.body;

    const updated = await prisma.direct_Conversations.update({
      where: { id },
      data: {
        title: title ? title.trim() : undefined,
        avatar_url: avatar_url !== undefined ? avatar_url : undefined,
      },
      include: {
        workspace: true,
        members: {
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, instructor_code: true },
            },
          },
        },
      },
    });

    getIO(req)?.to(`conv:${id}`).emit('conversation_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.3. POST /api/conversations/:id/members - Add members to group
router.post('/:id/members', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { userIds } = req.body;

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Danh sách thành viên không hợp lệ.' });
    }

    const conv = await prisma.direct_Conversations.findUnique({
      where: { id },
      select: { id: true, workspace_id: true, type: true },
    });

    if (!conv) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
    }

    for (const uId of userIds) {
      await prisma.direct_Conversation_Members.upsert({
        where: {
          conversation_id_user_id: { conversation_id: id, user_id: uId },
        },
        create: {
          conversation_id: id,
          user_id: uId,
          role: 'MEMBER',
        },
        update: { is_hidden: false },
      });

      // If synced with workspace, add member to workspace as well
      if (conv.workspace_id) {
        await prisma.workspace_Members.upsert({
          where: {
            workspace_id_user_id: { workspace_id: conv.workspace_id, user_id: uId },
          },
          create: {
            workspace_id: conv.workspace_id,
            user_id: uId,
            role: 'MEMBER',
          },
          update: {},
        }).catch(() => {});
      }
    }

    getIO(req)?.to(`conv:${id}`).emit('conversation_members_added', { conversationId: id, userIds });

    res.json({ success: true, message: 'Thêm thành viên thành công.' });
  } catch (err: any) {
    console.error('Error adding members to conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.4. DELETE /api/conversations/:id/members/:targetUserId - Remove member / Leave group
router.delete('/:id/members/:targetUserId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const userId = req.user!.id;

    // Check permission: user leaving themselves OR owner removing someone
    const myMembership = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: userId } },
    });

    if (!myMembership) {
      return res.status(403).json({ success: false, message: 'Bạn không phải là thành viên.' });
    }

    if (userId !== targetUserId && myMembership.role !== 'OWNER' && myMembership.role !== 'DEPUTY') {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa thành viên này.' });
    }

    const conv = await prisma.direct_Conversations.findUnique({
      where: { id },
      select: { workspace_id: true },
    });

    await prisma.direct_Conversation_Members.delete({
      where: {
        conversation_id_user_id: { conversation_id: id, user_id: targetUserId },
      },
    });

    // If synced with a workspace, remove them from there too.
    if (conv?.workspace_id) {
      await prisma.workspace_Members.delete({
        where: { workspace_id_user_id: { workspace_id: conv.workspace_id, user_id: targetUserId } },
      }).catch(() => {});
      getIO(req)?.to(`workspace:${conv.workspace_id}`).emit('member_removed', { workspaceId: conv.workspace_id, userId: targetUserId });
    }

    getIO(req)?.to(`conv:${id}`).emit('conversation_member_removed', { conversationId: id, userId: targetUserId });

    res.json({ success: true, message: 'Đã xóa thành viên khỏi nhóm.' });
  } catch (err: any) {
    console.error('Error removing member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.5. POST /api/conversations/:id/link-workspace - Link or create workspace for group
router.post('/:id/link-workspace', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { workspaceId, createNew, courseId } = req.body;

    const conv = await prisma.direct_Conversations.findUnique({
      where: { id },
      include: { members: true },
    });

    if (!conv) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
    }

    let targetWsId = workspaceId;

    if (createNew) {
      // Reuse the course's existing workspace instead of creating a duplicate.
      const existingCourseWs = courseId
        ? await prisma.workspaces.findFirst({ where: { course_id: courseId, workspace_type: 'COURSE_GROUP' } })
        : null;

      if (existingCourseWs) {
        targetWsId = existingCourseWs.id;
      } else {
        const newWs = await createWorkspaceBundle({
          name: conv.title || 'Không Gian Cộng Tác Nhóm',
          description: 'Không gian cộng tác tự động đồng bộ từ nhóm chat',
          courseId,
          createdBy: userId,
          memberIds: conv.members.map((m) => m.user_id),
        });

        // Preserve each member's existing group-chat role (DEPUTY/MENTOR) in the new workspace.
        await Promise.all(
          conv.members
            .filter((m) => m.user_id !== userId && m.role && m.role !== 'MEMBER')
            .map((m) =>
              prisma.workspace_Members.update({
                where: { workspace_id_user_id: { workspace_id: newWs.id, user_id: m.user_id } },
                data: { role: m.role },
              }).catch(() => {})
            )
        );

        targetWsId = newWs.id;
      }
    }

    const updated = await prisma.direct_Conversations.update({
      where: { id },
      data: { workspace_id: targetWsId },
      include: { workspace: true },
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error linking workspace to conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.6. POST /api/conversations/:id/pin - Toggle pin conversation
router.post('/:id/pin', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    const member = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: userId } },
    });

    if (!member) {
      return res.status(404).json({ success: false, message: 'Thành viên không tìm thấy.' });
    }

    const updated = await prisma.direct_Conversation_Members.update({
      where: { id: member.id },
      data: { is_pinned: !member.is_pinned },
    });

    res.json({ success: true, is_pinned: updated.is_pinned });
  } catch (err: any) {
    console.error('Error toggling pin:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. GET /api/conversations/:id/messages - Message history
router.get('/:id/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const limit = parseInt(req.query.limit as string) || 60;
    const before = req.query.before as string;

    const where: any = {
      conversation_id: id,
    };

    if (before) {
      where.sent_at = { lt: new Date(before) };
    }

    const messages = await prisma.chat_Messages.findMany({
      where,
      take: limit,
      orderBy: { sent_at: 'desc' },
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

    res.json({ success: true, data: messages.reverse() });
  } catch (err: any) {
    console.error('Error fetching conversation messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. POST /api/conversations/:id/messages/:msgId/pin - Toggle pin message
router.post('/:id/messages/:msgId/pin', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { msgId } = req.params;

    const msg = await prisma.chat_Messages.findUnique({ where: { id: msgId } });
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tin nhắn.' });
    }

    const newPinned = !msg.is_pinned;
    const updated = await prisma.chat_Messages.update({
      where: { id: msgId },
      data: {
        is_pinned: newPinned,
        pinned_at: newPinned ? new Date() : null,
        pinned_by: newPinned ? userId : null,
      },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    getIO(req)?.to(`conv:${req.params.id}`).emit('message_pinned_banner', {
      ...updated,
      conversationId: req.params.id,
      workspaceId: null,
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error pinning message:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. DELETE /api/conversations/:id/messages/:msgId - Delete message (Soft delete)
router.delete('/:id/messages/:msgId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { msgId } = req.params;

    const msg = await prisma.chat_Messages.findUnique({ where: { id: msgId } });
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tin nhắn.' });
    }

    if (msg.user_id !== userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Bạn chỉ có thể thu hồi tin nhắn của chính mình.' });
    }

    const updated = await prisma.chat_Messages.update({
      where: { id: msgId },
      data: { is_deleted: true },
    });

    getIO(req)?.to(`conv:${req.params.id}`).emit('message_deleted', {
      messageId: msgId,
      conversationId: req.params.id,
      workspaceId: null,
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error deleting message:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. POST /api/conversations/:id/messages/:msgId/react - Toggle emoji reaction
router.post('/:id/messages/:msgId/react', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { msgId } = req.params;
    const { emoji } = req.body;

    if (!emoji) {
      return res.status(400).json({ success: false, message: 'Vui lòng cung cấp emoji.' });
    }

    const msg = await prisma.chat_Messages.findUnique({ where: { id: msgId } });
    if (!msg) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tin nhắn.' });
    }

    let reactions = (msg.reactions as Record<string, string[]>) || {};
    if (typeof reactions !== 'object' || Array.isArray(reactions)) reactions = {};

    const userList = reactions[emoji] || [];
    const index = userList.indexOf(userId);
    if (index > -1) {
      userList.splice(index, 1);
    } else {
      userList.push(userId);
    }
    reactions[emoji] = userList;

    const updated = await prisma.chat_Messages.update({
      where: { id: msgId },
      data: { reactions },
    });

    getIO(req)?.to(`conv:${req.params.id}`).emit('message_reaction_updated', {
      messageId: msgId,
      reactions: updated.reactions,
      conversationId: req.params.id,
      workspaceId: null,
    });

    res.json({ success: true, data: { messageId: msgId, reactions: updated.reactions } });
  } catch (err: any) {
    console.error('Error reacting to message:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. GET /api/conversations/:id/pinned-messages - List pinned messages
router.get('/:id/pinned-messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const pinnedMessages = await prisma.chat_Messages.findMany({
      where: {
        conversation_id: id,
        is_pinned: true,
        is_deleted: false,
      },
      orderBy: { pinned_at: 'desc' },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    res.json({ success: true, data: pinnedMessages });
  } catch (err: any) {
    console.error('Error fetching pinned messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. POST /api/conversations/:id/polls - Create poll
router.post('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { question, options, is_multiple_choice } = req.body;

    if (!question || !Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ success: false, message: 'Khảo sát cần có ít nhất 2 phương án lựa chọn.' });
    }

    const poll = await prisma.polls.create({
      data: {
        conversation_id: id,
        created_by: userId,
        question: question.trim(),
        is_multiple_choice: !!is_multiple_choice,
        options: {
          create: options.map((opt: string) => ({
            option_text: opt.trim(),
          })),
        },
      },
      include: {
        options: {
          include: { votes: true },
        },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    // Create a special message in chat referencing the poll
    const pollMsg = await prisma.chat_Messages.create({
      data: {
        conversation_id: id,
        user_id: userId,
        type: 'POLL',
        message: `📊 Bình chọn: ${question.trim()}`,
      },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true } },
      },
    });

    getIO(req)?.to(`conv:${id}`).emit('new_message', pollMsg);
    getIO(req)?.to(`conv:${id}`).emit('poll_created', { poll, conversationId: id });

    res.status(201).json({ success: true, data: { poll, message: pollMsg } });
  } catch (err: any) {
    console.error('Error creating poll:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9. POST /api/conversations/polls/:pollId/vote - Cast/toggle vote on poll
router.post('/polls/:pollId/vote', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { pollId } = req.params;
    const { optionId } = req.body;

    if (!optionId) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn phương án.' });
    }

    const existingVote = await prisma.poll_Votes.findUnique({
      where: {
        option_id_user_id: { option_id: optionId, user_id: userId },
      },
    });

    if (existingVote) {
      await prisma.poll_Votes.delete({ where: { id: existingVote.id } });
    } else {
      await prisma.poll_Votes.create({
        data: { option_id: optionId, user_id: userId },
      });
    }

    const updatedPoll = await prisma.polls.findUnique({
      where: { id: pollId },
      include: {
        options: {
          include: {
            votes: { select: { user_id: true } },
          },
        },
        creator: { select: { id: true, full_name: true } },
      },
    });

    if (updatedPoll) {
      const room = updatedPoll.workspace_id
        ? `workspace:${updatedPoll.workspace_id}`
        : updatedPoll.conversation_id
        ? `conv:${updatedPoll.conversation_id}`
        : null;
      if (room) {
        getIO(req)?.to(room).emit('poll_results_updated', { poll: updatedPoll });
      }
    }

    res.json({ success: true, data: updatedPoll });
  } catch (err: any) {
    console.error('Error voting on poll:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 10. GET /api/conversations/:id/polls - List polls in conversation
router.get('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const polls = await prisma.polls.findMany({
      where: { conversation_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        options: {
          include: {
            votes: { select: { user_id: true } },
          },
        },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    res.json({ success: true, data: polls });
  } catch (err: any) {
    console.error('Error fetching polls:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
