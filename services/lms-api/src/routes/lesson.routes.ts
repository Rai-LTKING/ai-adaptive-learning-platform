import { Router } from 'express';
import { httpUrl, isHttpUrl, sanitizeRichHtml } from '../modules/security/html';
import { z } from 'zod';
import { Role, EnrollmentStatus } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { recalculateCourseProgress } from '../services/course-progress.service';
import {
  applyVideoHeartbeat,
  isVideoRequirementMet,
  lessonHasVideo,
  summarizeVideoProgress,
  toVideoProgressState,
  VIDEO_REQUIRED_RATIO,
  videoHeartbeatSchema,
} from '../modules/lesson/video-progress';
import { loadVideoProgress } from '../modules/lesson/video-progress.service';
import { isFirstWithin, publishContentEvent, trackEvent } from '../services/learning-events.service';
import { CONTENT_EVENT_KEYS } from '@khoaluanlms/learning-events';
import { replaceLessonTopics, topicIdsSchema } from '../modules/lesson/lesson-topics';
import { sendServerError } from '../middlewares/server-error';

const router = Router({ mergeParams: true });

const lessonSchema = z.object({
  title: z.string().min(2, 'Tiêu đề bài học tối thiểu 2 ký tự'),
  // null được coi như bỏ trống (form sửa bài gửi null cho ô để trống, client khác có thể gửi null khi tạo).
  content: z.string().max(2_000_000).nullish().transform((value) => (value == null ? undefined : sanitizeRichHtml(value))),
  video_url: httpUrl('Liên kết video phải bắt đầu bằng http:// hoặc https://').or(z.literal('')).nullish().transform((value) => value ?? undefined),
  order_index: z.number({ invalid_type_error: 'Thứ tự bài học phải là số' }).int().default(1),
  is_preview: z.boolean().default(false),
  summary: z.string().nullish().transform((value) => value ?? undefined)
});

