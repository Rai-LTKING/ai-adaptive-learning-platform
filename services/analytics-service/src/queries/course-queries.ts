import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { ANALYTICS_TIMEZONE, dateOnly, localDateKey } from '../time';
import { isBehindSchedule } from '../metrics/engagement';
import { feedItem, warmFeedCaches } from '../realtime';

/** Sinh viên đang theo học (không tính người đã rút / bị xóa khỏi lớp). */
export async function enrolledStudents(courseId: string) {
  return prisma.enrollments.findMany({
    where: { course_id: courseId, status: { not: 'DROPPED' }, user: { role: 'STUDENT' } },
    select: {
      user_id: true,
      status: true,
      enrolled_at: true,
      progress_percentage: true,
      user: { select: { id: true, full_name: true, student_code: true, email: true, avatar_url: true } },
    },
    orderBy: { enrolled_at: 'asc' },
  });
}

/** Bảng chỉ số của cả lớp (giảng viên). Trả đủ danh sách, web tự lọc / sắp xếp. */
export async function courseStudentRows(courseId: string, now = new Date()) {
  const [enrollments, metrics] = await Promise.all([
    enrolledStudents(courseId),
    prisma.student_Course_Metrics.findMany({ where: { course_id: courseId } }),
  ]);
  const byUser = new Map(metrics.map((row) => [row.user_id, row]));
  return enrollments.map((enrollment) => {
    const row = byUser.get(enrollment.user_id) ?? null;
    const lastActive = row?.last_active_at ?? null;
    return {
      student: enrollment.user,
      enrollment: { status: enrollment.status, enrolled_at: enrollment.enrolled_at },
      progress_percentage: enrollment.progress_percentage,
      metrics: row,
      inactive_days: lastActive ? Math.floor((now.getTime() - lastActive.getTime()) / 86_400_000) : null,
      behind_schedule: row ? isBehindSchedule(enrollment.progress_percentage, row.expected_progress) : false,
    };
  });
}

/** Chuỗi số liệu theo ngày (điền 0 cho ngày không học) để vẽ biểu đồ. */
export async function dailySeries(userId: string, courseId: string, days: number, now = new Date()) {
  const todayKey = localDateKey(now);
  const start = new Date(dateOnly(todayKey).getTime() - (days - 1) * 86_400_000);
  const rows = await prisma.learning_Daily_Stats.findMany({ where: { user_id: userId, course_id: courseId, date: { gte: start } } });
  const byDate = new Map(rows.map((row) => [row.date.toISOString().slice(0, 10), row]));
  return Array.from({ length: days }, (_, index) => {
    const key = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    const row = byDate.get(key);
    return {
      date: key,
      active_minutes: row ? Math.max(row.active_minutes, Math.round(row.video_seconds / 60)) : 0,
      events: row?.events ?? 0,
      lessons_completed: row?.lessons_completed ?? 0,
      submissions: (row?.quiz_submits ?? 0) + (row?.assignment_submits ?? 0),
    };
  });
}

const FEED_EVENTS = ['COURSE_ENROLL', 'LESSON_COMPLETE', 'QUIZ_START', 'QUIZ_SUBMIT', 'QUIZ_GRADED', 'ASSIGNMENT_SUBMIT', 'ASSIGNMENT_EDIT', 'MATERIAL_OPEN', 'LESSON_VIEW', 'TASK_COMPLETED', 'MEETING_JOINED'];

/** Các sự kiện gần nhất của lớp hoặc của 1 sinh viên, cùng định dạng với sự kiện realtime. */
export async function recentActivity(courseId: string, limit: number, userId?: string) {
  const logs = await prisma.activity_Logs.findMany({
    where: {
      course_id: courseId,
      event_type: { in: FEED_EVENTS },
      ...(userId ? { user_id: userId } : {}),
      OR: [{ actor_role: 'STUDENT' }, { actor_role: null, user: { role: 'STUDENT' } }],
    },
    orderBy: { created_at: 'desc' },
    take: limit,
  });
  await warmFeedCaches(logs.map((log) => ({ user_id: log.user_id, entity_type: log.entity_type, entity_id: log.entity_id })));
  return Promise.all(logs.map((log) => feedItem({
    event_id: log.event_id ?? log.id,
    event_type: log.event_type as any,
    user_id: log.user_id,
    course_id: log.course_id,
    entity_type: log.entity_type as any,
    entity_id: log.entity_id,
    occurred_at: log.created_at.toISOString(),
    metadata: (log.metadata ?? {}) as Record<string, unknown>,
  })));
}

