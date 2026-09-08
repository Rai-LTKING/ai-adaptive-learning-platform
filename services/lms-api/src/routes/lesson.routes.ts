import { Router } from 'express';
import { z } from 'zod';
import { Role, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';

const router = Router({ mergeParams: true });

const lessonSchema = z.object({
  title: z.string().min(2, 'Tiêu đề bài học tối thiểu 2 ký tự'),
  content: z.string().optional(),
  video_url: z.string().optional().or(z.literal('')),
  order_index: z.number().int().default(1),
  is_preview: z.boolean().default(false),
  summary: z.string().optional()
});

// 1. Get Lesson Detail
router.get('/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: {
        materials: true,
        quizzes: {
          include: {
            _count: { select: { questions: true } }
          }
        },
        completions: {
          where: { user_id: req.user!.id }
        }
      }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    // Check enrollment access or preview
    if (!lesson.is_preview && req.user!.role === Role.STUDENT) {
      const enrollment = await prisma.enrollments.findUnique({
        where: {
          user_id_course_id: {
            user_id: req.user!.id,
            course_id: lesson.course_id
          }
        }
      });

      if (!enrollment) {
        return res.status(403).json({
          success: false,
          message: 'Bạn cần ghi danh vào khóa học để xem toàn bộ nội dung bài học này.'
        });
      }
    }

    // Log Activity (Tuần 6 & 8)
    await prisma.activity_Logs.create({
      data: {
        user_id: req.user!.id,
        event_type: 'LESSON_VIEW',
        entity_type: 'LESSON',
        entity_id: lesson.id,
        metadata: { course_id: lesson.course_id, title: lesson.title }
      }
    });

    const isCompleted = lesson.completions.length > 0;

    return res.json({
      success: true,
      data: {
        lesson: {
          ...lesson,
          isCompleted
        }
      }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 2. Create Lesson for a Course
router.post('/course/:courseId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const validated = lessonSchema.parse(req.body);

    const course = await prisma.courses.findUnique({ where: { id: courseId } });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && course.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền thêm bài học vào khóa này.' });
    }

    const lesson = await prisma.lessons.create({
      data: {
        ...validated,
        course_id: courseId
      }
    });

    return res.status(201).json({ success: true, data: { lesson } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 3. Mark Lesson as Completed (Student) & Auto update Progress
router.post('/:id/complete', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: { course: true }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    // 1. Check or create completion record
    await prisma.lesson_Completions.upsert({
      where: {
        user_id_lesson_id: {
          user_id: userId,
          lesson_id: id
        }
      },
      update: {},
      create: {
        user_id: userId,
        lesson_id: id
      }
    });

    // 2. Count total lessons in course
    const totalLessons = await prisma.lessons.count({
      where: { course_id: lesson.course_id }
    });

    // 3. Count completed lessons by user in this course
    const completedCount = await prisma.lesson_Completions.count({
      where: {
        user_id: userId,
        lesson: { course_id: lesson.course_id }
      }
    });

    const progressPercentage = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
    const isFinished = progressPercentage >= 100;

    // 4. Update Enrollment progress
    const updatedEnrollment = await prisma.enrollments.updateMany({
      where: {
        user_id: userId,
        course_id: lesson.course_id
      },
      data: {
        progress_percentage: progressPercentage,
        status: isFinished ? EnrollmentStatus.COMPLETED : EnrollmentStatus.ACTIVE,
        last_accessed_at: new Date()
      }
    });

    // 5. Activity Log
    await prisma.activity_Logs.create({
      data: {
        user_id: userId,
        event_type: 'LESSON_COMPLETE',
        entity_type: 'LESSON',
        entity_id: id,
        metadata: { course_id: lesson.course_id, progress: progressPercentage }
      }
    });

    return res.json({
      success: true,
      message: 'Chúc mừng bạn đã hoàn thành bài học!',
      data: {
        lesson_id: id,
        progress_percentage: progressPercentage,
        is_completed: true,
        course_status: isFinished ? 'COMPLETED' : 'ACTIVE'
      }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 4. Update Lesson (Instructor/Admin)
router.put('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: { course: true }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && lesson.course.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền chỉnh sửa bài học này.' });
    }

    const { title, content, video_url, summary, order_index, is_preview } = req.body;
    const updateData: any = {};
    if (title !== undefined) updateData.title = title.trim();
    if (content !== undefined) updateData.content = content;
    if (video_url !== undefined) updateData.video_url = video_url ? video_url.trim() : null;
    if (summary !== undefined) updateData.summary = summary ? summary.trim() : null;
    if (order_index !== undefined) updateData.order_index = Number(order_index);
    if (is_preview !== undefined) updateData.is_preview = Boolean(is_preview);

    const updated = await prisma.lessons.update({
      where: { id },
      data: updateData
    });

    return res.json({ success: true, data: { lesson: updated }, message: 'Cập nhật bài học thành công.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 5. Delete Lesson (Instructor/Admin)
router.delete('/:id', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: { course: true }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    if (req.user!.role === Role.INSTRUCTOR && lesson.course.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa bài học này.' });
    }

    await prisma.lessons.delete({ where: { id } });

    return res.json({ success: true, message: 'Đã xóa bài học thành công.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
