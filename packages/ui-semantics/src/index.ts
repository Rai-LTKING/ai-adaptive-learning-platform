/**
 * Ngữ nghĩa hiển thị dùng chung cho web (Next.js) và mobile (Expo): nhãn tiếng Việt, tông màu và tên icon lucide
 * cho mọi trạng thái/loại. Mỗi app tự đổi `tone` sang lớp màu và `icon` sang component của mình, nên file này
 * không phụ thuộc React hay thư viện UI nào.
 */

export type Tone = 'primary' | 'info' | 'violet' | 'cyan' | 'success' | 'warning' | 'orange' | 'danger' | 'neutral';

/** Tên icon lucide (giống nhau giữa lucide-react và lucide-react-native). */
export type IconName =
  | 'AlertTriangle'
  | 'Award'
  | 'Bell'
  | 'BookOpen'
  | 'Bot'
  | 'Briefcase'
  | 'CalendarClock'
  | 'CalendarDays'
  | 'CheckCircle2'
  | 'CircleDashed'
  | 'CircleDot'
  | 'ClipboardCheck'
  | 'ClipboardList'
  | 'Clock'
  | 'Crown'
  | 'FileQuestion'
  | 'FileText'
  | 'GraduationCap'
  | 'Hourglass'
  | 'Info'
  | 'ListTodo'
  | 'Loader'
  | 'Lock'
  | 'Megaphone'
  | 'MessageSquare'
  | 'PlayCircle'
  | 'Shield'
  | 'ShieldAlert'
  | 'ShieldCheck'
  | 'ShieldQuestion'
  | 'Sparkles'
  | 'Table2'
  | 'Upload'
  | 'User'
  | 'UserCheck'
  | 'UserPlus'
  | 'Users'
  | 'UsersRound'
  | 'Video'
  | 'XCircle';

export interface Meta {
  label: string;
  tone: Tone;
  icon: IconName;
}

// ---------- Lịch ----------

export type CalendarEventType = 'CLASS_SESSION' | 'ASSIGNMENT_DEADLINE' | 'QUIZ_DEADLINE' | 'COURSE_EVENT';

export const CALENDAR_EVENT_META: Record<CalendarEventType, Meta> = {
  CLASS_SESSION: { label: 'Buổi học trực tuyến', tone: 'violet', icon: 'Video' },
  ASSIGNMENT_DEADLINE: { label: 'Hạn nộp bài tập', tone: 'warning', icon: 'ClipboardList' },
  QUIZ_DEADLINE: { label: 'Hạn bài kiểm tra', tone: 'danger', icon: 'FileQuestion' },
  COURSE_EVENT: { label: 'Sự kiện khóa học', tone: 'info', icon: 'CalendarClock' },
};

/** Loại lạ (dữ liệu cũ, enum mới chưa cập nhật) hiển thị như sự kiện khóa học. */
export function calendarEventMeta(type: string | null | undefined): Meta {
  return CALENDAR_EVENT_META[type as CalendarEventType] ?? CALENDAR_EVENT_META.COURSE_EVENT;
}

// ---------- Bài tập (trạng thái của người học) ----------

export type AssignmentStatus = 'todo' | 'submitted' | 'late' | 'graded' | 'missed';

export const ASSIGNMENT_STATUS_META: Record<AssignmentStatus, Meta> = {
  todo: { label: 'Chưa nộp', tone: 'warning', icon: 'CircleDashed' },
  submitted: { label: 'Đã nộp · chờ chấm', tone: 'info', icon: 'Hourglass' },
  late: { label: 'Nộp muộn', tone: 'orange', icon: 'Clock' },
  graded: { label: 'Đã chấm', tone: 'success', icon: 'CheckCircle2' },
  missed: { label: 'Quá hạn', tone: 'danger', icon: 'XCircle' },
};

// ---------- Loại đánh giá & trọng số ----------

export type AssessmentKind = 'REGULAR' | 'MIDTERM' | 'FINAL' | 'PRACTICE';

