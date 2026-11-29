/**
 * Nhắc hạn: bài tập / quiz còn ≤ 12 giờ mà sinh viên chưa nộp thì gửi một thông báo (chuông web + bong bóng trên app
 * qua `notification:new`). Mỗi sinh viên chỉ được nhắc một lần cho mỗi bài: khóa chống trùng là `link_url` của thông báo.
 */
import { NotificationType } from '@prisma/client';
import { prisma } from '../../prisma';
import { createNotification } from '../../services/notification.service';
import { getRedisClient } from '../../services/redis.service';

export const REMINDER_WINDOW_MS = 12 * 60 * 60_000;
export const REMINDER_INTERVAL_MS = 10 * 60_000;

export type DeadlineKind = 'ASSIGNMENT' | 'QUIZ';

export interface DeadlineItem {
  kind: DeadlineKind;
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  dueAt: Date;
}

export interface PendingReminder {
  userId: string;
  title: string;
  message: string;
  linkUrl: string;
  type: NotificationType;
}

/** Link web của bài (app mobile tự ánh xạ sang màn tương ứng); đồng thời là khóa chống nhắc trùng. */
export function reminderLink(item: Pick<DeadlineItem, 'kind' | 'id' | 'courseId'>): string {
  return item.kind === 'ASSIGNMENT'
    ? `/courses/${item.courseId}?tab=assignments&assignmentId=${item.id}`
    : `/courses/${item.courseId}/quiz/${item.id}`;
}

