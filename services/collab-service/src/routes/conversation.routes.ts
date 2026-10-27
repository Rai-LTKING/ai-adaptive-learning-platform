import { Router, Response } from 'express';
import { revokeRoomAccess } from '../services/room-access';
import { directorySearch, directorySelect } from '../services/user-directory';
import { Server } from 'socket.io';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { createNotification } from '../services/notification.service';
import { publishCollabEvent } from '../rabbitmq';
import { canAccessConversation, canAccessRoom } from '../services/access.service';
import { checkVote, isValidReaction, MAX_DISTINCT_REACTIONS } from '../services/poll-rules';
import { messagePage } from '../services/message-page';

const router = Router();
router.use(authenticateToken);

// Retrieve the shared Socket.IO instance so REST-triggered mutations can broadcast realtime too.
function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.get('io');
}

// A user who can manage a group conversation's membership/settings: OWNER, DEPUTY, or admin.
async function getConversationManagerContext(conversationId: string, userId: string, userRole: string) {
  const conversation = await prisma.direct_Conversations.findUnique({ where: { id: conversationId } });
  if (!conversation) return { conversation: null, membership: null, isManager: false };

  const membership = await prisma.direct_Conversation_Members.findUnique({
    where: { conversation_id_user_id: { conversation_id: conversationId, user_id: userId } },
  });

  const isManager = userRole === 'ADMIN' || membership?.role === 'OWNER' || membership?.role === 'DEPUTY';

  return { conversation, membership, isManager };
}

// Notify every OWNER/DEPUTY of a group conversation about a pending join request.
async function notifyConversationManagers(
  req: AuthenticatedRequest,
  conversationId: string,
  params: { title: string; message: string; type: any; linkUrl?: string }
) {
  const managers = await prisma.direct_Conversation_Members.findMany({
    where: { conversation_id: conversationId, role: { in: ['OWNER', 'DEPUTY'] }, status: 'ACTIVE' },
    select: { user_id: true },
  });

  const io = getIO(req);
  await Promise.all(managers.map((m) => createNotification(io, { userId: m.user_id, ...params })));
}

/**
 * When the OWNER of a group leaves/is removed, promote a DEPUTY (earliest joined) to OWNER
 * so the group is never left leaderless. Falls back to the earliest-joined MEMBER if there's
 * no DEPUTY. No-ops if the departing member wasn't the OWNER, or nobody else is left.
 */
async function promoteReplacementLeaderIfNeeded(conversationId: string, departingUserId: string) {
  const departing = await prisma.direct_Conversation_Members.findUnique({
    where: { conversation_id_user_id: { conversation_id: conversationId, user_id: departingUserId } },
  });
  if (!departing || departing.role !== 'OWNER') return null;

  const deputy = await prisma.direct_Conversation_Members.findFirst({
    where: { conversation_id: conversationId, role: 'DEPUTY', status: 'ACTIVE', user_id: { not: departingUserId } },
    orderBy: { joined_at: 'asc' },
  });
  const successor =
    deputy ||
    (await prisma.direct_Conversation_Members.findFirst({
      where: { conversation_id: conversationId, status: 'ACTIVE', user_id: { not: departingUserId } },
      orderBy: { joined_at: 'asc' },
    }));

  if (!successor) return null;

  return prisma.direct_Conversation_Members.update({
    where: { id: successor.id },
    data: { role: 'OWNER' },
    include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
  });
}