export const ASSESSMENT_META: Record<AssessmentKind, { label: string; short: string; weight: number; tone: Tone }> = {
  REGULAR: { label: 'Thường kỳ', short: 'TK', weight: 20, tone: 'info' },
  MIDTERM: { label: 'Giữa kỳ', short: 'GK', weight: 30, tone: 'violet' },
  FINAL: { label: 'Cuối kỳ', short: 'CK', weight: 50, tone: 'danger' },
  PRACTICE: { label: 'Ôn tập', short: 'ÔT', weight: 0, tone: 'neutral' },
};

/** Thứ tự hiển thị trong nút chọn loại và thanh cơ cấu điểm. */
export const ASSESSMENT_ORDER: AssessmentKind[] = ['REGULAR', 'MIDTERM', 'FINAL', 'PRACTICE'];

export function assessmentMeta(type: string | null | undefined) {
  return ASSESSMENT_META[type as AssessmentKind] ?? null;
}

// ---------- Nguy cơ học tập ----------

export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';

export const RISK_META: Record<RiskLevel, Meta & { rank: number }> = {
  HIGH: { label: 'Nguy cơ cao', tone: 'danger', icon: 'ShieldAlert', rank: 0 },
  MEDIUM: { label: 'Cần theo dõi', tone: 'warning', icon: 'AlertTriangle', rank: 1 },
  LOW: { label: 'Ổn định', tone: 'success', icon: 'ShieldCheck', rank: 2 },
  NONE: { label: 'Chưa đủ dữ liệu', tone: 'neutral', icon: 'ShieldQuestion', rank: 3 },
};

export function riskMeta(level: string | null | undefined) {
  return RISK_META[level as RiskLevel] ?? RISK_META.NONE;
}

// ---------- Lượt làm bài kiểm tra ----------

export type AttemptStatus = 'IN_PROGRESS' | 'AUTO_GRADING' | 'PENDING_MANUAL' | 'COMPLETED' | 'FAILED';

export const ATTEMPT_STATUS_META: Record<AttemptStatus, Meta> = {
  IN_PROGRESS: { label: 'Đang làm', tone: 'info', icon: 'Loader' },
  AUTO_GRADING: { label: 'Đang chấm', tone: 'primary', icon: 'Hourglass' },
  PENDING_MANUAL: { label: 'Chờ chấm tay', tone: 'warning', icon: 'ClipboardCheck' },
  COMPLETED: { label: 'Đã có điểm', tone: 'success', icon: 'CheckCircle2' },
  FAILED: { label: 'Lỗi chấm', tone: 'danger', icon: 'XCircle' },
};

export const PASS_META: Record<'passed' | 'failed', Meta> = {
  passed: { label: 'Đạt', tone: 'success', icon: 'CheckCircle2' },
  failed: { label: 'Chưa đạt', tone: 'danger', icon: 'XCircle' },
};

// ---------- Khóa học ----------

export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export const COURSE_STATUS_META: Record<CourseStatus, Meta> = {
  PUBLISHED: { label: 'Đã xuất bản', tone: 'success', icon: 'CheckCircle2' },
  DRAFT: { label: 'Bản nháp', tone: 'warning', icon: 'FileText' },
  ARCHIVED: { label: 'Lưu trữ', tone: 'neutral', icon: 'Lock' },
};

export const COURSE_LEVEL_LABEL: Record<CourseLevel, string> = {
  BEGINNER: 'Cơ bản',
  INTERMEDIATE: 'Trung cấp',
  ADVANCED: 'Nâng cao',
};

export function courseLevelLabel(level: string | null | undefined): string {
  return COURSE_LEVEL_LABEL[level as CourseLevel] ?? '';
}

// ---------- Vai trò & tài khoản ----------

export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';

