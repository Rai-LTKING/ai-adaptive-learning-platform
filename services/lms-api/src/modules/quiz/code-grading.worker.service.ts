import { randomUUID } from 'node:crypto';
import { CodeGradingJobStatus, Prisma } from '@prisma/client';
import { codeJobSnapshotSchema } from '@khoaluanlms/quiz-domain';
import { prisma } from '../../prisma';
import { recalculateCourseProgress } from '../../services/course-progress.service';
import { syncGradebookAndProgress } from './attempt.service';
import { gradeCodeTestResults } from './grading.service';
import { parseQuizVersionSnapshot } from './quiz-version.service';
import { CodeRunResult, CodeRunnerInfrastructureError, runCodeJob } from './code-runner.service';
import { resultAccess } from './result-visibility.service';
import { codeAttemptStatus } from './code-grading.state';
import { emitQuizGraded, publishAttemptStatus } from './quiz-events';
import { publishToUser } from '../../services/realtime-bridge.service';
import { roundHalfUp } from '../format/vn';

const MAX_JOB_ATTEMPTS = 3;
const LEASE_SECONDS = 90;

export interface ClaimedCodeJob { id: string; leaseToken: string }

export async function claimCodeJob(): Promise<ClaimedCodeJob | null> {
  const leaseToken = randomUUID();
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    WITH candidate AS (
      SELECT id FROM code_grading_jobs
      WHERE (status IN ('QUEUED', 'RETRY_WAIT') AND next_run_at <= now())
         OR (status = 'RUNNING' AND lease_expires_at < now() AND attempts < ${MAX_JOB_ATTEMPTS})
      ORDER BY next_run_at, created_at
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE code_grading_jobs AS job
    SET status = 'RUNNING', attempts = attempts + 1, lease_token = ${leaseToken},
        lease_expires_at = now() + (${LEASE_SECONDS} * interval '1 second'), updated_at = now()
    FROM candidate WHERE job.id = candidate.id
    RETURNING job.id
  `;
  return rows[0] ? { id: rows[0].id, leaseToken } : null;
}

export async function heartbeatCodeJob(job: ClaimedCodeJob): Promise<boolean> {
  const result = await prisma.code_Grading_Jobs.updateMany({
    where: { id: job.id, status: CodeGradingJobStatus.RUNNING, lease_token: job.leaseToken },
    data: { lease_expires_at: new Date(Date.now() + LEASE_SECONDS * 1000) },
  });
  return result.count === 1;
}

interface FinalizedAttempt { id: string; status: string; score: number; wasRegrade: boolean; notification: { user_id: string } | null }

async function recomputeAttempt(tx: Prisma.TransactionClient, attemptId: string): Promise<FinalizedAttempt> {
  const attempt = await tx.quiz_Attempts.findUniqueOrThrow({ where: { id: attemptId }, include: {
    answers: true, quiz_version: true, quiz: { include: { course: true, lesson: true } },
    code_grading_jobs: { orderBy: { generation: 'desc' } },
  } });
  const latestJobs = new Map<string, typeof attempt.code_grading_jobs[number]>();
  for (const job of attempt.code_grading_jobs) if (!latestJobs.has(job.attempt_answer_id)) latestJobs.set(job.attempt_answer_id, job);
  const manualPending = attempt.answers.some((answer) => answer.final_score === null);
  const status = codeAttemptStatus([...latestJobs.values()].map((job) => job.status), manualPending);
  const earned = attempt.answers.reduce((sum, answer) => sum + (answer.final_score || 0), 0);
  const score = attempt.total_points > 0 ? roundHalfUp((earned / attempt.total_points) * 10, 1) : 0;
  const version = parseQuizVersionSnapshot(attempt.quiz_version?.snapshot);
  const isPassed = status === 'COMPLETED' && score >= (version?.settings.pass_percentage ?? attempt.quiz.pass_percentage) / 10;
  const wasRegrade = [...latestJobs.values()].some((job) => job.generation > 1);
  let previousVisibleScore: number | undefined;
  for (const job of latestJobs.values()) {
    if (job.generation <= 1) continue;
    const snapshot = codeJobSnapshotSchema.safeParse(job.snapshot);
    if (snapshot.success && snapshot.data.previousAttemptScore !== undefined) {
      previousVisibleScore = snapshot.data.previousAttemptScore;
      break;
    }
  }
  const courseId = attempt.quiz.course_id || attempt.quiz.lesson?.course_id || null;
  await tx.quiz_Attempts.update({ where: { id: attempt.id }, data: {
    status, earned_points: earned, total_correct: attempt.answers.filter((answer) => answer.is_correct).length,
    provisional_score: score, score: status === 'COMPLETED' ? score : 0, is_passed: isPassed,
    finished_at: status === 'COMPLETED' ? new Date() : null,
    grading_error: status === 'FAILED' ? 'Chấm Code tự động chưa hoàn tất. Giảng viên có thể thử chấm lại.' : null,
  } });
  if (status === 'COMPLETED') await syncGradebookAndProgress(attempt.user_id, attempt.quiz, score, isPassed, tx);
  else if (courseId) await recalculateCourseProgress(attempt.user_id, courseId, tx);
  let notification: FinalizedAttempt['notification'] = null;
  if (status === 'COMPLETED' && wasRegrade && previousVisibleScore !== undefined && previousVisibleScore !== score) {
    notification = await tx.notifications.create({ data: { user_id: attempt.user_id, title: 'Điểm quiz đã được cập nhật', message: resultAccess(attempt.quiz).showScore ? `Điểm bài "${attempt.quiz.title}" đã đổi từ ${previousVisibleScore} thành ${score}/10.` : `Kết quả bài "${attempt.quiz.title}" đã được cập nhật. Điểm sẽ hiển thị khi được công bố.`, link_url: courseId ? `/courses/${courseId}?tab=grades` : null } });
  }
  return { id: attempt.id, status, score, wasRegrade, notification };
}

/** Sau khi transaction commit: đẩy thông báo realtime và phát QUIZ_GRADED. */
function afterFinalized(finalized: FinalizedAttempt | null): void {
  if (!finalized) return;
  if (finalized.notification) void publishToUser(finalized.notification.user_id, 'notification:new', finalized.notification);
  if (finalized.status === 'COMPLETED') void emitQuizGraded(finalized.id, { regrade: finalized.wasRegrade });
  // Mọi kết thúc của chấm Code (xong, lỗi, chuyển sang chờ chấm tay) đều báo cho trang đang chờ.
  void publishAttemptStatus(finalized.id);
}

export async function completeCodeJob(job: ClaimedCodeJob, result: CodeRunResult): Promise<boolean> {
  const finalized = await prisma.$transaction(async (tx) => {
    const current = await tx.code_Grading_Jobs.findUnique({ where: { id: job.id } });
    if (!current || current.status !== 'RUNNING' || current.lease_token !== job.leaseToken) return null;
    await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${current.attempt_id} FOR UPDATE`;
    const latest = await tx.code_Grading_Jobs.findFirst({ where: { attempt_answer_id: current.attempt_answer_id }, orderBy: { generation: 'desc' }, select: { id: true } });
    if (latest?.id !== current.id) {
      await tx.code_Grading_Jobs.updateMany({ where: { id: current.id, status: 'RUNNING', lease_token: job.leaseToken }, data: { status: 'CANCELLED', lease_token: null, lease_expires_at: null, finished_at: new Date() } });
      return null;
    }
    const snapshot = codeJobSnapshotSchema.parse(current.snapshot);
    const grade = gradeCodeTestResults(snapshot.points, result.tests);
    const updated = await tx.code_Grading_Jobs.updateMany({ where: { id: current.id, status: 'RUNNING', lease_token: job.leaseToken }, data: {
      status: 'SUCCEEDED', lease_token: null, lease_expires_at: null, finished_at: new Date(),
      result: { tests: result.tests, ...(result.compileError ? { compileError: result.compileError.slice(0, 4000) } : {}) } as unknown as Prisma.InputJsonValue,
      error_code: null, error_message: null,
    } });
    if (updated.count !== 1) return null;
    await tx.quiz_Attempt_Answers.update({ where: { id: current.attempt_answer_id }, data: {
      auto_score: grade.score, final_score: grade.score, is_correct: grade.isCorrect,
      feedback: result.compileError ? 'Biên dịch không thành công.' : null, graded_at: new Date(),
    } });
    return recomputeAttempt(tx, current.attempt_id);
  }, { timeout: 15000 });
  afterFinalized(finalized);
  return Boolean(finalized);
}

