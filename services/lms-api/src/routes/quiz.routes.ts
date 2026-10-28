import { Router } from 'express';
import { requireCourseManager, sendCourseAccessError } from '../modules/course/course-access';
import { z } from 'zod';
import { Role, QuestionType, AssessmentType } from '@prisma/client';
import { prisma } from '../prisma';
import { authenticateToken, requireRole, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { recalculateCourseProgress } from '../services/course-progress.service';
import { CloudinaryService } from '../services/cloudinary.service';
import { evaluateQuizAvailability, hasLearningAccess } from '../modules/quiz/availability.service';
import { parseQuizVersionSnapshot } from '../modules/quiz/quiz-version.service';
import { selectedQuestions } from '../modules/quiz/quiz-delivery.service';
import { resultAccess, studentAttemptResult } from '../modules/quiz/result-visibility.service';
import { normalizeMaxAttempts } from '../modules/quiz/quiz-update.validation';
import { hasWatchedRequiredVideo } from '../modules/lesson/video-progress.service';

const router = Router();

const createQuizSchema = z.object({
  lesson_id: z.string().uuid().optional().nullable(),
  title: z.string().min(3),
  time_limit: z.number().int().min(1).default(15),
  pass_percentage: z.number().min(0).max(100).default(60.0),
  shuffle_options: z.boolean().default(false),
  shuffle_questions: z.boolean().default(false),
  question_limit: z.number().int().positive().nullable().optional(),
  result_visibility: z.enum(['FULL_REVIEW', 'SCORE_ONLY', 'AFTER_DUE_DATE', 'HIDDEN']).default('FULL_REVIEW'),
  allow_retake: z.boolean().default(true),
  max_attempts: z.number().int().min(0).default(0),
  max_tab_switches: z.number().int().min(0).max(50).default(0),
  start_date: z.string().datetime().optional().nullable().or(z.literal('')),
  due_date: z.string().datetime().optional().nullable().or(z.literal(''))
});

const createQuestionSchema = z.object({
  content: z.string().min(3),
  type: z.enum(['MCQ', 'TRUE_FALSE', 'SHORT_ANSWER']).default('MCQ'),
  options: z.array(z.string()).min(2),
  correct_answer: z.string().min(1),
  explanation: z.string().optional()
});

import multer from 'multer';
import { parseQuizFile } from '../utils/quiz-parser';
import { trackEvent } from '../services/learning-events.service';
import { sendServerError } from '../middlewares/server-error';

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 } // 25MB max
});

const submitQuizSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      selectedAnswer: z.string()
    })
  )
});

// 0. Parse Quiz File (.docx, .xml, .pdf, .txt, .csv, .json)
router.post(
  '/parse-file',
  authenticateToken,
  requireRole([Role.INSTRUCTOR, Role.ADMIN]),
  uploadMemory.single('file'),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng tải lên một tệp tin hợp lệ (.docx, .pdf, .txt, .csv, .json).'
        });
      }

      const parsedResult = await parseQuizFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      const uploadedImages = new Map<string, string>();
      for (const question of parsedResult.questions) {
        for (const image of question.embedded_images || []) {
          let url = uploadedImages.get(image.id);
          if (!url) {
            const upload = await CloudinaryService.uploadBuffer(Buffer.from(image.dataBase64, 'base64'), {
              folder: `quiz-imports/${req.user!.id}`,
              resource_type: 'image',
              overwrite: false,
            });
            url = upload.secure_url;
            uploadedImages.set(image.id, url);
          }
          question.content_blocks = (question.content_blocks || []).map((block: any) => block.id === image.id ? { ...block, url } : block);
        }
        delete question.embedded_images;
      }

      return res.json({
        success: true,
        message: `Phân tích tệp hoàn tất. Đã bóc tách ${parsedResult.totalDetected} câu hỏi (${parsedResult.validCount} hợp lệ, ${parsedResult.warningCount} cần kiểm tra).`,
        data: parsedResult
      });
    } catch (err: any) {
      console.error('[Quiz Parser Error]:', err);
      return res.status(500).json({
        success: false,
        message: 'Lỗi trong quá trình phân tích tệp: ' + (err.message || 'Lỗi không xác định')
      });
    }
  }
);

