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
  start_time: z.string().datetime(),
  end_time: z.string().datetime(),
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
    const { course_id, month, year, type } = req.query;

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
        where: { user_id: user.id, status: EnrollmentStatus.ACTIVE },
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
    } else {
      eligibleCourseIds = eligibleCourses.map((c) => c.id);
    }

    if (eligibleCourseIds.length === 0) {
      return res.json({
        success: true,
        data: { events: [], courses: eligibleCourses, currentMonth, currentYear }
      });
    }

    // 1. Query explicitly registered Calendar_Events
    const whereEvent: any = {
      course_id: { in: eligibleCourseIds },
      start_time: {
        gte: startDate,
        lte: endDate,
      },
    };
    if (type) {
      whereEvent.event_type = type as CalendarEventType;
    }

    const dbEvents = await prisma.calendar_Events.findMany({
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

    // 2. Query Assignments due in this window to ensure deadlines are visible
    const assignments = await prisma.assignments.findMany({
      where: {
        course_id: { in: eligibleCourseIds },
        due_date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        course: {
          select: { id: true, title: true, course_code: true },
        },
        submissions: user.role === Role.STUDENT ? {
          where: { user_id: user.id },
          select: { id: true, status: true, score: true, submitted_at: true },
        } : undefined,
      },
    });

    // Map Assignments into Calendar Event structure (avoiding duplicates if already explicitly created)
    const existingAssignmentIds = new Set(
      dbEvents
        .filter((e) => (e.metadata as any)?.assignment_id)
        .map((e) => (e.metadata as any).assignment_id)
    );

    const assignmentEvents = assignments
      .filter((a) => !existingAssignmentIds.has(a.id))
      .map((a) => {
        const studentSub = a.submissions?.[0];
        return {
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
          },
          course: a.course,
          creator: null,
          created_at: a.created_at,
          updated_at: a.updated_at,
        };
      });

    // 3. Query Quizzes due in this window to ensure quiz deadlines are visible
    const quizAssessments = await prisma.assessments.findMany({
      where: {
        course_id: { in: eligibleCourseIds },
        type: 'QUIZ',
        due_date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        course: {
          select: { id: true, title: true, course_code: true },
        },
        quiz: {
          select: { id: true, title: true, time_limit: true, pass_percentage: true },
        },
      },
    });

    const existingQuizIds = new Set(
      dbEvents
        .filter((e) => (e.metadata as any)?.quiz_id)
        .map((e) => (e.metadata as any).quiz_id)
    );

    const quizEvents = quizAssessments
      .filter((qa) => qa.due_date && (!qa.quiz_id || !existingQuizIds.has(qa.quiz_id)))
      .map((qa) => ({
        id: `quiz_${qa.quiz_id || qa.id}`,
        course_id: qa.course_id,
        created_by: '',
        title: `Hạn làm Quiz: ${qa.title}`,
        description: qa.quiz ? `Bài kiểm tra trắc nghiệm (${qa.quiz.time_limit} phút)` : 'Hạn làm bài kiểm tra Quiz',
        event_type: 'QUIZ_DEADLINE' as CalendarEventType,
        start_time: qa.due_date!,
        end_time: qa.due_date!,
        location_or_url: null,
        meeting_url: null,
        is_mandatory: true,
        metadata: {
          quiz_id: qa.quiz_id,
          assessment_id: qa.id,
          time_limit: qa.quiz?.time_limit || 15,
        },
        course: qa.course,
        creator: null,
        created_at: qa.created_at,
        updated_at: qa.updated_at,
      }));

    // Merge, normalize and sort all events
    const allEvents = [...dbEvents, ...assignmentEvents, ...quizEvents]
      .map((e) => {
        const meta = (e.metadata as any) || {};
        return {
          id: e.id,
          course_id: e.course_id,
          course_title: e.course?.title || (e as any).course_title || null,
          title: e.title,
          description: e.description,
          event_type: e.event_type,
          start_time: e.start_time,
          end_time: e.end_time,
          meeting_url: e.meeting_url || (e as any).location_or_url || meta.meeting_url || null,
          assignment_id: meta.assignment_id || (e as any).assignment_id || null,
          quiz_id: meta.quiz_id || (e as any).quiz_id || null,
          is_mandatory: Boolean(e.is_mandatory),
          is_deadline:
            e.event_type === 'ASSIGNMENT_DEADLINE' ||
            e.event_type === 'QUIZ_DEADLINE' ||
            Boolean((e as any).is_deadline),
          metadata: e.metadata || null,
        };
      })
      .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());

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
