import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';

const router = Router();
router.use(authenticateToken);

// 1. GET /api/conversations - List direct conversations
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

      return {
        id: conv.id,
        type: conv.type,
        title: conv.type === 'DIRECT' ? otherMember?.user.full_name || 'Cuộc trò chuyện' : conv.title,
        avatar_url: conv.type === 'DIRECT' ? otherMember?.user.avatar_url : conv.avatar_url,
        otherUser: otherMember?.user || null,
        is_pinned: m.is_pinned,
        is_muted: m.is_muted,
        lastMessage: lastMsg,
        lastActivityAt: conv.last_activity_at,
      };
    });

    res.json({ success: true, data: formatted });
  } catch (err: any) {
    console.error('Error fetching direct conversations:', err);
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
        take: 10,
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

    // Check if 1-1 conversation already exists between these 2 users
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
    console.error('Error creating conversation:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. GET /api/conversations/:id/messages - Message history
router.get('/:id/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const limit = parseInt(req.query.limit as string) || 50;
    const before = req.query.before as string;

    const where: any = {
      conversation_id: id,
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
    console.error('Error fetching conversation messages:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