/** "12 giờ", "3 giờ 20 phút", "45 phút" (làm tròn xuống, tối thiểu 1 phút). */
export function timeLeftLabel(dueAt: Date, now: Date): string {
  const minutes = Math.max(1, Math.floor((dueAt.getTime() - now.getTime()) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} phút`;
  return rest && hours < 6 ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
}

/**
 * Tính các thông báo cần gửi. `enrolled`: courseId → sinh viên đang học; `done`: "kind:id:userId" đã nộp;
 * `sent`: "userId linkUrl" đã được nhắc.
 */
export function pendingReminders(params: {
  items: DeadlineItem[];
  enrolled: Map<string, string[]>;
  done: Set<string>;
  sent: Set<string>;
  now: Date;
}): PendingReminder[] {
  const { items, enrolled, done, sent, now } = params;
  const out: PendingReminder[] = [];
  for (const item of items) {
    const left = item.dueAt.getTime() - now.getTime();
    if (left <= 0 || left > REMINDER_WINDOW_MS) continue;
    const linkUrl = reminderLink(item);
    const what = item.kind === 'ASSIGNMENT' ? 'nộp bài tập' : 'làm bài kiểm tra';
    for (const userId of enrolled.get(item.courseId) ?? []) {
      if (done.has(`${item.kind}:${item.id}:${userId}`) || sent.has(`${userId} ${linkUrl}`)) continue;
      out.push({
        userId,
        title: `Còn ${timeLeftLabel(item.dueAt, now)} là hết hạn ${what}`,
        message: `"${item.title}" (${item.courseTitle}) sắp hết hạn mà bạn chưa ${item.kind === 'ASSIGNMENT' ? 'nộp bài' : 'làm bài'}. Vào làm ngay nhé!`,
        linkUrl,
        type: item.kind === 'ASSIGNMENT' ? NotificationType.ASSIGNMENT_DUE : NotificationType.REMINDER,
      });
    }
  }
  return out;
}

async function loadDeadlines(now: Date): Promise<DeadlineItem[]> {
  const until = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const course = { status: 'PUBLISHED' as const, deleted_at: null };
  const [assignments, quizzes] = await Promise.all([
    prisma.assignments.findMany({
      where: { due_date: { gt: now, lte: until }, course },
      select: { id: true, title: true, due_date: true, course_id: true, course: { select: { title: true } } },
    }),
    prisma.quizzes.findMany({
      where: {
        status: 'PUBLISHED',
        due_date: { gt: now, lte: until },
        course_id: { not: null },
        OR: [{ start_date: null }, { start_date: { lte: now } }],
        course,
      },
      select: { id: true, title: true, due_date: true, course_id: true, course: { select: { title: true } } },
    }),
  ]);
  return [
    ...assignments.map((a) => ({ kind: 'ASSIGNMENT' as const, id: a.id, title: a.title, courseId: a.course_id, courseTitle: a.course.title, dueAt: a.due_date })),
    ...quizzes.map((q) => ({ kind: 'QUIZ' as const, id: q.id, title: q.title, courseId: q.course_id!, courseTitle: q.course?.title ?? '', dueAt: q.due_date! })),
  ];
}

/** Một lượt quét. Trả về số thông báo đã gửi. */
export async function runDeadlineReminders(now = new Date()): Promise<number> {
  const items = await loadDeadlines(now);
  if (!items.length) return 0;
  const assignmentIds = items.filter((i) => i.kind === 'ASSIGNMENT').map((i) => i.id);
  const quizIds = items.filter((i) => i.kind === 'QUIZ').map((i) => i.id);
  const [enrollments, submissions, attempts, sentRows] = await Promise.all([
    prisma.enrollments.findMany({ where: { course_id: { in: [...new Set(items.map((i) => i.courseId))] }, status: 'ACTIVE' }, select: { course_id: true, user_id: true } }),
    assignmentIds.length ? prisma.assignment_Submissions.findMany({ where: { assignment_id: { in: assignmentIds } }, select: { assignment_id: true, user_id: true } }) : [],
    quizIds.length ? prisma.quiz_Attempts.findMany({ where: { quiz_id: { in: quizIds }, status: { not: 'IN_PROGRESS' } }, select: { quiz_id: true, user_id: true } }) : [],
    prisma.notifications.findMany({
      where: { type: { in: [NotificationType.ASSIGNMENT_DUE, NotificationType.REMINDER] }, link_url: { in: items.map(reminderLink) } },
      select: { user_id: true, link_url: true },
    }),
  ]);
  const enrolled = new Map<string, string[]>();
  for (const e of enrollments) enrolled.set(e.course_id, [...(enrolled.get(e.course_id) ?? []), e.user_id]);
  const done = new Set([...submissions.map((s) => `ASSIGNMENT:${s.assignment_id}:${s.user_id}`), ...attempts.map((a) => `QUIZ:${a.quiz_id}:${a.user_id}`)]);
  const sent = new Set(sentRows.map((n) => `${n.user_id} ${n.link_url}`));
  const pending = pendingReminders({ items, enrolled, done, sent, now });
  for (let i = 0; i < pending.length; i += 50) await Promise.allSettled(pending.slice(i, i + 50).map((p) => createNotification(p)));
  return pending.length;
}

/** Khi chạy nhiều instance lms-api: chỉ một instance quét mỗi lượt (khóa Redis); không có Redis thì quét tại chỗ. */
async function acquireRunLock(): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis) return true;
  try {
    return (await redis.set('lms:deadline-reminders:lock', String(process.pid), 'PX', REMINDER_INTERVAL_MS - 30_000, 'NX')) === 'OK';
  } catch {
    return true;
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

export function startDeadlineReminders(): void {
  if (timer || process.env.DEADLINE_REMINDERS === 'off') return;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (await acquireRunLock()) {
        const sent = await runDeadlineReminders();
        if (sent) console.log(`⏰ Đã gửi ${sent} thông báo nhắc hạn nộp bài.`);
      }
    } catch (error: any) {
      console.error('Lỗi nhắc hạn nộp bài:', error?.message ?? error);
    } finally {
      running = false;
    }
  };
  setTimeout(() => void tick(), 30_000);
  timer = setInterval(() => void tick(), REMINDER_INTERVAL_MS);
  timer.unref?.();
}