export const ROLE_META: Record<Role, Meta> = {
  ADMIN: { label: 'Quản trị viên', tone: 'violet', icon: 'ShieldCheck' },
  INSTRUCTOR: { label: 'Giảng viên', tone: 'success', icon: 'Briefcase' },
  STUDENT: { label: 'Sinh viên', tone: 'info', icon: 'GraduationCap' },
};

export function roleMeta(role: string | null | undefined): Meta {
  return ROLE_META[role as Role] ?? { label: role ?? '', tone: 'neutral', icon: 'User' };
}

export type AccountStatus = 'ACTIVE' | 'LOCKED' | 'PENDING' | 'REJECTED' | 'INACTIVE';

export const ACCOUNT_STATUS_META: Record<AccountStatus, Meta> = {
  ACTIVE: { label: 'Hoạt động', tone: 'success', icon: 'UserCheck' },
  LOCKED: { label: 'Đã khóa', tone: 'danger', icon: 'Lock' },
  PENDING: { label: 'Chờ duyệt', tone: 'warning', icon: 'Clock' },
  REJECTED: { label: 'Bị từ chối', tone: 'neutral', icon: 'XCircle' },
  INACTIVE: { label: 'Chưa kích hoạt', tone: 'neutral', icon: 'CircleDashed' },
};

// ---------- Kanban & nhóm ----------

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export const TASK_STATUS_META: Record<TaskStatus, Meta> = {
  TODO: { label: 'Cần làm', tone: 'neutral', icon: 'ListTodo' },
  IN_PROGRESS: { label: 'Đang làm', tone: 'primary', icon: 'CircleDot' },
  REVIEW: { label: 'Chờ duyệt', tone: 'warning', icon: 'Hourglass' },
  DONE: { label: 'Hoàn thành', tone: 'success', icon: 'CheckCircle2' },
};

export const TASK_STATUS_ORDER: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'];

export const TASK_PRIORITY_META: Record<TaskPriority, { label: string; tone: Tone }> = {
  LOW: { label: 'Thấp', tone: 'neutral' },
  MEDIUM: { label: 'Trung bình', tone: 'primary' },
  HIGH: { label: 'Cao', tone: 'warning' },
  URGENT: { label: 'Khẩn cấp', tone: 'danger' },
};

export type WorkspaceRole = 'OWNER' | 'DEPUTY' | 'MENTOR' | 'MEMBER';

export const WORKSPACE_ROLE_META: Record<WorkspaceRole, Meta> = {
  OWNER: { label: 'Trưởng nhóm', tone: 'primary', icon: 'Crown' },
  DEPUTY: { label: 'Nhóm phó', tone: 'cyan', icon: 'Shield' },
  MENTOR: { label: 'Cố vấn', tone: 'success', icon: 'GraduationCap' },
  MEMBER: { label: 'Thành viên', tone: 'neutral', icon: 'User' },
};

// ---------- Thông báo ----------

export type NotificationType =
  | 'SYSTEM'
  | 'AI_ALERT'
  | 'REMINDER'
  | 'CLASS'
  | 'COURSE_ENROLLMENT'
  | 'ASSIGNMENT_DUE'
  | 'ASSIGNMENT_SUBMITTED'
  | 'ASSIGNMENT_GRADED'
  | 'CLASS_SESSION_REMINDER'
  | 'QUIZ_AVAILABLE'
  | 'WORKSPACE_INVITE'
  | 'WORKSPACE_JOIN_REQUEST'
  | 'WORKSPACE_MEMBER_APPROVED'
  | 'TASK_ASSIGNED'
  | 'MESSAGE_MENTION'
  | 'MEETING_STARTED';

