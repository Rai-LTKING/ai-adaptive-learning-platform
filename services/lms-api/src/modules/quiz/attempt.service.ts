import { AssessmentType, Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { recalculateCourseProgress } from '../../services/course-progress.service';
import { Judge0Service } from '../../services/judge0.service';
import { gradeQuestion } from './grading.service';
import { buildLegacyAnswerKey, normalizeOptions } from './question.types';
import { assertQuizAvailable, evaluateQuizAvailability, hasLearningAccess, QuizAccessError } from './availability.service';
import { ensureQuizVersion, isAnswerKeyCompatible, parseQuizVersionSnapshot, QuizVersionQuestion } from './quiz-version.service';
import { createNotification } from '../../services/notification.service';
import { displayedAttemptScore, groupByUser } from './regrade.utils';

function record(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
}

type QuizAccessClient = Pick<Prisma.TransactionClient, 'quizzes' | 'enrollments' | 'quiz_Attempts'>;

export async function assertStudentQuizAccess(quizId: string, userId: string, database: QuizAccessClient = prisma) {
  const quiz = await database.quizzes.findUnique({ where: { id: quizId }, include: { lesson: true, questions: { where: { is_active: true }, orderBy: { order_index: 'asc' } } } });
  if (!quiz) throw new QuizAccessError(404, 'QUIZ_NOT_FOUND', 'Bài kiểm tra không tồn tại.');
  const courseId = quiz.course_id || quiz.lesson?.course_id;
  if (!courseId) throw new QuizAccessError(409, 'QUIZ_WITHOUT_COURSE', 'Bài kiểm tra chưa được liên kết với khóa học.');
  const enrollment = await database.enrollments.findUnique({ where: { user_id_course_id: { user_id: userId, course_id: courseId } } });
  if (!hasLearningAccess(enrollment?.status)) throw new QuizAccessError(403, 'ENROLLMENT_REQUIRED', 'Bạn chưa được ghi danh hoặc ghi danh không còn hiệu lực.');
  const [completedAttempts, activeAttempt] = await Promise.all([
    database.quiz_Attempts.count({ where: { quiz_id: quizId, user_id: userId, status: { not: 'IN_PROGRESS' } } }),
    database.quiz_Attempts.findFirst({ where: { quiz_id: quizId, user_id: userId, status: 'IN_PROGRESS' }, include: { answers: true, quiz_version: true }, orderBy: { started_at: 'desc' } }),
  ]);
  const availability = evaluateQuizAvailability({
    status: quiz.status,
    startDate: quiz.start_date,
    dueDate: quiz.due_date,
    allowRetake: quiz.allow_retake,
    maxAttempts: quiz.max_attempts,
    completedAttempts,
    hasActiveAttempt: Boolean(activeAttempt),
  });
  assertQuizAvailable(availability);
  return { quiz, courseId, activeAttempt, availability };
}

export async function startQuizAttempt(quizId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${quizId}), hashtext(${userId}))`;
    const { quiz, activeAttempt } = await assertStudentQuizAccess(quizId, userId, tx);
    const version = activeAttempt?.quiz_version || await ensureQuizVersion(quizId);
    if (activeAttempt) {
      if (activeAttempt.quiz_version_id) return activeAttempt;
      return tx.quiz_Attempts.update({ where: { id: activeAttempt.id }, data: { quiz_version_id: version.id }, include: { answers: true, quiz_version: true } });
    }
    const snapshot = parseQuizVersionSnapshot(version.snapshot);
    return tx.quiz_Attempts.create({
      data: {
        user_id: userId,
        quiz_id: quizId,
        quiz_version_id: version.id,
        score: 0,
        total_correct: 0,
        is_passed: false,
        total_points: snapshot?.questions.reduce((sum, question) => sum + question.points, 0)
          || quiz.total_points
          || quiz.questions.reduce((sum, question) => sum + question.points, 0),
      },
      include: { answers: true, quiz_version: true },
    });
  });
}

function questionsForAttempt(attempt: any): QuizVersionQuestion[] {
  const snapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  if (snapshot) return snapshot.questions;
  return (attempt.quiz?.questions || [])
    .filter((question: any) => question.is_active !== false)
    .map((question: any) => ({ ...question, type: question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type }));
}

export async function saveAttemptAnswers(attemptId: string, userId: string, answers: Array<{ questionId: string; answer?: unknown }>) {
  const attempt = await prisma.quiz_Attempts.findFirst({
    where: { id: attemptId, user_id: userId },
    include: { quiz_version: true, quiz: { include: { questions: { where: { is_active: true }, select: { id: true } } } } },
  });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'IN_PROGRESS') throw Object.assign(new Error('Only in-progress attempts can be updated.'), { status: 409 });
  const allowed = new Set(questionsForAttempt(attempt).map((question) => question.id));
  const invalid = answers.find((answer) => !allowed.has(answer.questionId));
  if (invalid) throw Object.assign(new Error(`Question ${invalid.questionId} does not belong to this quiz.`), { status: 400 });
  await prisma.$transaction(answers.map((answer) => prisma.quiz_Attempt_Answers.upsert({
    where: { attempt_id_question_id: { attempt_id: attempt.id, question_id: answer.questionId } },
    update: { answer_payload: answer.answer === undefined ? Prisma.JsonNull : answer.answer as Prisma.InputJsonValue },
    create: { attempt_id: attempt.id, question_id: answer.questionId, answer_payload: answer.answer === undefined ? Prisma.JsonNull : answer.answer as Prisma.InputJsonValue },
  })));
  return prisma.quiz_Attempts.findUnique({ where: { id: attempt.id }, include: { answers: true } });
}

async function syncGradebookAndProgress(userId: string, quiz: any, score: number, isPassed: boolean) {
  const courseId = quiz.course_id || quiz.lesson?.course_id;
  if (!courseId) return null;
  let assessment = await prisma.assessments.findFirst({ where: { quiz_id: quiz.id, course_id: courseId } });
  if (!assessment) {
    const mapping: Record<string, { type: AssessmentType; weight: number }> = {
      PRACTICE: { type: AssessmentType.PRACTICE, weight: 0 },
      MIDTERM: { type: AssessmentType.MIDTERM, weight: 30 },
      FINAL: { type: AssessmentType.FINAL, weight: 50 },
      REGULAR: { type: AssessmentType.REGULAR, weight: 20 },
    };
    const mapped = mapping[quiz.quiz_type] || mapping.REGULAR;
    assessment = await prisma.assessments.create({ data: { course_id: courseId, quiz_id: quiz.id, title: quiz.title, type: mapped.type, weight: mapped.weight, max_score: 10, due_date: quiz.due_date } });
  }
  const best = await prisma.quiz_Attempts.findFirst({ where: { quiz_id: quiz.id, user_id: userId, status: 'COMPLETED' }, orderBy: { score: 'desc' } });
  const gradeScore = Math.max(score, best?.score || 0);
  await prisma.grades.upsert({
    where: { assessment_id_user_id: { assessment_id: assessment.id, user_id: userId } },
    update: { score: gradeScore, feedback: `Quiz graded: ${gradeScore}/10.`, graded_at: new Date() },
    create: { assessment_id: assessment.id, user_id: userId, score: gradeScore, feedback: `Quiz graded: ${gradeScore}/10.` },
  });
  if (quiz.lesson_id) {
    const anyPassed = isPassed || Boolean(await prisma.quiz_Attempts.findFirst({ where: { quiz_id: quiz.id, user_id: userId, status: 'COMPLETED', is_passed: true } }));
    if (anyPassed) await prisma.lesson_Completions.upsert({ where: { user_id_lesson_id: { user_id: userId, lesson_id: quiz.lesson_id } }, update: { completed_at: new Date() }, create: { user_id: userId, lesson_id: quiz.lesson_id } });
    else await prisma.lesson_Completions.deleteMany({ where: { user_id: userId, lesson_id: quiz.lesson_id } });
  }
  return recalculateCourseProgress(userId, courseId);
}

export async function gradeAttempt(attemptId: string, userId?: string) {
  const attempt = await prisma.quiz_Attempts.findFirst({
    where: { id: attemptId, ...(userId ? { user_id: userId } : {}) },
    include: { answers: true, quiz_version: true, quiz: { include: { questions: true, lesson: true, course: true } } },
  });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  const answers = new Map(attempt.answers.map((answer) => [answer.question_id, answer]));
  let earnedPoints = 0;
  let totalPoints = 0;
  let totalCorrect = 0;
  let pendingManual = false;
  let gradingError: string | null = null;

  await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { status: 'AUTO_GRADING' } });
  const versionSnapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  const questions = questionsForAttempt(attempt);
  const liveQuestions = new Map(attempt.quiz.questions.map((question) => [question.id, question]));
  for (const question of questions) {
    const saved = answers.get(question.id);
    const liveQuestion = liveQuestions.get(question.id);
    const type = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
    const options = normalizeOptions(Array.isArray(question.options) ? question.options as any : []);
    // Answer-key corrections are intentionally retroactive. Content/options stay
    // pinned to the attempt version, while the latest key grades every attempt.
    const latestKey = record(liveQuestion?.answer_key);
    const structuredKey = Object.keys(latestKey).length && isAnswerKeyCompatible(question, latestKey)
      ? latestKey
      : record(question.answer_key);
    const answerKey = Object.keys(structuredKey).length
      ? structuredKey
      : buildLegacyAnswerKey(type as any, liveQuestion?.correct_answer || question.correct_answer, options);
    // Grading corrections are retroactive just like answer-key corrections.
    // The question content and options remain pinned to the attempt version.
    const config = record(liveQuestion?.grading_config || question.grading_config);
    let result = gradeQuestion({ type: type as any, points: question.points, answerKey, gradingConfig: config, interactionConfig: record(question.interaction_config) }, saved?.answer_payload);
    if (result.requiresExternalGrading) {
      try {
        const payload = record(saved?.answer_payload);
        result = await Judge0Service.grade(String(payload.code || ''), String(payload.language || ''), Array.isArray(config.testCases) ? config.testCases : [], question.points);
      } catch (error: any) {
        gradingError = error.message;
        result = { ...result, requiresExternalGrading: true };
      }
    }
    const preservedManualScore = result.requiresManualGrading ? saved?.manual_score ?? null : null;
    if ((result.requiresManualGrading && preservedManualScore === null) || result.requiresExternalGrading) pendingManual = true;
    if (!result.excludedFromScore) totalPoints += result.maxScore;
    if (result.score !== null) earnedPoints += result.score;
    else if (preservedManualScore !== null) earnedPoints += preservedManualScore;
    if (result.isCorrect) totalCorrect++;
    await prisma.quiz_Attempt_Answers.upsert({
      where: { attempt_id_question_id: { attempt_id: attempt.id, question_id: question.id } },
      update: { auto_score: result.score, final_score: result.score ?? preservedManualScore, is_correct: result.isCorrect },
      create: { attempt_id: attempt.id, question_id: question.id, answer_payload: Prisma.JsonNull, auto_score: result.score, final_score: result.score, is_correct: result.isCorrect },
    });
  }

  const score = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) / 10 : 0;
  const completed = !pendingManual;
  const passPercentage = versionSnapshot?.settings.pass_percentage ?? attempt.quiz.pass_percentage;
  const isPassed = completed && score >= (passPercentage / 10);
  const updated = await prisma.quiz_Attempts.update({
    where: { id: attempt.id },
    data: {
      status: completed ? 'COMPLETED' : gradingError ? 'FAILED' : 'PENDING_MANUAL',
      earned_points: earnedPoints,
      total_points: totalPoints,
      provisional_score: score,
      score: completed ? score : 0,
      total_correct: totalCorrect,
      is_passed: isPassed,
      submitted_at: attempt.submitted_at || new Date(),
      finished_at: completed ? new Date() : null,
      grading_error: gradingError,
    },
    include: { answers: true },
  });
  const courseId = attempt.quiz.course_id || attempt.quiz.lesson?.course_id;
  const progress = completed
    ? await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed)
    : courseId ? await recalculateCourseProgress(attempt.user_id, courseId) : null;
  return { attempt: updated, progress };
}

export async function finalizeManualGrading(attemptId: string) {
  const attempt = await prisma.quiz_Attempts.findUnique({ where: { id: attemptId }, include: { answers: true, quiz_version: true, quiz: { include: { lesson: true, course: true } } } });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'PENDING_MANUAL') return attempt;
  if (attempt.answers.some((answer) => answer.final_score === null)) return attempt;
  const earned = attempt.answers.reduce((sum, answer) => sum + (answer.final_score || 0), 0);
  const score = attempt.total_points > 0 ? Math.round((earned / attempt.total_points) * 100) / 10 : 0;
  const snapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  const isPassed = score >= (snapshot?.settings.pass_percentage ?? attempt.quiz.pass_percentage) / 10;
  const updated = await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { earned_points: earned, score, provisional_score: score, is_passed: isPassed, status: 'COMPLETED', finished_at: new Date() } });
  await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed);
  return updated;
}

export interface RegradeSummary {
  affectedAttempts: number;
  regraded: number;
  scoreChanged: number;
  failures: Array<{ attemptId: string; message: string }>;
}

export async function regradeSubmittedAttempts(quizId: string, questionIds: string[] = []): Promise<RegradeSummary> {
  const attempts = await prisma.quiz_Attempts.findMany({
    where: {
      quiz_id: quizId,
      status: { in: ['COMPLETED', 'PENDING_MANUAL', 'FAILED'] },
      ...(questionIds.length > 0 ? { answers: { some: { question_id: { in: questionIds } } } } : {}),
    },
    select: {
      id: true,
      user_id: true,
      status: true,
      score: true,
      provisional_score: true,
      quiz: { select: { title: true, course_id: true } },
    },
  });
  const failures: RegradeSummary['failures'] = [];
  let regraded = 0;
  let scoreChanged = 0;

  const userGroups = groupByUser(attempts);
  for (let offset = 0; offset < userGroups.length; offset += 4) {
    const batch = userGroups.slice(offset, offset + 4);
    await Promise.all(batch.map(async (userAttempts) => {
      for (const attempt of userAttempts) {
        try {
          const previousScore = displayedAttemptScore(attempt);
          const result = await gradeAttempt(attempt.id);
          const nextScore = displayedAttemptScore(result.attempt);
          regraded++;
          if (nextScore !== previousScore) {
            scoreChanged++;
            await createNotification({
              userId: attempt.user_id,
              title: 'Điểm quiz đã được cập nhật',
              message: `Giảng viên đã đính chính đáp án của "${attempt.quiz.title}". Điểm của bạn được chấm lại từ ${previousScore ?? 0} thành ${nextScore ?? 0}.`,
              linkUrl: attempt.quiz.course_id ? `/courses/${attempt.quiz.course_id}?tab=grades` : undefined,
            });
          }
        } catch (error: any) {
          failures.push({ attemptId: attempt.id, message: error?.message || 'Regrade failed.' });
        }
      }
    }));
  }

  return { affectedAttempts: attempts.length, regraded, scoreChanged, failures };
}