// 1. Get Lesson Detail
router.get('/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;

    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: {
        course: {
          select: { id: true, title: true, instructor_id: true }
        },
        materials: true,
        quizzes: {
          include: {
            _count: { select: { questions: true } }
          }
        },
        completions: {
          where: { user_id: req.user!.id }
        },
        topics: { include: { topic: { select: { id: true, name: true, code: true } } } }
      }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    const isOwnerOrAdmin = req.user!.role === Role.ADMIN || lesson.course.instructor_id === req.user!.id;

    // Check enrollment access or preview
    if (!isOwnerOrAdmin && !lesson.is_preview) {
      const enrollment = await prisma.enrollments.findUnique({
        where: {
          user_id_course_id: {
            user_id: req.user!.id,
            course_id: lesson.course_id
          }
        }
      });

      if (!enrollment || enrollment.status === EnrollmentStatus.DROPPED) {
        return res.status(403).json({
          success: false,
          message: 'Khóa học này yêu cầu đăng ký. Vui lòng ghi danh vào khóa học để xem nội dung bài học này.'
        });
      }
    }

    // Mở lại cùng bài trong 30 phút (F5, chuyển qua lại) chỉ tính là một lượt xem.
    if (await isFirstWithin(`evt:dedupe:LESSON_VIEW:${req.user!.id}:${lesson.id}`, 30 * 60)) {
      void trackEvent({
        event_type: 'LESSON_VIEW',
        user_id: req.user!.id,
        actor_role: req.user!.role,
        course_id: lesson.course_id,
        entity_type: 'LESSON',
        entity_id: lesson.id,
        metadata: { title: lesson.title },
      });
    }

    const isCompleted = lesson.completions.length > 0;
    const videoProgress = req.user!.role === Role.STUDENT && lessonHasVideo(lesson)
      ? summarizeVideoProgress(await loadVideoProgress(req.user!.id, lesson))
      : null;

    return res.json({
      success: true,
      data: {
        lesson: {
          ...lesson,
          // Sinh viên không thấy bài kiểm tra còn là bản nháp; giảng viên/admin vẫn thấy để soạn.
          quizzes: isOwnerOrAdmin ? lesson.quizzes : lesson.quizzes.filter((quiz) => quiz.status !== 'DRAFT'),
          // Làm sạch cả khi đọc: nội dung cũ lưu trước khi có bộ lọc vẫn an toàn với mọi client.
          content: sanitizeRichHtml(lesson.content),
          isCompleted,
          video_progress: videoProgress
        }
      }
    });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// 2. Create Lesson for a Course
router.post('/course/:courseId', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { courseId } = req.params;
    const validated = lessonSchema.parse(req.body);
    const topicIds = topicIdsSchema.parse(req.body.topic_ids);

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
        ...(validated.summary ? { summary_source: 'MANUAL', summary_updated_at: new Date() } : {}),
        course_id: courseId
      }
    });
    if (topicIds?.length) await replaceLessonTopics(lesson.id, courseId, topicIds);
    if (lesson.content?.trim()) void publishContentEvent(CONTENT_EVENT_KEYS.LESSON_UPDATED, { course_id: courseId, lesson_id: lesson.id });

    return res.status(201).json({ success: true, data: { lesson } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

// 3. Mark Lesson as Completed (Student) & Auto update Progress
router.post('/:id/complete', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    if (req.user!.role === Role.INSTRUCTOR || req.user!.role === Role.ADMIN) {
      return res.status(403).json({
        success: false,
        message: 'Giảng viên và Quản trị viên chỉ có quyền xem trước bài giảng, không cần ghi nhận tiến độ hoàn thành của học viên.'
      });
    }

    const lesson = await prisma.lessons.findUnique({
      where: { id },
      include: { course: true }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }

    // Must be actively enrolled to record completions and course progress
    const enrollment = await prisma.enrollments.findUnique({
      where: {
        user_id_course_id: {
          user_id: userId,
          course_id: lesson.course_id
        }
      }
    });

    if (!enrollment || enrollment.status === EnrollmentStatus.DROPPED) {
      return res.status(403).json({
        success: false,
        message: 'Bạn đang ở chế độ học thử. Vui lòng đăng ký khóa học để lưu tiến độ hoàn thành bài học.'
      });
    }

    // Bài học có video: phải xem đủ thời lượng yêu cầu (trình phát không cho tua).
    if (lessonHasVideo(lesson)) {
      const progress = await loadVideoProgress(userId, lesson);
      if (!isVideoRequirementMet(progress)) {
        const watchedPercent = progress && progress.durationSeconds > 0
          ? Math.floor((progress.watchedSeconds / progress.durationSeconds) * 100)
          : 0;
        return res.status(400).json({
          success: false,
          code: 'VIDEO_WATCH_REQUIRED',
          message: `Bạn cần xem tối thiểu ${VIDEO_REQUIRED_RATIO * 100}% video bài học trước khi hoàn thành (hiện đã xem ${watchedPercent}%).`,
          data: { video_progress: summarizeVideoProgress(progress) },
        });
      }
    }

    // 1. Check or create completion record
    const alreadyCompleted = await prisma.lesson_Completions.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: id } },
      select: { id: true },
    });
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

    // 2. Recalculate unified course progress across lessons, assignments, and quizzes
    const progressResult = await recalculateCourseProgress(userId, lesson.course_id);

    // 3. Sự kiện học tập (chỉ lần hoàn thành đầu tiên)
    if (!alreadyCompleted) {
      void trackEvent({
        event_type: 'LESSON_COMPLETE',
        user_id: userId,
        actor_role: req.user!.role,
        course_id: lesson.course_id,
        entity_type: 'LESSON',
        entity_id: id,
        metadata: {
          progress: progressResult.progressPercentage,
          total_items: progressResult.totalItems,
          completed_items: progressResult.completedItems,
        },
      });
    }

    return res.json({
      success: true,
      message: 'Chúc mừng bạn đã hoàn thành bài học!',
      data: {
        lesson_id: id,
        progress_percentage: progressResult.progressPercentage,
        total_items: progressResult.totalItems,
        completed_items: progressResult.completedItems,
        is_completed: true,
        course_status: progressResult.isCompleted ? 'COMPLETED' : 'ACTIVE',
      },
    });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

