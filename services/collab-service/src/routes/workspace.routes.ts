import { Router, Response } from 'express';
import { Server } from 'socket.io';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';

const router = Router();
router.use(authenticateToken);

// Retrieve the shared Socket.IO instance so REST-triggered mutations can broadcast realtime too.
function getIO(req: AuthenticatedRequest): Server | undefined {
  return req.app.get('io');
}

// ─────────────────────────────────────────────────────────
// 1. GET /api/workspaces — List workspaces user belongs to
// ─────────────────────────────────────────────────────────
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { courseId } = req.query;

    const whereCondition: any = {
      OR: [
        { members: { some: { user_id: userId } } },
        { created_by: userId },
      ],
      is_archived: false,
    };

    if (courseId) {
      whereCondition.course_id = String(courseId);
    }

    const workspaces = await prisma.workspaces.findMany({
      where: whereCondition,
      include: {
        course: { select: { id: true, title: true, course_code: true } },
        assignment: { select: { id: true, title: true, due_date: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
        members: {
          include: {
            user: { select: { id: true, full_name: true, avatar_url: true, role: true } },
          },
        },
        _count: { select: { members: true, tasks: true, notes: true } },
      },
      orderBy: { updated_at: 'desc' },
    });

    res.json({ success: true, data: workspaces });
  } catch (err: any) {
    console.error('Error fetching workspaces:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 2. POST /api/workspaces — Create a new workspace
// ─────────────────────────────────────────────────────────
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { name, description, courseId, assignmentId, workspaceType, memberIds } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Tên nhóm học tập là bắt buộc.' });
    }

    const randomRoomCode = `lms-${Math.random().toString(36).substring(2, 9)}`;

    const newWorkspace = await prisma.workspaces.create({
      data: {
        name: name.trim(),
        description: description?.trim() || null,
        course_id: courseId || null,
        assignment_id: assignmentId || null,
        workspace_type: workspaceType || 'COURSE_GROUP',
        created_by: userId,
        jitsi_room_code: randomRoomCode,
        members: {
          create: { user_id: userId, role: 'OWNER' },
        },
        channels: {
          create: {
            name: 'chung',
            description: 'Kênh thảo luận chung của nhóm',
            type: 'TEXT',
            is_default: true,
          },
        },
        canvas: {
          create: {
            title: `Bảng trắng - ${name.trim()}`,
            canvas_data: { objects: [], version: '1.0' },
            last_modified_by: userId,
          },
        },
        notes: {
          create: {
            author_id: userId,
            title: 'Ghi chú & Kế hoạch học tập',
            content: '<h2>Chào mừng đến với Không gian Cộng tác Nhóm!</h2><p>Cùng nhau ghi lại mục tiêu và phân công công việc tại đây.</p>',
          },
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, full_name: true, avatar_url: true } },
          },
        },
        channels: true,
        canvas: true,
        notes: true,
      },
    });

    // Add initial members if provided
    if (Array.isArray(memberIds) && memberIds.length > 0) {
      const extraMembers = memberIds
        .filter((id: string) => id !== userId)
        .map((id: string) => ({
          workspace_id: newWorkspace.id,
          user_id: id,
          role: 'MEMBER' as const,
        }));

      if (extraMembers.length > 0) {
        await prisma.workspace_Members.createMany({
          data: extraMembers,
          skipDuplicates: true,
        });
      }
    }

    res.status(201).json({ success: true, data: newWorkspace });
  } catch (err: any) {
    console.error('Error creating workspace:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 3. GET /api/workspaces/:id — Full workspace detail
// ─────────────────────────────────────────────────────────
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const workspace = await prisma.workspaces.findUnique({
      where: { id },
      include: {
        course: { select: { id: true, title: true, course_code: true, instructor_id: true } },
        assignment: { select: { id: true, title: true, due_date: true, max_score: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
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
              },
            },
          },
          orderBy: { role: 'asc' },
        },
        channels: { orderBy: { created_at: 'asc' } },
        notes: {
          orderBy: { updated_at: 'desc' },
          include: {
            author: { select: { id: true, full_name: true } },
          },
        },
        canvas: true,
        tasks: {
          orderBy: { order_index: 'asc' },
          include: {
            assignee: { select: { id: true, full_name: true, avatar_url: true } },
            creator: { select: { id: true, full_name: true } },
          },
        },
        polls: {
          where: { is_closed: false },
          orderBy: { created_at: 'desc' },
          include: {
            options: { include: { votes: { select: { user_id: true } } } },
            creator: { select: { id: true, full_name: true } },
          },
          take: 5,
        },
      },
    });

    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }

    // Access control
    const isMember = workspace.members.some((m) => m.user_id === userId);
    const isCreator = workspace.created_by === userId;
    const isCourseInstructor = workspace.course?.instructor_id === userId;
    const isAdmin = req.user!.role === 'ADMIN';

    if (!isMember && !isCreator && !isCourseInstructor && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có quyền truy cập vào không gian học tập này.',
      });
    }

    res.json({ success: true, data: workspace });
  } catch (err: any) {
    console.error('Error fetching workspace detail:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 4. GET /api/workspaces/:id/channels/:channelId/messages
// ─────────────────────────────────────────────────────────
router.get('/:id/channels/:channelId/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, channelId } = req.params;
    const limit = parseInt(req.query.limit as string) || 50;
    const before = req.query.before as string;

    const where: any = {
      workspace_id: id,
      channel_id: channelId,
      is_deleted: false,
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
    console.error('Error fetching channel messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 5. POST /api/workspaces/:id/members — Add member
// ─────────────────────────────────────────────────────────
router.post('/:id/members', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { identifier } = req.body;

    if (!identifier || !identifier.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập Email hoặc MSSV cần thêm.' });
    }

    const targetUser = await prisma.users.findFirst({
      where: {
        OR: [
          { email: identifier.trim() },
          { student_code: identifier.trim() },
        ],
      },
      select: { id: true, full_name: true },
    });

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng với thông tin cung cấp.' });
    }

    const existing = await prisma.workspace_Members.findUnique({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: targetUser.id },
      },
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Người dùng này đã là thành viên của nhóm.' });
    }

    const newMember = await prisma.workspace_Members.create({
      data: {
        workspace_id: id,
        user_id: targetUser.id,
        role: 'MEMBER',
      },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('member_added', newMember);

    res.status(201).json({ success: true, data: newMember });
  } catch (err: any) {
    console.error('Error adding member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 6. DELETE /api/workspaces/:id/members/:targetUserId
// ─────────────────────────────────────────────────────────
router.delete('/:id/members/:targetUserId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const requesterId = req.user!.id;

    const requester = await prisma.workspace_Members.findUnique({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: requesterId },
      },
    });

    if (!requester && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác này.' });
    }

    if (requesterId !== targetUserId && requester?.role !== 'OWNER' && requester?.role !== 'DEPUTY') {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng hoặc Nhóm phó mới có quyền mời thành viên rời nhóm.' });
    }

    await prisma.workspace_Members.delete({
      where: {
        workspace_id_user_id: { workspace_id: id, user_id: targetUserId },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('member_removed', { workspaceId: id, userId: targetUserId });

    res.json({ success: true, message: 'Đã xóa thành viên khỏi không gian học tập.' });
  } catch (err: any) {
    console.error('Error removing member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 7. POST /api/workspaces/:id/notes — Create a new shared note
// ─────────────────────────────────────────────────────────
router.post('/:id/notes', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { title, content } = req.body;

    const note = await prisma.shared_Notes.create({
      data: {
        workspace_id: id,
        author_id: userId,
        title: title?.trim() || 'Tài liệu mới',
        content: content || '',
        last_edited_by: userId,
      },
      include: {
        author: { select: { id: true, full_name: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('note_created', note);

    res.status(201).json({ success: true, data: note });
  } catch (err: any) {
    console.error('Error creating note:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 8. PUT /api/workspaces/:id/notes/:noteId — Update shared note
// ─────────────────────────────────────────────────────────
router.put('/:id/notes/:noteId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, noteId } = req.params;
    const userId = req.user!.id;
    const { title, content, contentState, is_locked } = req.body;

    const updateData: any = { last_edited_by: userId };
    if (title !== undefined) updateData.title = title.trim();
    if (content !== undefined) updateData.content = content;
    if (contentState !== undefined) updateData.content_state = contentState;
    if (is_locked !== undefined) updateData.is_locked = is_locked;

    const updated = await prisma.shared_Notes.update({
      where: { id: noteId },
      data: updateData,
    });

    getIO(req)?.to(`workspace:${id}`).emit('note_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating note:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 9. PUT /api/workspaces/:id/tasks/:taskId — Update task
// ─────────────────────────────────────────────────────────
router.put('/:id/tasks/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, taskId } = req.params;
    const { title, description, status, priority, assigneeId, dueDate, orderIndex } = req.body;

    const updateData: any = {};
    if (title !== undefined) updateData.title = title.trim();
    if (description !== undefined) updateData.description = description;
    if (status !== undefined) {
      updateData.status = status;
      updateData.completed_at = status === 'DONE' ? new Date() : null;
    }
    if (priority !== undefined) updateData.priority = priority;
    if (assigneeId !== undefined) updateData.assignee_id = assigneeId || null;
    if (dueDate !== undefined) updateData.due_date = dueDate ? new Date(dueDate) : null;
    if (orderIndex !== undefined) updateData.order_index = orderIndex;

    const updated = await prisma.workspace_Tasks.update({
      where: { id: taskId },
      data: updateData,
      include: {
        assignee: { select: { id: true, full_name: true, avatar_url: true } },
        creator: { select: { id: true, full_name: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('task_updated', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error updating task:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 10. DELETE /api/workspaces/:id/tasks/:taskId
// ─────────────────────────────────────────────────────────
router.delete('/:id/tasks/:taskId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, taskId } = req.params;
    await prisma.workspace_Tasks.delete({ where: { id: taskId } });
    getIO(req)?.to(`workspace:${id}`).emit('task_deleted', { taskId, workspaceId: id });
    res.json({ success: true, message: 'Đã xóa công việc.' });
  } catch (err: any) {
    console.error('Error deleting task:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 11. GET /api/workspaces/:id/polls — List polls in workspace
// ─────────────────────────────────────────────────────────
router.get('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const polls = await prisma.polls.findMany({
      where: { workspace_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        options: { include: { votes: { select: { user_id: true } } } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    res.json({ success: true, data: polls });
  } catch (err: any) {
    console.error('Error fetching workspace polls:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 12. POST /api/workspaces/:id/polls — Create poll in workspace
// ─────────────────────────────────────────────────────────
router.post('/:id/polls', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;
    const { question, options, is_multiple_choice, is_anonymous, expires_at } = req.body;

    if (!question || !Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ success: false, message: 'Cần có câu hỏi và ít nhất 2 phương án.' });
    }

    const poll = await prisma.polls.create({
      data: {
        workspace_id: id,
        created_by: userId,
        question: question.trim(),
        is_multiple_choice: !!is_multiple_choice,
        is_anonymous: !!is_anonymous,
        expires_at: expires_at ? new Date(expires_at) : null,
        options: {
          create: options.map((opt: string) => ({ option_text: opt.trim() })),
        },
      },
      include: {
        options: { include: { votes: true } },
        creator: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('poll_created', poll);

    res.status(201).json({ success: true, data: poll });
  } catch (err: any) {
    console.error('Error creating workspace poll:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 13. GET /api/workspaces/:id/contribution — Contribution scores
// ─────────────────────────────────────────────────────────
router.get('/:id/contribution', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const members = await prisma.workspace_Members.findMany({
      where: { workspace_id: id },
      select: {
        id: true,
        user_id: true,
        role: true,
        contribution_points: true,
        contribution_percentage: true,
        last_active_at: true,
        user: { select: { id: true, full_name: true, avatar_url: true, email: true } },
      },
      orderBy: { contribution_points: 'desc' },
    });

    const total = members.reduce((sum, m) => sum + m.contribution_points, 0);

    const result = members.map((m) => ({
      ...m,
      contribution_percentage:
        total > 0 ? parseFloat(((m.contribution_points / total) * 100).toFixed(2)) : 0,
    }));

    res.json({ success: true, data: result, totalPoints: total });
  } catch (err: any) {
    console.error('Error fetching contribution scores:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// 14. PUT /api/workspaces/:id/members/:targetUserId/role — Change role
// ─────────────────────────────────────────────────────────
router.put('/:id/members/:targetUserId/role', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const requesterId = req.user!.id;
    const { role } = req.body;

    // Only OWNER or ADMIN can change roles
    const requester = await prisma.workspace_Members.findUnique({
      where: { workspace_id_user_id: { workspace_id: id, user_id: requesterId } },
    });

    if (!requester || (requester.role !== 'OWNER' && req.user!.role !== 'ADMIN')) {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng mới có thể thay đổi vai trò.' });
    }

    const updated = await prisma.workspace_Members.update({
      where: { workspace_id_user_id: { workspace_id: id, user_id: targetUserId } },
      data: { role },
      include: {
        user: { select: { id: true, full_name: true, avatar_url: true } },
      },
    });

    getIO(req)?.to(`workspace:${id}`).emit('member_role_changed', updated);

    res.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('Error changing member role:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
