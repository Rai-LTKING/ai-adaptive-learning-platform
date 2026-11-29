import { Router } from 'express';
import { EnrollmentStatus, Role, NotificationType } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { computeCourseProgress, persistCourseProgress } from '../services/course-progress.service';
import { progressChanged } from '../services/course-progress.utils';
import { createNotification } from '../services/notification.service';
import { syncCourseMembership } from '../services/collab-provision.service';
import { trackEvent } from '../services/learning-events.service';
import { availabilityFromAttempts } from '../modules/quiz/availability.service';
import { sendServerError } from '../middlewares/server-error';
import { matchesSearch } from '../modules/course/search-text';

const router = Router();

// Helper to verify course ownership
async function checkCourseOwnership(courseId: string, user: { id: string; role: Role }) {
  const course = await prisma.courses.findUnique({
    where: { id: courseId },
    select: { id: true, instructor_id: true, title: true },
  });

  if (!course) {
    return { error: 'Khóa học không tồn tại.', status: 404 };
  }

  // Admin has access to all courses
  if (user.role === Role.ADMIN) {
    return { course };
  }

  // Instructor must own the course
  if (user.role === Role.INSTRUCTOR && course.instructor_id !== user.id) {
    return {
      error: 'Bạn không có quyền quản lý danh sách học viên của khóa học này (Khóa học thuộc về giảng viên khác).',
      status: 403,
    };
  }

  return { course };
}