// Ghi nhận thời gian xem video bài học (trình phát gửi định kỳ khi đang phát)
router.post('/:id/video-progress', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    if (req.user!.role !== Role.STUDENT) {
      return res.status(403).json({ success: false, message: 'Chỉ ghi nhận tiến độ xem video của học viên.' });
    }
    const input = videoHeartbeatSchema.parse(req.body);
    const userId = req.user!.id;
    const lesson = await prisma.lessons.findUnique({ where: { id: req.params.id }, select: { id: true, course_id: true, video_url: true } });
    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
    }
    if (!lessonHasVideo(lesson)) {
      return res.status(400).json({ success: false, message: 'Bài học này không có video.' });
    }
    const enrollment = await prisma.enrollments.findUnique({
      where: { user_id_course_id: { user_id: userId, course_id: lesson.course_id } },
    });
    if (!enrollment || enrollment.status === EnrollmentStatus.DROPPED) {
      return res.status(403).json({ success: false, message: 'Vui lòng ghi danh khóa học để lưu tiến độ xem video.' });
    }

    const videoUrl = lesson.video_url!.trim();
    let previousWatched = 0;
    const state = await prisma.$transaction(async (tx) => {
      const row = await tx.lesson_Video_Progress.findUnique({ where: { user_id_lesson_id: { user_id: userId, lesson_id: lesson.id } } });
      const previous = toVideoProgressState(row, videoUrl);
      previousWatched = previous?.watchedSeconds ?? 0;
      const next = applyVideoHeartbeat(previous, videoUrl, input, new Date());
      const data = {
        video_url: next.videoUrl,
        duration_seconds: next.durationSeconds,
        watched_seconds: next.watchedSeconds,
        last_position: next.lastPosition,
        last_heartbeat_at: next.lastHeartbeatAt!,
      };
      await tx.lesson_Video_Progress.upsert({
        where: { user_id_lesson_id: { user_id: userId, lesson_id: lesson.id } },
        create: { user_id: userId, lesson_id: lesson.id, ...data },
        update: data,
      });
      return next;
    });

    // Chỉ cộng phần thời gian xem thực sự mới (trình phát không cho tua), dùng cho thống kê theo ngày.
    const deltaSeconds = Math.round(Math.max(0, state.watchedSeconds - previousWatched));
    if (deltaSeconds > 0) {
      void trackEvent({
        event_type: 'VIDEO_WATCH',
        user_id: userId,
        actor_role: req.user!.role,
        course_id: lesson.course_id,
        entity_type: 'LESSON',
        entity_id: lesson.id,
        metadata: { delta_seconds: deltaSeconds },
      });
    }

    return res.json({ success: true, data: { video_progress: summarizeVideoProgress(state) } });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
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
    if (content !== undefined) updateData.content = sanitizeRichHtml(String(content ?? ''));
    if (video_url !== undefined) {
      const trimmedVideo = video_url ? String(video_url).trim() : '';
      if (trimmedVideo && !isHttpUrl(trimmedVideo)) {
        return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Liên kết video phải bắt đầu bằng http:// hoặc https://' });
      }
      updateData.video_url = trimmedVideo || null;
    }
    if (summary !== undefined) {
      updateData.summary = summary ? summary.trim() : null;
      // Giảng viên sửa tay tóm tắt: nguồn là MANUAL (tóm tắt AI chỉ được ghi khi duyệt bản nháp ở ai-service).
      if (updateData.summary !== lesson.summary) {
        updateData.summary_source = updateData.summary ? 'MANUAL' : null;
        updateData.summary_updated_at = updateData.summary ? new Date() : null;
        updateData.summary_source_hash = null;
      }
    }
    const topicIds = topicIdsSchema.parse(req.body.topic_ids);
    if (order_index !== undefined) updateData.order_index = Number(order_index);
    if (is_preview !== undefined) updateData.is_preview = Boolean(is_preview);

    const updated = await prisma.lessons.update({
      where: { id },
      data: updateData
    });
    if (topicIds) await replaceLessonTopics(id, lesson.course_id, topicIds);
    // Nội dung hoặc tiêu đề bài đổi thì đưa lại vào Qdrant (tiêu đề nằm trong ngữ cảnh của mỗi đoạn).
    if ((content !== undefined && content !== lesson.content) || (title !== undefined && updateData.title !== lesson.title)) {
      void publishContentEvent(CONTENT_EVENT_KEYS.LESSON_UPDATED, { course_id: lesson.course_id, lesson_id: id });
    }

    return res.json({ success: true, data: { lesson: updated }, message: 'Cập nhật bài học thành công.' });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: 'Danh sách chủ đề không hợp lệ.' });
    return sendServerError(res, error);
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

    // Quiz và tài liệu gắn với bài học được chuyển về mục chung của khóa thay vì bị xóa dây chuyền
    // (quiz còn lượt làm và điểm của sinh viên). Bài tập đã tự chuyển nhờ onDelete: SetNull.
    const movedMaterials = await prisma.course_Materials.findMany({ where: { lesson_id: id }, select: { id: true } });
    await prisma.$transaction([
      prisma.quizzes.updateMany({ where: { lesson_id: id }, data: { lesson_id: null, course_id: lesson.course_id } }),
      prisma.course_Materials.updateMany({ where: { lesson_id: id }, data: { lesson_id: null, course_id: lesson.course_id } }),
      prisma.lessons.delete({ where: { id } }),
    ]);
    void publishContentEvent(CONTENT_EVENT_KEYS.LESSON_DELETED, { course_id: lesson.course_id, lesson_id: id });
    for (const material of movedMaterials) {
      void publishContentEvent(CONTENT_EVENT_KEYS.MATERIAL_LESSON_CHANGED, { course_id: lesson.course_id, material_id: material.id, lesson_id: null });
    }

    return res.json({ success: true, message: 'Đã xóa bài học. Bài kiểm tra, tài liệu và bài tập của bài được chuyển về mục chung của khóa học.' });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

export default router;
