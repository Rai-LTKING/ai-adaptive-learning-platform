/** Logic thuần cho trang chủ sinh viên (dễ test): lời chào, khóa "Học tiếp", hạn nộp sắp tới. */

/** Lời chào theo giờ Việt Nam (UTC+7). */
export function greetingFor(now: number = Date.now()): string {
  const hour = new Date(now + 7 * 3_600_000).getUTCHours();
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 13) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export interface ResumeCandidate {
  progress_percentage: number;
  status?: string;
  last_accessed_at?: string | null;
  enrolled_at?: string | null;
}

/** Khóa nên "Học tiếp": khóa chưa xong được mở gần nhất; chưa mở khóa nào thì khóa ghi danh gần nhất. */
export function pickResumeCourse<T extends ResumeCandidate>(enrollments: T[]): T | null {
  const open = enrollments.filter((e) => (e.progress_percentage || 0) < 100 && e.status !== 'COMPLETED');
  if (!open.length) return null;
  const time = (value?: string | null) => (value ? new Date(value).getTime() || 0 : 0);
  return [...open].sort((a, b) => time(b.last_accessed_at) - time(a.last_accessed_at) || time(b.enrolled_at) - time(a.enrolled_at))[0];
}

export interface DeadlineEvent {
  id: string;
  event_type: string;
  start_time: string;
  metadata?: { is_submitted?: boolean; submission_status?: string; attempts_count?: number } | null;
}

/** Bài tập / bài kiểm tra chưa nộp, còn hạn trong `days` ngày tới, sắp xếp theo hạn gần nhất. */
export function upcomingDeadlines<T extends DeadlineEvent>(events: T[], now: number = Date.now(), days = 14, limit = 4): T[] {
  const until = now + days * 86_400_000;
  const seen = new Set<string>();
  return events
    .filter((event) => event.event_type === 'ASSIGNMENT_DEADLINE' || event.event_type === 'QUIZ_DEADLINE')
    .filter((event) => {
      const due = new Date(event.start_time).getTime();
      return due >= now && due <= until;
    })
    .filter((event) => {
      const meta = event.metadata ?? {};
      const submitted = meta.is_submitted || (meta.submission_status && meta.submission_status !== 'NOT_SUBMITTED') || (meta.attempts_count ?? 0) > 0;
      return !submitted;
    })
    .filter((event) => (seen.has(event.id) ? false : (seen.add(event.id), true)))
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    .slice(0, limit);
}
