import type { EngagementLevel, FeedItem, StudentRow } from './analytics-types';
import { riskScore } from './risk-format.ts';

export const ENGAGEMENT_LEVEL_LABEL: Record<EngagementLevel, string> = { HIGH: 'Cao', MEDIUM: 'Trung bình', LOW: 'Thấp' };

export const ENGAGEMENT_COMPONENT_LABEL: Record<string, string> = {
  regularity: 'Học đều đặn',
  time: 'Thời gian học',
  content: 'Tương tác nội dung',
  assessment: 'Nộp bài đúng hạn',
  collaboration: 'Hoạt động nhóm',
};

export const FEED_EVENT_LABEL: Record<string, string> = {
  COURSE_ENROLL: 'vừa ghi danh',
  LESSON_VIEW: 'đang xem bài',
  LESSON_COMPLETE: 'hoàn thành bài',
  MATERIAL_OPEN: 'mở tài liệu',
  QUIZ_START: 'bắt đầu làm',
  QUIZ_SUBMIT: 'nộp bài kiểm tra',
  QUIZ_GRADED: 'có điểm bài kiểm tra',
  ASSIGNMENT_SUBMIT: 'nộp bài tập',
  ASSIGNMENT_EDIT: 'sửa bài nộp',
  TASK_COMPLETED: 'hoàn thành công việc nhóm',
  MEETING_JOINED: 'mở cuộc họp nhóm',
};

export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} phút`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} giờ ${rest} phút` : `${hours} giờ`;
}

export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'Chưa hoạt động';
  const diff = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

const timestamp = (value: string | null | undefined) => (value ? new Date(value).getTime() : 0);

/** Áp bản cập nhật realtime vào bảng; bỏ qua nếu bản tới cũ hơn bản đang có (tin đến trễ). */
export function mergeStudentRow(rows: StudentRow[], update: { student: StudentRow['student']; metrics: NonNullable<StudentRow['metrics']> }, now = Date.now()): StudentRow[] {
  const index = rows.findIndex((row) => row.student.id === update.student.id);
  const lastActive = update.metrics.last_active_at;
  const inactiveDays = lastActive ? Math.floor((now - new Date(lastActive).getTime()) / 86_400_000) : null;
  const expected = update.metrics.expected_progress;
  const progress = update.metrics.progress_percentage;
  const next = {
    student: { ...(index >= 0 ? rows[index].student : {}), ...update.student },
    progress_percentage: progress,
    metrics: update.metrics,
    inactive_days: inactiveDays,
    behind_schedule: expected !== null && progress - expected < -20,
  };
  if (index < 0) {
    return [...rows, { ...next, enrollment: { status: 'ACTIVE', enrolled_at: new Date(now).toISOString() } }];
  }
  if (timestamp(rows[index].metrics?.updated_at) > timestamp(update.metrics.updated_at)) return rows;
  const copy = rows.slice();
  copy[index] = { ...rows[index], ...next };
  return copy;
}

/** Thêm sự kiện mới lên đầu luồng hoạt động, bỏ trùng theo event_id, giữ tối đa `cap` mục. */
export function prependFeed(items: FeedItem[], item: FeedItem, cap = 50): FeedItem[] {
  if (items.some((existing) => existing.event_id === item.event_id)) return items;
  return [item, ...items]
    .sort((a, b) => timestamp(b.occurred_at) - timestamp(a.occurred_at))
    .slice(0, cap);
}

export type StudentSortKey = 'name' | 'progress' | 'engagement' | 'last_active' | 'score' | 'risk';
export type StudentFilter = 'all' | 'online' | 'risk' | 'risk_high' | 'low' | 'behind' | 'inactive';

export const INACTIVE_DAYS_THRESHOLD = 7;

export function filterStudentRows(rows: StudentRow[], filter: StudentFilter, onlineIds: Set<string>, search = ''): StudentRow[] {
  const query = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (query && !`${row.student.full_name} ${row.student.student_code ?? ''}`.toLowerCase().includes(query)) return false;
    switch (filter) {
      case 'online': return onlineIds.has(row.student.id);
      case 'risk': return row.metrics?.risk_level === 'HIGH' || row.metrics?.risk_level === 'MEDIUM';
      case 'risk_high': return row.metrics?.risk_level === 'HIGH';
      case 'low': return (row.metrics?.engagement_level ?? 'LOW') === 'LOW';
      case 'behind': return row.behind_schedule;
      case 'inactive': return row.inactive_days === null || row.inactive_days >= INACTIVE_DAYS_THRESHOLD;
      default: return true;
    }
  });
}

export function sortStudentRows(rows: StudentRow[], key: StudentSortKey, direction: 'asc' | 'desc'): StudentRow[] {
  const value = (row: StudentRow): number | string => {
    switch (key) {
      case 'name': return row.student.full_name.toLocaleLowerCase('vi');
      case 'progress': return row.progress_percentage;
      case 'engagement': return row.metrics?.engagement_score ?? -1;
      case 'last_active': return timestamp(row.metrics?.last_active_at);
      case 'score': return row.metrics?.avg_score ?? -1;
      case 'risk': return riskScore(row);
    }
  };
  const sign = direction === 'asc' ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (typeof left === 'string' && typeof right === 'string') return left.localeCompare(right, 'vi') * sign;
    return ((left as number) - (right as number)) * sign;
  });
}

/** Thứ trong tuần theo ISO (1 = Thứ 2 … 7 = Chủ nhật). */
export const WEEKDAY_LABEL = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