/** Phễu theo bài học: bao nhiêu sinh viên đã mở, đã hoàn thành, xem video được bao nhiêu. */
export async function lessonFunnel(courseId: string) {
  const students = await enrolledStudents(courseId);
  const studentIds = students.map((student) => student.user_id);
  const lessons = await prisma.lessons.findMany({
    where: { course_id: courseId },
    orderBy: { order_index: 'asc' },
    select: {
      id: true, title: true, order_index: true, video_url: true,
      completions: { where: { user_id: { in: studentIds } }, select: { user_id: true } },
      video_progress: { where: { user_id: { in: studentIds } }, select: { watched_seconds: true, duration_seconds: true, video_url: true } },
      _count: { select: { materials: true } },
    },
  });
  const viewers = studentIds.length
    ? await prisma.$queryRaw<Array<{ entity_id: string; viewers: bigint }>>`
        SELECT entity_id, COUNT(DISTINCT user_id) AS viewers FROM activity_logs
        WHERE course_id = ${courseId} AND event_type IN ('LESSON_VIEW', 'LESSON_COMPLETE') AND user_id IN (${Prisma.join(studentIds)})
        GROUP BY entity_id`
    : [];
  const viewerMap = new Map(viewers.map((row) => [row.entity_id, Number(row.viewers)]));
  const total = studentIds.length;

  return {
    total_students: total,
    lessons: lessons.map((lesson) => {
      const currentVideo = lesson.video_url?.trim() || null;
      const watches = lesson.video_progress.filter((progress) => progress.video_url === currentVideo && progress.duration_seconds > 0);
      const avgWatch = watches.length ? watches.reduce((sum, item) => sum + Math.min(1, item.watched_seconds / item.duration_seconds), 0) / watches.length : null;
      const completed = lesson.completions.length;
      const viewed = Math.max(viewerMap.get(lesson.id) ?? 0, completed);
      return {
        lesson_id: lesson.id,
        title: lesson.title,
        order_index: lesson.order_index,
        has_video: Boolean(currentVideo),
        materials: lesson._count.materials,
        viewed,
        completed,
        view_rate: total ? Math.round((viewed / total) * 1000) / 10 : 0,
        completion_rate: total ? Math.round((completed / total) * 1000) / 10 : 0,
        // Mở bài nhưng chưa hoàn thành: dấu hiệu bài khó hoặc quá dài.
        stuck: viewed - completed,
        avg_video_watch_ratio: avgWatch === null ? null : Math.round(avgWatch * 1000) / 1000,
      };
    }),
  };
}

/** Mức hoạt động theo thứ (1 = Thứ Hai … 7 = Chủ nhật) × giờ, theo giờ Việt Nam. */
export async function activityHeatmap(courseId: string, days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * 86_400_000);
  const rows = await prisma.$queryRaw<Array<{ dow: number; hour: number; events: number }>>`
    SELECT EXTRACT(ISODOW FROM t.local)::int AS dow, EXTRACT(HOUR FROM t.local)::int AS hour, COUNT(*)::int AS events
    FROM (
      SELECT (l.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${ANALYTICS_TIMEZONE} AS local
      FROM activity_logs l JOIN users u ON u.id = l.user_id
      WHERE l.course_id = ${courseId} AND l.created_at >= ${since}
        AND COALESCE(l.actor_role, u.role::text) = 'STUDENT'
        AND l.event_type NOT IN ('QUIZ_GRADED', 'ASSIGNMENT_GRADED', 'GRADE_RECORDED', 'COURSE_ENROLL', 'COURSE_DROP')
    ) t
    GROUP BY 1, 2`;
  return { days, cells: rows };
}
