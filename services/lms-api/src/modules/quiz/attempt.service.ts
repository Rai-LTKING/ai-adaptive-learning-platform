import { AssessmentType, Prisma } from '@prisma/client';
import { latestAnswers } from './answer-batch';
import { prisma } from '../../prisma';
import { recalculateCourseProgress } from '../../services/course-progress.service';
import { gradeQuestion, preserveFinalizedCodeGrade } from './grading.service';
import { buildLegacyAnswerKey, normalizeOptions } from './question.types';
import { assertQuizAvailable, evaluateQuizAvailability, hasLearningAccess, QuizAccessError } from './availability.service';
import { ensureQuizVersion, isAnswerKeyCompatible, parseQuizVersionSnapshot, QuizVersionQuestion } from './quiz-version.service';
import { createNotification } from '../../services/notification.service';
import { displayedAttemptScore, groupByUser } from './regrade.utils';
import { buildCodeJobSnapshot, parseCodeSubmission } from './code-grading.contract';
import { chooseQuestionIds, selectedQuestions } from './quiz-delivery.service';
import { resultAccess } from './result-visibility.service';
import { hasWatchedRequiredVideo } from '../lesson/video-progress.service';
import { emitQuizGraded, emitQuizStarted, emitQuizSubmitted, publishAttemptStatus } from './quiz-events';
import { ensureLinkedAssessment } from '../gradebook/assessment-link';
import { roundHalfUp } from '../format/vn';
import { attemptDeadline, isPastDeadline } from './attempt-deadline';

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
  let startedCourseId: string | null = null;
  const attempt = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${quizId}), hashtext(${userId}))`;
    const { quiz, courseId, activeAttempt } = await assertStudentQuizAccess(quizId, userId, tx);
    const version = activeAttempt?.quiz_version || await ensureQuizVersion(quizId);
    if (activeAttempt) {
      if (activeAttempt.quiz_version_id) return activeAttempt;
      return tx.quiz_Attempts.update({ where: { id: activeAttempt.id }, data: { quiz_version_id: version.id }, include: { answers: true, quiz_version: true } });
    }
    const snapshot = parseQuizVersionSnapshot(version.snapshot);
    const selectedIds = snapshot ? chooseQuestionIds(snapshot) : quiz.questions.map((question) => question.id);
    const selected = snapshot ? selectedQuestions(snapshot.questions, selectedIds) : quiz.questions;
    startedCourseId = courseId;
    const startedAt = new Date();
    return tx.quiz_Attempts.create({
      data: {
        started_at: startedAt,
        deadline_at: attemptDeadline(startedAt, snapshot?.settings.time_limit ?? quiz.time_limit),
        user_id: userId,
        quiz_id: quizId,
        quiz_version_id: version.id,
        selected_question_ids: selectedIds,
        score: 0,
        total_correct: 0,
        is_passed: false,
        total_points: selected.reduce((sum, question) => sum + question.points, 0)
          || quiz.total_points
          || quiz.questions.reduce((sum, question) => sum + question.points, 0),
      },
      include: { answers: true, quiz_version: true },
    });
  });
  // Chỉ tính lượt làm mới; tiếp tục lượt đang dở (resume) không phải QUIZ_START.
  if (startedCourseId) emitQuizStarted(attempt, startedCourseId);
  return attempt;
}

function questionsForAttempt(attempt: any): QuizVersionQuestion[] {
  const snapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  if (snapshot) return selectedQuestions(snapshot.questions, attempt.selected_question_ids);
  return (attempt.quiz?.questions || [])
    .filter((question: any) => question.is_active !== false)
    .map((question: any) => ({ ...question, type: question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type }));
}

/**
 * Lưu nháp đáp án (gọi liên tục khi làm bài, ~0,7s/lần). Đường nhanh: câu được chọn đã lưu sẵn trên lượt làm nên
 * không nạp snapshot JSON của đề — chỉ nạp khi có câu Code cần kiểm tra cấu hình nộp mã. Mọi đáp án ghi bằng MỘT
 * câu INSERT … ON CONFLICT thay vì một upsert mỗi câu, và không đọc lại cả lượt làm chỉ để trả về.
 */
export async function saveAttemptAnswers(attemptId: string, userId: string, answers: Array<{ questionId: string; answer?: unknown }>) {
  const attempt = await prisma.quiz_Attempts.findFirst({
    where: { id: attemptId, user_id: userId },
    select: { id: true, status: true, selected_question_ids: true, deadline_at: true },
  });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'IN_PROGRESS') throw Object.assign(new Error('Only in-progress attempts can be updated.'), { status: 409 });
  if (isPastDeadline(attempt.deadline_at)) throw Object.assign(new Error('Đã hết giờ làm bài, đáp án mới không được lưu.'), { status: 409, code: 'ATTEMPT_EXPIRED' });
  const latest = latestAnswers(answers);
  const answeredIds = latest.map((answer) => answer.questionId);

  let needsSnapshot = attempt.selected_question_ids.length === 0;
  if (!needsSnapshot) {
    const allowedIds = new Set(attempt.selected_question_ids);
    const invalid = latest.find((answer) => !allowedIds.has(answer.questionId));
    if (invalid) throw Object.assign(new Error(`Question ${invalid.questionId} does not belong to this quiz.`), { status: 400 });
    const types = answeredIds.length ? await prisma.questions.findMany({ where: { id: { in: answeredIds } }, select: { type: true } }) : [];
    needsSnapshot = types.some((question) => question.type === 'CODE');
  }
  if (needsSnapshot) {
    const full = await prisma.quiz_Attempts.findUnique({
      where: { id: attempt.id },
      include: { quiz_version: true, quiz: { include: { questions: { where: { is_active: true }, select: { id: true } } } } },
    });
    const allowed = new Map(questionsForAttempt(full).map((question) => [question.id, question]));
    const invalid = latest.find((answer) => !allowed.has(answer.questionId));
    if (invalid) throw Object.assign(new Error(`Question ${invalid.questionId} does not belong to this quiz.`), { status: 400 });
    for (const answer of latest) {
      const question = allowed.get(answer.questionId);
      if (question?.type === 'CODE') parseCodeSubmission(answer.answer, question.interaction_config);
    }
  }
  if (latest.length) {
    const rows = latest.map((answer) => Prisma.sql`(gen_random_uuid()::text, ${attempt.id}, ${answer.questionId}, ${JSON.stringify(answer.answer ?? null)}::jsonb, now(), now())`);
    await prisma.$executeRaw`
      INSERT INTO quiz_attempt_answers (id, attempt_id, question_id, answer_payload, created_at, updated_at)
      VALUES ${Prisma.join(rows)}
      ON CONFLICT (attempt_id, question_id) DO UPDATE SET answer_payload = EXCLUDED.answer_payload, updated_at = now()`;
  }
  return { id: attempt.id, status: attempt.status, saved: latest.length, saved_at: new Date().toISOString() };
}


export async function syncGradebookAndProgress(userId: string, quiz: any, score: number, isPassed: boolean, database: Prisma.TransactionClient = prisma) {
  const courseId = quiz.course_id || quiz.lesson?.course_id;
  if (!courseId) return null;
  const mapping: Record<string, { type: AssessmentType; weight: number }> = {
    PRACTICE: { type: AssessmentType.PRACTICE, weight: 0 },
    MIDTERM: { type: AssessmentType.MIDTERM, weight: 30 },
    FINAL: { type: AssessmentType.FINAL, weight: 50 },
    REGULAR: { type: AssessmentType.REGULAR, weight: 20 },
  };
  const mapped = mapping[quiz.quiz_type] || mapping.REGULAR;
  const assessment = await ensureLinkedAssessment(database, { quiz_id: quiz.id }, { course_id: courseId, title: quiz.title, type: mapped.type, weight: mapped.weight, max_score: 10, due_date: quiz.due_date });
  const best = await database.quiz_Attempts.findFirst({ where: { quiz_id: quiz.id, user_id: userId, status: 'COMPLETED' }, orderBy: { score: 'desc' } });
  const gradeScore = Math.max(score, best?.score || 0);
  await database.grades.upsert({
    where: { assessment_id_user_id: { assessment_id: assessment.id, user_id: userId } },
    update: { score: gradeScore, feedback: `Chấm tự động: ${gradeScore}/10.`, graded_at: new Date() },
    create: { assessment_id: assessment.id, user_id: userId, score: gradeScore, feedback: `Chấm tự động: ${gradeScore}/10.` },
  });
  if (quiz.lesson_id) {
    const anyPassed = isPassed || Boolean(await database.quiz_Attempts.findFirst({ where: { quiz_id: quiz.id, user_id: userId, status: 'COMPLETED', is_passed: true } }));
    // Đạt quiz chưa đủ nếu bài học có video: sinh viên vẫn phải xem đủ thời lượng yêu cầu.
    const lesson = anyPassed ? await database.lessons.findUnique({ where: { id: quiz.lesson_id }, select: { id: true, video_url: true } }) : null;
    if (anyPassed) {
      if (lesson && await hasWatchedRequiredVideo(userId, lesson, database)) await database.lesson_Completions.upsert({ where: { user_id_lesson_id: { user_id: userId, lesson_id: quiz.lesson_id } }, update: { completed_at: new Date() }, create: { user_id: userId, lesson_id: quiz.lesson_id } });
    } else await database.lesson_Completions.deleteMany({ where: { user_id: userId, lesson_id: quiz.lesson_id } });
  }
  return recalculateCourseProgress(userId, courseId, database);
}

export async function gradeAttempt(attemptId: string, userId?: string, inlineAnswers: Array<{ questionId: string; answer?: unknown }> = [], forceCodeRegrade = false, expectedStatus?: 'FAILED') {
  const graded = await prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${attemptId} FOR UPDATE`;
  const attempt = await tx.quiz_Attempts.findFirst({
    where: { id: attemptId, ...(userId ? { user_id: userId } : {}) },
    include: { answers: true, quiz_version: true, quiz: { include: { questions: true, lesson: true, course: true } } },
  });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (expectedStatus && attempt.status !== expectedStatus) throw Object.assign(new Error('Lượt làm không còn ở trạng thái cần chấm lại.'), { status: 409, code: 'ATTEMPT_NOT_RETRIABLE' });
  if (userId && attempt.status !== 'IN_PROGRESS') return { attempt, quiz: attempt.quiz, changed: false, previousStatus: attempt.status };
  const answers = new Map(attempt.answers.map((answer) => [answer.question_id, answer]));
  const questions = questionsForAttempt(attempt);
  const questionMap = new Map(questions.map((question) => [question.id, question]));
  // Quá hạn: không nhận đáp án gửi kèm, chỉ chấm phần đã lưu nháp trước hạn và chốt giờ nộp tại hạn nộp.
  const expired = attempt.status === 'IN_PROGRESS' && isPastDeadline(attempt.deadline_at);
  for (const item of expired ? [] : inlineAnswers) {
    const question = questionMap.get(item.questionId);
    if (!question) throw Object.assign(new Error('Question does not belong to this quiz.'), { status: 400 });
    if (question.type === 'CODE') parseCodeSubmission(item.answer, question.interaction_config);
    const answer = await tx.quiz_Attempt_Answers.upsert({
      where: { attempt_id_question_id: { attempt_id: attempt.id, question_id: question.id } },
      update: { answer_payload: item.answer === undefined ? Prisma.JsonNull : item.answer as Prisma.InputJsonValue },
      create: { attempt_id: attempt.id, question_id: question.id, answer_payload: item.answer === undefined ? Prisma.JsonNull : item.answer as Prisma.InputJsonValue },
    });
    answers.set(question.id, answer);
  }
  let earnedPoints = 0;
  let totalPoints = 0;
  let totalCorrect = 0;
  let pendingManual = false;
  let gradingError: string | null = null;
  let queuedCode = false;

  const versionSnapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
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
    const ungraded = gradeQuestion({ type: type as any, points: question.points, answerKey, gradingConfig: config, interactionConfig: record(question.interaction_config) }, saved?.answer_payload);
    let result = forceCodeRegrade ? ungraded : preserveFinalizedCodeGrade(ungraded, attempt.status, saved);
    let codeSnapshot: ReturnType<typeof buildCodeJobSnapshot> | null = null;
    if (result.requiresExternalGrading) {
      const submission = parseCodeSubmission(saved?.answer_payload, question.interaction_config);
      if (!submission) {
        result = { ...result, score: 0, isCorrect: false, requiresExternalGrading: false };
      } else if (attempt.status === 'FAILED' && !forceCodeRegrade) {
        gradingError = attempt.grading_error || 'Câu Code chưa được chấm. Giảng viên có thể thử chấm lại.';
      } else {
        try {
          codeSnapshot = buildCodeJobSnapshot(question.id, question.points, submission, config, attempt.status === 'IN_PROGRESS' ? undefined : attempt.status === 'COMPLETED' ? attempt.score : attempt.provisional_score ?? attempt.score);
        } catch {
          gradingError = 'Cấu hình test case của câu Code không hợp lệ. Giảng viên cần sửa đề trước khi chấm lại.';
        }
      }
    }
    const preservedManualScore = result.requiresManualGrading ? saved?.manual_score ?? null : null;
    if ((result.requiresManualGrading && preservedManualScore === null) || result.requiresExternalGrading) pendingManual = true;
    if (!result.excludedFromScore) totalPoints += result.maxScore;
    if (result.score !== null) earnedPoints += result.score;
    else if (preservedManualScore !== null) earnedPoints += preservedManualScore;
    if (result.isCorrect) totalCorrect++;
    const answer = await tx.quiz_Attempt_Answers.upsert({
      where: { attempt_id_question_id: { attempt_id: attempt.id, question_id: question.id } },
      update: { auto_score: result.score, final_score: result.score ?? preservedManualScore, is_correct: result.isCorrect },
      create: { attempt_id: attempt.id, question_id: question.id, answer_payload: Prisma.JsonNull, auto_score: result.score, final_score: result.score, is_correct: result.isCorrect },
    });
    if (codeSnapshot) {
      const latest = await tx.code_Grading_Jobs.findFirst({ where: { attempt_answer_id: answer.id }, orderBy: { generation: 'desc' }, select: { generation: true } });
      await tx.code_Grading_Jobs.create({ data: {
        attempt_id: attempt.id,
        attempt_answer_id: answer.id,
        generation: (latest?.generation || 0) + 1,
        snapshot: codeSnapshot as Prisma.InputJsonValue,
      } });
      queuedCode = true;
    }
  }

  const score = totalPoints > 0 ? roundHalfUp((earnedPoints / totalPoints) * 10, 1) : 0;
  const completed = !pendingManual;
  const passPercentage = versionSnapshot?.settings.pass_percentage ?? attempt.quiz.pass_percentage;
  const isPassed = completed && score >= (passPercentage / 10);
  const updated = await tx.quiz_Attempts.update({
    where: { id: attempt.id },
    data: {
      status: queuedCode ? 'AUTO_GRADING' : gradingError ? 'FAILED' : completed ? 'COMPLETED' : 'PENDING_MANUAL',
      earned_points: earnedPoints,
      total_points: totalPoints,
      provisional_score: score,
      score: completed ? score : 0,
      total_correct: totalCorrect,
      is_passed: isPassed,
      submitted_at: attempt.submitted_at || (expired ? attempt.deadline_at : new Date()),
      finished_at: completed ? new Date() : null,
      grading_error: gradingError,
    },
    include: { answers: true },
  });
  return { attempt: updated, quiz: attempt.quiz, changed: true, previousStatus: attempt.status };
  }, { timeout: 30000 });
  const courseId = graded.quiz.course_id || graded.quiz.lesson?.course_id;
  const progress = graded.changed && graded.attempt.status === 'COMPLETED'
    ? await syncGradebookAndProgress(graded.attempt.user_id, graded.quiz, graded.attempt.score, graded.attempt.is_passed)
    : graded.changed && courseId ? await recalculateCourseProgress(graded.attempt.user_id, courseId) : null;
  if (graded.changed && courseId) {
    const isSubmission = graded.previousStatus === 'IN_PROGRESS';
    if (isSubmission) emitQuizSubmitted(graded.attempt, courseId);
    if (graded.attempt.status === 'COMPLETED') void emitQuizGraded(graded.attempt.id, { regrade: !isSubmission });
  }
  if (graded.changed && graded.attempt.status !== 'IN_PROGRESS') void publishAttemptStatus(graded.attempt.id);
  return { attempt: graded.attempt, progress };
}

