import { AssessmentType, Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { recalculateCourseProgress } from '../../services/course-progress.service';
import { Judge0Service } from '../../services/judge0.service';
import { gradeQuestion } from './grading.service';
import { buildLegacyAnswerKey, normalizeOptions } from './question.types';

function record(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
}

export async function assertStudentQuizAccess(quizId: string, userId: string) {
  const quiz = await prisma.quizzes.findUnique({ where: { id: quizId }, include: { lesson: true, questions: true } });
  if (!quiz) throw Object.assign(new Error('Quiz not found.'), { status: 404 });
  const courseId = quiz.course_id || quiz.lesson?.course_id;
  if (!courseId) throw Object.assign(new Error('Quiz is not linked to a course.'), { status: 400 });
  const enrollment = await prisma.enrollments.findUnique({ where: { user_id_course_id: { user_id: userId, course_id: courseId } } });
  if (!enrollment || enrollment.status !== 'ACTIVE') throw Object.assign(new Error('You are not actively enrolled in this course.'), { status: 403 });
  if (quiz.status !== 'PUBLISHED') throw Object.assign(new Error('Quiz is not available for attempts.'), { status: 409 });
  const now = new Date();
  if (quiz.start_date && now < quiz.start_date) throw Object.assign(new Error('Quiz has not opened yet.'), { status: 409 });
  if (quiz.due_date && now > quiz.due_date) throw Object.assign(new Error('Quiz submission deadline has passed.'), { status: 409 });
  const previousAttempts = await prisma.quiz_Attempts.count({ where: { quiz_id: quizId, user_id: userId, status: { not: 'IN_PROGRESS' } } });
  if (!quiz.allow_retake && previousAttempts >= 1) throw Object.assign(new Error('This quiz does not allow retakes.'), { status: 409 });
  if (quiz.max_attempts > 0 && previousAttempts >= quiz.max_attempts) throw Object.assign(new Error('Maximum attempt count reached.'), { status: 409 });
  return { quiz, courseId };
}

export async function startQuizAttempt(quizId: string, userId: string) {
  const active = await prisma.quiz_Attempts.findFirst({ where: { quiz_id: quizId, user_id: userId, status: 'IN_PROGRESS' }, orderBy: { started_at: 'desc' } });
  if (active) return active;
  const { quiz } = await assertStudentQuizAccess(quizId, userId);
  return prisma.quiz_Attempts.create({
    data: { user_id: userId, quiz_id: quizId, score: 0, total_correct: 0, is_passed: false, total_points: quiz.total_points || quiz.questions.reduce((sum, question) => sum + question.points, 0) },
  });
}

export async function saveAttemptAnswers(attemptId: string, userId: string, answers: Array<{ questionId: string; answer?: unknown }>) {
  const attempt = await prisma.quiz_Attempts.findFirst({ where: { id: attemptId, user_id: userId }, include: { quiz: { include: { questions: { select: { id: true } } } } } });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'IN_PROGRESS') throw Object.assign(new Error('Only in-progress attempts can be updated.'), { status: 409 });
  const allowed = new Set(attempt.quiz.questions.map((question) => question.id));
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
    include: { answers: true, quiz: { include: { questions: true, lesson: true, course: true } } },
  });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  const answers = new Map(attempt.answers.map((answer) => [answer.question_id, answer]));
  let earnedPoints = 0;
  let totalPoints = 0;
  let totalCorrect = 0;
  let pendingManual = false;
  let gradingError: string | null = null;

  await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { status: 'AUTO_GRADING' } });
  for (const question of attempt.quiz.questions) {
    const saved = answers.get(question.id);
    const type = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
    const options = normalizeOptions(Array.isArray(question.options) ? question.options as any : []);
    const structuredKey = record(question.answer_key);
    const answerKey = Object.keys(structuredKey).length ? structuredKey : buildLegacyAnswerKey(type as any, question.correct_answer, options);
    const config = record(question.grading_config);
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
  const isPassed = completed && score >= (attempt.quiz.pass_percentage / 10);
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
  const progress = completed ? await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed) : null;
  return { attempt: updated, progress };
}

export async function finalizeManualGrading(attemptId: string) {
  const attempt = await prisma.quiz_Attempts.findUnique({ where: { id: attemptId }, include: { answers: true, quiz: { include: { lesson: true, course: true } } } });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'PENDING_MANUAL') return attempt;
  if (attempt.answers.some((answer) => answer.final_score === null)) return attempt;
  const earned = attempt.answers.reduce((sum, answer) => sum + (answer.final_score || 0), 0);
  const score = attempt.total_points > 0 ? Math.round((earned / attempt.total_points) * 100) / 10 : 0;
  const isPassed = score >= attempt.quiz.pass_percentage / 10;
  const updated = await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { earned_points: earned, score, provisional_score: score, is_passed: isPassed, status: 'COMPLETED', finished_at: new Date() } });
  await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed);
  return updated;
}