export const NOTIFICATION_META: Record<NotificationType, Meta> = {
  SYSTEM: { label: 'Hệ thống', tone: 'neutral', icon: 'Info' },
  AI_ALERT: { label: 'Cảnh báo học tập', tone: 'danger', icon: 'Sparkles' },
  REMINDER: { label: 'Lời nhắc', tone: 'warning', icon: 'Bell' },
  CLASS: { label: 'Lớp học', tone: 'violet', icon: 'Video' },
  COURSE_ENROLLMENT: { label: 'Ghi danh', tone: 'primary', icon: 'BookOpen' },
  ASSIGNMENT_DUE: { label: 'Sắp đến hạn', tone: 'warning', icon: 'ClipboardList' },
  ASSIGNMENT_SUBMITTED: { label: 'Bài nộp mới', tone: 'info', icon: 'Upload' },
  ASSIGNMENT_GRADED: { label: 'Đã chấm điểm', tone: 'success', icon: 'Award' },
  CLASS_SESSION_REMINDER: { label: 'Sắp đến buổi học', tone: 'violet', icon: 'CalendarClock' },
  QUIZ_AVAILABLE: { label: 'Bài kiểm tra mới', tone: 'violet', icon: 'FileQuestion' },
  WORKSPACE_INVITE: { label: 'Mời vào nhóm', tone: 'cyan', icon: 'UserPlus' },
  WORKSPACE_JOIN_REQUEST: { label: 'Xin vào nhóm', tone: 'cyan', icon: 'UsersRound' },
  WORKSPACE_MEMBER_APPROVED: { label: 'Đã vào nhóm', tone: 'success', icon: 'UserCheck' },
  TASK_ASSIGNED: { label: 'Việc được giao', tone: 'primary', icon: 'ListTodo' },
  MESSAGE_MENTION: { label: 'Nhắc đến bạn', tone: 'info', icon: 'MessageSquare' },
  MEETING_STARTED: { label: 'Cuộc họp bắt đầu', tone: 'violet', icon: 'Video' },
};

export function notificationMeta(type: string | null | undefined): Meta {
  return NOTIFICATION_META[type as NotificationType] ?? NOTIFICATION_META.SYSTEM;
}

// ---------- Icon theo đối tượng ----------

export const OBJECT_ICONS = {
  course: 'BookOpen',
  lesson: 'PlayCircle',
  material: 'FileText',
  assignment: 'ClipboardList',
  quiz: 'FileQuestion',
  students: 'Users',
  gradebook: 'Table2',
  calendar: 'CalendarDays',
  messages: 'MessageSquare',
  workspace: 'UsersRound',
  ai: 'Sparkles',
  announcement: 'Megaphone',
  tutor: 'Bot',
} as const satisfies Record<string, IconName>;

// ---------- Thuật ngữ ----------

/** Một từ cho một khái niệm, giống nhau giữa web và mobile. */
export const GLOSSARY = {
  student: 'Sinh viên',
  students: 'Sinh viên',
  studentCode: 'MSSV',
  instructor: 'Giảng viên',
  course: 'Khóa học',
  lesson: 'Bài học',
  material: 'Tài liệu',
  assignment: 'Bài tập',
  quiz: 'Bài kiểm tra',
  gradebook: 'Sổ điểm',
  engagement: 'Điểm gắn kết',
  progress: 'Tiến độ',
  workspace: 'Nhóm học tập',
  calendar: 'Lịch',
  messages: 'Tin nhắn',
  analytics: 'Phân tích',
  tutor: 'AI Tutor',
} as const;

// ---------- Hạn chót ----------

export type DueUrgency = 'overdue' | 'urgent' | 'soon' | 'later';

export const DUE_URGENCY_TONE: Record<DueUrgency, Tone> = {
  overdue: 'danger',
  urgent: 'danger',
  soon: 'warning',
  later: 'neutral',
};

/** Quá hạn / dưới 24 giờ / dưới 72 giờ / còn lâu. `due` đã được mỗi app parse theo quy ước giờ server. */
export function dueUrgency(due: Date | null | undefined, now: Date = new Date()): DueUrgency {
  if (!due || Number.isNaN(due.getTime())) return 'later';
  const hours = (due.getTime() - now.getTime()) / 3_600_000;
  if (hours < 0) return 'overdue';
  if (hours < 24) return 'urgent';
  if (hours < 72) return 'soon';
  return 'later';
}