export async function finalizeManualGrading(attemptId: string) {
  const attempt = await prisma.quiz_Attempts.findUnique({ where: { id: attemptId }, include: { answers: true, quiz_version: true, quiz: { include: { lesson: true, course: true } } } });
  if (!attempt) throw Object.assign(new Error('Attempt not found.'), { status: 404 });
  if (attempt.status !== 'PENDING_MANUAL') return attempt;
  if (attempt.answers.some((answer) => answer.final_score === null)) return attempt;
  const earned = attempt.answers.reduce((sum, answer) => sum + (answer.final_score || 0), 0);
  const score = attempt.total_points > 0 ? roundHalfUp((earned / attempt.total_points) * 10, 1) : 0;
  const snapshot = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  const isPassed = score >= (snapshot?.settings.pass_percentage ?? attempt.quiz.pass_percentage) / 10;
  const updated = await prisma.quiz_Attempts.update({ where: { id: attempt.id }, data: { earned_points: earned, score, provisional_score: score, is_passed: isPassed, status: 'COMPLETED', finished_at: new Date() } });
  await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed);
  void emitQuizGraded(updated.id);
  void publishAttemptStatus(updated.id);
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
      // FAILED Code submissions require an explicit instructor retry.
      status: { in: ['COMPLETED', 'PENDING_MANUAL'] },
      ...(questionIds.length > 0 ? { answers: { some: { question_id: { in: questionIds } } } } : {}),
    },
    select: {
      id: true,
      user_id: true,
      status: true,
      score: true,
      provisional_score: true,
      answers: { where: { question: { type: 'CODE' }, ...(questionIds.length > 0 ? { question_id: { in: questionIds } } : {}) }, select: { id: true } },
      quiz: { select: { title: true, course_id: true, result_visibility: true, due_date: true, grades_released_at: true } },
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
          const codeCorrection = attempt.answers.length > 0;
          const result = await gradeAttempt(attempt.id, undefined, [], codeCorrection);
          const nextScore = displayedAttemptScore(result.attempt);
          regraded++;
          // Code is scored asynchronously. The worker compares against the
          // persisted previous score and sends the eventual notification.
          if (codeCorrection) continue;
          if (nextScore !== previousScore) {
            scoreChanged++;
            await createNotification({
              userId: attempt.user_id,
              title: 'Điểm quiz đã được cập nhật',
              message: resultAccess(attempt.quiz).showScore
                ? `Giảng viên đã đính chính đáp án của "${attempt.quiz.title}". Điểm của bạn được chấm lại từ ${previousScore ?? 0} thành ${nextScore ?? 0}.`
                : `Giảng viên đã cập nhật kết quả của "${attempt.quiz.title}". Điểm sẽ hiển thị khi được công bố.`,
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
