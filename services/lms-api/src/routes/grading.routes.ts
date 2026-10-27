import { Router, Response } from 'express';
import { CourseStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { buildGradingQueue, MANUAL_QUESTION_TYPES, REVIEW_ATTEMPT_STATUSES } from '../modules/grading/grading-queue';
import { sendServerError } from '../middlewares/server-error';

export const gradingRouter = Router();

/**
 * GET /api/grading/queue[?course_id=]
 * Bài tập và quiz còn chờ chấm ở mọi khóa đang dạy (khóa đã xuất bản / lưu trữ; admin: mọi khóa), 4 truy vấn.
 */
gradingRouter.get('/queue', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const courseFilter = typeof req.query.course_id === 'string' && req.query.course_id ? req.query.course_id : null;
    const courses = await prisma.courses.findMany({
      where: { status: { not: CourseStatus.DRAFT }, deleted_at: null, ...(user.role === Role.ADMIN ? {} : { instructor_id: user.id }) },
      select: { id: true, title: true, course_code: true },
      orderBy: { created_at: 'desc' },
    });
    const courseIds = courseFilter ? courses.filter((c) => c.id === courseFilter).map((c) => c.id) : courses.map((c) => c.id);
    if (!courseIds.length) return res.json({ success: true, data: buildGradingQueue(courses, [], [], courseFilter) });

    const [assignments, pendingByAssignment, quizRows] = await Promise.all([
      prisma.assignments.findMany({
        where: { course_id: { in: courseIds } },
        select: { id: true, title: true, course_id: true, due_date: true, max_score: true },
      }),
      prisma.assignment_Submissions.groupBy({
        by: ['assignment_id'],
        where: { score: null, assignment: { course_id: { in: courseIds } } },
        _count: { _all: true },
      }),
      prisma.$queryRaw<Array<{ id: string; title: string; course_id: string; pending: bigint }>>`
        SELECT q.id, q.title, COALESCE(q.course_id, l.course_id) AS course_id, COUNT(DISTINCT a.id) AS pending
        FROM quizzes q
        LEFT JOIN lessons l ON l.id = q.lesson_id
        JOIN quiz_attempts a ON a.quiz_id = q.id AND a.status::text IN (${Prisma.join([...REVIEW_ATTEMPT_STATUSES])})
        JOIN quiz_attempt_answers ans ON ans.attempt_id = a.id AND ans.final_score IS NULL
        JOIN questions qu ON qu.id = ans.question_id AND qu.type::text IN (${Prisma.join([...MANUAL_QUESTION_TYPES])})
        WHERE COALESCE(q.course_id, l.course_id) IN (${Prisma.join(courseIds)})
        GROUP BY q.id, q.title, COALESCE(q.course_id, l.course_id)`,
    ]);
    const pending = new Map(pendingByAssignment.map((row) => [row.assignment_id, row._count._all]));
    const queue = buildGradingQueue(
      courses,
      assignments.map((a) => ({ ...a, pending: pending.get(a.id) ?? 0 })),
      quizRows.map((q) => ({ id: q.id, title: q.title, course_id: q.course_id, pending: Number(q.pending) })),
      courseFilter,
    );
    return res.json({ success: true, data: queue });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});