// 1. Get Quiz by ID
router.get('/:id', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const isTeacher = req.user!.role === Role.INSTRUCTOR || req.user!.role === Role.ADMIN;

    const quiz = await prisma.quizzes.findUnique({
      where: { id },
      include: {
        questions: { where: { is_active: true }, orderBy: { order_index: 'asc' } },
        lesson: {
          select: { id: true, title: true, course_id: true }
        },
        course: {
          select: { id: true, title: true, instructor_id: true }
        }
      }
    });

    if (!quiz) {
      return res.status(404).json({ success: false, code: 'QUIZ_NOT_FOUND', message: 'Bài kiểm tra không tồn tại.' });
    }

    const courseId = quiz.course_id || quiz.lesson?.course_id;
    const owningCourse = quiz.course || (courseId ? await prisma.courses.findUnique({ where: { id: courseId }, select: { id: true, title: true, instructor_id: true } }) : null);
    if (req.user!.role === Role.INSTRUCTOR && owningCourse?.instructor_id !== req.user!.id) {
      return res.status(403).json({ success: false, code: 'QUIZ_ACCESS_DENIED', message: 'Bạn không có quyền xem bài kiểm tra này.' });
    }
    if (req.user!.role === Role.STUDENT && courseId) {
      const enrollment = await prisma.enrollments.findUnique({ where: { user_id_course_id: { user_id: req.user!.id, course_id: courseId } } });
      if (!hasLearningAccess(enrollment?.status)) {
        return res.status(403).json({ success: false, code: 'ENROLLMENT_REQUIRED', message: 'Bạn chưa được ghi danh hoặc ghi danh không còn hiệu lực.' });
      }
    }

    // User attempts for this quiz
    const userAttempts = req.user ? await prisma.quiz_Attempts.findMany({
      where: { quiz_id: id, user_id: req.user.id },
      include: { quiz_version: true },
      orderBy: { started_at: 'desc' }
    }) : [];

    // Hide answers if student
    const activeAttempt = userAttempts.find((attempt) => attempt.status === 'IN_PROGRESS');
    const attemptSnapshot = parseQuizVersionSnapshot(activeAttempt?.quiz_version?.snapshot);
    const visibleQuestions: any[] = isTeacher ? quiz.questions : attemptSnapshot ? selectedQuestions(attemptSnapshot.questions, activeAttempt?.selected_question_ids) : [];
    const visibleAttempts = userAttempts.map(({ quiz_version, ...attempt }) => {
      const access = resultAccess(quiz);
      return isTeacher ? attempt : studentAttemptResult(attempt, access.showScore, access.showReview);
    });
    const sanitizedQuestions = visibleQuestions.map((q) => {
      if (isTeacher) return q;
      const { correct_answer, answer_key, grading_config, explanation, ...rest } = q;
      return rest;
    });
    const completedAttempts = userAttempts.filter((attempt) => attempt.status !== 'IN_PROGRESS').length;
    const availability = req.user!.role === Role.STUDENT ? evaluateQuizAvailability({
      status: quiz.status,
      startDate: quiz.start_date,
      dueDate: quiz.due_date,
      allowRetake: quiz.allow_retake,
      maxAttempts: quiz.max_attempts,
      completedAttempts,
      hasActiveAttempt: Boolean(activeAttempt),
    }) : null;

    return res.json({
      success: true,
      data: {
        quiz: {
          ...quiz,
          ...(!isTeacher && attemptSnapshot ? {
            title: attemptSnapshot.settings.title,
            time_limit: attemptSnapshot.settings.time_limit,
            pass_percentage: attemptSnapshot.settings.pass_percentage,
            quiz_type: attemptSnapshot.settings.quiz_type,
            shuffle_options: attemptSnapshot.settings.shuffle_options,
          } : {}),
          questions: sanitizedQuestions,
          result_access: resultAccess(quiz),
          question_count: quiz.question_limit ? Math.min(quiz.question_limit, quiz.questions.length) : quiz.questions.length,
          my_attempts: visibleAttempts,
          my_attempts_count: completedAttempts,
          availability,
        }
      }
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, code: 'QUIZ_LOAD_FAILED', message: 'Không thể tải bài kiểm tra.' });
  }
});

