import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';

const router = Router();

// Middleware: all routes in this file require authentication
router.use(authenticateToken);

// 1. GET /api/workspaces - List workspaces user belongs to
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
        course: {
          select: { id: true, title: true, course_code: true },
        },
        assignment: {
          select: { id: true, title: true, due_date: true },
        },
        creator: {
          select: { id: true, full_name: true, avatar_url: true },
        },
        members: {
          include: {
            user: {
              select: { id: true, full_name: true, avatar_url: true, role: true },
            },
          },
        },
        _count: {
          select: { members: true, tasks: true, notes: true },
        },
      },
      orderBy: { updated_at: 'desc' },
    });

    res.json({ success: true, data: workspaces });
  } catch (err: any) {
    console.error('Error fetching workspaces:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. POST /api/workspaces - Create a new workspace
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
        // Auto add creator as OWNER
        members: {
          create: {
            user_id: userId,
            role: 'OWNER',
          },
        },
        // Auto create default channel "#chung"
        channels: {
          create: {
            name: 'chung',
            description: 'Kênh thảo luận chung của nhóm',
            type: 'TEXT',
            is_default: true,
          },
        },
        // Auto create initial whiteboard canvas
        canvas: {
          create: {
            title: `Bảng trắng - ${name.trim()}`,
            canvas_data: { objects: [] },
          },
        },
        // Auto create initial shared note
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
      },
    });

    // If initial members were provided, add them as MEMBER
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

// 3. GET /api/workspaces/:id - Get full workspace details
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const workspace = await prisma.workspaces.findUnique({
      where: { id },
      include: {
        course: {
          select: { id: true, title: true, course_code: true, instructor_id: true },
        },
        assignment: {
          select: { id: true, title: true, due_date: true, max_score: true },
        },
        creator: {
          select: { id: true, full_name: true, avatar_url: true },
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
              },
            },
          },
          orderBy: { role: 'asc' },
        },
        channels: {
          orderBy: { created_at: 'asc' },
        },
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
      },
    });

    if (!workspace) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy không gian làm việc này.' });
    }

    // Check access permission: member, creator, or course instructor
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

// 4. GET /api/workspaces/:id/channels/:channelId/messages - Messages in a channel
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

// 5. POST /api/workspaces/:id/members - Add member by student_code or email
router.post('/:id/members', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { identifier } = req.body; // email or student_code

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
        workspace_id_user_id: {
          workspace_id: id,
          user_id: targetUser.id,
        },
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
        user: {
          select: { id: true, full_name: true, avatar_url: true, role: true, student_code: true },
        },
      },
    });

    res.status(201).json({ success: true, data: newMember });
  } catch (err: any) {
    console.error('Error adding member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. DELETE /api/workspaces/:id/members/:userId - Remove member
router.delete('/:id/members/:targetUserId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, targetUserId } = req.params;
    const requesterId = req.user!.id;

    // Check requester role
    const requester = await prisma.workspace_Members.findUnique({
      where: {
        workspace_id_user_id: {
          workspace_id: id,
          user_id: requesterId,
        },
      },
    });

    if (!requester && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác này.' });
    }

    // Owner can remove anyone; members can only leave themselves
    if (requesterId !== targetUserId && requester?.role !== 'OWNER' && requester?.role !== 'DEPUTY') {
      return res.status(403).json({ success: false, message: 'Chỉ Nhóm trưởng hoặc Nhóm phó mới có quyền mời thành viên rời nhóm.' });
    }

    await prisma.workspace_Members.delete({
      where: {
        workspace_id_user_id: {
          workspace_id: id,
          user_id: targetUserId,
        },
      },
    });

    res.json({ success: true, message: 'Đã xóa thành viên khỏi không gian học tập.' });
  } catch (err: any) {
    console.error('Error removing member:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
