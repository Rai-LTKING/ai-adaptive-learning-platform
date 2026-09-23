import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma } from '../prisma';
import { finalizeManualGrading, gradeAttempt, saveAttemptAnswers, startQuizAttempt } from '../modules/quiz/attempt.service';
import { answerKeyCorrectionSchema, toLegacyCorrectAnswer } from '../modules/quiz/question.types';
import { createNotification } from '../services/notification.service';
import { QuizAccessError } from '../modules/quiz/availability.service';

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
  const candidate = error as { status?: number; message?: string };
  return res.status(candidate?.status || 500).json({ success: false, code: fallbackCode, message: candidate?.message || 'Đã có lỗi xảy ra.' });
}

function legacyPayload(type: string, selectedAnswer: string): unknown {
  if (type === 'MULTIPLE_CHOICE') return { optionIds: selectedAnswer.split(/[,;|]/).map((value) => value.trim()).filter(Boolean) };
  if (['TRUE_FALSE', 'YES_NO', 'NUMERIC', 'RATING'].includes(type)) return { value: selectedAnswer };
  if (['SHORT_ANSWER', 'FILL_BLANK', 'ESSAY'].includes(type)) return { text: selectedAnswer };
  return { optionId: selectedAnswer };
}

quizAttemptRouter.post('/:id/attempts/start', async (req: AuthenticatedRequest, res) => {
  try {
    requireStudent(req);
    const attempt = await startQuizAttempt(req.params.id, req.user!.id);
    return res.status(201).json({ success: true, data: { attempt } });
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
      where: { quiz_id: quiz.id, status: { in: ['PENDING_MANUAL', 'FAILED', 'COMPLETED'] } },
      include: {
        user: { select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true } },
        answers: { include: { question: true }, orderBy: { question: { order_index: 'asc' } } },
      },
      orderBy: { submitted_at: 'desc' },
    });
    return res.json({ success: true, data: { quiz: { id: quiz.id, title: quiz.title }, attempts } });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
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
    if (req.body?.answers) await saveAttemptAnswers(req.params.attemptId, req.user!.id, answersSchema.parse(req.body.answers));
    const result = await gradeAttempt(req.params.attemptId, req.user!.id);
    const detailed = result.attempt.status === 'COMPLETED' ? await prisma.quiz_Attempts.findUnique({ where: { id: result.attempt.id }, include: { answers: { include: { question: true } } } }) : null;
    const reviewDetails = (detailed?.answers || []).map((answer) => {
      const payload: any = answer.answer_payload || {};
      return {
        questionId: answer.question_id,
        content: answer.question.content,
        type: answer.question.type,
        options: answer.question.options,
        selectedAnswer: payload.optionId || payload.value || payload,
        correctAnswer: toLegacyCorrectAnswer(answer.question.answer_key as any) || answer.question.correct_answer,
        answerKey: answer.question.answer_key,
        isCorrect: answer.is_correct,
        explanation: answer.question.explanation,
        score: answer.final_score,
        maxScore: answer.question.points,
      };
    });
    return res.json({ success: true, data: { ...result, reviewDetails } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return sendQuizError(res, error, 'QUIZ_SUBMIT_FAILED');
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
    await saveAttemptAnswers(attempt.id, req.user!.id, legacy.map((answer) => ({ questionId: answer.questionId, answer: legacyPayload(types.get(answer.questionId) || 'SINGLE_CHOICE', answer.selectedAnswer) })));
    const result = await gradeAttempt(attempt.id, req.user!.id);
    const detailed = await prisma.quiz_Attempts.findUnique({ where: { id: attempt.id }, include: { answers: { include: { question: true } } } });
    const reviewDetails = (detailed?.answers || []).map((answer) => ({
      questionId: answer.question_id,
      content: answer.question.content,
      type: answer.question.type,
      options: answer.question.options,
      selectedAnswer: legacy.find((item) => item.questionId === answer.question_id)?.selectedAnswer || '',
      correctAnswer: toLegacyCorrectAnswer(answer.question.answer_key as any) || answer.question.correct_answer,
      isCorrect: answer.is_correct,
      explanation: answer.question.explanation,
      score: answer.final_score,
      maxScore: answer.question.points,
    }));
    return res.json({
      success: true,
      data: {
        attemptId: result.attempt.id,
        status: result.attempt.status,
        score: result.attempt.status === 'COMPLETED' ? result.attempt.score : result.attempt.provisional_score,
        totalCorrect: result.attempt.total_correct,
        totalQuestions: questions.length,
        isPassed: result.attempt.is_passed,
        reviewDetails: result.attempt.status === 'COMPLETED' ? reviewDetails : [],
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
    const attempts = await prisma.quiz_Attempts.findMany({ where: { quiz_id: question.quiz_id, status: { not: 'IN_PROGRESS' } }, select: { id: true, user_id: true, score: true } });
    await prisma.$transaction([
      prisma.answer_Key_Revisions.create({ data: { question_id: question.id, changed_by: req.user!.id, previous_key: (question.answer_key as Prisma.InputJsonValue) || Prisma.JsonNull, new_key: input.answer_key as Prisma.InputJsonValue, reason: input.reason, affected_attempts: attempts.length } }),
      prisma.questions.update({ where: { id: question.id }, data: {
        answer_key: input.answer_key as Prisma.InputJsonValue,
        correct_answer: toLegacyCorrectAnswer(input.answer_key),
        ...(input.grading_config ? { grading_config: input.grading_config as Prisma.InputJsonValue } : {}),
      } }),
    ]);
    const failures: Array<{ attemptId: string; message: string }> = [];
    for (const attempt of attempts) {
      try {
        const result = await gradeAttempt(attempt.id);
        const newScore = result.attempt.status === 'COMPLETED' ? result.attempt.score : result.attempt.provisional_score;
        if (newScore !== attempt.score) {
          await createNotification({
            userId: attempt.user_id,
            title: 'Điểm quiz đã được cập nhật',
            message: `Giảng viên đã sửa đáp án của "${question.quiz.title}". Điểm của bạn được chấm lại từ ${attempt.score} thành ${newScore ?? 'đang chờ chấm'}.`,
            linkUrl: question.quiz.course_id ? `/courses/${question.quiz.course_id}?tab=grades` : undefined,
          });
        }
      } catch (error: any) { failures.push({ attemptId: attempt.id, message: error.message }); }
    }
    return res.json({ success: true, data: { affectedAttempts: attempts.length, regraded: attempts.length - failures.length, failures } });
  } catch (error: any) {
    if (error instanceof z.ZodError) return res.status(400).json({ success: false, message: error.errors[0].message });
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
});
