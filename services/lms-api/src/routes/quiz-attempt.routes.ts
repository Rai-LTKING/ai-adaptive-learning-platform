import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { finalizeManualGrading, gradeAttempt, regradeSubmittedAttempts, saveAttemptAnswers, startQuizAttempt } from '../modules/quiz/attempt.service';
import { answerKeyCorrectionSchema, toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { QuizAccessError } from '../modules/quiz/availability.service';
import { isAnswerKeyCompatible, parseQuizVersionSnapshot } from '../modules/quiz/quiz-version.service';
import { canReturnAttemptReview } from '../modules/quiz/quiz-review.utils';
import { canRetryCodeGrading, canViewCodeGradingStatus, isRetriableCodeAttempt } from '../modules/quiz/code-grading.access';
import { selectedQuestions } from '../modules/quiz/quiz-delivery.service';
import { resultAccess, studentAttemptResult } from '../modules/quiz/result-visibility.service';
import { applyIntegrityEvent, integrityEventSchema, parseStoredEvents } from '../modules/quiz/integrity.service';

export const quizAttemptRouter = Router();
quizAttemptRouter.use(authenticateToken);

const answersSchema = z.array(z.object({
  questionId: z.string().uuid(),
  answer: z.unknown(),
})).max(1000);

function requireStudent(req: AuthenticatedRequest) {
  if (req.user!.role !== Role.STUDENT) throw new QuizAccessError(403, 'STUDENT_ROLE_REQUIRED', 'Chỉ học viên mới có thể tạo lượt làm bài.');
}

function sendQuizError(res: any, error: unknown, fallbackCode: string) {
  if (error instanceof QuizAccessError) {
    return res.status(error.status).json({ success: false, code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) });
  }
  const candidate = error as { status?: number; code?: string; message?: string };
  return res.status(candidate?.status || 500).json({ success: false, code: candidate?.code || fallbackCode, message: candidate?.message || 'Đã có lỗi xảy ra.' });
}

function legacyPayload(type: string, selectedAnswer: string): unknown {
  if (type === 'MULTIPLE_CHOICE') return { optionIds: selectedAnswer.split(/[,;|]/).map((value) => value.trim()).filter(Boolean) };
  if (['TRUE_FALSE', 'YES_NO', 'NUMERIC', 'RATING'].includes(type)) return { value: selectedAnswer };
  if (['SHORT_ANSWER', 'FILL_BLANK', 'ESSAY'].includes(type)) return { text: selectedAnswer };
  return { optionId: selectedAnswer };
}

function snapshotQuestions(attempt: any) {
  return new Map((parseQuizVersionSnapshot(attempt?.quiz_version?.snapshot)?.questions || []).map((question) => [question.id, question]));
}

function reviewDetail(answer: any, versionQuestions: Map<string, any>) {
  const snapshot = versionQuestions.get(answer.question_id);
  const question = snapshot || answer.question;
  const payload: any = answer.answer_payload || {};
  const liveKey = answer.question.answer_key && typeof answer.question.answer_key === 'object' && !Array.isArray(answer.question.answer_key)
    ? answer.question.answer_key as Record<string, unknown>
    : {};
  const answerKey = snapshot && Object.keys(liveKey).length > 0 && isAnswerKeyCompatible(snapshot, liveKey)
    ? liveKey
    : question.answer_key;
  return {
    questionId: answer.question_id,
    content: question.content,
    contentBlocks: question.content_blocks,
    type: question.type,
    options: question.options,
    interactionConfig: question.interaction_config,
    answerPayload: answer.answer_payload,
    selectedAnswer: payload.optionId || payload.value || payload,
    correctAnswer: toLegacyCorrectAnswer(answerKey as any) || answer.question.correct_answer || question.correct_answer,
    answerKey,
    isCorrect: answer.is_correct,
    explanation: question.explanation,
    score: answer.final_score,
    maxScore: question.points,
  };
}

async function submitAttempt(attemptId: string, userId: string, answers: Array<{ questionId: string; answer?: unknown }>) {
  const result = await gradeAttempt(attemptId, userId, answers);
  const quiz = await prisma.quizzes.findUniqueOrThrow({ where: { id: result.attempt.quiz_id } });
  const access = resultAccess(quiz);
  const detailed = access.showReview && canReturnAttemptReview(result.attempt.status)
    ? await prisma.quiz_Attempts.findUnique({ where: { id: result.attempt.id }, include: { quiz_version: true, answers: { include: { question: true } } } })
    : null;
  const versionQuestions = snapshotQuestions(detailed);
  const reviewDetails = (detailed?.answers || []).map((answer) => reviewDetail(answer, versionQuestions));
  return { ...result, attempt: studentAttemptResult(result.attempt, access.showScore, access.showReview), reviewDetails, resultAccess: access };
}