export async function failCodeJob(job: ClaimedCodeJob, error: unknown): Promise<void> {
  const finalized = await prisma.$transaction(async (tx) => {
    const current = await tx.code_Grading_Jobs.findUnique({ where: { id: job.id } });
    if (!current || current.status !== 'RUNNING' || current.lease_token !== job.leaseToken) return null;
    await tx.$queryRaw`SELECT id FROM quiz_attempts WHERE id = ${current.attempt_id} FOR UPDATE`;
    const latest = await tx.code_Grading_Jobs.findFirst({ where: { attempt_answer_id: current.attempt_answer_id }, orderBy: { generation: 'desc' }, select: { id: true } });
    if (latest?.id !== current.id) {
      await tx.code_Grading_Jobs.updateMany({ where: { id: current.id, status: 'RUNNING', lease_token: job.leaseToken }, data: { status: 'CANCELLED', lease_token: null, lease_expires_at: null, finished_at: new Date() } });
      return null;
    }
    const permanent = current.attempts >= MAX_JOB_ATTEMPTS;
    const updated = await tx.code_Grading_Jobs.updateMany({ where: { id: job.id, status: 'RUNNING', lease_token: job.leaseToken }, data: {
      status: permanent ? 'FAILED' : 'RETRY_WAIT', lease_token: null, lease_expires_at: null,
      next_run_at: new Date(Date.now() + Math.pow(3, current.attempts - 1) * 10000),
      finished_at: permanent ? new Date() : null,
      error_code: error instanceof CodeRunnerInfrastructureError ? 'DOCKER_INFRASTRUCTURE_ERROR' : 'WORKER_ERROR',
      error_message: 'Worker không thể hoàn tất chấm Code; bài làm đã được giữ nguyên.',
    } });
    if (updated.count !== 1) return null;
    return recomputeAttempt(tx, current.attempt_id);
  }, { timeout: 15000 });
  afterFinalized(finalized);
}

export async function failExpiredCodeJobs(): Promise<number> {
  const expired = await prisma.code_Grading_Jobs.findMany({ where: { status: 'RUNNING', attempts: { gte: MAX_JOB_ATTEMPTS }, lease_expires_at: { lt: new Date() } }, select: { id: true, attempt_id: true, lease_token: true } });
  for (const job of expired) {
    if (!job.lease_token) continue;
    await failCodeJob({ id: job.id, leaseToken: job.lease_token }, new CodeRunnerInfrastructureError('Worker lease expired.'));
  }
  return expired.length;
}

export async function processCodeJob(job: ClaimedCodeJob): Promise<void> {
  const record = await prisma.code_Grading_Jobs.findUnique({ where: { id: job.id }, select: { snapshot: true, status: true, lease_token: true } });
  if (!record || record.status !== 'RUNNING' || record.lease_token !== job.leaseToken) return;
  const timer = setInterval(() => { void heartbeatCodeJob(job).catch(() => undefined); }, 15000);
  try {
    const result = await runCodeJob(codeJobSnapshotSchema.parse(record.snapshot), job.id);
    await completeCodeJob(job, result);
  } catch (error) {
    await failCodeJob(job, error);
  } finally {
    clearInterval(timer);
  }
}
