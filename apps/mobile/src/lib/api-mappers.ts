/**
 * Chuẩn hóa phản hồi thật của backend về kiểu dữ liệu của app. File thuần (chỉ import kiểu) để vừa dùng trong
 * services, vừa được script E2E (scripts/e2e-mobile-flows.mjs) chạy trực tiếp trên phản hồi của stack thật.
 */
import type { AdminUser } from '@/types/admin';
import type { CalendarEvent, CourseGrades, LessonDetail, TopicMastery } from '@/types/domain';

/** Một khóa trong `GET /grades/student/academic-transcript` (lms-api). */
export interface RawTranscriptCourse {
  course_id: string;
  course_title?: string;
  title?: string;
  course_code?: string | null;
  weighted_final?: number | null;
  letter_grade?: string | null;
  gpa4?: number | null;
  assessments?: { id: string; title: string; type: string; weight: number; max_score: number; score: number | null; hidden?: boolean }[];
}

/** Chuẩn hóa bảng điểm toàn khóa về dạng dùng chung với sổ điểm từng khóa; cột bị ẩn điểm coi như chưa có. */
export function mapTranscriptCourse(raw: RawTranscriptCourse): CourseGrades {
  return {
    course: { id: raw.course_id, title: raw.course_title ?? raw.title ?? '', course_code: raw.course_code ?? null },
    columns: (raw.assessments ?? []).map((a) => ({ id: a.id, title: a.title, type: a.type, weight: a.weight, max_score: a.max_score, score: a.hidden ? null : a.score })),
    final_score: raw.weighted_final ?? null,
    letter_grade: raw.letter_grade ?? null,
    gpa4: raw.gpa4 ?? null,
  };
}

/** Một đơn vị kiến thức trong `GET /api/ai/mastery` (chủ đề, hoặc bài học khi khóa chưa gắn chủ đề). */
export interface RawMasteryUnit {
  unit_key: string;
  topic_id: string | null;
  lesson_id: string | null;
  name: string | null;
  mastery: number;
  evidence_count: number;
  weak?: boolean;
}

/** Chuẩn hóa về TopicMastery; đơn vị theo bài học giữ `lesson_id` để luyện tập theo bài. */
export function mapMasteryUnit(unit: RawMasteryUnit): TopicMastery {
  return {
    topic_id: unit.topic_id ?? unit.unit_key,
    topic_name: unit.name ?? 'Chủ đề',
    mastery: Number(unit.mastery) || 0,
    attempts: unit.evidence_count ?? 0,
    lesson_id: unit.topic_id ? null : unit.lesson_id,
    weak: unit.weak,
  };
}

/** Sự kiện lịch đúng như lms-api trả: tên khóa phẳng (`course_title`), địa điểm và link họp chung một trường. */
export interface RawCalendarEvent extends Omit<CalendarEvent, 'course' | 'meeting_url' | 'location_or_url'> {
  course?: { id: string; title: string } | null;
  course_title?: string | null;
  meeting_url?: string | null;
  location_or_url?: string | null;
}

const isUrl = (value: string | null | undefined): value is string => !!value && /^https?:\/\//i.test(value.trim());

/**
 * lms-api gộp `location_or_url` vào `meeting_url` và chỉ trả `course_title`: tách lại thành link họp (chỉ URL http)
 * và địa điểm (phòng học) để thẻ lịch không gắn nhãn "Trực tuyến" cho buổi học tại lớp, và dựng lại `course`.
 */
export function mapCalendarEvent(raw: RawCalendarEvent): CalendarEvent {
  const { course_title, course, meeting_url, location_or_url, ...rest } = raw;
  const link = [meeting_url, location_or_url].find(isUrl) ?? null;
  const place = [location_or_url, meeting_url].find((v) => !!v && !isUrl(v)) ?? null;
  return {
    ...rest,
    meeting_url: link,
    location_or_url: place,
    course: course ?? (course_title ? { id: raw.course_id, title: course_title } : undefined),
  };
}

/** lms-api trả chủ đề của bài dạng bảng nối `{ topic_id, topic: { id, name, code } }`. */
type RawTopic = { id?: string; name?: string; topic_id?: string; topic?: { id: string; name: string } | null };
export type RawLesson = Omit<LessonDetail, 'topics'> & { topics?: RawTopic[] | null };

export function mapLesson(raw: RawLesson): LessonDetail {
  const topics = (raw.topics ?? [])
    .map((t) => (t.topic ? { id: t.topic.id, name: t.topic.name } : t.id && t.name ? { id: t.id, name: t.name } : null))
    .filter((t): t is { id: string; name: string } => !!t);
  return { ...raw, topics };
}

export type AdminUserCore = Pick<AdminUser, 'id' | 'full_name' | 'role'>;

/** Phản hồi tạo sinh viên / tạo tài khoản chỉ có một phần trường: bổ sung mặc định để danh sách hiển thị đúng. */
export function normalizeAdminUser(raw: Partial<AdminUser> & AdminUserCore): AdminUser {
  return {
    email: null,
    student_code: null,
    instructor_code: null,
    avatar_url: null,
    is_locked: false,
    lock_reason: null,
    instructor_status: null,
    created_at: new Date().toISOString(),
    last_login_at: null,
    _count: { instructed_courses: 0, enrollments: 0 },
    ...raw,
  };
}
