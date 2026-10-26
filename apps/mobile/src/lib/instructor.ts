/** Logic thuần cho khu vực giảng viên: nguy cơ, hàng đợi chấm, Speed Grader, can thiệp, tạo buổi học. */
import type { Assignment, CourseStatus, RiskLevel } from '@/types/domain';
import type { InstructorCourseKpi, InterventionAction, StudentRiskRow, SubmissionRow } from '@/types/instructor';
import { parseServerDate } from './format';

export const COURSE_STATUS_META: Record<CourseStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  PUBLISHED: { label: 'Đang mở', tone: 'success' },
  DRAFT: { label: 'Bản nháp', tone: 'warning' },
  ARCHIVED: { label: 'Lưu trữ', tone: 'neutral' },
};

// ---------- Nguy cơ ----------

export const RISK_META: Record<RiskLevel | 'NONE', { label: string; tone: 'danger' | 'warning' | 'success' | 'neutral'; rank: number }> = {
  HIGH: { label: 'Nguy cơ cao', tone: 'danger', rank: 0 },
  MEDIUM: { label: 'Nguy cơ trung bình', tone: 'warning', rank: 1 },
  LOW: { label: 'Nguy cơ thấp', tone: 'success', rank: 2 },
  NONE: { label: 'Chưa đủ dữ liệu', tone: 'neutral', rank: 3 },
};

export function riskOf(row: Pick<StudentRiskRow, 'metrics'>): RiskLevel | 'NONE' {
  return row.metrics?.risk_level ?? 'NONE';
}

/** Cao → thấp; cùng mức thì xác suất bỏ học cao hơn, lâu không học hơn lên trước. */
export function sortByRisk<T extends Pick<StudentRiskRow, 'metrics' | 'inactive_days'>>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      RISK_META[riskOf(a)].rank - RISK_META[riskOf(b)].rank ||
      (b.metrics?.dropout_risk ?? 0) - (a.metrics?.dropout_risk ?? 0) ||
      (b.inactive_days ?? 0) - (a.inactive_days ?? 0),
  );
}

/** 3 lý do tiếng Việt nặng nhất (ai-service ghi sẵn `text`). */
export function topReasons(row: Pick<StudentRiskRow, 'metrics'>, count = 3): string[] {
  return [...(row.metrics?.risk_factors ?? [])].sort((a, b) => b.severity - a.severity).slice(0, count).map((f) => f.text);
}

export function riskCounts(rows: Pick<StudentRiskRow, 'metrics'>[]): Record<RiskLevel | 'NONE', number> {
  const counts = { HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0 };
  rows.forEach((row) => (counts[riskOf(row)] += 1));
  return counts;
}

// ---------- Tổng quan ----------

export function summarizeOverview(items: InstructorCourseKpi[]): { activeCourses: number; students: number; avgCompletion: number | null; highRisk: number } {
  const active = items.filter((i) => i.course.status === 'PUBLISHED');
  const students = active.reduce((sum, i) => sum + i.kpi.enrolled, 0);
  const weighted = active.reduce((sum, i) => sum + i.kpi.avgProgress * i.kpi.enrolled, 0);
  return {
    activeCourses: active.length,
    students,
    avgCompletion: students ? Math.round(weighted / students) : null,
    highRisk: active.reduce((sum, i) => sum + i.kpi.riskDistribution.HIGH, 0),
  };
}

// ---------- Hàng đợi chấm ----------

export interface QueueItem {
  assignment: Assignment & { pending_count?: number };
  pending: number;
}

/** Bài tập còn bài chờ chấm, ưu tiên hạn đã qua lâu nhất (sinh viên chờ điểm lâu nhất). */
export function gradingQueue(assignments: (Assignment & { pending_count?: number })[]): QueueItem[] {
  return assignments
    .map((assignment) => ({ assignment, pending: assignment.pending_count ?? Math.max(0, (assignment.submission_count ?? 0) - (assignment.graded_count ?? 0)) }))
    .filter((item) => item.pending > 0)
    .sort((a, b) => (parseServerDate(a.assignment.due_date)?.getTime() ?? 0) - (parseServerDate(b.assignment.due_date)?.getTime() ?? 0));
}

// ---------- Speed Grader ----------

export type SubmissionFilter = 'pending' | 'graded' | 'missing' | 'all';

export function filterSubmissions(rows: SubmissionRow[], filter: SubmissionFilter): SubmissionRow[] {
  if (filter === 'pending') return rows.filter((r) => r.has_submitted && r.score == null);
  if (filter === 'graded') return rows.filter((r) => r.score != null);
  if (filter === 'missing') return rows.filter((r) => !r.has_submitted);
  return rows;
}

/** Bài kế tiếp còn chờ chấm sau vị trí hiện tại (vòng lại đầu danh sách). */
export function nextPendingIndex(rows: SubmissionRow[], current: number): number | null {
  for (let step = 1; step <= rows.length; step += 1) {
    const index = (current + step) % rows.length;
    if (rows[index].has_submitted && rows[index].score == null && index !== current) return index;
  }
  return null;
}

