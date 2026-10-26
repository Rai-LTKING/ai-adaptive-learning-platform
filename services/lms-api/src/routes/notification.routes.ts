import { Router, Response } from 'express';
import { prisma } from '../prisma';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { notificationPage } from '../modules/notification/notification-page';

export const notificationRouter = Router();

/**
 * 1. Lấy danh sách thông báo của người dùng hiện tại
 * GET /api/notifications
 */
notificationRouter.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const { take, cursor } = notificationPage(req.query);

    const [notifications, unreadCount] = await Promise.all([
      prisma.notifications.findMany({
        where: { user_id: userId, ...(cursor ?? {}) },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take,
      }),
      prisma.notifications.count({
        where: { user_id: userId, is_read: false },
      }),
    ]);

    return res.json({
      success: true,
      data: {
        notifications,
        unreadCount,
        unread_count: unreadCount,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * Số thông báo chưa đọc (chuông thông báo của app gọi định kỳ, không cần tải cả danh sách).
 * GET /api/notifications/unread-count
 */
notificationRouter.get('/unread-count', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const unreadCount = await prisma.notifications.count({ where: { user_id: req.user!.id, is_read: false } });
    return res.json({ success: true, data: { unreadCount, unread_count: unreadCount } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * 2. Đánh dấu 1 thông báo là đã đọc
 * PUT /api/notifications/:id/read
 */
notificationRouter.put('/:id/read', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const existing = await prisma.notifications.findFirst({
      where: { id, user_id: userId },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Thông báo không tồn tại.' });
    }

    const updated = await prisma.notifications.update({
      where: { id },
      data: { is_read: true },
    });

    return res.json({ success: true, data: { notification: updated } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * 3. Đánh dấu tất cả thông báo là đã đọc
 * PUT /api/notifications/mark-all-read
 */
notificationRouter.put('/mark-all-read', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;

    await prisma.notifications.updateMany({
      where: { user_id: userId, is_read: false },
      data: { is_read: true },
    });

    return res.json({ success: true, message: 'Đã đánh dấu tất cả thông báo là đã đọc.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * 4. Xóa 1 thông báo
 * DELETE /api/notifications/:id
 */
notificationRouter.delete('/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const existing = await prisma.notifications.findFirst({
      where: { id, user_id: userId },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Thông báo không tồn tại.' });
    }

    await prisma.notifications.delete({ where: { id } });

    return res.json({ success: true, message: 'Đã xóa thông báo thành công.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});