/** "Còn 20 giờ", "Còn 3 ngày", "Quá hạn 2 ngày". */
export function dueLabel(due: Date | null | undefined, now: Date = new Date()): string {
  if (!due || Number.isNaN(due.getTime())) return 'Không có hạn';
  const ms = due.getTime() - now.getTime();
  const abs = Math.abs(ms);
  const minutes = Math.floor(abs / 60_000);
  const hours = Math.floor(abs / 3_600_000);
  const days = Math.floor(abs / 86_400_000);
  const span = days >= 1 ? `${days} ngày` : hours >= 1 ? `${hours} giờ` : `${Math.max(1, minutes)} phút`;
  return ms < 0 ? `Quá hạn ${span}` : `Còn ${span}`;
}

// ---------- Quy chế làm bài & xem video ----------

/** Một câu ngắn về giám sát; chi tiết (số lần, thời lượng) hiển thị bằng chip/chấm ở từng màn. */
export function integrityRuleText(maxTabSwitches: number, platform: 'web' | 'app' = 'web'): string {
  const leave = platform === 'app' ? 'Rời ứng dụng' : 'Rời trang';
  const base = `${leave} sẽ được ghi lại cho giảng viên.`;
  return maxTabSwitches > 0 ? `${base} Quá ${maxTabSwitches} lần, bài tự nộp.` : base;
}

/** Luật xem video bài học chung cho web và mobile. */
export const VIDEO_RULE = {
  allowRewind: true,
  allowSkipAhead: false,
  maxPlaybackRate: 2,
  playbackRates: [0.75, 1, 1.25, 1.5, 2] as const,
  defaultRequiredPercent: 50,
} as const;

/** Chip ngắn: "Không tua vượt · xem ≥50%". */
export function videoRuleText(requiredPercent: number = VIDEO_RULE.defaultRequiredPercent): string {
  return `Không tua vượt · xem ≥${Math.round(requiredPercent)}%`;
}

// ---------- Màu thô (biểu đồ, SVG) ----------

/** Khớp `apps/mobile/src/theme/tokens.ts` (bản sáng) và tailwind của web. */
export const TONE_HEX: Record<Tone, { solid: string; soft: string }> = {
  primary: { solid: '#4F46E5', soft: '#EEF2FF' },
  info: { solid: '#2563EB', soft: '#EFF6FF' },
  violet: { solid: '#7C3AED', soft: '#F5F3FF' },
  cyan: { solid: '#0891B2', soft: '#ECFEFF' },
  success: { solid: '#059669', soft: '#ECFDF5' },
  warning: { solid: '#D97706', soft: '#FFFBEB' },
  orange: { solid: '#EA580C', soft: '#FFF7ED' },
  danger: { solid: '#DC2626', soft: '#FEF2F2' },
  neutral: { solid: '#64748B', soft: '#F1F5F9' },
};

// ---------- Mật khẩu ----------

export interface PasswordRule {
  id: 'length' | 'upper' | 'lower' | 'digit' | 'special';
  label: string;
  ok: boolean;
}

const PASSWORD_SPECIAL = /[!@#$%^&*()_+\-=[\]{};':"\|,.<>/?]/;

/** Khớp `strongPasswordRegex` của lms-api; web và mobile hiển thị cùng danh sách. */
export function passwordRules(password: string): PasswordRule[] {
  return [
    { id: 'length', label: 'Ít nhất 8 ký tự', ok: password.length >= 8 },
    { id: 'upper', label: 'Có chữ hoa (A–Z)', ok: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Có chữ thường (a–z)', ok: /[a-z]/.test(password) },
    { id: 'digit', label: 'Có chữ số (0–9)', ok: /\d/.test(password) },
    { id: 'special', label: 'Có ký tự đặc biệt (!@#…)', ok: PASSWORD_SPECIAL.test(password) },
  ];
}

export function isStrongPassword(password: string): boolean {
  return passwordRules(password).every((rule) => rule.ok);
}
