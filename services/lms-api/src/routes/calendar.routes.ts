import { Router, Response } from 'express';
import { z } from 'zod';
import { Role, CalendarEventType, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';

export const calendarRouter = Router();

const createEventSchema = z.object({
  course_id: z.string().uuid(),
  title: z.string().min(2, 'Tiêu đề sự kiện tối thiểu 2 ký tự'),
  description: z.string().optional(),
  event_type: z.enum(['CLASS_SESSION', 'ASSIGNMENT_DEADLINE', 'QUIZ_DEADLINE', 'COURSE_EVENT']).default('CLASS_SESSION'),
  start_time: z.string().refine((val) => !isNaN(Date.parse(val)), 'Thời gian bắt đầu không hợp lệ'),
  end_time: z.string().refine((val) => !isNaN(Date.parse(val)), 'Thời gian kết thúc không hợp lệ'),
  meeting_url: z.string().optional().or(z.literal('')),
  location_or_url: z.string().optional().or(z.literal('')),
  is_mandatory: z.boolean().default(false),
});

/**
 * GET /api/calendar/events
 * Fetch schedule and deadlines for the given month and year
 */
calendarRouter.get('/events', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { course_id, month, year, type, all } = req.query;
    const isAll = all === 'true';

    const currentYear = year ? parseInt(year as string, 10) : new Date().getFullYear();
    const currentMonth = month ? parseInt(month as string, 10) : new Date().getMonth() + 1;

    // Start & end date of the month (inclusive buffer of 7 days before and after for calendar display)
    const startDate = new Date(currentYear, currentMonth - 1, 1, 0, 0, 0, 0);
    startDate.setDate(startDate.getDate() - 7); // Buffer prev month days

    const endDate = new Date(currentYear, currentMonth, 0, 23, 59, 59, 999);
    endDate.setDate(endDate.getDate() + 14); // Buffer next month days

    // Determine eligible courses and IDs based on role
    let eligibleCourses: { id: string; title: string; course_code: string | null }[] = [];

    if (user.role === Role.INSTRUCTOR) {
      eligibleCourses = await prisma.courses.findMany({
        where: { instructor_id: user.id },
        select: { id: true, title: true, course_code: true },
        orderBy: { title: 'asc' },
      });
    } else if (user.role === Role.ADMIN) {
      eligibleCourses = await prisma.courses.findMany({
        select: { id: true, title: true, course_code: true },
        orderBy: { title: 'asc' },
      });
    } else {
      const enrollments = await prisma.enrollments.findMany({
        where: {
          user_id: user.id,
          status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
        },
        include: {
          course: {
            select: { id: true, title: true, course_code: true },
          },
        },
      });
      eligibleCourses = enrollments.map((e) => e.course);
    }

    let eligibleCourseIds: string[] = [];
    if (course_id) {
      eligibleCourseIds = [course_id as string];
      if (!eligibleCourses.some((c) => c.id === course_id)) {
        const cObj = await prisma.courses.findUnique({
          where: { id: course_id as string },
          select: { id: true, title: true, course_code: true },
        });
        if (cObj) eligibleCourses.unshift(cObj);
      }
    } else {
      eligibleCourseIds = eligibleCourses.map((c) => c.id);
    }

    if (eligibleCourseIds.length === 0) {
      return res.json({
        success: true,
        data: { events: [], courses: eligibleCourses, currentMonth, currentYear }
      });
    }

    // 0. Query active assignments and quizzes to ensure deadlines are only shown for existing items
    const activeAssignments = await prisma.assignments.findMany({
      where: { course_id: { in: eligibleCourseIds } },
      select: {
        id: true,
        title: true,
        course_id: true,
        due_date: true,
        description: true,
        max_score: true,
        weight: true,
        created_at: true,
        updated_at: true,
      },
    });
    const activeAssignmentMap = new Map(activeAssignments.map((a) => [a.id, a]));

    const activeQuizzes = await prisma.quizzes.findMany({
      where: {
        OR: [
          { course_id: { in: eligibleCourseIds } },
          { lesson: { course_id: { in: eligibleCourseIds } } },
        ],
      },
      select: {
        id: true,
        title: true,
        course_id: true,
        lesson_id: true,
        time_limit: true,
        pass_percentage: true,
        start_date: true,
        due_date: true,
        created_at: true,
        lesson: {
          select: { course_id: true, title: true },
        },
        course: {
          select: { id: true, title: true, course_code: true },
        },
      },
    });
    const activeQuizMap = new Map(activeQuizzes.map((q) => [q.id, q]));

    // 1. Query explicitly registered Calendar_Events (either start_time or end_time falling in month window)
    const whereEvent: any = {
      course_id: { in: eligibleCourseIds },
    };
    if (!isAll) {
      whereEvent.OR = [
        {
          start_time: {
            gte: startDate,
            lte: endDate,
          },
        },
        {
          end_time: {
            gte: startDate,
            lte: endDate,
          },
        },
      ];
    }
    if (type) {
      whereEvent.event_type = type as CalendarEventType;
    }

    const rawDbEvents = await prisma.calendar_Events.findMany({
      where: whereEvent,
      include: {
        course: {
          select: { id: true, title: true, course_code: true },
        },
        creator: {
          select: { id: true, full_name: true, role: true },
        },
      },
      orderBy: { start_time: 'asc' },
    });

    // Clean up & filter out orphan calendar events whose quiz or assignment was deleted
    const validDbEvents = rawDbEvents.filter((e) => {
      const meta = (e.metadata as any) || {};
      if (e.event_type === 'QUIZ_DEADLINE') {
        if (meta.quiz_id && !activeQuizMap.has(meta.quiz_id)) {
          return false;
        }
      }
      if (e.event_type === 'ASSIGNMENT_DEADLINE') {
        if (meta.assignment_id && !activeAssignmentMap.has(meta.assignment_id)) {
          return false;
        }
      }
      return true;
    });

    // Set of existing assignment and quiz IDs from valid db events
    const existingAssignmentIds = new Set<string>();
    const existingQuizIds = new Set<string>();

    for (const e of validDbEvents) {
      const meta = (e.metadata as any) || {};
      // Đối với sự kiện hạn chót bài tập và quiz, đảm bảo hiển thị ở ngày hết hạn
      if (e.event_type === 'ASSIGNMENT_DEADLINE' || e.event_type === 'QUIZ_DEADLINE') {
        const targetDue = e.end_time || e.start_time;
        e.start_time = targetDue;
        e.end_time = targetDue;
      }
      if (meta.assignment_id) {
        existingAssignmentIds.add(meta.assignment_id);
        const studentSub = await prisma.assignment_Submissions.findFirst({
          where: { assignment_id: meta.assignment_id, user_id: user.id },
          select: { id: true, status: true, score: true, submitted_at: true },
        });
        e.metadata = {
          ...meta,
          submission_status: studentSub ? studentSub.status : 'NOT_SUBMITTED',
          score: studentSub?.score ?? null,
          is_submitted: !!studentSub,
          submitted_at: studentSub?.submitted_at ?? null,
        };
      }
      if (meta.quiz_id) {
        existingQuizIds.add(meta.quiz_id);
        const userAttempts = await prisma.quiz_Attempts.findMany({
          where: { quiz_id: meta.quiz_id, user_id: user.id },
          orderBy: { started_at: 'desc' },
          select: { id: true, score: true, is_passed: true, started_at: true, finished_at: true },
        });
        const hasPassed = userAttempts.some((a) => a.is_passed);
        const bestScore = userAttempts.length > 0 ? Math.max(...userAttempts.map((a) => a.score)) : null;
        e.metadata = {
          ...meta,
          attempts_count: userAttempts.length,
          is_submitted: userAttempts.length > 0,
          is_passed: hasPassed,
          score: bestScore,
        };
      }
    }

    // 2. Query Assignments due in this window (only active ones not already explicitly in Calendar_Events)
    const assignmentEvents: any[] = [];
    for (const a of activeAssignments) {
      if (!a.due_date) continue;
      const dueTime = new Date(a.due_date).getTime();
      if (!isAll && (dueTime < startDate.getTime() || dueTime > endDate.getTime())) continue;
      if (existingAssignmentIds.has(a.id)) continue;

      const studentSub = await prisma.assignment_Submissions.findFirst({
        where: { assignment_id: a.id, user_id: user.id },
        select: { id: true, status: true, score: true, submitted_at: true },
      });

      existingAssignmentIds.add(a.id);
      assignmentEvents.push({
        id: `asgn_${a.id}`,
        course_id: a.course_id,
        created_by: '',
        title: `Hạn nộp: ${a.title}`,
        description: a.description || 'Bài tập khóa học',
        event_type: 'ASSIGNMENT_DEADLINE' as CalendarEventType,
        start_time: a.due_date,
        end_time: a.due_date,
        location_or_url: null,
        meeting_url: null,
        is_mandatory: true,
        metadata: {
          assignment_id: a.id,
          max_score: a.max_score,
          weight: a.weight,
          submission_status: studentSub ? studentSub.status : 'NOT_SUBMITTED',
          score: studentSub?.score ?? null,
          is_submitted: !!studentSub,
          submitted_at: studentSub?.submitted_at ?? null,
        },
        course: eligibleCourses.find((c) => c.id === a.course_id) || null,
        creator: null,
        created_at: a.created_at,
        updated_at: a.updated_at,
      });
    }

    // 3. Query Quizzes due in this window (from assessments or quizzes table)
    const whereQuizAssess: any = {
      course_id: { in: eligibleCourseIds },
      quiz_id: { not: null },
    };
    if (!isAll) {
      whereQuizAssess.due_date = {
        gte: startDate,
        lte: endDate,
      };
    }

    const quizAssessments = await prisma.assessments.findMany({
      where: whereQuizAssess,
      include: {
        course: {
          select: { id: true, title: true, course_code: true },
        },
      },
    });

    const quizEvents: any[] = [];
    for (const qa of quizAssessments) {
      if (!qa.quiz_id || !qa.due_date) continue;
      if (!activeQuizMap.has(qa.quiz_id)) continue;
      if (existingQuizIds.has(qa.quiz_id)) continue;

      existingQuizIds.add(qa.quiz_id);
      const activeQ = activeQuizMap.get(qa.quiz_id)!;

      const userAttempts = await prisma.quiz_Attempts.findMany({
        where: { quiz_id: qa.quiz_id, user_id: user.id },
        orderBy: { started_at: 'desc' },
        select: { id: true, score: true, is_passed: true },
      });
      const hasPassed = userAttempts.some((a) => a.is_passed);
      const bestScore = userAttempts.length > 0 ? Math.max(...userAttempts.map((a) => a.score)) : null;

      quizEvents.push({
        id: `quiz_${qa.quiz_id}`,
        course_id: qa.course_id,
        created_by: '',
        title: `Hạn làm Quiz: ${qa.title.replace(/^Quiz:\s*/i, '')}`,
        description: `Bài kiểm tra trắc nghiệm (${activeQ.time_limit || 15} phút)`,
        event_type: 'QUIZ_DEADLINE' as CalendarEventType,
        start_time: qa.due_date,
        end_time: qa.due_date,
        location_or_url: null,
        meeting_url: null,
        is_mandatory: true,
        metadata: {
          quiz_id: qa.quiz_id,
          assessment_id: qa.id,
          time_limit: activeQ.time_limit || 15,
          pass_percentage: activeQ.pass_percentage,
          attempts_count: userAttempts.length,
          is_submitted: userAttempts.length > 0,
          is_passed: hasPassed,
          score: bestScore,
          due_date: qa.due_date,
        },
        course: qa.course,
        creator: null,
        created_at: qa.created_at,
        updated_at: qa.updated_at,
      });
    }

    // Also include any active quizzes that have due_date or start_date directly on Quizzes table
    for (const q of activeQuizzes) {
      if (existingQuizIds.has(q.id)) continue;
      const targetDate = q.due_date || q.start_date;
      if (!targetDate) continue;

      const dt = new Date(targetDate).getTime();
      if (!isAll && (dt < startDate.getTime() || dt > endDate.getTime())) continue;

      existingQuizIds.add(q.id);
      const userAttempts = await prisma.quiz_Attempts.findMany({
        where: { quiz_id: q.id, user_id: user.id },
        orderBy: { started_at: 'desc' },
        select: { id: true, score: true, is_passed: true },
      });
      const hasPassed = userAttempts.some((a) => a.is_passed);
      const bestScore = userAttempts.length > 0 ? Math.max(...userAttempts.map((a) => a.score)) : null;

      const cId = q.course_id || q.lesson?.course_id || eligibleCourseIds[0];
      const courseObj = q.course || eligibleCourses.find((c) => c.id === cId) || null;

      quizEvents.push({
        id: `quiz_${q.id}`,
        course_id: cId,
        created_by: '',
        title: `Hạn làm Quiz: ${q.title}`,
        description: `Bài kiểm tra trắc nghiệm (${q.time_limit || 15} phút)`,
        event_type: 'QUIZ_DEADLINE' as CalendarEventType,
        start_time: targetDate,
        end_time: targetDate,
        location_or_url: null,
        meeting_url: null,
        is_mandatory: true,
        metadata: {
          quiz_id: q.id,
          time_limit: q.time_limit || 15,
          pass_percentage: q.pass_percentage,
          attempts_count: userAttempts.length,
          is_submitted: userAttempts.length > 0,
          is_passed: hasPassed,
          score: bestScore,
          due_date: q.due_date,
          start_date: q.start_date,
        },
        course: courseObj,
        creator: null,
        created_at: q.created_at,
        updated_at: q.created_at,
      });
    }

    // 4. Merge, normalize and strictly deduplicate all events
    const rawAll = [...validDbEvents, ...assignmentEvents, ...quizEvents];
    const seenEventKeys = new Set<string>();
    const allEvents: any[] = [];

    for (const e of rawAll) {
      const meta = (e.metadata as any) || {};
      const assignmentId = meta.assignment_id || (e.id.startsWith('asgn_') ? e.id.replace('asgn_', '') : null);
      const quizId = meta.quiz_id || (e.id.startsWith('quiz_') ? e.id.replace('quiz_', '') : null);

      let uniqueKey: string;
      if (assignmentId) {
        uniqueKey = `ASSIGNMENT_${assignmentId}`;
      } else if (quizId) {
        uniqueKey = `QUIZ_${quizId}`;
      } else {
        const timeKey = new Date(e.start_time).toISOString().slice(0, 16);
        uniqueKey = `${e.course_id}_${e.event_type}_${(e.title || '').trim().toLowerCase()}_${timeKey}`;
      }

      if (seenEventKeys.has(uniqueKey)) {
        continue;
      }
      seenEventKeys.add(uniqueKey);

      allEvents.push({
        id: e.id,
        course_id: e.course_id,
        course_title: e.course?.title || (e as any).course_title || null,
        title: e.title,
        description: e.description,
        event_type: e.event_type,
        start_time: e.start_time,
        end_time: e.end_time,
        meeting_url: e.meeting_url || (e as any).location_or_url || meta.meeting_url || null,
        assignment_id: assignmentId,
        quiz_id: quizId,
        is_mandatory: Boolean(e.is_mandatory),
        is_deadline:
          e.event_type === 'ASSIGNMENT_DEADLINE' ||
          e.event_type === 'QUIZ_DEADLINE' ||
          Boolean((e as any).is_deadline),
        metadata: e.metadata || null,
      });
    }

    allEvents.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

    return res.json({
      success: true,
      data: {
        events: allEvents,
        courses: eligibleCourses,
        currentMonth,
        currentYear,
      },
    });
  } catch (error: any) {
    console.error('Error fetching calendar events:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/calendar/events
 * Create new Calendar Event (Class Session, Course Event)
 */
calendarRouter.post(
  '/events',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const validated = createEventSchema.parse(req.body);

      // Verify course ownership
      if (user.role === Role.INSTRUCTOR) {
        const course = await prisma.courses.findUnique({
          where: { id: validated.course_id },
          select: { instructor_id: true },
        });

        if (!course || course.instructor_id !== user.id) {
          return res.status(403).json({
            success: false,
            message: 'Bạn chỉ có quyền tạo lịch học cho khóa học do bạn phụ trách.',
          });
        }
      }

      const event = await prisma.calendar_Events.create({
        data: {
          course_id: validated.course_id,
          created_by: user.id,
          title: validated.title,
          description: validated.description || null,
          event_type: validated.event_type as CalendarEventType,
          start_time: new Date(validated.start_time),
          end_time: new Date(validated.end_time),
          meeting_url: validated.meeting_url || null,
          location_or_url: validated.location_or_url || null,
          is_mandatory: validated.is_mandatory,
        },
        include: {
          course: { select: { id: true, title: true } },
        },
      });

      return res.status(201).json({
        success: true,
        message: 'Tạo sự kiện lịch học thành công!',
        data: { event },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * DELETE /api/calendar/events/:id
 * Delete a Calendar Event
 */
calendarRouter.delete(
  '/events/:id',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { id } = req.params;

      const event = await prisma.calendar_Events.findUnique({
        where: { id },
        include: { course: true },
      });

      if (!event) {
        return res.status(404).json({ success: false, message: 'Sự kiện không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && event.course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền xóa sự kiện này.',
        });
      }

      await prisma.calendar_Events.delete({ where: { id } });

      return res.json({ success: true, message: 'Xóa sự kiện thành công.' });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);