// =============================================================
// 1. GHI DANH KHÓA HỌC DÀNH CHO HỌC VIÊN (SELF-ENROLL)
// =============================================================
router.post('/:courseId', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const userId = req.user!.id;

    const course = await prisma.courses.findUnique({
      where: { id: courseId },
      include: { _count: { select: { lessons: true } } },
    });

    // Khóa nháp, đã lưu trữ hoặc đã xóa không nhận ghi danh (giống cách GET /courses/:id ẩn chúng với người ngoài).
    if (!course || course.deleted_at || course.status !== 'PUBLISHED') {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    // Giảng viên phụ trách không được tự đăng ký khóa học của chính mình
    if (course.instructor_id === userId) {
      await prisma.enrollments.deleteMany({
        where: { user_id: userId, course_id: courseId },
      });
      return res.status(400).json({
        success: false,
        message: 'Bạn là giảng viên phụ trách khóa học này nên không thể tự đăng ký làm học viên.',
      });
    }

    // Quản trị viên hệ thống có toàn quyền, không cần ghi danh
    if (req.user!.role === Role.ADMIN) {
      return res.status(400).json({
        success: false,
        message: 'Tài khoản Quản trị viên quản trị toàn hệ thống, không cần ghi danh vào khóa học.',
      });
    }

    // Khóa học riêng tư không cho phép tự đăng ký, chỉ có thể tham gia khi được giảng viên thêm vào
    if (course.is_private) {
      return res.status(403).json({
        success: false,
        message: 'Khóa học này là khóa học riêng tư. Bạn chỉ có thể tham gia khi được giảng viên thêm vào danh sách lớp.',
      });
    }

    const previousEnrollment = await prisma.enrollments.findUnique({
      where: { user_id_course_id: { user_id: userId, course_id: courseId } },
      select: { id: true, status: true },
    });
    // Đã đang học: không ghi lại, không gửi thông báo lần nữa.
    const isNewOrReturning = !previousEnrollment || previousEnrollment.status === EnrollmentStatus.DROPPED;

    const enrollment = await prisma.enrollments.upsert({
      where: {
        user_id_course_id: {
          user_id: userId,
          course_id: courseId,
        },
      },
      update: {
        last_accessed_at: new Date(),
        // Tự ghi danh lại sau khi bị bỏ khỏi khóa: mở lại quyền học.
        status: EnrollmentStatus.ACTIVE,
      },
      create: {
        user_id: userId,
        course_id: courseId,
        progress_percentage: 0.0,
        status: EnrollmentStatus.ACTIVE,
        enrollment_source: 'SELF',
      },
      include: {
        course: {
          select: { id: true, title: true },
        },
      },
    });

    if (!previousEnrollment) {
      void trackEvent({
        event_type: 'COURSE_ENROLL',
        user_id: userId,
        actor_role: req.user!.role,
        course_id: courseId,
        entity_type: 'COURSE',
        entity_id: courseId,
        metadata: { course_title: course.title, enrollment_source: 'SELF' },
      });
    }

    if (!isNewOrReturning) {
      return res.status(200).json({ success: true, message: 'Bạn đã ghi danh khóa học này.', data: { enrollment } });
    }

    // Notify student about successful enrollment
    await createNotification({
      userId,
      title: 'Ghi danh khóa học thành công',
      message: `Bạn đã ghi danh thành công khóa học "${course.title}". Hãy bắt đầu học ngay!`,
      type: NotificationType.COURSE_ENROLLMENT,
      linkUrl: `/courses/${courseId}`,
    });

    // Notify instructor about new student enrollment
    if (course.instructor_id && course.instructor_id !== userId) {
      await createNotification({
        userId: course.instructor_id,
        title: 'Sinh viên mới ghi danh',
        message: `Học viên ${req.user!.full_name || ''} đã đăng ký vào khóa học "${course.title}".`,
        type: NotificationType.COURSE_ENROLLMENT,
        linkUrl: `/courses/${courseId}?tab=students`,
      });
    }

    // Auto-join the course's Collaborative Workspace + class group chat, if any.
    syncCourseMembership({ courseId, userId, action: 'add' }).catch((err) => console.error('Collab sync failed:', err));

    return res.status(201).json({
      success: true,
      message: 'Ghi danh khóa học thành công!',
      data: { enrollment },
    });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// =============================================================
// 2. LẤY KHÓA HỌC TÔI ĐÃ GHI DANH (MY COURSES)
// =============================================================
router.get('/my-courses', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;

    const enrollments = await prisma.enrollments.findMany({
      where: {
        user_id: userId,
        status: { not: EnrollmentStatus.DROPPED },
        course: {
          instructor_id: { not: userId },
          deleted_at: null,
        },
      },
      include: {
        course: {
          include: {
            instructor: {
              select: { id: true, full_name: true, avatar_url: true },
            },
            category: true,
            _count: {
              select: { lessons: true },
            },
          },
        },
      },
      orderBy: { last_accessed_at: 'desc' },
    });

    return res.json({ success: true, data: { enrollments } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// =============================================================
// 3. KIỂM TRA TRẠNG THÁI GHI DANH
// =============================================================
router.get('/:courseId/status', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const userId = req.user!.id;

    const course = await prisma.courses.findUnique({
      where: { id: courseId },
      select: { id: true, instructor_id: true },
    });

    const isOwnerInstructor = course?.instructor_id === userId;
    const isAdmin = req.user!.role === Role.ADMIN;
    const canManage = isOwnerInstructor || isAdmin;

    // Giảng viên sở hữu khóa học không phải là học viên
    if (isOwnerInstructor) {
      // Dọn dẹp bản ghi ghi danh cũ nếu từng bị lưu nhầm
      await prisma.enrollments.deleteMany({
        where: { user_id: userId, course_id: courseId },
      });

      return res.json({
        success: true,
        data: {
          isEnrolled: false,
          isOwnerInstructor: true,
          canManage: true,
          enrollment: null,
          progressInfo: null,
        },
      });
    }

    const enrollment = await prisma.enrollments.findUnique({
      where: {
        user_id_course_id: {
          user_id: userId,
          course_id: courseId,
        },
      },
    });

    let progressInfo = null;
    let currentEnrollment = enrollment;
    let quizAvailability = {};
    let completedLessonIds: string[] = [];
    if (enrollment) {
      const completions = await prisma.lesson_Completions.findMany({
        where: { user_id: userId, lesson: { course_id: courseId } },
        select: { lesson_id: true },
      });
      completedLessonIds = completions.map((completion) => completion.lesson_id);
      // GET chỉ đọc; chỉ ghi lại ghi danh khi tiến độ thực sự đổi (vd. giảng viên vừa thêm bài) — trước đây ghi mỗi lần xem.
      progressInfo = await computeCourseProgress(userId, courseId);
      if (progressChanged(enrollment, progressInfo)) await persistCourseProgress(userId, courseId, progressInfo);
      currentEnrollment = {
        ...enrollment,
        progress_percentage: progressInfo.progressPercentage,
        status: progressInfo.isCompleted ? EnrollmentStatus.COMPLETED : enrollment.status,
      };
      if (req.user!.role === Role.STUDENT) {
        const quizzes = await prisma.quizzes.findMany({
          where: {
            status: 'PUBLISHED',
            OR: [{ course_id: courseId }, { lesson: { course_id: courseId } }],
          },
          select: {
            id: true,
            status: true,
            start_date: true,
            due_date: true,
            allow_retake: true,
            max_attempts: true,
            attempts: { where: { user_id: userId }, select: { status: true } },
          },
        });
        quizAvailability = Object.fromEntries(quizzes.map((quiz) => [quiz.id, availabilityFromAttempts({
          status: quiz.status,
          startDate: quiz.start_date,
          dueDate: quiz.due_date,
          allowRetake: quiz.allow_retake,
          maxAttempts: quiz.max_attempts,
        }, quiz.attempts.map((attempt) => attempt.status))]));
      }
    }

    return res.json({
      success: true,
      data: {
        isEnrolled: !!enrollment,
        isOwnerInstructor: false,
        canManage,
        enrollment: currentEnrollment,
        progressInfo,
        quizAvailability,
        completedLessonIds,
      },
    });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// =============================================================
// 4. GIẢNG VIÊN / ADMIN: LẤY DANH SÁCH HỌC VIÊN TRONG KHÓA HỌC
// =============================================================
router.get(
  '/courses/:courseId/students',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { courseId } = req.params;
      const { search } = req.query;

      const check = await checkCourseOwnership(courseId, req.user!);
      if (check.error) {
        return res.status(check.status).json({ success: false, message: check.error });
      }

      const whereEnrollment: any = { course_id: courseId, status: { not: EnrollmentStatus.DROPPED } };
      // Lọc không phân biệt dấu ("tram" khớp "Trâm"): Postgres `contains` phân biệt dấu, lớp học chỉ vài chục người
      // nên lọc sau khi tải.
      const q = typeof search === 'string' ? search.trim() : '';

      const allEnrollments = await prisma.enrollments.findMany({
        where: whereEnrollment,
        include: {
          user: {
            select: {
              id: true,
              student_code: true,
              full_name: true,
              email: true,
              phone: true,
              avatar_url: true,
              is_verified: true,
              student: true,
            },
          },
        },
        orderBy: { enrolled_at: 'desc' },
      });
      const enrollments = q
        ? allEnrollments.filter((e) => [e.user.student_code, e.user.full_name, e.user.email].some((v) => !!v && matchesSearch([v], q)))
        : allEnrollments;

      return res.json({
        success: true,
        data: {
          course: check.course,
          students: enrollments.map((e) => ({
            enrollmentId: e.id,
            enrolledAt: e.enrolled_at,
            lastAccessedAt: e.last_accessed_at,
            progressPercentage: e.progress_percentage,
            status: e.status,
            enrollmentSource: e.enrollment_source,
            student: e.user,
          })),
          total: enrollments.length,
        },
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

// =============================================================
// 5. GIẢNG VIÊN / ADMIN: THÊM 1 HỌC VIÊN VÀO KHÓA HỌC (THEO STUDENT ID)
// =============================================================
router.post(
  '/courses/:courseId/add-student',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { courseId } = req.params;
      const { studentCode } = req.body;

      if (!studentCode) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập Mã số học viên (Student ID).' });
      }

      const check = await checkCourseOwnership(courseId, req.user!);
      if (check.error) {
        return res.status(check.status).json({ success: false, message: check.error });
      }

      const cleanCode = String(studentCode).trim();

      // Tìm kiếm Student theo Student ID
      const studentUser = await prisma.users.findFirst({
        where: {
          OR: [{ student_code: cleanCode }, { student: { student_code: cleanCode } }],
        },
        select: {
          id: true,
          student_code: true,
          full_name: true,
          email: true,
          role: true,
        },
      });

      // GIẢNG VIÊN KHÔNG ĐƯỢC TỰ Ý TẠO ACCOUNT MỚI
      if (!studentUser) {
        return res.status(404).json({
          success: false,
          code: 'STUDENT_NOT_FOUND',
          message: `Không tìm thấy học viên với mã số "${cleanCode}" trong hệ thống. Vui lòng liên hệ Quản trị viên để khởi tạo học viên trước.`,
        });
      }

      if (studentUser.id === check.course!.instructor_id) {
        return res.status(400).json({
          success: false,
          code: 'CANNOT_ENROLL_INSTRUCTOR',
          message: 'Không thể thêm giảng viên phụ trách khóa học vào danh sách học viên.',
        });
      }

      // Kiểm tra xem đã ghi danh chưa
      const existingEnrollment = await prisma.enrollments.findUnique({
        where: {
          user_id_course_id: {
            user_id: studentUser.id,
            course_id: courseId,
          },
        },
      });

      if (existingEnrollment?.status === EnrollmentStatus.DROPPED) {
        await prisma.enrollments.update({ where: { id: existingEnrollment.id }, data: { status: EnrollmentStatus.ACTIVE, enrolled_by: req.user!.id } });
        return res.status(201).json({ success: true, message: `Đã thêm lại ${studentUser.full_name} vào khóa học.`, data: { enrollment: { ...existingEnrollment, status: EnrollmentStatus.ACTIVE } } });
      }
      if (existingEnrollment) {
        return res.status(400).json({
          success: false,
          code: 'ALREADY_ENROLLED',
          message: `Học viên "${studentUser.full_name}" (${cleanCode}) đã được ghi danh vào khóa học này từ trước.`,
        });
      }

      // Tạo Enrollment mới
      const newEnrollment = await prisma.enrollments.create({
        data: {
          user_id: studentUser.id,
          course_id: courseId,
          progress_percentage: 0.0,
          status: EnrollmentStatus.ACTIVE,
          enrollment_source: req.user!.role === Role.ADMIN ? 'ADMIN' : 'INSTRUCTOR',
          enrolled_by: req.user!.id,
        },
      });

      void trackEvent({
        event_type: 'COURSE_ENROLL',
        user_id: studentUser.id,
        actor_role: Role.STUDENT,
        course_id: courseId,
        entity_type: 'COURSE',
        entity_id: courseId,
        metadata: { enrollment_source: newEnrollment.enrollment_source, enrolled_by: req.user!.id },
      });

      // Thông báo cho sinh viên
      await createNotification({
        userId: studentUser.id,
        title: 'Bạn vừa được ghi danh vào khóa học mới!',
        message: `Giảng viên đã thêm bạn vào khóa học "${check.course?.title}". Hãy bắt đầu học ngay!`,
        type: 'SYSTEM',
        linkUrl: `/courses/${courseId}`,
      });

      // Auto-join the course's Collaborative Workspace + class group chat, if any.
      syncCourseMembership({ courseId, userId: studentUser.id, action: 'add' }).catch((err) => console.error('Collab sync failed:', err));

      return res.status(201).json({
        success: true,
        message: `Đã thêm học viên "${studentUser.full_name}" (${cleanCode}) vào khóa học thành công!`,
        data: {
          enrollment: newEnrollment,
          student: studentUser,
        },
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

// =============================================================
// 6. GIẢNG VIÊN / ADMIN: IMPORT DANH SÁCH STUDENT ID VÀO KHÓA HỌC
// =============================================================
router.post(
  '/courses/:courseId/import-students',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { courseId } = req.params;
      const { studentCodes } = req.body;

      if (!Array.isArray(studentCodes) || studentCodes.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Danh sách Mã số học viên tải lên không hợp lệ hoặc rỗng.',
        });
      }

      const check = await checkCourseOwnership(courseId, req.user!);
      if (check.error) {
        return res.status(check.status).json({ success: false, message: check.error });
      }

      const added: any[] = [];
      const alreadyEnrolled: any[] = [];
      const notFound: any[] = [];
      const invalid: any[] = [];

      for (const rawCode of studentCodes) {
        if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
          invalid.push(rawCode);
          continue;
        }

        const cleanCode = rawCode.trim();

        // Tìm Student
        const studentUser = await prisma.users.findFirst({
          where: {
            OR: [{ student_code: cleanCode }, { student: { student_code: cleanCode } }],
          },
          select: {
            id: true,
            student_code: true,
            full_name: true,
            email: true,
          },
        });

        if (!studentUser) {
          notFound.push(cleanCode);
          continue;
        }

        if (studentUser.id === check.course!.instructor_id) {
          invalid.push(`${cleanCode} (Giảng viên phụ trách khóa học)`);
          continue;
        }

        // Kiểm tra đã có trong lớp chưa
        const existing = await prisma.enrollments.findUnique({
          where: {
            user_id_course_id: {
              user_id: studentUser.id,
              course_id: courseId,
            },
          },
        });

        if (existing?.status === EnrollmentStatus.DROPPED) {
          await prisma.enrollments.update({ where: { id: existing.id }, data: { status: EnrollmentStatus.ACTIVE, enrolled_by: req.user!.id } });
          added.push({ student_code: cleanCode, full_name: studentUser.full_name });
          continue;
        }
        if (existing) {
          alreadyEnrolled.push({
            student_code: cleanCode,
            full_name: studentUser.full_name,
          });
          continue;
        }

        // Tạo Enrollment
        const importedEnrollment = await prisma.enrollments.create({
          data: {
            user_id: studentUser.id,
            course_id: courseId,
            progress_percentage: 0.0,
            status: EnrollmentStatus.ACTIVE,
            enrollment_source: req.user!.role === Role.ADMIN ? 'ADMIN' : 'INSTRUCTOR',
            enrolled_by: req.user!.id,
          },
        });

        void trackEvent({
          event_type: 'COURSE_ENROLL',
          user_id: studentUser.id,
          actor_role: Role.STUDENT,
          course_id: courseId,
          entity_type: 'COURSE',
          entity_id: courseId,
          metadata: { enrollment_source: importedEnrollment.enrollment_source, enrolled_by: req.user!.id, imported: true },
        });

        // Auto-join the course's Collaborative Workspace + class group chat, if any.
        syncCourseMembership({ courseId, userId: studentUser.id, action: 'add' }).catch((err) => console.error('Collab sync failed:', err));

        added.push({
          student_code: cleanCode,
          full_name: studentUser.full_name,
        });
      }

      return res.json({
        success: true,
        message: `Import hoàn tất: ${added.length} đã thêm, ${alreadyEnrolled.length} đã có từ trước, ${notFound.length} không tìm thấy.`,
        data: {
          total: studentCodes.length,
          addedCount: added.length,
          alreadyEnrolledCount: alreadyEnrolled.length,
          notFoundCount: notFound.length,
          invalidCount: invalid.length,
          details: {
            added,
            alreadyEnrolled,
            notFound,
            invalid,
          },
        },
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

// =============================================================
// 7. XÓA HỌC VIÊN KHỎI KHÓA HỌC (REMOVE FROM COURSE)
// =============================================================
router.delete(
  '/courses/:courseId/students/:studentId',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { courseId, studentId } = req.params;

      const check = await checkCourseOwnership(courseId, req.user!);
      if (check.error) {
        return res.status(check.status).json({ success: false, message: check.error });
      }

      const enrollment = await prisma.enrollments.findFirst({
        where: {
          course_id: courseId,
          OR: [{ user_id: studentId }, { user: { student_code: studentId } }],
        },
        include: { user: { select: { full_name: true, student_code: true } } },
      });

      if (!enrollment) {
        return res.status(404).json({ success: false, message: 'Học viên không có trong khóa học này.' });
      }

      // Giữ bản ghi (điểm, bài nộp, tiến độ vẫn còn); chỉ đổi trạng thái để sinh viên mất quyền vào khóa.
      await prisma.enrollments.update({ where: { id: enrollment.id }, data: { status: EnrollmentStatus.DROPPED } });

      void trackEvent({
        event_type: 'COURSE_DROP',
        user_id: enrollment.user_id,
        actor_role: Role.STUDENT,
        course_id: courseId,
        entity_type: 'COURSE',
        entity_id: courseId,
        metadata: { removed_by: req.user!.id },
      });

      // Remove them from the course's Collaborative Workspace + class group chat, if any.
      syncCourseMembership({ courseId, userId: enrollment.user_id, action: 'remove' }).catch((err) => console.error('Collab sync failed:', err));

      return res.json({
        success: true,
        message: `Đã xóa học viên "${enrollment.user.full_name}" khỏi khóa học.`,
      });
    } catch (error: any) {
      return sendServerError(res, error);
    }
  }
);

export default router;
