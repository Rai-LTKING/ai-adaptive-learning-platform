import { Router, Response } from 'express';
import { z } from 'zod';
import { Role, SubmissionStatus, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';

export const assignmentRouter = Router();

const createAssignmentSchema = z.object({
  title: z.string().min(3, 'Tiêu đề bài tập tối thiểu 3 ký tự'),
  description: z.string().optional(),
  lesson_id: z.string().uuid().optional().nullable(),
  max_score: z.number().min(1).max(100).default(10.0),
  weight: z.number().min(0).max(100).default(10.0),
  due_date: z.string().datetime(),
  attachments: z.any().optional(),
});

const submitAssignmentSchema = z.object({
  content: z.string().optional(),
  file_url: z.string().optional().nullable(),
});

const gradeSubmissionSchema = z.object({
  student_id: z.string().uuid(),
  score: z.number().min(0),
  feedback: z.string().optional(),
});

/**
 * GET /api/courses/:courseId/assignments
 * Get all assignments for a course
 */
assignmentRouter.get(
  '/courses/:courseId/assignments',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;

      const assignments = await prisma.assignments.findMany({
        where: { course_id: courseId },
        include: {
          submissions:
            user.role === Role.STUDENT
              ? {
                  where: { user_id: user.id },
                  select: {
                    id: true,
                    status: true,
                    score: true,
                    feedback: true,
                    file_url: true,
                    content: true,
                    submitted_at: true,
                    graded_at: true,
                  },
                }
              : {
                  select: {
                    id: true,
                    status: true,
                    score: true,
                    user_id: true,
                    submitted_at: true,
                  },
                },
          _count: {
            select: { submissions: true },
          },
        },
        orderBy: { due_date: 'asc' },
      });

      return res.json({
        success: true,
        data: { assignments },
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * POST /api/courses/:courseId/assignments
 * Instructor creates a new assignment for a course
 */
assignmentRouter.post(
  '/courses/:courseId/assignments',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;
      const validated = createAssignmentSchema.parse(req.body);

      // Verify course ownership
      const course = await prisma.courses.findUnique({
        where: { id: courseId },
        select: { id: true, instructor_id: true, title: true },
      });

      if (!course) {
        return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn chỉ có quyền tạo bài tập cho khóa học do mình phụ trách.',
        });
      }

      const dueDate = new Date(validated.due_date);

      // 1. Create Assignment
      const assignment = await prisma.assignments.create({
        data: {
          course_id: courseId,
          lesson_id: validated.lesson_id || null,
          title: validated.title,
          description: validated.description || null,
          max_score: validated.max_score,
          weight: validated.weight,
          due_date: dueDate,
          attachments: validated.attachments || null,
        },
      });

      // 2. Automatically create an Assessment column in the Gradebook
      await prisma.assessments.create({
        data: {
          course_id: courseId,
          title: validated.title,
          type: 'ASSIGNMENT',
          max_score: validated.max_score,
          weight: validated.weight,
          due_date: dueDate,
          assignment_id: assignment.id,
        },
      });

      // 3. Automatically create a Calendar Event for the deadline
      await prisma.calendar_Events.create({
        data: {
          course_id: courseId,
          created_by: user.id,
          title: `Hạn nộp: ${validated.title}`,
          description: validated.description || `Hạn nộp bài tập cho khóa học ${course.title}`,
          event_type: 'ASSIGNMENT_DEADLINE',
          start_time: dueDate,
          end_time: dueDate,
          is_mandatory: true,
          metadata: {
            assignment_id: assignment.id,
            max_score: validated.max_score,
            weight: validated.weight,
          },
        },
      });

      return res.status(201).json({
        success: true,
        message: 'Tạo bài tập và đồng bộ Sổ điểm, Lịch học thành công!',
        data: { assignment },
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
 * GET /api/assignments/:id
 * Get detail of an assignment
 */
assignmentRouter.get('/assignments/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { id } = req.params;

    const assignment = await prisma.assignments.findUnique({
      where: { id },
      include: {
        course: {
          select: { id: true, title: true, instructor_id: true },
        },
        lesson: {
          select: { id: true, title: true },
        },
        submissions:
          user.role === Role.STUDENT
            ? {
                where: { user_id: user.id },
              }
            : {
                include: {
                  student: {
                    select: {
                      id: true,
                      full_name: true,
                      student_code: true,
                      avatar_url: true,
                    },
                  },
                },
                orderBy: { submitted_at: 'desc' },
              },
      },
    });

    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
    }

    return res.json({
      success: true,
      data: { assignment },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/assignments/:id/submit
 * Student submits homework
 */
assignmentRouter.post('/assignments/:id/submit', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { id } = req.params;
    const validated = submitAssignmentSchema.parse(req.body);

    const assignment = await prisma.assignments.findUnique({
      where: { id },
      include: { course: true },
    });

    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
    }

    // Verify enrollment
    const enrollment = await prisma.enrollments.findUnique({
      where: {
        user_id_course_id: {
          user_id: user.id,
          course_id: assignment.course_id,
        },
      },
    });

    if (!enrollment || enrollment.status !== EnrollmentStatus.ACTIVE) {
      return res.status(403).json({
        success: false,
        message: 'Bạn phải đang theo học khóa học này để nộp bài.',
      });
    }

    const now = new Date();
    const isLate = now > new Date(assignment.due_date);
    const submissionStatus: SubmissionStatus = isLate ? 'LATE' : 'SUBMITTED';

    const submission = await prisma.assignment_Submissions.upsert({
      where: {
        assignment_id_user_id: {
          assignment_id: id,
          user_id: user.id,
        },
      },
      update: {
        content: validated.content || null,
        file_url: validated.file_url || null,
        status: submissionStatus,
        submitted_at: now,
      },
      create: {
        assignment_id: id,
        user_id: user.id,
        content: validated.content || null,
        file_url: validated.file_url || null,
        status: submissionStatus,
        submitted_at: now,
      },
    });

    // Log Activity
    await prisma.activity_Logs.create({
      data: {
        user_id: user.id,
        event_type: 'ASSIGNMENT_SUBMIT',
        entity_type: 'ASSIGNMENT',
        entity_id: id,
        metadata: {
          course_id: assignment.course_id,
          is_late: isLate,
        },
      },
    });

    return res.json({
      success: true,
      message: isLate ? 'Nộp bài tập thành công (Ghi nhận nộp muộn).' : 'Nộp bài tập thành công!',
      data: { submission },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/assignments/:id/grade
 * Instructor grades a student submission
 */
assignmentRouter.post(
  '/assignments/:id/grade',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { id } = req.params;
      const validated = gradeSubmissionSchema.parse(req.body);

      const assignment = await prisma.assignments.findUnique({
        where: { id },
        include: { course: true, assessments: true },
      });

      if (!assignment) {
        return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && assignment.course.instructor_id !== user.id) {
        return res.status(403).json({
          success: false,
          message: 'Bạn không có quyền chấm bài cho khóa học này.',
        });
      }

      if (validated.score > assignment.max_score) {
        return res.status(400).json({
          success: false,
          message: `Điểm số không được vượt quá điểm tối đa (${assignment.max_score} điểm).`,
        });
      }

      // 1. Update submission record
      const submission = await prisma.assignment_Submissions.update({
        where: {
          assignment_id_user_id: {
            assignment_id: id,
            user_id: validated.student_id,
          },
        },
        data: {
          score: validated.score,
          feedback: validated.feedback || null,
          status: 'GRADED',
          graded_at: new Date(),
          graded_by: user.id,
        },
      });

      // 2. Synchronize to Grades table (Gradebook)
      let assessment = assignment.assessments[0];
      if (!assessment) {
        // Fallback create assessment if missing
        assessment = await prisma.assessments.create({
          data: {
            course_id: assignment.course_id,
            title: assignment.title,
            type: 'ASSIGNMENT',
            max_score: assignment.max_score,
            weight: assignment.weight,
            due_date: assignment.due_date,
            assignment_id: assignment.id,
          },
        });
      }

      await prisma.grades.upsert({
        where: {
          assessment_id_user_id: {
            assessment_id: assessment.id,
            user_id: validated.student_id,
          },
        },
        update: {
          score: validated.score,
          feedback: validated.feedback || null,
          graded_at: new Date(),
          graded_by: user.id,
        },
        create: {
          assessment_id: assessment.id,
          user_id: validated.student_id,
          score: validated.score,
          feedback: validated.feedback || null,
          graded_at: new Date(),
          graded_by: user.id,
        },
      });

      return res.json({
        success: true,
        message: 'Chấm điểm và cập nhật Sổ điểm thành công!',
        data: { submission },
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, message: error.errors[0].message });
      }
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);