/** Đọc điểm nhập tay (chấp nhận dấu phẩy), làm tròn 0,25, kiểm tra trong [0, max]. */
export function parseScore(input: string, max: number): { value: number | null; error: string | null } {
  const text = input.trim().replace(',', '.');
  if (!text) return { value: null, error: 'Nhập điểm.' };
  const value = Number(text);
  if (!Number.isFinite(value)) return { value: null, error: 'Điểm phải là số.' };
  if (value < 0 || value > max) return { value: null, error: `Điểm từ 0 đến ${max}.` };
  return { value: Math.round(value * 4) / 4, error: null };
}

export function stepScore(current: number | null, delta: number, max: number): number {
  const next = Math.round(((current ?? 0) + delta) * 4) / 4;
  return Math.min(max, Math.max(0, next));
}

export const QUICK_FEEDBACK = ['Làm tốt, trình bày rõ ràng 👍', 'Cần bổ sung phần kiểm thử', 'Thiếu giải thích ý tưởng', 'Nộp đúng yêu cầu, cần tối ưu thêm', 'Xem lại yêu cầu đề bài'];

export function isLate(row: Pick<SubmissionRow, 'status'>): boolean {
  return row.status === 'LATE';
}

// ---------- Can thiệp ----------

export const INTERVENTION_META: Record<InterventionAction, { label: string; min: number; field: 'message' | 'note' | null; placeholder?: string }> = {
  REMINDER_SENT: { label: 'Gửi lời nhắc', min: 10, field: 'message', placeholder: 'Lời nhắc thân thiện gửi tới sinh viên' },
  CONTACTED: { label: 'Đã liên hệ', min: 0, field: 'note', placeholder: 'Ghi chú (không bắt buộc)' },
  NOTE: { label: 'Ghi chú', min: 5, field: 'note', placeholder: 'Ghi chú nội bộ về sinh viên' },
  DISMISSED: { label: 'Tạm ẩn cảnh báo', min: 5, field: 'note', placeholder: 'Lý do tạm ẩn (VD: đã xin nghỉ ốm)' },
};

/** Khớp interventionSchema của analytics-service để báo lỗi ngay trên app. */
export function validateIntervention(action: InterventionAction, text: string): string | null {
  const meta = INTERVENTION_META[action];
  const length = text.trim().length;
  if (length < meta.min) {
    if (action === 'REMINDER_SENT') return 'Nội dung nhắc nhở cần ít nhất 10 ký tự.';
    if (action === 'DISMISSED') return 'Vui lòng nhập lý do tạm ẩn (ít nhất 5 ký tự).';
    return 'Vui lòng nhập ghi chú (ít nhất 5 ký tự).';
  }
  if (length > 1000) return 'Nội dung tối đa 1000 ký tự.';
  return null;
}

export function interventionPayload(action: InterventionAction, text: string): { action: InterventionAction; message?: string; note?: string } {
  const field = INTERVENTION_META[action].field;
  const value = text.trim();
  if (!field || !value) return { action };
  return field === 'message' ? { action, message: value } : { action, note: value };
}

export function reminderTemplate(studentName: string, courseTitle: string): string {
  const name = studentName.trim().split(/\s+/).pop() ?? '';
  return `Chào ${name}, thầy/cô thấy em mấy hôm nay chưa vào học môn ${courseTitle}. Em sắp xếp thời gian xem bài mới và hoàn thành bài tập nhé. Cần hỗ trợ gì cứ nhắn thầy/cô!`;
}

// ---------- Tạo buổi học ----------

/** Ghép ngày (offset từ hôm nay) + giờ "HH:mm" thành Date địa phương; null nếu giờ sai. */
export function eventStart(dayOffset: number, time: string, now: Date = new Date()): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const [hours, minutes] = [Number(match[1]), Number(match[2])];
  if (hours > 23 || minutes > 59) return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hours, minutes);
  return start;
}

export function validateEvent(input: { title: string; start: Date | null; durationMinutes: number; meetingUrl: string }, now: Date = new Date()): Record<'title' | 'time' | 'meeting', string | null> {
  return {
    title: input.title.trim().length < 2 ? 'Tiêu đề tối thiểu 2 ký tự.' : null,
    time: !input.start ? 'Giờ bắt đầu theo dạng HH:mm, VD 19:30.' : input.start.getTime() < now.getTime() - 5 * 60_000 ? 'Giờ bắt đầu đã qua.' : input.durationMinutes <= 0 ? 'Thời lượng chưa hợp lệ.' : null,
    meeting: input.meetingUrl.trim() && !/^https?:\/\/\S+$/i.test(input.meetingUrl.trim()) ? 'Link họp phải bắt đầu bằng http(s)://' : null,
  };
}
