import { Router, Response } from 'express';
import { requireCourseMember, sendCourseAccessError } from '../modules/course/course-access';
import { httpUrl } from '../modules/security/html';
import { z } from 'zod';
import { Role, SubmissionStatus, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { notifyAssignmentSubmitted, notifyAssignmentGraded } from '../services/notification.service';
import { trackEvent } from '../services/learning-events.service';
import { recalculateCourseProgress } from '../services/course-progress.service';
import { planSubmission } from '../modules/assignment/submission';
import { lessonLinkError } from '../modules/course/lesson-link';

export const assignmentRouter = Router();

const createAssignmentSchema = z.object({
  title: z.string().min(3, 'Tiêu đề bài tập tối thiểu 3 ký tự'),
  description: z.string().optional(),
  lesson_id: z.string().uuid().optional().nullable(),
  max_score: z.number().min(1).max(100).default(10.0),
  weight: z.number().min(0).max(100).optional(),
  assignment_type: z.enum(['PRACTICE', 'REGULAR', 'MIDTERM', 'FINAL']).default('REGULAR'),
  due_date: z.string().datetime(),
  attachments: z.any().optional(),
});

const submitAssignmentSchema = z.object({
  content: z.string().max(50_000).optional(),
  file_url: httpUrl('Liên kết bài làm phải bắt đầu bằng http:// hoặc https://').optional().nullable().or(z.literal('')),
});

const gradeSubmissionSchema = z.object({
  student_id: z.string().uuid(),
  score: z.number().min(0),
  feedback: z.string().optional(),
});

/**
 * GET /api/courses/:courseId/assignments
 * Get all assignments for a course with submission statistics
 */
assignmentRouter.get(
  '/courses/:courseId/assignments',
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { courseId } = req.params;
      await requireCourseMember(courseId, user);

      const [assignments, totalEnrolled] = await Promise.all([
        prisma.assignments.findMany({
          where: { course_id: courseId },
          include: {
            // Chỉ bài nộp của người xem (cho my_submission); trước đây nạp bài nộp của cả lớp chỉ để đếm.
            submissions: {
              where: { user_id: user.id },
              select: {
                id: true,
                status: true,
                score: true,
                feedback: true,
                file_url: true,
                content: true,
                user_id: true,
                submitted_at: true,
                first_submitted_at: true,
                last_edited_at: true,
                edit_count: true,
                graded_at: true,
              },
            },
            _count: {
              select: { submissions: true },
            },
          },
          orderBy: { due_date: 'asc' },
        }),
        prisma.enrollments.count({
          where: { course_id: courseId, status: EnrollmentStatus.ACTIVE },
        }),
      ]);
      const gradedRows = assignments.length
        ? await prisma.assignment_Submissions.groupBy({
            by: ['assignment_id'],
            where: { assignment_id: { in: assignments.map((a) => a.id) }, score: { not: null } },
            _count: { _all: true },
          })
        : [];
      const gradedByAssignment = new Map(gradedRows.map((row) => [row.assignment_id, row._count._all]));

      const mappedAssignments = assignments.map((a) => {
        const isStudent = user.role === Role.STUDENT;
        const mySub = a.submissions.find((s) => s.user_id === user.id) || null;
        const submissionsCount = a._count.submissions;
        const gradedCount = gradedByAssignment.get(a.id) ?? 0;
        const pendingCount = Math.max(0, submissionsCount - gradedCount);

        return {
          id: a.id,
          course_id: a.course_id,
          lesson_id: a.lesson_id,
          title: a.title,
          description: a.description,
          max_score: a.max_score,
          weight: a.weight,
          due_date: a.due_date,
          attachments: a.attachments,
          created_at: a.created_at,
          my_submission: mySub,
          submissions_count: submissionsCount,
          graded_count: gradedCount,
          pending_count: pendingCount,
          total_enrolled: totalEnrolled,
        };
      });

      return res.json({
        success: true,
        data: { assignments: mappedAssignments },
      });
    } catch (error: any) {
      if (sendCourseAccessError(res, error)) return;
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

      const lessonError = await lessonLinkError(validated.lesson_id, courseId);
      if (lessonError) {
        return res.status(400).json({ success: false, message: lessonError });
      }

      const dueDate = new Date(validated.due_date);
      const assignmentType = validated.assignment_type || 'REGULAR';
      const defaultWeight =
        assignmentType === 'PRACTICE'
          ? 0
          : assignmentType === 'MIDTERM'
          ? 30
          : assignmentType === 'FINAL'
          ? 50
          : 20;
      const weight = validated.weight !== undefined ? validated.weight : defaultWeight;

      // 1. Create Assignment
      const assignment = await prisma.assignments.create({
        data: {
          course_id: courseId,
          lesson_id: validated.lesson_id || null,
          title: validated.title,
          description: validated.description || null,
          max_score: validated.max_score,
          weight: weight,
          due_date: dueDate,
          attachments: validated.attachments || null,
        },
      });

      // 2. Automatically create an Assessment column in the Gradebook matching the type
      await prisma.assessments.create({
        data: {
          course_id: courseId,
          title: validated.title,
          type: assignmentType as any,
          max_score: validated.max_score,
          weight: weight,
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
    // Sinh viên ngoài khóa / giảng viên khóa khác không xem được đề và bài nộp.
    const { access } = await requireCourseMember(assignment.course_id, user);
    if (!access.manage) {
      assignment.submissions = assignment.submissions.filter((submission: { user_id: string }) => submission.user_id === user.id);
    }

    return res.json({
      success: true,
      data: { assignment },
    });
  } catch (error: any) {
    if (sendCourseAccessError(res, error)) return;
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

    if (!enrollment || (enrollment.status !== EnrollmentStatus.ACTIVE && enrollment.status !== EnrollmentStatus.COMPLETED)) {
      return res.status(403).json({
        success: false,
        message: 'Bạn phải đang theo học khóa học này để nộp bài.',
      });
    }

    const now = new Date();
    const existing = await prisma.assignment_Submissions.findUnique({
      where: { assignment_id_user_id: { assignment_id: id, user_id: user.id } },
    });
    const plan = planSubmission(existing, validated, now, new Date(assignment.due_date));
    if (plan.kind === 'unchanged') {
      return res.json({
        success: true,
        message: 'Bài nộp không có thay đổi so với lần nộp trước.',
        data: { submission: existing, unchanged: true },
      });
    }
    const isLate = plan.data.status === SubmissionStatus.LATE;
    const isEdit = plan.kind === 'edit';

    const submission = await prisma.assignment_Submissions.upsert({
      where: {
        assignment_id_user_id: {
          assignment_id: id,
          user_id: user.id,
        },
      },
      update: plan.data,
      create: {
        assignment_id: id,
        user_id: user.id,
        ...plan.data,
      },
    });

    // Sự kiện học tập
    void trackEvent({
      event_type: isEdit ? 'ASSIGNMENT_EDIT' : 'ASSIGNMENT_SUBMIT',
      user_id: user.id,
      actor_role: user.role,
      course_id: assignment.course_id,
      entity_type: 'ASSIGNMENT',
      entity_id: id,
      metadata: {
        is_late: isLate,
        edit_count: plan.data.edit_count,
        due_date: new Date(assignment.due_date).toISOString(),
      },
    });

    // Trigger Notifications for Student and Instructor
    notifyAssignmentSubmitted({
      studentId: user.id,
      studentName: user.full_name || 'Học viên',
      instructorId: assignment.course.instructor_id,
      courseId: assignment.course_id,
      courseTitle: assignment.course.title,
      assignmentId: assignment.id,
      assignmentTitle: assignment.title,
      isEdit,
    }).catch(console.error);

    // Recalculate unified course progress across lessons, assignments, and quizzes
    const progressResult = await recalculateCourseProgress(user.id, assignment.course_id);

    const baseMessage = isEdit
      ? `Đã cập nhật bài nộp (lần sửa thứ ${plan.data.edit_count}). Giảng viên sẽ thấy thời gian bạn sửa bài.`
      : 'Nộp bài tập thành công!';
    return res.json({
      success: true,
      message: isLate ? `${baseMessage} (Ghi nhận nộp muộn.)` : baseMessage,
      data: {
        submission,
        progress_percentage: progressResult.progressPercentage,
        total_items: progressResult.totalItems,
        completed_items: progressResult.completedItems,
      },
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

      // 1. Update or create submission record
      const submission = await prisma.assignment_Submissions.upsert({
        where: {
          assignment_id_user_id: {
            assignment_id: id,
            user_id: validated.student_id,
          },
        },
        update: {
          score: validated.score,
          feedback: validated.feedback || null,
          status: 'GRADED',
          graded_at: new Date(),
          graded_by: user.id,
        },
        create: {
          assignment_id: id,
          user_id: validated.student_id,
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

      void trackEvent({
        event_type: 'ASSIGNMENT_GRADED',
        user_id: validated.student_id,
        actor_role: 'STUDENT',
        course_id: assignment.course_id,
        entity_type: 'ASSIGNMENT',
        entity_id: assignment.id,
        metadata: { score: validated.score, max_score: assignment.max_score, graded_by: user.id },
      });

      // Trigger notification for Student
      notifyAssignmentGraded({
        studentId: validated.student_id,
        courseId: assignment.course_id,
        courseTitle: assignment.course.title,
        assignmentTitle: assignment.title,
        score: validated.score,
        maxScore: assignment.max_score,
        feedback: validated.feedback,
      }).catch(console.error);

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

/**
 * GET /api/assignments/:id/submissions
 * Instructor views all student submissions for an assignment
 */
assignmentRouter.get(
  '/assignments/:id/submissions',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { id } = req.params;

      const assignment = await prisma.assignments.findUnique({
        where: { id },
        include: { course: true },
      });

      if (!assignment) {
        return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
      }

      if (user.role === Role.INSTRUCTOR && assignment.course.instructor_id !== user.id) {
        return res.status(403).json({ success: false, message: 'Bạn không có quyền xem bài nộp của khóa học này.' });
      }

      // Fetch enrolled students and their submissions (both ACTIVE and COMPLETED)
      const enrollments = await prisma.enrollments.findMany({
        where: {
          course_id: assignment.course_id,
          status: { in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
        },
        include: {
          user: {
            select: {
              id: true,
              full_name: true,
              student_code: true,
              email: true,
              avatar_url: true,
              student: {
                select: { student_code: true, class_name: true },
              },
            },
          },
        },
        orderBy: { user: { full_name: 'asc' } },
      });

      const submissions = await prisma.assignment_Submissions.findMany({
        where: { assignment_id: id },
        include: {
          student: {
            select: {
              id: true,
              full_name: true,
              student_code: true,
              email: true,
              avatar_url: true,
              student: {
                select: { student_code: true, class_name: true },
              },
            },
          },
        },
        orderBy: { submitted_at: 'desc' },
      });

      const submissionMap = new Map(submissions.map((s) => [s.user_id, s]));

      const studentSubmissions = enrollments.map((e) => {
        const sub = submissionMap.get(e.user_id);
        const studentInfo = {
          id: e.user.id,
          full_name: e.user.full_name,
          student_code: e.user.student_code || (e.user as any).student?.student_code || '---',
          email: e.user.email,
          avatar_url: e.user.avatar_url,
        };
        return {
          student: studentInfo,
          submission: sub || null,
          has_submitted: !!sub,
          status: sub ? sub.status : 'NOT_SUBMITTED',
          score: sub?.score ?? null,
          feedback: sub?.feedback ?? null,
          submitted_at: sub?.submitted_at ?? null,
          first_submitted_at: sub?.first_submitted_at ?? null,
          last_edited_at: sub?.last_edited_at ?? null,
          edit_count: sub?.edit_count ?? 0,
          content: sub?.content ?? null,
          file_url: sub?.file_url ?? null,
        };
      });

      return res.json({
        success: true,
        data: {
          assignment: {
            id: assignment.id,
            title: assignment.title,
            max_score: assignment.max_score,
            weight: assignment.weight,
            due_date: assignment.due_date,
          },
          submissions: studentSubmissions,
          total_enrolled: enrollments.length,
          total_submitted: submissions.length,
          total_graded: submissions.filter((s) => s.score !== null).length,
          total_pending: Math.max(0, submissions.length - submissions.filter((s) => s.score !== null).length),
        },
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: error.message });
    }
  }
);

/**
 * PATCH /api/assignments/:id/lesson
 * Gắn bài tập vào một bài học của khóa (hoặc bỏ gắn với lesson_id = null)
 */
assignmentRouter.patch(
  '/assignments/:id/lesson',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { lesson_id } = z.object({ lesson_id: z.string().uuid().nullable() }).parse(req.body);
      const assignment = await prisma.assignments.findUnique({
        where: { id: req.params.id },
        include: { course: { select: { instructor_id: true } } },
      });

      if (!assignment) {
        return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
      }
      if (user.role === Role.INSTRUCTOR && assignment.course.instructor_id !== user.id) {
        return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa bài tập của khóa học này.' });
      }
      const lessonError = await lessonLinkError(lesson_id, assignment.course_id);
      if (lessonError) {
        return res.status(400).json({ success: false, message: lessonError });
      }

      const updated = await prisma.assignments.update({ where: { id: assignment.id }, data: { lesson_id } });
      return res.json({
        success: true,
        message: lesson_id ? 'Đã gắn bài tập vào bài học.' : 'Đã chuyển bài tập về mục chung của khóa học.',
        data: { assignment: updated },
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
 * DELETE /api/assignments/:id
 * Delete assignment and cascade delete calendar events and assessments
 */
const deleteAssignmentHandler = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const { id } = req.params;

    const assignment = await prisma.assignments.findUnique({
      where: { id },
      include: { course: true },
    });

    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
    }

    if (user.role === Role.INSTRUCTOR && assignment.course.instructor_id !== user.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa bài tập của khóa học này.' });
    }

    // 1. Delete linked calendar events
    const calEvents = await prisma.calendar_Events.findMany({
      where: { course_id: assignment.course_id },
    });
    const matchedCalEventIds = calEvents
      .filter((e) => {
        const meta = (e.metadata as any) || {};
        return meta.assignment_id === id || (e.title && e.title.includes(assignment.title));
      })
      .map((e) => e.id);

    if (matchedCalEventIds.length > 0) {
      await prisma.calendar_Events.deleteMany({
        where: { id: { in: matchedCalEventIds } },
      });
    }

    // 2. Delete linked assessment in Gradebook
    await prisma.assessments.deleteMany({
      where: {
        course_id: assignment.course_id,
        OR: [
          { assignment_id: id },
          { title: assignment.title, type: 'ASSIGNMENT' },
        ],
      },
    });

    // 3. Delete submissions
    await prisma.assignment_Submissions.deleteMany({ where: { assignment_id: id } });

    // 4. Delete the assignment
    await prisma.assignments.delete({ where: { id } });

    return res.json({ success: true, message: 'Đã xóa bài tập và đồng bộ xóa khỏi Lịch học & Sổ điểm thành công.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

assignmentRouter.delete('/assignments/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), deleteAssignmentHandler);
assignmentRouter.delete('/courses/:courseId/assignments/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), deleteAssignmentHandler);

