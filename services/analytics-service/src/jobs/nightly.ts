import { config } from '../env';
import { prisma } from '../prisma';
import { publishRealtime, staffRoom } from '../redis';
import { recomputeStudentCourse } from '../metrics/recompute';
import { computeCourseKpi } from '../metrics/course-kpi';
import { ANALYTICS_TIMEZONE, msUntilNext } from '../time';
import { backfillLegacyCourseIds, reconcileDailyStats } from './reconcile';

const CONCURRENCY = 8;

async function inBatches<T>(items: T[], worker: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    await Promise.allSettled(items.slice(i, i + CONCURRENCY).map(worker));
  }
}

/**
 * Tính lại chỉ số mọi ghi danh còn hiệu lực. Bắt buộc chạy định kỳ: chỉ số chỉ được tính
 * lại khi có sự kiện, nên sinh viên bỏ học (không còn sự kiện nào) sẽ không bao giờ bị
 * giảm Engagement nếu thiếu bước này.
 */
export async function recomputeAll(courseId?: string): Promise<number> {
  const enrollments = await prisma.enrollments.findMany({
    where: { status: { not: 'DROPPED' }, user: { role: 'STUDENT' }, ...(courseId ? { course_id: courseId } : {}) },
    select: { user_id: true, course_id: true },
  });
  await inBatches(enrollments, (e) => recomputeStudentCourse(e.user_id, e.course_id));
  const courseIds = [...new Set(enrollments.map((e) => e.course_id))];
  await inBatches(courseIds, async (id) => publishRealtime(staffRoom(id), 'analytics:course_kpi', await computeCourseKpi(id)));
  return enrollments.length;
}

export async function runNightly(): Promise<void> {
  const started = Date.now();
  try {
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    await reconcileDailyStats(twoDaysAgo);
    const count = await recomputeAll();
    console.log(`🌙 [Analytics] Nightly job: ${count} enrollments recomputed in ${Date.now() - started}ms.`);
  } catch (error: any) {
    console.error('❌ [Analytics] Nightly job failed:', error.message);
  }
}

/** Lần chạy đầu: dựng thống kê từ toàn bộ log cũ và tính chỉ số cho mọi ghi danh. */
export async function bootstrap(): Promise<void> {
  try {
    await backfillLegacyCourseIds();
    const [stats, metrics] = await Promise.all([prisma.learning_Daily_Stats.count(), prisma.student_Course_Metrics.count()]);
    if (stats === 0) {
      const rows = await reconcileDailyStats(new Date(0));
      console.log(`📦 [Analytics] Bootstrapped ${rows} daily stat rows from Activity_Logs.`);
    }
    if (metrics === 0) {
      const count = await recomputeAll();
      console.log(`📦 [Analytics] Bootstrapped metrics for ${count} enrollments.`);
    }
  } catch (error: any) {
    console.error('❌ [Analytics] Bootstrap failed:', error.message);
  }
}

export function scheduleNightly(): void {
  const delay = msUntilNext(config.nightlyAt);
  setTimeout(async () => {
    await runNightly();
    scheduleNightly();
  }, delay).unref();
  console.log(`🕐 [Analytics] Nightly job scheduled at ${config.nightlyAt} (${ANALYTICS_TIMEZONE}), in ${Math.round(delay / 60000)} min.`);
}