quizAttemptRouter.post('/:id/attempts/start', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const attempt = await startQuizAttempt(req.params.id, req.user!.id);
    const snapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
    const questions = selectedQuestions(snapshot?.questions || [], attempt.selected_question_ids).map(({ answer_key, correct_answer, grading_config, explanation, ...question }) => question);
    const { quiz_version, ...safeAttempt } = attempt;
    return res.status(201).json({ success: true, data: { attempt: safeAttempt, questions } });
  } catch (error: any) {
    return sendQuizError(res, error, 'QUIZ_ATTEMPT_START_FAILED');
  }
});

quizAttemptRouter.get('/:id/attempts/review', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.user!.role !== Role.INSTRUCTOR && req.user!.role !== Role.ADMIN) return res.status(403).json({ success: false, message: 'Instructor access required.' });
    const quiz = await prisma.quizzes.findUnique({ where: { id: req.params.id }, include: { course: true } });
    if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found.' });
    if (req.user!.role !== Role.ADMIN && quiz.course?.instructor_id !== req.user!.id) return res.status(403).json({ success: false, message: 'You do not own this quiz.' });
    const attempts = await prisma.quiz_Attempts.findMany({
      where: { quiz_id: quiz.id, status: { in: ['AUTO_GRADING', 'PENDING_MANUAL', 'FAILED', 'COMPLETED'] } },
      include: {
        user: { select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true } },
        quiz_version: true,
        answers: { include: { question: true }, orderBy: { question: { order_index: 'asc' } } },
      },
      orderBy: { submitted_at: 'desc' },
    });
    const versionedAttempts = attempts.map((attempt) => {
      const versionQuestions = snapshotQuestions(attempt);
      return { ...attempt, answers: attempt.answers.map((answer) => ({ ...answer, question: { ...(versionQuestions.get(answer.question_id) || answer.question), answer_key: answer.question.answer_key, correct_answer: answer.question.correct_answer } })) };
    });
    return res.json({ success: true, data: { quiz: { id: quiz.id, title: quiz.title }, attempts: versionedAttempts } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

const GRADING_JOB_SELECT = { id: true, status: true, attempts: true, error_code: true, created_at: true, finished_at: true } as const;

quizAttemptRouter.get('/attempts/:attemptId/grading-status', async (req: AuthenticatedRequest, res) => {
  try {
    // App poll route này vài giây một lần khi đang chấm: đọc trạng thái gọn trước, chỉ nạp snapshot đề + mọi đáp án
    // khi đã được xem lại kết quả (phản hồi giống hệt bản đầy đủ trong mọi trường hợp khác).
    const head = await prisma.quiz_Attempts.findUnique({
      where: { id: req.params.attemptId },
      select: {
        id: true, user_id: true, status: true, score: true, provisional_score: true, total_correct: true, is_passed: true,
        quiz: { select: { result_visibility: true, due_date: true, grades_released_at: true, course: { select: { instructor_id: true } }, lesson: { select: { course: { select: { instructor_id: true } } } } } },
        code_grading_jobs: { orderBy: { created_at: 'desc' }, select: GRADING_JOB_SELECT },
      },
    });
    if (!head) return res.status(404).json({ success: false, code: 'ATTEMPT_NOT_FOUND', message: 'Không tìm thấy lượt làm.' });
    const headOwnerId = head.quiz.course?.instructor_id || head.quiz.lesson?.course.instructor_id;
    if (!canViewCodeGradingStatus(req.user!.role, req.user!.id, head.user_id, headOwnerId || null)) {
      return res.status(403).json({ success: false, code: 'ATTEMPT_ACCESS_DENIED', message: 'Bạn không có quyền xem lượt làm này.' });
    }
    const headInstructorView = req.user!.role !== Role.STUDENT;
    const headAccess = headInstructorView ? { showScore: true, showReview: true } : resultAccess(head.quiz);
    if (!(headAccess.showReview && canReturnAttemptReview(head.status))) {
      return res.json({ success: true, data: {
        attempt: { id: head.id, status: head.status, score: headAccess.showScore ? head.score : null, provisionalScore: headAccess.showScore ? head.provisional_score : null, totalCorrect: headAccess.showReview ? head.total_correct : null, isPassed: headAccess.showScore ? head.is_passed : null, gradingError: head.status === 'FAILED' ? (headInstructorView ? 'Chấm Code chưa hoàn tất. Giảng viên có thể thử lại.' : 'Kết quả đang được xử lý. Giảng viên sẽ kiểm tra.') : null },
        jobs: headInstructorView ? head.code_grading_jobs.map((job) => ({ id: job.id, status: job.status, attempts: job.attempts, errorCode: job.error_code, createdAt: job.created_at, finishedAt: job.finished_at })) : [],
        reviewDetails: [],
        questions: [],
        resultAccess: headAccess,
      } });
    }

    const attempt = await prisma.quiz_Attempts.findUnique({
      where: { id: req.params.attemptId },
      include: {
        quiz_version: true,
        quiz: { include: { course: true, lesson: { include: { course: true } } } },
        answers: { include: { question: true } },
        code_grading_jobs: { orderBy: { created_at: 'desc' }, select: { id: true, status: true, attempts: true, error_code: true, created_at: true, finished_at: true } },
      },
    });
    if (!attempt) return res.status(404).json({ success: false, code: 'ATTEMPT_NOT_FOUND', message: 'Không tìm thấy lượt làm.' });
    const ownerId = attempt.quiz.course?.instructor_id || attempt.quiz.lesson?.course.instructor_id;
    if (!canViewCodeGradingStatus(req.user!.role, req.user!.id, attempt.user_id, ownerId || null)) {
      return res.status(403).json({ success: false, code: 'ATTEMPT_ACCESS_DENIED', message: 'Bạn không có quyền xem lượt làm này.' });
    }
    const versionQuestions = snapshotQuestions(attempt);
    const instructorView = req.user!.role !== Role.STUDENT;
    const access = instructorView ? { showScore: true, showReview: true } : resultAccess(attempt.quiz);
    return res.json({ success: true, data: {
      attempt: { id: attempt.id, status: attempt.status, score: access.showScore ? attempt.score : null, provisionalScore: access.showScore ? attempt.provisional_score : null, totalCorrect: access.showReview ? attempt.total_correct : null, isPassed: access.showScore ? attempt.is_passed : null, gradingError: attempt.status === 'FAILED' ? (instructorView ? 'Chấm Code chưa hoàn tất. Giảng viên có thể thử lại.' : 'Kết quả đang được xử lý. Giảng viên sẽ kiểm tra.') : null },
      jobs: instructorView ? attempt.code_grading_jobs.map((job) => ({ id: job.id, status: job.status, attempts: job.attempts, errorCode: job.error_code, createdAt: job.created_at, finishedAt: job.finished_at })) : [],
      reviewDetails: access.showReview && canReturnAttemptReview(attempt.status) ? attempt.answers.map((answer) => reviewDetail(answer, versionQuestions)) : [],
      questions: access.showReview && canReturnAttemptReview(attempt.status)
        ? selectedQuestions(parseQuizVersionSnapshot(attempt.quiz_version?.snapshot)?.questions || [], attempt.selected_question_ids)
            .map(({ answer_key, correct_answer, grading_config, explanation, ...question }) => question)
        : [],
      resultAccess: access,
    } });
  } catch (error) {
    return sendQuizError(res, error, 'QUIZ_GRADING_STATUS_FAILED');
  }
});

quizAttemptRouter.post('/attempts/:attemptId/code-grading/retry', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.user!.role !== Role.INSTRUCTOR && req.user!.role !== Role.ADMIN) return res.status(403).json({ success: false, code: 'INSTRUCTOR_ROLE_REQUIRED', message: 'Chỉ giảng viên mới có thể chấm lại bài Code.' });
    const attempt = await prisma.quiz_Attempts.findUnique({ where: { id: req.params.attemptId }, include: {
      quiz: { include: { course: true, lesson: { include: { course: true } } } },
      answers: { include: { question: true } },
    } });
    if (!attempt) return res.status(404).json({ success: false, code: 'ATTEMPT_NOT_FOUND', message: 'Không tìm thấy lượt làm.' });
    const ownerId = attempt.quiz.course?.instructor_id || attempt.quiz.lesson?.course.instructor_id;
    if (!canRetryCodeGrading(req.user!.role, req.user!.id, ownerId || null)) return res.status(403).json({ success: false, code: 'QUIZ_OWNER_REQUIRED', message: 'Bạn không có quyền chấm lại quiz này.' });
    if (!isRetriableCodeAttempt(attempt.status, attempt.answers.map((answer) => ({ type: answer.question.type, finalScore: answer.final_score })))) {
      return res.status(409).json({ success: false, code: 'ATTEMPT_NOT_RETRIABLE', message: 'Lượt làm này không có câu Code lỗi cần chấm lại.' });
    }
    const result = await gradeAttempt(attempt.id, undefined, [], true, 'FAILED');
    if (result.attempt.status !== 'AUTO_GRADING') return res.status(409).json({ success: false, code: 'CODE_GRADING_CONFIGURATION_INVALID', message: 'Cấu hình test case chưa hợp lệ. Hãy sửa câu hỏi trước khi chấm lại.' });
    return res.status(202).json({ success: true, data: { attempt: result.attempt } });
  } catch (error) {
    return sendQuizError(res, error, 'QUIZ_RETRY_GRADING_FAILED');
  }
});