/** Tin mới nhất của từng cuộc trò chuyện (kèm người gửi), 2 truy vấn cho mọi cuộc. */
async function latestMessages(conversationIds: string[]) {
  const result = new Map<string, Awaited<ReturnType<typeof loadMessages>>[number]>();
  if (!conversationIds.length) return result;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT DISTINCT ON (conversation_id) id
    FROM chat_messages
    WHERE conversation_id IN (${Prisma.join(conversationIds)})
    ORDER BY conversation_id, sent_at DESC`;
  for (const message of await loadMessages(rows.map((row) => row.id))) {
    if (message.conversation_id) result.set(message.conversation_id, message);
  }
  return result;
}

function loadMessages(ids: string[]) {
  if (!ids.length) return Promise.resolve([]);
  return prisma.chat_Messages.findMany({
    where: { id: { in: ids } },
    include: { user: { select: { id: true, full_name: true } } },
  });
}

// 1. GET /api/conversations - List conversations (Direct & Group)
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    const memberships = await prisma.direct_Conversation_Members.findMany({
      where: {
        user_id: userId,
        is_hidden: false,
        status: 'ACTIVE',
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
          },
        },
      },
      orderBy: [
        { is_pinned: 'desc' },
        { conversation: { last_activity_at: 'desc' } },
      ],
    });

    // Tin cuối của mọi cuộc trò chuyện bằng một truy vấn DISTINCT ON (dùng index conversation_id, sent_at).
    // `messages: { take: 1 }` lồng nhau khiến Prisma đọc TOÀN BỘ tin của mọi cuộc rồi mới cắt trong bộ nhớ.
    const lastMessages = await latestMessages(memberships.map((m) => m.conversation_id));

    const formatted = memberships.map((m) => {
      const conv = m.conversation;
      const otherMember = conv.members.find((other) => other.user_id !== userId);
      const lastMsg = lastMessages.get(conv.id) ?? null;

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
        membersCount: conv.members.filter((mem) => mem.status === 'ACTIVE').length,
        members: conv.members
          .filter((mem) => mem.status === 'ACTIVE')
          .map((mem) => ({
            id: mem.id,
            user_id: mem.user_id,
            role: mem.role,
            status: mem.status,
            user: mem.user,
          })),
        is_approval_required: conv.is_approval_required,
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
    const role = req.user!.role;
    const q = ((req.query.q as string) || '').trim().slice(0, 100);
    const select = directorySelect(role);

    if (!q) {
      const topUsers = await prisma.users.findMany({
        where: {
          id: { not: userId },
          is_locked: false,
        },
        take: 15,
        select,
        orderBy: { full_name: 'asc' },
      });
      return res.json({ success: true, data: topUsers });
    }

    const matchedUsers = await prisma.users.findMany({
      where: {
        id: { not: userId },
        is_locked: false,
        OR: directorySearch(role, q),
      },
      take: 20,
      select,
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
      // Re-opening a chat you'd hidden ("delete conversation") or archived un-hides it,
      // matching how Messenger/Zalo resurface a chat when you search the person and message again.
      const myMembership = existingConv.members.find((m) => m.user_id === userId);
      if (myMembership?.is_hidden) {
        await prisma.direct_Conversation_Members.update({
          where: { id: myMembership.id },
          data: { is_hidden: false },
        });
        myMembership.is_hidden = false;
      }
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

    // Neither side's socket has ever joined conv:{id} — it didn't exist yet when they last
    // connected, and join_conversation is only ever called by the client for a conversation
    // it already knows about (this frontend never calls it for a freshly-created one). Join
    // both users' live sockets server-side, and tell the *other* user's client the
    // conversation now exists, so their sidebar and the very first message they get here
    // don't require a page refresh to show up.
    const io = getIO(req);
    io?.in(`user:${userId}`).socketsJoin(`conv:${newConv.id}`);
    io?.in(`user:${otherUserId}`).socketsJoin(`conv:${newConv.id}`);
    io?.to(`user:${otherUserId}`).emit('conversation_created', newConv);

    res.status(201).json({ success: true, data: newConv });
  } catch (err: any) {
    console.error('Error creating 1-1 conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.1. POST /api/conversations/group - Create new Group Chat (always a plain chat-only group)
//
// Business rule: a group chat created from /messages is NEVER linked to a Collaborative
// Workspace — that link only ever gets created in the other direction, when a Workspace is
// created (see workspace.routes.ts POST / and its `syncChat` flag). This keeps "plain group
// chat" and "workspace-synced group chat" unambiguous: the workspace is always the source.
router.post('/group', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { title, avatar_url, memberIds } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập tên nhóm chat.' });
    }

    const uniqueMemberIds: string[] = Array.from(new Set(Array.isArray(memberIds) ? memberIds : []));
    // Filter out current user from array if included
    const otherMembers = uniqueMemberIds.filter((id) => id !== userId);

    // Create Group Conversation — never linked to a Workspace (see note above).
    const newConv = await prisma.direct_Conversations.create({
      data: {
        type: 'GROUP',
        title: title.trim(),
        avatar_url: avatar_url || null,
        created_by: userId,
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

    // Same reasoning as the 1-1 case: the creator's own sockets (this same request may not be
    // their only open tab/device) and every other member's live sockets all need to join the
    // brand-new conv:{id} room, and each other member's client needs to know this group now
    // exists, without waiting for a manual refresh.
    const io = getIO(req);
    io?.in(`user:${userId}`).socketsJoin(`conv:${newConv.id}`);
    for (const memberId of otherMembers) {
      io?.in(`user:${memberId}`).socketsJoin(`conv:${newConv.id}`);
      io?.to(`user:${memberId}`).emit('conversation_created', newConv);
      await createNotification(io, {
        userId: memberId,
        title: 'Bạn được thêm vào nhóm chat mới',
        message: `${req.user!.full_name || 'Người dùng'} đã thêm bạn vào nhóm "${title.trim()}".`,
        type: 'WORKSPACE_INVITE',
        linkUrl: `/messages?conversation=${newConv.id}`,
      });
    }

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
    const { title, avatar_url, isApprovalRequired } = req.body;

    const { conversation, isManager } = await getConversationManagerContext(id, req.user!.id, req.user!.role);
    if (!conversation) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
    }
    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng hoặc Nhóm phó mới có thể thay đổi cài đặt nhóm.' });
    }

    // A chat synced to a COURSE_GROUP workspace mirrors that workspace's identity — its name
    // comes from the course, not from chat settings, so renaming/re-avataring it here would
    // silently desync it from the workspace it represents. Chats linked to a self-created
    // workspace (ASSIGNMENT_TEAM/STUDY_POD) or not linked to any workspace can still be edited.
    if ((title !== undefined || avatar_url !== undefined) && conversation!.workspace_id) {
      const linkedWorkspace = await prisma.workspaces.findUnique({
        where: { id: conversation!.workspace_id },
        select: { workspace_type: true },
      });
      if (linkedWorkspace?.workspace_type === 'COURSE_GROUP') {
        return res.status(403).json({
          success: false,
          message: 'Không thể đổi tên/ảnh đại diện của nhóm chat được đồng bộ từ khóa học.',
        });
      }
    }

    const updated = await prisma.direct_Conversations.update({
      where: { id },
      data: {
        title: title ? title.trim() : undefined,
        avatar_url: avatar_url !== undefined ? avatar_url : undefined,
        is_approval_required: isApprovalRequired !== undefined ? !!isApprovalRequired : undefined,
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
    const requesterId = req.user!.id;
    const { userIds } = req.body;

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Danh sách thành viên không hợp lệ.' });
    }

    const conv = await prisma.direct_Conversations.findUnique({
      where: { id },
      select: { id: true, workspace_id: true, type: true, title: true, is_approval_required: true },
    });

    if (!conv) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy cuộc trò chuyện.' });
    }

    const { isManager } = await getConversationManagerContext(id, requesterId, req.user!.role);
    const requesterMembership = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: requesterId } },
    });
    if (!requesterMembership && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Bạn không phải là thành viên của nhóm này.' });
    }

    const requiresApproval = conv.is_approval_required && !isManager;
    const addedMembers: any[] = [];

    for (const uId of userIds) {
      const member = await prisma.direct_Conversation_Members.upsert({
        where: {
          conversation_id_user_id: { conversation_id: id, user_id: uId },
        },
        create: {
          conversation_id: id,
          user_id: uId,
          role: 'MEMBER',
          status: requiresApproval ? 'PENDING_APPROVAL' : 'ACTIVE',
        },
        update: requiresApproval ? {} : { is_hidden: false, status: 'ACTIVE' },
        include: { user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } } },
      });
      addedMembers.push(member);

      if (requiresApproval) continue;

      // If synced with workspace, add member to workspace as well and push it live to anyone
      // with the workspace page open (mirrors the workspace-side member-add emits).
      if (conv.workspace_id) {
        const wsMember = await prisma.workspace_Members
          .upsert({
            where: {
              workspace_id_user_id: { workspace_id: conv.workspace_id, user_id: uId },
            },
            create: {
              workspace_id: conv.workspace_id,
              user_id: uId,
              role: 'MEMBER',
            },
            update: {},
            include: { user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } } },
          })
          .catch(() => null);
        if (wsMember) {
          getIO(req)?.to(`workspace:${conv.workspace_id}`).emit('member_added', wsMember);
        }
      }
    }

    if (requiresApproval) {
      const requesterName = req.user!.full_name || 'Một thành viên';
      await notifyConversationManagers(req, id, {
        title: 'Yêu cầu thêm thành viên mới',
        message: `${requesterName} muốn thêm thành viên mới vào nhóm "${conv.title || ''}", đang chờ được duyệt.`,
        type: 'WORKSPACE_JOIN_REQUEST',
        linkUrl: `/messages?conversation=${id}`,
      });
    } else {
      getIO(req)?.to(`conv:${id}`).emit('conversation_members_added', { conversationId: id, userIds });
      await Promise.all(
        addedMembers.map((m) =>
          createNotification(getIO(req), {
            userId: m.user_id,
            title: 'Bạn đã được thêm vào nhóm chat',
            message: `Bạn vừa được thêm vào nhóm "${conv.title || ''}".`,
            type: 'WORKSPACE_INVITE',
            linkUrl: `/messages?conversation=${id}`,
          })
        )
      );
    }

    const updatedConv = await prisma.direct_Conversations.findUnique({
      where: { id },
      include: {
        workspace: true,
        members: {
          include: {
            user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, instructor_code: true } },
          },
        },
      },
    });

    res.json({
      success: true,
      message: requiresApproval ? 'Yêu cầu đang chờ được duyệt.' : 'Thêm thành viên thành công.',
      pendingApproval: requiresApproval,
      data: updatedConv,
    });
  } catch (err: any) {
    console.error('Error adding members to conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.3.1. GET /api/conversations/:id/members/pending - List pending join requests (managers only)
router.get('/:id/members/pending', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { isManager } = await getConversationManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xem danh sách chờ duyệt.' });
    }

    const pending = await prisma.direct_Conversation_Members.findMany({
      where: { conversation_id: id, status: 'PENDING_APPROVAL' },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true, email: true } },
      },
      orderBy: { joined_at: 'asc' },
    });

    res.json({ success: true, data: pending });
  } catch (err: any) {
    console.error('Error fetching pending conversation members:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.3.2. POST /api/conversations/:id/members/:targetUserId/approve
router.post('/:id/members/:targetUserId/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const { isManager, conversation } = await getConversationManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền duyệt thành viên.' });
    }

    const updated = await prisma.direct_Conversation_Members.update({
      where: { conversation_id_user_id: { conversation_id: id, user_id: targetUserId } },
      data: { status: 'ACTIVE', is_hidden: false },
      include: { user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } } },
    });

    // Keep the linked workspace's membership in sync, if any, and push it live too.
    if (conversation?.workspace_id) {
      const wsMember = await prisma.workspace_Members
        .upsert({
          where: { workspace_id_user_id: { workspace_id: conversation.workspace_id, user_id: targetUserId } },
          create: { workspace_id: conversation.workspace_id, user_id: targetUserId, role: 'MEMBER' },
          update: {},
          include: { user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } } },
        })
        .catch(() => null);
      if (wsMember) {
        getIO(req)?.to(`workspace:${conversation.workspace_id}`).emit('member_added', wsMember);
      }
    }

    getIO(req)?.to(`conv:${id}`).emit('conversation_members_added', { conversationId: id, userIds: [targetUserId] });
    await createNotification(getIO(req), {
      userId: targetUserId,
      title: 'Yêu cầu tham gia nhóm đã được duyệt! 🎉',
      message: `Bạn đã được chấp nhận vào nhóm "${conversation?.title || ''}".`,
      type: 'WORKSPACE_MEMBER_APPROVED',
      linkUrl: `/messages?conversation=${id}`,
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error approving conversation member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.3.3. POST /api/conversations/:id/members/:targetUserId/reject
router.post('/:id/members/:targetUserId/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const { isManager } = await getConversationManagerContext(id, req.user!.id, req.user!.role);

    if (!isManager) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền từ chối thành viên.' });
    }

    await prisma.direct_Conversation_Members.delete({
      where: { conversation_id_user_id: { conversation_id: id, user_id: targetUserId } },
    });

    res.json({ success: true, message: 'Đã từ chối yêu cầu tham gia nhóm.' });
  } catch (err: any) {
    console.error('Error rejecting conversation member:', err);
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

    // If the OWNER is leaving/being removed, promote a DEPUTY (or earliest member) first,
    // so the group is never left without a leader.
    const promoted = await promoteReplacementLeaderIfNeeded(id, targetUserId);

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
      revokeRoomAccess(getIO(req), targetUserId, [`workspace:${conv.workspace_id}`]);

      if (promoted) {
        await prisma.workspace_Members.update({
          where: { workspace_id_user_id: { workspace_id: conv.workspace_id, user_id: promoted.user_id } },
          data: { role: 'OWNER' },
        }).catch(() => {});
      }
    }

    if (promoted) {
      getIO(req)?.to(`conv:${id}`).emit('conversation_member_role_changed', promoted);
      if (conv?.workspace_id) {
        getIO(req)?.to(`workspace:${conv.workspace_id}`).emit('member_role_changed', { ...promoted, workspace_id: conv.workspace_id });
      }
      await createNotification(getIO(req), {
        userId: promoted.user_id,
        title: 'Bạn đã trở thành Nhóm trưởng',
        message: 'Nhóm trưởng cũ đã rời nhóm. Bạn được tự động chỉ định làm Nhóm trưởng mới.',
        type: 'WORKSPACE_MEMBER_APPROVED',
        linkUrl: `/messages?conversation=${id}`,
      });
    }

    getIO(req)?.to(`conv:${id}`).emit('conversation_member_removed', { conversationId: id, userId: targetUserId });
    revokeRoomAccess(getIO(req), targetUserId, [`conv:${id}`]);

    res.json({ success: true, message: 'Đã xóa thành viên khỏi nhóm.' });
  } catch (err: any) {
    console.error('Error removing member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.4.1. PUT /api/conversations/:id/members/:targetUserId/role - Change member role (cấp quyền)
router.put('/:id/members/:targetUserId/role', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const { role } = req.body;

    const requesterMembership = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: req.user!.id } },
    });

    // Only OWNER (or admin) can change roles — DEPUTY cannot promote/demote others.
    if (!requesterMembership || (requesterMembership.role !== 'OWNER' && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng mới có thể thay đổi vai trò thành viên.' });
    }

    if (!['DEPUTY', 'MEMBER', 'MENTOR'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Vai trò không hợp lệ.' });
    }

    const updated = await prisma.direct_Conversation_Members.update({
      where: { conversation_id_user_id: { conversation_id: id, user_id: targetUserId } },
      data: { role },
      include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
    });

    const conv = await prisma.direct_Conversations.findUnique({ where: { id }, select: { workspace_id: true } });
    let linkedWorkspaceMember: any = null;
    if (conv?.workspace_id) {
      linkedWorkspaceMember = await prisma.workspace_Members.update({
        where: { workspace_id_user_id: { workspace_id: conv.workspace_id, user_id: targetUserId } },
        data: { role },
      }).catch(() => null);
    }

    // Push a live update to BOTH surfaces — whichever side (workspace page or /messages)
    // triggered this, the other should update without needing a refresh.
    getIO(req)?.to(`conv:${id}`).emit('conversation_member_role_changed', updated);
    if (linkedWorkspaceMember) {
      getIO(req)?.to(`workspace:${linkedWorkspaceMember.workspace_id}`).emit('member_role_changed', linkedWorkspaceMember);
    }

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error changing conversation member role:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.4.2. DELETE /api/conversations/:id - Delete entire group chat (OWNER only)
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const membership = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: req.user!.id } },
    });

    if (!membership || (membership.role !== 'OWNER' && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng mới có thể xóa nhóm chat.' });
    }

    getIO(req)?.to(`conv:${id}`).emit('conversation_deleted', { conversationId: id });

    // Chat_Messages/Direct_Conversation_Members/Polls all cascade on Direct_Conversations delete.
    await prisma.direct_Conversations.delete({ where: { id } });

    res.json({ success: true, message: 'Đã xóa nhóm chat.' });
  } catch (err: any) {
    console.error('Error deleting conversation:', err);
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

    // Per-user setting — sync to this user's other open tabs/devices, not the whole conversation.
    getIO(req)?.to(`user:${userId}`).emit('conversation_setting_updated', { conversationId: id, is_pinned: updated.is_pinned });

    res.json({ success: true, is_pinned: updated.is_pinned });
  } catch (err: any) {
    console.error('Error toggling pin:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.6.1. POST /api/conversations/:id/mute - Toggle notification mute for self
router.post('/:id/mute', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { muteUntil } = req.body;

    const member = await prisma.direct_Conversation_Members.findUnique({
      where: { conversation_id_user_id: { conversation_id: id, user_id: userId } },
    });

    if (!member) {
      return res.status(404).json({ success: false, message: 'Thành viên không tìm thấy.' });
    }

    const updated = await prisma.direct_Conversation_Members.update({
      where: { id: member.id },
      data: {
        is_muted: !member.is_muted,
        mute_until: !member.is_muted && muteUntil ? new Date(muteUntil) : null,
      },
    });

    getIO(req)?.to(`user:${userId}`).emit('conversation_setting_updated', {
      conversationId: id,
      is_muted: updated.is_muted,
      mute_until: updated.mute_until,
    });

    res.json({ success: true, is_muted: updated.is_muted, mute_until: updated.mute_until });
  } catch (err: any) {
    console.error('Error toggling mute:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.6.2. POST /api/conversations/:id/hide - Hide a conversation from my list (recoverable)
// Reopening it (e.g. searching the person's name again for a 1-1 chat) un-hides it automatically.
router.post('/:id/hide', async (req: AuthenticatedRequest, res: Response) => {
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
      data: { is_hidden: !member.is_hidden, deleted_before_at: !member.is_hidden ? new Date() : member.deleted_before_at },
    });

    getIO(req)?.to(`user:${userId}`).emit('conversation_setting_updated', { conversationId: id, is_hidden: updated.is_hidden });

    res.json({ success: true, is_hidden: updated.is_hidden });
  } catch (err: any) {
    console.error('Error toggling hide:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2.6.3. GET /api/conversations/hidden/list - List conversations I've hidden (so they can be reopened)
router.get('/hidden/list', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    const memberships = await prisma.direct_Conversation_Members.findMany({
      where: { user_id: userId, is_hidden: true, status: 'ACTIVE' },
      include: {
        conversation: {
          include: {
            members: { include: { user: { select: { id: true, full_name: true, avatar_url: true } } } },
          },
        },
      },
      orderBy: { conversation: { last_activity_at: 'desc' } },
    });

    const formatted = memberships.map((m) => {
      const conv = m.conversation;
      const otherMember = conv.members.find((other) => other.user_id !== userId);
      const title = conv.type === 'DIRECT' ? otherMember?.user.full_name || 'Cuộc trò chuyện' : conv.title || 'Nhóm học tập';
      const avatarUrl = conv.type === 'DIRECT' ? otherMember?.user.avatar_url : conv.avatar_url;
      return { id: conv.id, type: conv.type, title, avatar_url: avatarUrl };
    });

    res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error('Error fetching hidden conversations:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. GET /api/conversations/:id/messages - Message history
router.get('/:id/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    // Chỉ thành viên ACTIVE mới đọc được lịch sử (trước đây ai đăng nhập cũng đọc được nếu biết id).
    if (!(await canAccessConversation(id, req.user!.id))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }
    const { take, cursor } = messagePage(req.query);

    const where: any = {
      conversation_id: id,
      NOT: { deleted_for_ids: { has: req.user!.id } },
      ...(cursor ?? {}),
    };

    const messages = await prisma.chat_Messages.findMany({
      where,
      take,
      orderBy: [{ sent_at: 'desc' }, { id: 'desc' }],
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
    if (!msg || msg.is_deleted) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tin nhắn.' });
    }
    if (!(await canAccessRoom(msg, req.user!))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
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

    const pinPayload = { ...updated, conversationId: updated.conversation_id, workspaceId: updated.workspace_id };
    const io = getIO(req);
    if (updated.workspace_id) io?.to(`workspace:${updated.workspace_id}`).emit('message_pinned_banner', pinPayload);
    if (updated.conversation_id) io?.to(`conv:${updated.conversation_id}`).emit('message_pinned_banner', pinPayload);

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

    const deletePayload = { messageId: msgId, conversationId: updated.conversation_id, workspaceId: updated.workspace_id };
    const io = getIO(req);
    if (updated.workspace_id) io?.to(`workspace:${updated.workspace_id}`).emit('message_deleted', deletePayload);
    if (updated.conversation_id) io?.to(`conv:${updated.conversation_id}`).emit('message_deleted', deletePayload);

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

    if (!isValidReaction(emoji)) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn một biểu tượng cảm xúc.' });
    }

    const msg = await prisma.chat_Messages.findUnique({ where: { id: msgId } });
    if (!msg || msg.is_deleted) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tin nhắn.' });
    }
    if (!(await canAccessRoom(msg, req.user!))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }

    let reactions = (msg.reactions as Record<string, string[]>) || {};
    if (typeof reactions !== 'object' || Array.isArray(reactions)) reactions = {};
    if (!reactions[emoji] && Object.keys(reactions).length >= MAX_DISTINCT_REACTIONS) {
      return res.status(400).json({ success: false, message: 'Tin nhắn đã có quá nhiều loại cảm xúc.' });
    }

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

    const reactPayload = {
      messageId: msgId,
      reactions: updated.reactions,
      conversationId: updated.conversation_id,
      workspaceId: updated.workspace_id,
    };
    const io = getIO(req);
    if (updated.workspace_id) io?.to(`workspace:${updated.workspace_id}`).emit('message_reaction_updated', reactPayload);
    if (updated.conversation_id) io?.to(`conv:${updated.conversation_id}`).emit('message_reaction_updated', reactPayload);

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
    if (!(await canAccessConversation(id, req.user!.id))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }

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

// 7.1. GET /api/conversations/:id/media - Paginated shared media (images/videos/files/links)
router.get('/:id/media', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!(await canAccessConversation(id, req.user!.id))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }
    const category = String(req.query.category || 'images');
    const limit = Math.min(parseInt(req.query.limit as string, 10) || 30, 60);
    const before = req.query.before as string;

    const where: any = { conversation_id: id, is_deleted: false };
    if (before) where.sent_at = { lt: new Date(before) };

    if (category === 'images') {
      where.type = 'IMAGE';
    } else if (category === 'videos') {
      where.type = 'FILE';
      where.mime_type = { startsWith: 'video/' };
    } else if (category === 'files') {
      where.type = 'FILE';
      where.NOT = { mime_type: { startsWith: 'video/' } };
    } else if (category === 'links') {
      where.type = 'TEXT';
      where.message = { contains: 'http' };
    } else {
      return res.status(400).json({ success: false, message: 'Danh mục không hợp lệ.' });
    }

    const items = await prisma.chat_Messages.findMany({
      where,
      take: limit,
      orderBy: { sent_at: 'desc' },
      include: { user: { select: { id: true, full_name: true, avatar_url: true } } },
    });

    res.json({
      success: true,
      data: items,
      nextCursor: items.length === limit ? items[items.length - 1].sent_at : null,
    });
  } catch (err: any) {
    console.error('Error fetching conversation media:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. POST /api/conversations/:id/polls - Create poll
router.post('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { question, options, is_multiple_choice } = req.body;

    if (!(await canAccessConversation(id, userId))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }
    const cleanOptions = Array.isArray(options) ? options.map((opt: unknown) => String(opt ?? '').trim().slice(0, 255)).filter(Boolean) : [];
    if (typeof question !== 'string' || !question.trim() || cleanOptions.length < 2 || cleanOptions.length > 10) {
      return res.status(400).json({ success: false, message: 'Bình chọn cần câu hỏi và 2–10 phương án.' });
    }

    const poll = await prisma.polls.create({
      data: {
        conversation_id: id,
        created_by: userId,
        question: question.trim().slice(0, 255),
        is_multiple_choice: !!is_multiple_choice,
        options: {
          create: cleanOptions.map((opt: string) => ({
            option_text: opt,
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

    if (!optionId || typeof optionId !== 'string') {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn phương án.' });
    }

    const [poll, option] = await Promise.all([
      prisma.polls.findUnique({ where: { id: pollId }, select: { id: true, workspace_id: true, conversation_id: true, is_closed: true, expires_at: true, is_multiple_choice: true } }),
      prisma.poll_Options.findUnique({ where: { id: optionId }, select: { poll_id: true } }),
    ]);
    const check = checkVote({ pollId, poll, optionPollId: option?.poll_id ?? null });
    if (!check.ok) {
      return res.status(check.status).json({ success: false, message: check.message });
    }
    if (!(await canAccessRoom(poll, req.user!))) {
      return res.status(403).json({ success: false, message: 'Bạn không thuộc nhóm của bình chọn này.' });
    }

    // Bỏ phiếu và gỡ phiếu cũ (bình chọn một lựa chọn) trong cùng giao dịch: không để một người có 2 phiếu.
    const existingVote = await prisma.$transaction(async (tx) => {
      const current = await tx.poll_Votes.findUnique({
        where: {
          option_id_user_id: { option_id: optionId, user_id: userId },
        },
      });
      if (current) {
        await tx.poll_Votes.delete({ where: { id: current.id } });
        return current;
      }
      if (!poll!.is_multiple_choice) {
        await tx.poll_Votes.deleteMany({ where: { user_id: userId, option: { poll_id: pollId } } });
      }
      await tx.poll_Votes.create({
        data: { option_id: optionId, user_id: userId },
      });
      return null;
    });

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

    if (updatedPoll && !existingVote && updatedPoll.workspace_id) {
      void publishCollabEvent('POLL_VOTED', { userId, workspaceId: updatedPoll.workspace_id, entityId: updatedPoll.id });
    }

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
    if (!(await canAccessConversation(id, req.user!.id))) {
      return res.status(403).json({ success: false, message: 'Bạn không phải thành viên của cuộc trò chuyện này.' });
    }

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
