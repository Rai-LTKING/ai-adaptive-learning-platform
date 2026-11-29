import { Router } from 'express';
import { courseAccessDecision, requireCourseManager as requireCourseManagerAccess, requireCourseMember, sendCourseAccessError } from '../modules/course/course-access';
import { httpUrl } from '../modules/security/html';
import { CATALOG_TTL_SECONDS, catalogListKey, catalogVersion } from '../modules/cache/catalog-cache';
import { cached } from '../services/redis.service';
import { z } from 'zod';
import { Role, CourseStatus, CourseLevel, AssessmentType, QuizType, Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, optionalAuth, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { catalogScope } from '../modules/course/catalog-scope';
import { provisionCourseWorkspace } from '../services/collab-provision.service';
import { buildLegacyAnswerKey, normalizeOptions, questionInputSchema, toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { canManageCourseQuizzes, hasRetroactiveGradingCorrection, normalizeMaxAttempts, quizUpdateSchema, quizVisibilityWhere } from '../modules/quiz/quiz-update.validation';
import { createQuizVersionWithClient, ensureQuizVersion } from '../modules/quiz/quiz-version.service';
import { regradeSubmittedAttempts } from '../modules/quiz/attempt.service';
import { hasLearningAccess } from '../modules/quiz/availability.service';
import { lessonLinkError } from '../modules/course/lesson-link';
import { nextTopicCode } from '../modules/lesson/lesson-topics';
import { CONTENT_EVENT_KEYS } from '@khoaluanlms/learning-events';
import { publishContentEvent } from '../services/learning-events.service';
import { publishToUser } from '../services/realtime-bridge.service';
import { sendServerError } from '../middlewares/server-error';
import { clampWeight } from '../modules/gradebook/assessment-link';
import { COURSE_DATES_MESSAGE, courseDatesInvalid } from '../modules/course/course-dates';
import { matchesSearch } from '../modules/course/search-text';
import { courseCodePrefix, nextCourseCode } from '../modules/course/course-code';

const router = Router();

const courseSchema = z.object({
  title: z.string().min(3, 'Tiêu đề khóa học tối thiểu 3 ký tự'),
  description: z.string().optional(),
  category_id: z.string().uuid('category_id không hợp lệ'),
  course_code: z.string().optional(),
  thumbnail_url: z.string().url().optional().or(z.literal('')),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  is_private: z.boolean().default(false),
  ai_enabled: z.boolean().default(true), // giảng viên tắt AI Tutor cho khóa (ví dụ trong tuần thi)
  start_date: z.string().datetime().optional().nullable().or(z.literal('')),
  end_date: z.string().datetime().optional().nullable().or(z.literal(''))
});

/** Panel AI Tutor đang mở của sinh viên khóa / mở lại ngay khi giảng viên đổi cài đặt. */
async function notifyAiTutorToggle(courseId: string, aiEnabled: boolean) {
  try {
    const learners = await prisma.enrollments.findMany({
      where: { course_id: courseId, status: { in: ['ACTIVE', 'COMPLETED'] } },
      select: { user_id: true },
    });
    await Promise.all(learners.map((l) => publishToUser(l.user_id, 'ai:tutor-status', { course_id: courseId, ai_enabled: aiEnabled })));
  } catch (error) {
    console.warn('[ai] notify tutor toggle failed:', (error as Error).message);
  }
}

// 1. Get all courses (Public catalog)
router.get('/', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { category_id, level, search, status } = req.query;

    // Khóa nháp / lưu trữ chỉ dành cho giảng viên (khóa của mình) và admin; admin thấy cả khóa riêng tư.
    const scope = catalogScope(status, req.user ? { id: req.user.id, role: req.user.role } : null, req.query.include_private === '1');
    if (!scope.ok) return res.status(scope.status).json({ success: false, message: scope.message });
    const whereClause: any = { ...scope.where, deleted_at: null };

    if (category_id) {
      whereClause.category_id = String(category_id);
    }

    if (level) {
      whereClause.level = level as CourseLevel;
    }

    // Tìm theo từ khóa làm ở dưới (không phân biệt dấu): ILIKE của Postgres phân biệt dấu nên "mang" không ra "Mạng".
    const searchText = typeof search === 'string' ? search : '';

    // Danh mục công khai (giống nhau với mọi người xem) được cache; danh sách nháp / riêng tư của giảng viên, admin thì không.
    const isPublicScope = whereClause.status === CourseStatus.PUBLISHED && whereClause.is_private === false;
    const load = () =>
      prisma.courses.findMany({
        where: whereClause,
        include: {
          instructor: {
            select: { id: true, full_name: true, avatar_url: true }
          },
          category: {
            select: { id: true, name: true, slug: true }
          },
          _count: {
            select: { lessons: true, enrollments: true, materials: true, quizzes: true }
          }
        },
        orderBy: { created_at: 'desc' }
      }).then((rows) => rows.filter((course) => matchesSearch([course.title, course.description, course.course_code], searchText)));
    const courses = isPublicScope ? await cached(catalogListKey(await catalogVersion(), req.query), CATALOG_TTL_SECONDS, load) : await load();

    return res.json({ success: true, data: { courses } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 2. Get Courses created by current Instructor
router.get('/instructor/my-created', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const courses = await prisma.courses.findMany({
      where: { instructor_id: req.user!.id, deleted_at: null },
      include: {
        category: true,
        _count: {
          select: { lessons: true, enrollments: true, materials: true, quizzes: true, assignments: true }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ success: true, data: { courses } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Quiz của mọi khóa giảng viên phụ trách (gắn thẳng khóa hoặc qua bài học), chỉ các trường danh sách cần.
// Thay cho việc thư viện đề gọi GET /courses/:id cho từng khóa (kéo theo nội dung bài học) chỉ để lấy tên quiz.
router.get('/instructor/my-quizzes', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const owner = { instructor_id: req.user!.id, deleted_at: null };
    const quizzes = await prisma.quizzes.findMany({
      where: { OR: [{ course: owner }, { lesson: { course: owner } }] },
      select: {
        id: true,
        title: true,
        status: true,
        quiz_type: true,
        course: { select: { id: true, title: true } },
        lesson: { select: { course: { select: { id: true, title: true } } } },
        _count: { select: { questions: true } },
      },
      orderBy: { created_at: 'desc' },
    });
    return res.json({
      success: true,
      data: {
        quizzes: quizzes.map((quiz) => {
          const course = quiz.course ?? quiz.lesson?.course ?? null;
          return { id: quiz.id, title: quiz.title, status: quiz.status, quiz_type: quiz.quiz_type, question_count: quiz._count.questions, course_id: course?.id ?? null, course_title: course?.title ?? '' };
        }),
      },
    });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 3. Get Course Detail by ID
// Nội dung HTML của bài chỉ trả cho người quản lý khóa (trình sửa bài trên web dùng); sinh viên / khách đọc nội dung
// qua GET /lessons/:id (có kiểm tra ghi danh), nên trang khóa học không phải tải HTML của mọi bài.
router.get('/:id', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const loadCourse = () => prisma.courses.findUnique({
      where: { id },
      include: {
        instructor: {
          select: { id: true, full_name: true, avatar_url: true, academic_title: true }
        },
        category: true,
        lessons: {
          select: {
            id: true,
            title: true,
            order_index: true,
            is_preview: true,
            summary: true,
            video_url: true,
            quizzes: {
              where: { status: 'PUBLISHED' },
              select: { id: true, title: true, time_limit: true, pass_percentage: true }
            }
          },
          orderBy: { order_index: 'asc' }
        },
        materials: {
          orderBy: { uploaded_at: 'desc' }
        },
        quizzes: {
          where: { status: 'PUBLISHED' },
          include: {
            _count: {
              select: { attempts: true, questions: { where: { is_active: true } } }
            }
          },
          orderBy: { created_at: 'desc' }
        },
        _count: {
          select: { enrollments: true, lessons: true, materials: true, quizzes: true, assignments: true }
        }
      }
    });
    // Bản chung cho sinh viên / khách được cache theo phiên bản catalog; người quản lý khóa luôn đọc trực tiếp.
    const mightManage = req.user?.role === Role.ADMIN || req.user?.role === Role.INSTRUCTOR;
    const course = mightManage ? await loadCourse() : await cached(`cache:course:${id}:v${await catalogVersion()}`, CATALOG_TTL_SECONDS, loadCourse);

    if (!course || course.deleted_at) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }
    // Bản nháp / khóa riêng tư: người ngoài nhận 404 như khóa không tồn tại.
    const enrollmentStatus = req.user
      ? (await prisma.enrollments.findFirst({ where: { course_id: id, user_id: req.user.id }, select: { status: true } }))?.status ?? null
      : null;
    if (!courseAccessDecision(course, req.user ?? null, enrollmentStatus).preview) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    const canManage = req.user?.role === Role.ADMIN || (req.user?.role === Role.INSTRUCTOR && course.instructor_id === req.user.id);
    if (canManage && course.lessons.length) {
      const contents = await prisma.lessons.findMany({ where: { course_id: id }, select: { id: true, content: true } });
      const byId = new Map(contents.map((lesson) => [lesson.id, lesson.content]));
      (course as { lessons: Array<Record<string, unknown>> }).lessons = course.lessons.map((lesson) => ({ ...lesson, content: byId.get(lesson.id) ?? null }));
    }

    return res.json({ success: true, data: { course } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 4. Create Course (Instructor or Admin)
router.post('/', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const validated = courseSchema.parse(req.body);
    const startDate = validated.start_date ? new Date(validated.start_date) : null;
    const endDate = validated.end_date ? new Date(validated.end_date) : null;
    if (courseDatesInvalid(startDate, endDate)) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: COURSE_DATES_MESSAGE });
    }

    // Không gửi mã môn thì tự sinh từ tên khóa (MMT1001…), không trùng với mã đang có cùng tiền tố.
    let courseCode = validated.course_code?.trim().toUpperCase() || null;
    if (!courseCode) {
      const prefix = courseCodePrefix(validated.title);
      const existing = await prisma.courses.findMany({
        where: { course_code: { startsWith: prefix, mode: 'insensitive' } },
        select: { course_code: true },
      });
      courseCode = nextCourseCode(prefix, existing.map((item) => item.course_code));
    }

    const course = await prisma.courses.create({
      data: {
        title: validated.title,
        description: validated.description,
        category_id: validated.category_id,
        course_code: courseCode,
        thumbnail_url: validated.thumbnail_url || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=80',
        level: validated.level,
        status: validated.status,
        is_private: validated.is_private ?? false,
        start_date: startDate,
        end_date: endDate,
        instructor_id: req.user!.id
      },
      include: {
        instructor: {
          select: { id: true, full_name: true }
        },
        category: true
      }
    });

    // Auto-provision the course's Collaborative Workspace + synced class group chat.
    provisionCourseWorkspace({
      courseId: course.id,
      courseTitle: course.title,
      instructorId: course.instructor_id,
    }).catch((err) => console.error('Failed to provision course workspace:', err));

    return res.status(201).json({ success: true, data: { course } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

// 5. Update Course
router.put('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const existingCourse = await prisma.courses.findUnique({ where: { id } });
    if (!existingCourse || existingCourse.deleted_at) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    // Check ownership if instructor
    if (req.user!.role === Role.INSTRUCTOR && existingCourse.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa khóa học này.' });
    }

    const validated = courseSchema.partial().parse(req.body);
    const updateData: any = { ...validated };
    if ('start_date' in validated) {
      updateData.start_date = validated.start_date ? new Date(validated.start_date) : null;
    }
    if ('end_date' in validated) {
      updateData.end_date = validated.end_date ? new Date(validated.end_date) : null;
    }
    const nextStart = 'start_date' in updateData ? updateData.start_date : existingCourse.start_date;
    const nextEnd = 'end_date' in updateData ? updateData.end_date : existingCourse.end_date;
    if (courseDatesInvalid(nextStart, nextEnd)) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: COURSE_DATES_MESSAGE });
    }

    const updatedCourse = await prisma.courses.update({
      where: { id },
      data: updateData
    });
    if (typeof validated.ai_enabled === 'boolean' && validated.ai_enabled !== existingCourse.ai_enabled) {
      void notifyAiTutorToggle(id, validated.ai_enabled);
    }

    return res.json({ success: true, data: { course: updatedCourse } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ.' });
    }
    return sendServerError(res, error);
  }
});

// Chủ đề câu hỏi của khóa (đơn vị kiến thức cho ngân hàng câu hỏi, ma trận đề và Adaptive Learning).
async function requireCourseManager(req: AuthenticatedRequest, courseId: string) {
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { id: true, instructor_id: true } });
  if (!course) throw Object.assign(new Error('Khóa học không tồn tại.'), { status: 404 });
  if (req.user!.role !== Role.ADMIN && course.instructor_id !== req.user!.id) {
    throw Object.assign(new Error('Bạn không có quyền quản lý chủ đề của khóa học này.'), { status: 403 });
  }
  return course;
}

router.get('/:id/topics', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    await requireCourseManager(req, req.params.id);
    const topics = await prisma.course_Question_Topics.findMany({
      where: { course_id: req.params.id },
      orderBy: [{ order_index: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, code: true, order_index: true, _count: { select: { lessons: true, questions: true } } },
    });
    return res.json({ success: true, data: { topics } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

router.post('/:id/topics', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    await requireCourseManager(req, req.params.id);
    const { name } = z.object({ name: z.string().trim().min(2, 'Tên chủ đề tối thiểu 2 ký tự').max(120) }).parse(req.body);
    const existing = await prisma.course_Question_Topics.findMany({ where: { course_id: req.params.id }, select: { name: true, code: true } });
    const duplicate = existing.find((topic) => topic.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'));
    if (duplicate) return res.status(409).json({ success: false, message: 'Khóa học đã có chủ đề này.' });
    const topic = await prisma.course_Question_Topics.create({
      data: { course_id: req.params.id, name, code: nextTopicCode(existing.map((topic) => topic.code)), order_index: existing.length },
      select: { id: true, name: true, code: true, order_index: true },
    });
    return res.status(201).json({ success: true, data: { topic } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendServerError(res, error);
  }
});

// 6. Delete Course
// Chuyển giao khóa học cho giảng viên khác (admin) — bắt buộc trước khi xóa tài khoản giảng viên.
router.put('/:id/instructor', authenticateToken, requireRole([Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const instructorId = typeof req.body?.instructor_id === 'string' ? req.body.instructor_id : '';
    const [course, instructor] = await Promise.all([
      prisma.courses.findUnique({ where: { id }, select: { id: true, deleted_at: true } }),
      prisma.users.findUnique({ where: { id: instructorId }, select: { id: true, role: true, deleted_at: true, is_locked: true, instructor_status: true } }),
    ]);
    if (!course || course.deleted_at) return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    if (!instructor || instructor.deleted_at || instructor.is_locked || instructor.role !== Role.INSTRUCTOR || instructor.instructor_status === 'PENDING') {
      return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Chọn một giảng viên đang hoạt động.' });
    }
    const updated = await prisma.courses.update({ where: { id }, data: { instructor_id: instructor.id }, select: { id: true, instructor_id: true } });
    return res.json({ success: true, message: 'Đã chuyển giao khóa học.', data: { course: updated } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

router.delete('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const existingCourse = await prisma.courses.findUnique({ where: { id } });
    if (!existingCourse || existingCourse.deleted_at) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && existingCourse.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa khóa học này.' });
    }

    // Xóa mềm: ẩn khỏi danh mục và mọi danh sách, giữ điểm/bài nộp của sinh viên.
    // Không gian cộng tác của lớp (kể cả nhóm nhỏ) được lưu trữ cùng lúc: biến khỏi danh sách "Nhóm học"
    // nhưng giữ lịch sử. Trước đây chúng mồ côi và collab cũng không cho xóa workspace tạo tự động.
    await prisma.$transaction([
      prisma.courses.update({ where: { id }, data: { deleted_at: new Date(), status: 'ARCHIVED' } }),
      prisma.workspaces.updateMany({ where: { course_id: id }, data: { is_archived: true } }),
    ]);
    void publishContentEvent(CONTENT_EVENT_KEYS.COURSE_DELETED, { course_id: id, requested_by: req.user!.id });

    return res.json({ success: true, message: 'Đã xóa khóa học thành công.' });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 7. Materials Management
router.get('/:id/materials', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    await requireCourseMember(id, req.user!);
    const materials = await prisma.course_Materials.findMany({
      where: { course_id: id },
      orderBy: { uploaded_at: 'desc' }
    });
    return res.json({ success: true, data: { materials } });
  } catch (error: any) {
    if (sendCourseAccessError(res, error)) return;
    return sendServerError(res, error);
  }
});

router.post('/:id/materials', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    await requireCourseManagerAccess(id, req.user!);
    const materialSchema = z.object({
      file_name: z.string().min(1, 'Tên tài liệu không được để trống'),
      file_url: httpUrl('Đường dẫn tập tin phải bắt đầu bằng http:// hoặc https://'),
      file_type: z.string().default('document'),
      lesson_id: z.string().uuid().optional().nullable()
    });

    const validated = materialSchema.parse(req.body);
    const lessonError = await lessonLinkError(validated.lesson_id, id);
    if (lessonError) {
      return res.status(400).json({ success: false, message: lessonError });
    }

    const material = await prisma.course_Materials.create({
      data: {
        course_id: id,
        lesson_id: validated.lesson_id || null,
        file_name: validated.file_name,
        file_url: validated.file_url,
        file_type: validated.file_type
      }
    });
    // ai-service đưa tài liệu vào Qdrant (RAG) và báo trạng thái realtime.
    void publishContentEvent(CONTENT_EVENT_KEYS.MATERIAL_CREATED, { course_id: id, material_id: material.id, lesson_id: material.lesson_id, requested_by: req.user!.id });

    return res.status(201).json({ success: true, data: { material }, message: 'Thêm tài liệu thành công.' });
  } catch (error: any) {
    if (sendCourseAccessError(res, error)) return;
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

// Gắn tài liệu vào một bài học của khóa (lesson_id = null: tài liệu chung của khóa)
router.patch('/:id/materials/:materialId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id, materialId } = req.params;
    const { lesson_id } = z.object({ lesson_id: z.string().uuid().nullable() }).parse(req.body);
    const material = await prisma.course_Materials.findUnique({ where: { id: materialId }, include: { course: { select: { instructor_id: true } } } });
    if (!material || material.course_id !== id) {
      return res.status(404).json({ success: false, message: 'Tài liệu không tồn tại trong khóa học này.' });
    }
    if (req.user!.role === Role.INSTRUCTOR && material.course?.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa tài liệu của khóa học này.' });
    }
    const lessonError = await lessonLinkError(lesson_id, id);
    if (lessonError) {
      return res.status(400).json({ success: false, message: lessonError });
    }
    const updated = await prisma.course_Materials.update({ where: { id: materialId }, data: { lesson_id } });
    void publishContentEvent(CONTENT_EVENT_KEYS.MATERIAL_LESSON_CHANGED, { course_id: id, material_id: materialId, lesson_id });
    return res.json({ success: true, message: lesson_id ? 'Đã gắn tài liệu vào bài học.' : 'Đã chuyển tài liệu về mục chung của khóa học.', data: { material: updated } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

async function findManagedMaterial(courseId: string, materialId: string, user: NonNullable<AuthenticatedRequest['user']>) {
  const material = await prisma.course_Materials.findUnique({ where: { id: materialId }, include: { course: { select: { instructor_id: true } } } });
  if (!material || material.course_id !== courseId) return { error: 404 as const };
  if (user.role === Role.INSTRUCTOR && material.course?.instructor_id !== user.id) return { error: 403 as const };
  return { material };
}

router.delete('/:id/materials/:materialId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id, materialId } = req.params;
    const found = await findManagedMaterial(id, materialId, req.user!);
    if (found.error === 404) return res.status(404).json({ success: false, message: 'Tài liệu không tồn tại trong khóa học này.' });
    if (found.error === 403) return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa tài liệu của khóa học này.' });
    await prisma.course_Materials.delete({ where: { id: materialId } });
    void publishContentEvent(CONTENT_EVENT_KEYS.MATERIAL_DELETED, { course_id: id, material_id: materialId });
    return res.json({ success: true, message: 'Đã xóa tài liệu.' });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Xử lý lại tài liệu cho AI (ví dụ sau khi lỗi tải file hoặc đổi model embedding)
router.post('/:id/materials/:materialId/reindex', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id, materialId } = req.params;
    const found = await findManagedMaterial(id, materialId, req.user!);
    if (found.error === 404) return res.status(404).json({ success: false, message: 'Tài liệu không tồn tại trong khóa học này.' });
    if (found.error === 403) return res.status(403).json({ success: false, message: 'Bạn không có quyền xử lý tài liệu của khóa học này.' });
    const material = await prisma.course_Materials.update({ where: { id: materialId }, data: { parsed_status: 'PENDING', parse_error: null } });
    void publishContentEvent(CONTENT_EVENT_KEYS.MATERIAL_REINDEX, { course_id: id, material_id: materialId, lesson_id: material.lesson_id, requested_by: req.user!.id });
    return res.status(202).json({ success: true, message: 'Đã gửi yêu cầu xử lý lại tài liệu.', data: { material } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 8. Quizzes Management
router.get('/:id/quizzes', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const course = await prisma.courses.findUnique({ where: { id }, select: { instructor_id: true } });
    if (!course) return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    const canManage = canManageCourseQuizzes(req.user!.role, req.user!.id, course.instructor_id);
    if (req.user!.role === Role.INSTRUCTOR && !canManage) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền quản lý quiz của khóa học này.' });
    }
    if (req.user!.role === Role.STUDENT) {
      const enrollment = await prisma.enrollments.findUnique({ where: { user_id_course_id: { user_id: req.user!.id, course_id: id } } });
      if (!hasLearningAccess(enrollment?.status)) {
        return res.status(403).json({ success: false, message: 'Bạn chưa được ghi danh vào khóa học này.' });
      }
    }
    const quizzes = await prisma.quizzes.findMany({
      where: { course_id: id, ...quizVisibilityWhere(canManage) },
      include: {
        ...(canManage ? { questions: {
          where: { is_active: true },
          select: { id: true, content: true, content_blocks: true, type: true, options: true, interaction_config: true, points: true, order_index: true }
        } } : {}),
        _count: {
          select: { attempts: true, questions: { where: { is_active: true } } }
        }
      },
      orderBy: { created_at: 'desc' }
    });
    return res.json({ success: true, data: { quizzes } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

router.post('/:id/quizzes', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const targetCourse = await prisma.courses.findUnique({ where: { id }, select: { instructor_id: true } });
    if (!targetCourse) return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    if (req.user!.role !== Role.ADMIN && targetCourse.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền tạo quiz trong khóa học này.' });
    }
    const quizSchema = z.object({
      title: z.string().min(3, 'Tiêu đề Quiz tối thiểu 3 ký tự'),
      time_limit: z.number().int().positive().default(15),
      pass_percentage: z.number().min(0).max(100).default(60.0),
      quiz_type: z.enum(['PRACTICE', 'REGULAR', 'MIDTERM', 'FINAL']).default('REGULAR'),
      start_date: z.string().datetime().optional().nullable().or(z.literal('')),
      due_date: z.string().datetime().optional().nullable().or(z.literal('')),
      allow_retake: z.boolean().default(true),
      max_attempts: z.number().int().min(0).default(0),
      max_tab_switches: z.number().int().min(0).max(50).default(0),
      lesson_id: z.string().uuid().optional().nullable(),
      weight: z.number().min(0).max(100).optional(),
      is_ai_generated: z.boolean().default(false),
      shuffle_options: z.boolean().default(false),
      shuffle_questions: z.boolean().default(false),
      question_limit: z.number().int().positive().nullable().optional(),
      result_visibility: z.enum(['FULL_REVIEW', 'SCORE_ONLY', 'AFTER_DUE_DATE', 'HIDDEN']).default('FULL_REVIEW'),
      status: z.literal('DRAFT').default('DRAFT'),
      questions: z.array(questionInputSchema).optional()
    });

    const validated = quizSchema.parse(req.body);
    const quizLessonError = await lessonLinkError(validated.lesson_id, id);
    if (quizLessonError) {
      return res.status(400).json({ success: false, message: quizLessonError });
    }

    // Kiểm tra ràng buộc: Mỗi môn học chỉ có tối đa 1 bài Giữa kỳ và 1 bài Cuối kỳ
    if (validated.quiz_type === 'MIDTERM') {
      const existingMidterm = await prisma.quizzes.findFirst({
        where: { course_id: id, quiz_type: 'MIDTERM' }
      });
      if (existingMidterm) {
        return res.status(400).json({
          success: false,
          message: 'Khóa học đã có 1 bài kiểm tra Giữa kỳ. Mỗi môn học chỉ có duy nhất 1 bài Giữa kỳ (30%).'
        });
      }
    }

    if (validated.quiz_type === 'FINAL') {
      const existingFinal = await prisma.quizzes.findFirst({
        where: { course_id: id, quiz_type: 'FINAL' }
      });
      if (existingFinal) {
        return res.status(400).json({
          success: false,
          message: 'Khóa học đã có 1 bài thi Cuối kỳ. Mỗi môn học chỉ có duy nhất 1 bài Cuối kỳ (50%).'
        });
      }
    }

    const startDate = validated.start_date ? new Date(validated.start_date) : null;
    const dueDate = validated.due_date ? new Date(validated.due_date) : null;
    if (validated.result_visibility === 'AFTER_DUE_DATE' && !dueDate) return res.status(400).json({ success: false, code: 'DUE_DATE_REQUIRED', message: 'Cần đặt hạn làm bài để công bố điểm sau khi hết hạn.' });

    const quiz = await prisma.$transaction(async (tx) => {
      const createdQuiz = await tx.quizzes.create({
        data: {
        course_id: id,
        lesson_id: validated.lesson_id || null,
        title: validated.title,
        time_limit: validated.time_limit,
        pass_percentage: validated.pass_percentage,
        quiz_type: validated.quiz_type,
        is_ai_generated: validated.is_ai_generated,
        shuffle_options: validated.shuffle_options,
        shuffle_questions: validated.shuffle_questions,
        question_limit: validated.question_limit,
        result_visibility: validated.result_visibility,
        allow_retake: validated.allow_retake,
        max_attempts: normalizeMaxAttempts(validated.allow_retake, validated.max_attempts),
        max_tab_switches: validated.max_tab_switches,
        start_date: startDate,
        due_date: dueDate,
        status: validated.status,
        total_points: (validated.questions || []).reduce((sum, question) => sum + question.points, 0),
        questions: validated.questions && validated.questions.length > 0 ? {
          create: validated.questions.map((q, index) => {
            const options = normalizeOptions(q.options);
            const answerKey = q.answer_key || buildLegacyAnswerKey(q.type, q.correct_answer, options) || {};
            return {
              content: q.content,
              content_blocks: q.content_blocks as Prisma.InputJsonValue | undefined,
              type: q.type,
              options: options as Prisma.InputJsonValue,
              interaction_config: (q.interaction_config || {}) as Prisma.InputJsonValue,
              answer_key: answerKey as Prisma.InputJsonValue,
              grading_config: (q.grading_config || {}) as Prisma.InputJsonValue,
              correct_answer: toLegacyCorrectAnswer(answerKey),
              explanation: q.explanation || null,
              points: q.points,
              order_index: q.order_index ?? index,
              bank_revision_id: q.bank_revision_id,
              topic_id: q.topic_id,
              learning_outcome_id: q.learning_outcome_id,
              bloom_level: q.bloom_level,
              difficulty: q.difficulty,
              is_ai_generated: validated.is_ai_generated,
            };
          })
        } : undefined
        },
        include: {
          questions: true
        }
      });

    // Tự động tạo cột điểm Quiz trong Sổ Điểm theo đúng 4 nhóm chuẩn hóa
      let assessType: AssessmentType = AssessmentType.REGULAR;
      let assessWeight = 20;

      if (validated.quiz_type === 'PRACTICE') {
        assessType = AssessmentType.PRACTICE;
        assessWeight = 0;
      } else if (validated.quiz_type === 'MIDTERM') {
        assessType = AssessmentType.MIDTERM;
        assessWeight = 30;
      } else if (validated.quiz_type === 'FINAL') {
        assessType = AssessmentType.FINAL;
        assessWeight = 50;
      } else {
        assessType = AssessmentType.REGULAR;
        assessWeight = 20;
      }

      await tx.assessments.create({
        data: {
          course_id: id,
          title: validated.title,
          type: assessType,
          max_score: 10.0,
          weight: assessWeight,
          due_date: dueDate,
          quiz_id: createdQuiz.id,
        },
      });

    // Nếu có lịch mở hoặc hạn chót, tự động tạo Sự kiện Lịch học ở ngày hết hạn
      if (dueDate || startDate) {
        const deadlineDate = dueDate || startDate;
        await tx.calendar_Events.create({
        data: {
          course_id: id,
          created_by: req.user!.id,
          title: `Hạn làm Quiz: ${validated.title}`,
          description: `Bài kiểm tra trắc nghiệm (${validated.time_limit} phút)`,
          event_type: 'QUIZ_DEADLINE',
          start_time: deadlineDate!,
          end_time: deadlineDate!,
          is_mandatory: true,
          metadata: {
            quiz_id: createdQuiz.id,
            time_limit: validated.time_limit,
            due_date: deadlineDate,
          },
        },
        });
      }
      return createdQuiz;
    });

    return res.status(201).json({ success: true, data: { quiz }, message: 'Tạo Quiz bài kiểm tra thành công.' });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

router.put('/:id/quizzes/:quizId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id, quizId } = req.params;
    const validated = quizUpdateSchema.parse(req.body);
    const {
      title,
      time_limit,
      pass_percentage,
      quiz_type,
      lesson_id,
      shuffle_options,
      shuffle_questions,
      question_limit,
      result_visibility,
      allow_retake,
      max_attempts,
      max_tab_switches,
      start_date,
      due_date,
      weight,
      answer_correction_reason,
      questions
    } = validated;

    const quiz = await prisma.quizzes.findUnique({
      where: { id: quizId },
      include: { course: true, questions: true, _count: { select: { attempts: true } } }
    });

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Bài kiểm tra không tồn tại.' });
    }
    if (quiz.course_id !== id) {
      return res.status(404).json({ success: false, message: 'Bài kiểm tra không thuộc khóa học này.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && quiz.course?.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa bài kiểm tra này.' });
    }

    // Kiểm tra ràng buộc khi đổi loại thành MIDTERM hoặc FINAL
    if (quiz_type !== undefined) {
      if (quiz_type === 'MIDTERM') {
        const existingMidterm = await prisma.quizzes.findFirst({
          where: { course_id: id, quiz_type: 'MIDTERM', id: { not: quizId } }
        });
        if (existingMidterm) {
          return res.status(400).json({
            success: false,
            message: 'Khóa học đã có 1 bài kiểm tra Giữa kỳ. Mỗi môn học chỉ có duy nhất 1 bài Giữa kỳ (30%).'
          });
        }
      }

      if (quiz_type === 'FINAL') {
        const existingFinal = await prisma.quizzes.findFirst({
          where: { course_id: id, quiz_type: 'FINAL', id: { not: quizId } }
        });
        if (existingFinal) {
          return res.status(400).json({
            success: false,
            message: 'Khóa học đã có 1 bài thi Cuối kỳ. Mỗi môn học chỉ có duy nhất 1 bài Cuối kỳ (50%).'
          });
        }
      }
    }

    const existingQuestions = new Map(quiz.questions.map((question) => [question.id, question]));
    const preparedQuestions = questions?.map((question, index) => {
      const options = normalizeOptions(question.options);
      const answerKey = question.answer_key || buildLegacyAnswerKey(question.type, question.correct_answer, options) || {};
      return { question, index, options, answerKey };
    });
    const unknownQuestion = preparedQuestions?.find(({ question }) => question.id && !existingQuestions.has(question.id));
    const futureQuestionCount = preparedQuestions?.length ?? quiz.questions.filter((question) => question.is_active).length;
    if (quiz.status === 'PUBLISHED' && (question_limit === null ? 0 : question_limit ?? quiz.question_limit ?? 0) > futureQuestionCount) {
      return res.status(400).json({ success: false, code: 'INVALID_QUESTION_LIMIT', message: 'Số câu ra đề vượt quá số câu có trong quiz.' });
    }
    if (unknownQuestion?.question.id) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_QUIZ_PAYLOAD',
        message: `Question ${unknownQuestion.question.id} does not belong to this quiz.`,
      });
    }
    const correctedQuestionIds = quiz.status === 'PUBLISHED'
      ? (preparedQuestions || []).flatMap(({ question, answerKey }) => {
          if (!question.id) return [];
          const previous = existingQuestions.get(question.id)!;
          const previousOptions = normalizeOptions(Array.isArray(previous.options) ? previous.options as any : []);
          const previousKey = previous.answer_key || buildLegacyAnswerKey(previous.type === 'MCQ' ? 'SINGLE_CHOICE' : previous.type, previous.correct_answer, previousOptions) || {};
          return hasRetroactiveGradingCorrection(previousKey, answerKey, previous.grading_config, question.grading_config)
            ? [question.id]
            : [];
        })
      : [];
    if (correctedQuestionIds.length > 0 && !answer_correction_reason) {
      return res.status(409).json({
        success: false,
        code: 'ANSWER_CORRECTION_REASON_REQUIRED',
        message: 'Bạn phải nhập lý do khi đính chính đáp án của quiz đã phát hành.',
      });
    }
    if (quiz.status === 'PUBLISHED' && Array.isArray(questions)) {
      await ensureQuizVersion(quizId, req.user!.id);
    }

    const updateLessonError = await lessonLinkError(lesson_id, id);
    if (updateLessonError) {
      return res.status(400).json({ success: false, message: updateLessonError });
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (time_limit !== undefined) updateData.time_limit = Number(time_limit);
    if (pass_percentage !== undefined) updateData.pass_percentage = Number(pass_percentage);
    if (quiz_type !== undefined) updateData.quiz_type = quiz_type;
    if (lesson_id !== undefined) updateData.lesson_id = lesson_id || null;
    if (shuffle_options !== undefined) updateData.shuffle_options = Boolean(shuffle_options);
    if (shuffle_questions !== undefined) updateData.shuffle_questions = shuffle_questions;
    if (question_limit !== undefined) updateData.question_limit = question_limit;
    if (result_visibility !== undefined) {
      updateData.result_visibility = result_visibility;
      if (result_visibility === 'HIDDEN' && quiz.result_visibility !== 'HIDDEN') updateData.grades_released_at = null;
    }
    if ((result_visibility ?? quiz.result_visibility) === 'AFTER_DUE_DATE' && !(due_date === undefined ? quiz.due_date : due_date)) {
      return res.status(400).json({ success: false, code: 'DUE_DATE_REQUIRED', message: 'Cần đặt hạn làm bài để công bố điểm sau khi hết hạn.' });
    }
    if (allow_retake !== undefined) updateData.allow_retake = Boolean(allow_retake);
    if (max_attempts !== undefined || allow_retake === false) {
      updateData.max_attempts = normalizeMaxAttempts(allow_retake ?? quiz.allow_retake, max_attempts ?? quiz.max_attempts);
    }
    if (max_tab_switches !== undefined) updateData.max_tab_switches = max_tab_switches;
    if (start_date !== undefined) updateData.start_date = start_date ? new Date(start_date) : null;
    if (due_date !== undefined) updateData.due_date = due_date ? new Date(due_date) : null;

    const fullUpdatedQuiz = await prisma.$transaction(async (tx) => {
      await tx.quizzes.update({
        where: { id: quizId },
        data: updateData,
      });

    // Cập nhật lại câu hỏi nếu được cung cấp
    if (preparedQuestions) {
      const retainedIds: string[] = [];
      for (const { question, index, options, answerKey } of preparedQuestions) {
        const data = {
          content: question.content.trim(),
          content_blocks: question.content_blocks as Prisma.InputJsonValue | undefined,
          type: question.type,
          options: options as Prisma.InputJsonValue,
          interaction_config: (question.interaction_config || {}) as Prisma.InputJsonValue,
          answer_key: answerKey as Prisma.InputJsonValue,
          grading_config: (question.grading_config || {}) as Prisma.InputJsonValue,
          correct_answer: toLegacyCorrectAnswer(answerKey),
          explanation: question.explanation?.trim() || null,
          points: question.points,
          order_index: question.order_index ?? index,
          bank_revision_id: question.bank_revision_id,
          topic_id: question.topic_id,
          learning_outcome_id: question.learning_outcome_id,
          bloom_level: question.bloom_level,
          difficulty: question.difficulty,
          is_active: true,
        };
        if (question.id) {
          await tx.questions.update({ where: { id: question.id }, data });
          retainedIds.push(question.id);
        } else {
          const created = await tx.questions.create({ data: { ...data, quiz_id: quizId, is_ai_generated: false } });
          retainedIds.push(created.id);
        }
      }
      await tx.questions.updateMany({
        where: { quiz_id: quizId, ...(retainedIds.length > 0 ? { id: { notIn: retainedIds } } : {}) },
        data: { is_active: false },
      });
      await tx.quizzes.update({
        where: { id: quizId },
        data: { total_points: preparedQuestions.reduce((sum, entry) => sum + entry.question.points, 0) },
      });

      for (const questionId of correctedQuestionIds) {
        const previous = existingQuestions.get(questionId)!;
        const next = preparedQuestions.find((entry) => entry.question.id === questionId)!;
        const affectedAttempts = await tx.quiz_Attempts.count({
          where: { quiz_id: quizId, status: { in: ['COMPLETED', 'PENDING_MANUAL', 'FAILED'] }, answers: { some: { question_id: questionId } } },
        });
        await tx.answer_Key_Revisions.create({
          data: {
            question_id: questionId,
            changed_by: req.user!.id,
            previous_key: (previous.answer_key as Prisma.InputJsonValue) || Prisma.JsonNull,
            new_key: next.answerKey as Prisma.InputJsonValue,
            reason: answer_correction_reason!,
            affected_attempts: affectedAttempts,
          },
        });
      }
    }

    // Cập nhật Sổ điểm (Assessments)
    const assessmentUpdate: any = {};
    if (title !== undefined) assessmentUpdate.title = title;
    if (due_date !== undefined) assessmentUpdate.due_date = due_date ? new Date(due_date) : null;
    if (quiz_type !== undefined) {
      if (quiz_type === 'PRACTICE') {
        assessmentUpdate.type = AssessmentType.PRACTICE;
        assessmentUpdate.weight = 0;
      } else if (quiz_type === 'MIDTERM') {
        assessmentUpdate.type = AssessmentType.MIDTERM;
        assessmentUpdate.weight = 30;
      } else if (quiz_type === 'FINAL') {
        assessmentUpdate.type = AssessmentType.FINAL;
        assessmentUpdate.weight = 50;
      } else {
        assessmentUpdate.type = AssessmentType.REGULAR;
        assessmentUpdate.weight = 20;
      }
    } else if (weight !== undefined) {
      assessmentUpdate.weight = clampWeight(weight, 20);
    }

    if (Object.keys(assessmentUpdate).length > 0) {
      await tx.assessments.updateMany({
        where: { quiz_id: quizId },
        data: assessmentUpdate
      });
    }

    // Cập nhật hoặc tạo Lịch sự kiện ở ngày hết hạn
    const finalStart = updateData.start_date !== undefined ? updateData.start_date : quiz.start_date;
    const finalEnd = updateData.due_date !== undefined ? updateData.due_date : quiz.due_date;
    if (finalEnd || finalStart) {
      const existingCal = await tx.calendar_Events.findFirst({
        where: { course_id: id, metadata: { path: ['quiz_id'], equals: quizId } }
      });
      const deadlineDate = finalEnd || finalStart;

      if (existingCal) {
        await tx.calendar_Events.update({
          where: { id: existingCal.id },
          data: {
            title: `Hạn làm Quiz: ${updateData.title || quiz.title}`,
            start_time: deadlineDate,
            end_time: deadlineDate,
            metadata: { quiz_id: quizId, time_limit: updateData.time_limit || quiz.time_limit, due_date: deadlineDate }
          }
        });
      } else {
        await tx.calendar_Events.create({
          data: {
            course_id: id,
            created_by: req.user!.id,
            title: `Hạn làm Quiz: ${updateData.title || quiz.title}`,
            description: `Bài kiểm tra trắc nghiệm (${updateData.time_limit || quiz.time_limit} phút)`,
            event_type: 'QUIZ_DEADLINE',
            start_time: deadlineDate,
            end_time: deadlineDate,
            is_mandatory: true,
            metadata: { quiz_id: quizId, time_limit: updateData.time_limit || quiz.time_limit, due_date: deadlineDate }
          }
        });
      }
    } else if (start_date !== undefined || due_date !== undefined) {
      await tx.calendar_Events.deleteMany({
        where: { course_id: id, metadata: { path: ['quiz_id'], equals: quizId } },
      });
    }

    if (quiz.status === 'PUBLISHED' && (preparedQuestions || Object.keys(updateData).length > 0)) {
      await createQuizVersionWithClient(tx, quizId, req.user!.id, answer_correction_reason || 'Published quiz update');
    }

      return tx.quizzes.findUnique({
        where: { id: quizId },
        include: { questions: { where: { is_active: true }, orderBy: { order_index: 'asc' } } },
      });
    });

    const regrade = correctedQuestionIds.length > 0
      ? await regradeSubmittedAttempts(quizId, correctedQuestionIds)
      : { affectedAttempts: 0, regraded: 0, scoreChanged: 0, failures: [] };

    return res.json({ success: true, data: { quiz: fullUpdatedQuiz, regrade }, message: 'Cập nhật bài kiểm tra thành công.' });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, code: 'INVALID_QUIZ_PAYLOAD', message: error.errors[0].message, details: error.flatten() });
    }
    return sendServerError(res, error);
  }
});

router.delete('/:id/quizzes/:quizId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id, quizId } = req.params;

    const quiz = await prisma.quizzes.findUnique({
      where: { id: quizId },
      include: { course: true },
    });

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Bài kiểm tra không tồn tại.' });
    }

    // 1. Xóa các sự kiện lịch học tương ứng
    const calEvents = await prisma.calendar_Events.findMany({
      where: { course_id: id },
    });
    const matchedCalEventIds = calEvents
      .filter((e) => {
        const meta = (e.metadata as any) || {};
        return meta.quiz_id === quizId || (e.title && e.title.includes(quiz.title));
      })
      .map((e) => e.id);

    if (matchedCalEventIds.length > 0) {
      await prisma.calendar_Events.deleteMany({
        where: { id: { in: matchedCalEventIds } },
      });
    }

    // 2. Xóa cột điểm tương ứng trong Sổ Điểm
    await prisma.assessments.deleteMany({
      where: {
        course_id: id,
        OR: [
          { quiz_id: quizId },
          { title: quiz.title, type: 'QUIZ' },
        ],
      },
    });

    // 3. Xóa các lần thi và câu hỏi
    await prisma.quiz_Attempts.deleteMany({ where: { quiz_id: quizId } });
    await prisma.questions.deleteMany({ where: { quiz_id: quizId } });

    // 4. Xóa Quiz
    await prisma.quizzes.delete({ where: { id: quizId } });

    return res.json({ success: true, message: 'Đã xóa Quiz và đồng bộ xóa khỏi Lịch học & Sổ điểm thành công.' });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

export default router;
