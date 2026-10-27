import { Router } from 'express';
import { CourseStatus, Role } from '@prisma/client';
import { prisma } from '../prisma';
import { cached } from '../services/redis.service';
import { sendServerError } from '../middlewares/server-error';

/** Số liệu công khai cho trang chủ (thay cho các con số tự đặt). Cache 10 phút. */
export const statsRouter = Router();

statsRouter.get('/public', async (_req, res) => {
  try {
    const data = await cached('cache:stats:public', 600, async () => {
      const [courses, students, instructors] = await Promise.all([
        prisma.courses.count({ where: { status: CourseStatus.PUBLISHED, is_private: false, deleted_at: null } }),
        prisma.users.count({ where: { role: Role.STUDENT, deleted_at: null, is_locked: false } }),
        prisma.users.count({ where: { role: Role.INSTRUCTOR, deleted_at: null, is_locked: false, instructor_status: 'APPROVED' } }),
      ]);
      return { courses, students, instructors };
    });
    return res.json({ success: true, data });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});
