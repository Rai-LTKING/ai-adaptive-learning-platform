import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { isMetricOnlyEvent, LearningEvent } from '@khoaluanlms/learning-events';
import { prisma } from '../prisma';
import { firstTime } from '../redis';
import { localDateKey, localMinuteKey } from '../time';
import { DAILY_COUNTERS, DailyIncrement, dailyIncrementFor, mergeIncrement } from './daily-stats';

function activityRow(event: LearningEvent) {
  return Prisma.sql`(${randomUUID()}, ${event.event_id}, ${event.user_id}, ${event.course_id}, ${event.actor_role}, ${event.source},
    ${event.event_type}, ${event.entity_type}, ${event.entity_id ?? null}, ${JSON.stringify(event.metadata ?? {})}::jsonb, ${new Date(event.occurred_at)})`;
}

async function insertActivityRows(events: LearningEvent[]): Promise<Set<string>> {
  if (events.length === 0) return new Set();
  const rows = await prisma.$queryRaw<Array<{ event_id: string }>>`
    INSERT INTO activity_logs (id, event_id, user_id, course_id, actor_role, source, event_type, entity_type, entity_id, metadata, created_at)
    VALUES ${Prisma.join(events.map(activityRow))}
    ON CONFLICT (event_id) DO NOTHING
    RETURNING event_id`;
  return new Set(rows.map((row) => row.event_id));
}

/**
 * Ghi các sự kiện nghiệp vụ vào Activity_Logs. Trả về event_id được ghi mới — sự kiện bị giao
 * lại (redelivery) hoặc đã được publisher ghi fallback sẽ không có trong tập này, nhờ đó
 * thống kê ngày không bị cộng trùng.
 * Nếu cả lô lỗi (ví dụ người dùng vừa bị xóa), ghi từng dòng và trả về các sự kiện lỗi.
 */
export async function persistActivity(events: LearningEvent[]): Promise<{ inserted: Set<string>; failed: LearningEvent[] }> {
  const persistable = events.filter((event) => !isMetricOnlyEvent(event.event_type));
  try {
    return { inserted: await insertActivityRows(persistable), failed: [] };
  } catch (batchError: any) {
    console.warn('⚠️ [Analytics] Batch insert failed, retrying one by one:', batchError.message);
    const inserted = new Set<string>();
    const failed: LearningEvent[] = [];
    for (const event of persistable) {
      try {
        for (const id of await insertActivityRows([event])) inserted.add(id);
      } catch {
        failed.push(event);
      }
    }
    return { inserted, failed };
  }
}

/**
 * Chọn các sự kiện được cộng vào thống kê ngày:
 * - sự kiện nghiệp vụ: chỉ khi vừa được ghi mới vào Activity_Logs;
 * - VIDEO_WATCH: chống trùng theo event_id trong Redis;
 * - PRESENCE_PING: mỗi phút (giờ địa phương) chỉ tính 1 phút học, dù mở nhiều tab.
 */
export async function collectDailyIncrements(events: LearningEvent[], inserted: Set<string>): Promise<Map<string, DailyIncrement>> {
  const increments = new Map<string, DailyIncrement>();
  const add = (event: LearningEvent, increment: DailyIncrement) => {
    const key = `${event.user_id}|${event.course_id}|${localDateKey(new Date(event.occurred_at))}`;
    increments.set(key, mergeIncrement(increments.get(key) ?? {}, increment));
  };

  for (const event of events) {
    if (event.actor_role !== 'STUDENT' || !event.course_id) continue;
    if (event.event_type === 'PRESENCE_PING') {
      const minute = localMinuteKey(new Date(event.occurred_at));
      if (await firstTime(`ping:${event.user_id}:${event.course_id}:${minute}`, 2 * 60 * 60)) add(event, { active_minutes: 1 });
      continue;
    }
    if (isMetricOnlyEvent(event.event_type)) {
      if (!(await firstTime(`evt:seen:${event.event_id}`, 2 * 24 * 60 * 60))) continue;
    } else if (!inserted.has(event.event_id)) {
      continue;
    }
    const increment = dailyIncrementFor(event);
    if (increment) add(event, increment);
  }
  return increments;
}

export async function applyDailyIncrements(increments: Map<string, DailyIncrement>): Promise<void> {
  for (const [key, increment] of increments) {
    const [userId, courseId, date] = key.split('|');
    const values = DAILY_COUNTERS.map((counter) => increment[counter] ?? 0);
    try {
      await prisma.$executeRaw`
        INSERT INTO learning_daily_stats (id, user_id, course_id, date, ${Prisma.raw(DAILY_COUNTERS.join(', '))}, updated_at)
        VALUES (${randomUUID()}, ${userId}, ${courseId}, ${date}::date, ${Prisma.join(values)}, NOW())
        ON CONFLICT (user_id, course_id, date) DO UPDATE SET
          ${Prisma.raw(DAILY_COUNTERS.map((counter) => `${counter} = learning_daily_stats.${counter} + EXCLUDED.${counter}`).join(', '))},
          updated_at = NOW()`;
    } catch (error: any) {
      // Khóa học hoặc người dùng vừa bị xóa: bỏ qua dòng thống kê này.
      console.warn(`⚠️ [Analytics] Daily stats upsert skipped (${key}):`, error.message);
    }
  }
}