// 2. Create Quiz (Instructor/Admin)
router.post('/', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const validated = createQuizSchema.parse(req.body);
    // Route cũ chỉ nhận lesson_id: bắt buộc có bài học và người tạo phải phụ trách khóa của bài học đó.
    const lesson = validated.lesson_id ? await prisma.lessons.findUnique({ where: { id: validated.lesson_id }, select: { course_id: true } }) : null;
    if (!lesson) {
      return res.status(400).json({ success: false, message: 'Cần chọn bài học thuộc khóa của bạn.' });
    }
    await requireCourseManager(lesson.course_id, req.user!);

    const quiz = await prisma.quizzes.create({
      data: { ...validated, course_id: lesson.course_id, max_attempts: normalizeMaxAttempts(validated.allow_retake, validated.max_attempts) }
    });

    return res.status(201).json({ success: true, data: { quiz } });
  } catch (error: any) {
    if (sendCourseAccessError(res, error)) return;
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

// 3. Add Question to Quiz (Instructor/Admin)
router.post('/:id/questions', authenticateToken, requireRole([Role.INSTRUCTOR, Role.ADMIN]), async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const validated = createQuestionSchema.parse(req.body);
    const owner = await prisma.quizzes.findUnique({ where: { id }, select: { course_id: true, lesson: { select: { course_id: true } } } });
    const ownerCourseId = owner?.course_id ?? owner?.lesson?.course_id;
    if (!ownerCourseId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra.' });
    }
    await requireCourseManager(ownerCourseId, req.user!);

    const question = await prisma.questions.create({
      data: {
        quiz_id: id,
        content: validated.content,
        type: validated.type as QuestionType,
        options: validated.options,
        correct_answer: validated.correct_answer,
        explanation: validated.explanation
      }
    });

    return res.status(201).json({ success: true, data: { question } });
  } catch (error: any) {
    if (sendCourseAccessError(res, error)) return;
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, message: error.errors[0].message });
    }
    return sendServerError(res, error);
  }
});

function evaluateAnswer(optionsRaw: any, correctAnswerRaw: string, selectedAnswerRaw: string): boolean {
  if (!selectedAnswerRaw || !correctAnswerRaw) return false;

  const selected = selectedAnswerRaw.trim();
  const correct = correctAnswerRaw.trim();

  // 1. Direct case-insensitive match
  if (selected.toLowerCase() === correct.toLowerCase()) {
    return true;
  }

  // 2. Parse options array
  let options: string[] = [];
  if (Array.isArray(optionsRaw)) {
    options = optionsRaw.map((o) => String(o).trim());
  } else if (typeof optionsRaw === 'string') {
    try {
      const parsed = JSON.parse(optionsRaw);
      if (Array.isArray(parsed)) options = parsed.map((o) => String(o).trim());
    } catch {
      // ignore
    }
  }

  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

  // Resolve correct option index
  let correctIndex = LETTERS.indexOf(correct.toUpperCase());
  if (correctIndex === -1) {
    const num = parseInt(correct, 10);
    if (!isNaN(num) && num >= 0 && num < options.length) {
      correctIndex = num;
    } else {
      correctIndex = options.findIndex((opt) => opt.toLowerCase() === correct.toLowerCase());
    }
  }

  // Resolve selected option index
  let selectedIndex = LETTERS.indexOf(selected.toUpperCase());
  if (selectedIndex === -1) {
    selectedIndex = options.findIndex((opt) => opt.toLowerCase() === selected.toLowerCase());
    if (selectedIndex === -1) {
      selectedIndex = options.findIndex(
        (opt) =>
          opt.toLowerCase().startsWith(selected.toLowerCase()) ||
          selected.toLowerCase().startsWith(opt.toLowerCase())
      );
    }
  }

  if (correctIndex !== -1 && selectedIndex !== -1) {
    return correctIndex === selectedIndex;
  }

  // 3. Fallback: Prefix matching like "A. ...", "A: ..."
  if (
    selected.toLowerCase().startsWith(correct.toLowerCase() + '.') ||
    selected.toLowerCase().startsWith(correct.toLowerCase() + ':') ||
    selected.toLowerCase().startsWith(correct.toLowerCase() + ' ') ||
    correct.toLowerCase().startsWith(selected.toLowerCase() + '.') ||
    correct.toLowerCase().startsWith(selected.toLowerCase() + ':') ||
    correct.toLowerCase().startsWith(selected.toLowerCase() + ' ')
  ) {
    return true;
  }

  return false;
}

// 5. Get User Quiz Attempts History
router.get('/:id/attempts', authenticateToken, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const attempts = await prisma.quiz_Attempts.findMany({
      where: {
        quiz_id: id,
        user_id: userId
      },
      orderBy: { started_at: 'desc' }
    });

    return res.json({ success: true, data: { attempts } });
  } catch (error: any) {
    return sendServerError(res, error);
  }
});

export default router;
