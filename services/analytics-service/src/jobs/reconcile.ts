import { Prisma } from '@prisma/client';
import { COLLABORATION_EVENT_TYPES } from '@khoaluanlms/learning-events';
import { prisma } from '../prisma';
import { ANALYTICS_TIMEZONE } from '../time';

const COLLAB = [...COLLABORATION_EVENT_TYPES];
/** Các sự kiện được tính vào cột `events` (khớp với dailyIncrementFor). */
const COUNTED = [
  'LESSON_VIEW', 'LESSON_COMPLETE', 'MATERIAL_OPEN', 'QUIZ_START', 'QUIZ_SUBMIT', 'ASSIGNMENT_SUBMIT', 'ASSIGNMENT_EDIT',
  'AI_TUTOR_ASK', 'COURSE_VIEW', 'AI_SEARCH', 'FLASHCARD_REVIEW', 'RECOMMENDATION_CLICKED', ...COLLAB,
];

/**
 * Dựng lại các cột nghiệp vụ của Learning_Daily_Stats từ Activity_Logs (nguồn sự thật)
 * cho các ngày từ `since`. Không đụng tới active_minutes / video_seconds vì hai cột này
 * đến từ sự kiện đo lường không lưu trong Activity_Logs.
 * Log cũ chưa có actor_role thì lấy theo vai trò hiện tại của người dùng.
 */
export async function reconcileDailyStats(since: Date): Promise<number> {
  const filter = (types: string[]) => Prisma.sql`COUNT(*) FILTER (WHERE a.event_type IN (${Prisma.join(types)}))::int`;
  return prisma.$executeRaw`
    INSERT INTO learning_daily_stats (id, user_id, course_id, date, events, lesson_views, lessons_completed, materials_opened,
      quiz_starts, quiz_submits, assignment_submits, collab_actions, ai_questions, updated_at)
    SELECT gen_random_uuid()::text, a.user_id, a.course_id, a.day,
      ${filter(COUNTED)}, ${filter(['LESSON_VIEW'])}, ${filter(['LESSON_COMPLETE'])}, ${filter(['MATERIAL_OPEN'])},
      ${filter(['QUIZ_START'])}, ${filter(['QUIZ_SUBMIT'])}, ${filter(['ASSIGNMENT_SUBMIT'])}, ${filter(COLLAB)}, ${filter(['AI_TUTOR_ASK'])},
      NOW()
    FROM (
      SELECT l.user_id, l.course_id, l.event_type, ((l.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${ANALYTICS_TIMEZONE})::date AS day
      FROM activity_logs l
      JOIN users u ON u.id = l.user_id
      JOIN courses c ON c.id = l.course_id
      WHERE l.course_id IS NOT NULL AND l.created_at >= ${since}
        AND COALESCE(l.actor_role, u.role::text) = 'STUDENT'
    ) a
    GROUP BY a.user_id, a.course_id, a.day
    ON CONFLICT (user_id, course_id, date) DO UPDATE SET
      events = EXCLUDED.events,
      lesson_views = EXCLUDED.lesson_views,
      lessons_completed = EXCLUDED.lessons_completed,
      materials_opened = EXCLUDED.materials_opened,
      quiz_starts = EXCLUDED.quiz_starts,
      quiz_submits = EXCLUDED.quiz_submits,
      assignment_submits = EXCLUDED.assignment_submits,
      collab_actions = EXCLUDED.collab_actions,
      ai_questions = EXCLUDED.ai_questions,
      updated_at = NOW()`;
}

/** Log ghi trước khi có cột course_id: lấy lại từ metadata. */
export async function backfillLegacyCourseIds(): Promise<number> {
  return prisma.$executeRaw`
    UPDATE activity_logs
    SET course_id = COALESCE(metadata->>'course_id', CASE WHEN entity_type = 'COURSE' THEN entity_id END)
    WHERE course_id IS NULL AND (metadata ? 'course_id' OR entity_type = 'COURSE')`;
}