quizAttemptRouter.put('/attempts/:attemptId/answers', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const answers = answersSchema.parse(req.body?.answers);
    const attempt = await saveAttemptAnswers(req.params.attemptId, req.user!.id, answers);
    return res.json({ success: true, data: { attempt } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendQuizError(res, error, 'QUIZ_ANSWERS_SAVE_FAILED');
  }
});

quizAttemptRouter.post('/attempts/:attemptId/submit', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const answers = req.body?.answers === undefined ? [] : answersSchema.parse(req.body.answers);
    return res.json({ success: true, data: await submitAttempt(req.params.attemptId, req.user!.id, answers) });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendQuizError(res, error, 'QUIZ_SUBMIT_FAILED');
  }
});

// Giám sát khi làm bài: ghi nhận rời trang / sao chép; vượt giới hạn rời trang của quiz thì tự nộp bài.
quizAttemptRouter.post('/attempts/:attemptId/integrity-events', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const input = integrityEventSchema.parse(req.body);
    const attemptId = req.params.attemptId;
    const update = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${attemptId} FOR UPDATE`;
      const attempt = await tx.quiz_Attempts.findUnique({
        where: { id: attemptId },
        select: { user_id: true, status: true, tab_switch_count: true, integrity_events: true, quiz: { select: { max_tab_switches: true } } },
      });
      if (!attempt || attempt.user_id !== req.user!.id) throw new QuizAccessError(404, 'ATTEMPT_NOT_FOUND', 'Không tìm thấy lượt làm.');
      if (attempt.status !== 'IN_PROGRESS') return null;
      const next = applyIntegrityEvent(
        { tabSwitchCount: attempt.tab_switch_count, events: parseStoredEvents(attempt.integrity_events) },
        input,
        attempt.quiz.max_tab_switches,
        new Date(),
      );
      await tx.quiz_Attempts.update({
        where: { id: attemptId },
        data: { tab_switch_count: next.tabSwitchCount, integrity_events: next.events as unknown as Prisma.InputJsonValue },
      });
      return { ...next, maxTabSwitches: attempt.quiz.max_tab_switches };
    });
    if (!update) return res.status(409).json({ success: false, code: 'ATTEMPT_NOT_IN_PROGRESS', message: 'Lượt làm bài đã kết thúc.' });

    const summary = { tab_switch_count: update.tabSwitchCount, max_tab_switches: update.maxTabSwitches, auto_submitted: false };
    if (!update.limitExceeded) return res.json({ success: true, data: summary });
    const submission = await submitAttempt(attemptId, req.user!.id, input.answers ?? []);
    return res.json({ success: true, data: { ...summary, auto_submitted: true, submission } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendQuizError(res, error, 'QUIZ_INTEGRITY_EVENT_FAILED');
  }
});

// Compatibility adapter for the original { questionId, selectedAnswer } contract.
quizAttemptRouter.post('/:id/submit', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const legacy = z.array(z.object({ questionId: z.string().uuid(), selectedAnswer: z.string() })).parse(req.body?.answers);
    const questions = await prisma.questions.findMany({ where: { quiz_id: req.params.id }, select: { id: true, type: true } });
    const types = new Map(questions.map((question) => [question.id, question.type]));
    const attempt = await startQuizAttempt(req.params.id, req.user!.id);
    const result = await gradeAttempt(attempt.id, req.user!.id, legacy.map((answer) => ({ questionId: answer.questionId, answer: legacyPayload(types.get(answer.questionId) || 'SINGLE_CHOICE', answer.selectedAnswer) })));
    const quiz = await prisma.quizzes.findUniqueOrThrow({ where: { id: req.params.id } });
    const access = resultAccess(quiz);
    const detailed = access.showReview ? await prisma.quiz_Attempts.findUnique({ where: { id: attempt.id }, include: { quiz_version: true, answers: { include: { question: true } } } }) : null;
    const versionQuestions = snapshotQuestions(detailed);
    const reviewDetails = (detailed?.answers || []).map((answer) => ({
      ...reviewDetail(answer, versionQuestions),
      selectedAnswer: legacy.find((item) => item.questionId === answer.question_id)?.selectedAnswer || '',
    }));
    return res.json({
      success: true,
      data: {
        attemptId: result.attempt.id,
        status: result.attempt.status,
        score: access.showScore ? (result.attempt.status === 'COMPLETED' ? result.attempt.score : result.attempt.provisional_score) : null,
        totalCorrect: access.showReview ? result.attempt.total_correct : null,
        totalQuestions: attempt.selected_question_ids.length || questions.length,
        isPassed: access.showScore ? result.attempt.is_passed : null,
        reviewDetails: access.showReview && canReturnAttemptReview(result.attempt.status) ? reviewDetails : [],
        resultAccess: access,
        progressPercentage: result.progress?.progressPercentage,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

quizAttemptRouter.patch('/attempts/:attemptId/answers/:answerId/grade', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.user!.role !== Role.INSTRUCTOR && req.user!.role !== Role.ADMIN) return res.status(403).json({ success: false, message: 'Instructor access required.' });
    const input = z.object({ score: z.number().min(0), feedback: z.string().max(5000).optional().nullable() }).parse(req.body);
    const answer = await prisma.quiz_Attempt_Answers.findUnique({ where: { id: req.params.answerId }, include: { question: { include: { quiz: { include: { course: true } } } } } });
    if (!answer || answer.attempt_id !== req.params.attemptId) return res.status(404).json({ success: false, message: 'Attempt answer not found.' });
    if (req.user!.role !== Role.ADMIN && answer.question.quiz.course?.instructor_id !== req.user!.id) return res.status(403).json({ success: false, message: 'You do not own this quiz.' });
    if (answer.question.type === 'CODE') return res.status(409).json({ success: false, code: 'CODE_REQUIRES_AUTO_GRADING', message: 'Câu Code cần được chấm tự động. Bài làm đã được lưu và đang chờ cấu hình bộ chấm mới.' });
    if (input.score > answer.question.points) return res.status(400).json({ success: false, message: `Score cannot exceed ${answer.question.points}.` });
    const updated = await prisma.quiz_Attempt_Answers.update({ where: { id: answer.id }, data: { manual_score: input.score, final_score: input.score, feedback: input.feedback, graded_by: req.user!.id, graded_at: new Date() } });
    const attempt = await finalizeManualGrading(req.params.attemptId);
    return res.json({ success: true, data: { answer: updated, attempt } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});

quizAttemptRouter.patch('/:quizId/questions/:questionId/answer-key', async (req: AuthenticatedRequest, res) => {
  try {
    if (req.user!.role !== Role.INSTRUCTOR && req.user!.role !== Role.ADMIN) return res.status(403).json({ success: false, message: 'Instructor access required.' });
    const input = answerKeyCorrectionSchema.parse(req.body);
    const question = await prisma.questions.findFirst({ where: { id: req.params.questionId, quiz_id: req.params.quizId }, include: { quiz: { include: { course: true } } } });
    if (!question) return res.status(404).json({ success: false, message: 'Question not found.' });
    if (req.user!.role !== Role.ADMIN && question.quiz.course?.instructor_id !== req.user!.id) return res.status(403).json({ success: false, message: 'You do not own this quiz.' });
    const affectedAttempts = await prisma.quiz_Attempts.count({
      where: {
        quiz_id: question.quiz_id,
        status: { in: ['COMPLETED', 'PENDING_MANUAL', 'FAILED'] },
        answers: { some: { question_id: question.id } },
      },
    });
    await prisma.$transaction([
      prisma.answer_Key_Revisions.create({ data: { question_id: question.id, changed_by: req.user!.id, previous_key: (question.answer_key as Prisma.InputJsonValue) || Prisma.JsonNull, new_key: input.answer_key as Prisma.InputJsonValue, reason: input.reason, affected_attempts: affectedAttempts } }),
      prisma.questions.update({ where: { id: question.id }, data: {
        answer_key: input.answer_key as Prisma.InputJsonValue,
        correct_answer: toLegacyCorrectAnswer(input.answer_key),
        ...(input.grading_config ? { grading_config: input.grading_config as Prisma.InputJsonValue } : {}),
      } }),
    ]);
    const summary = await regradeSubmittedAttempts(question.quiz_id, [question.id]);
    return res.json({ success: true, data: summary });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});
