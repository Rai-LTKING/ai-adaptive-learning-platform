/** Kiểu dữ liệu miền, khớp phản hồi của lms-api / analytics-service / ai-service / collab-service. */

export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type CourseLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | 'DROPPED';

export interface PersonRef {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  email?: string | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  _count?: { courses: number };
}

export interface QuizSummary {
  id: string;
  title: string;
  time_limit: number;
  pass_percentage: number;
  lesson_id?: string | null;
  due_date?: string | null;
  max_attempts?: number;
  max_tab_switches?: number;
  result_visibility?: string;
  _count?: { attempts: number; questions: number };
}

export interface Material {
  id: string;
  course_id?: string | null;
  lesson_id?: string | null;
  file_name: string;
  file_url: string;
  file_type: string;
  parsed_status?: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  uploaded_at: string;
}

export interface LessonSummary {
  id: string;
  title: string;
  order_index: number;
  is_preview: boolean;
  summary?: string | null;
  content?: string | null;
  video_url?: string | null;
  quizzes?: QuizSummary[];
  is_published?: boolean;
}

export interface Course {
  id: string;
  title: string;
  description?: string | null;
  course_code?: string | null;
  thumbnail_url?: string | null;
  status: CourseStatus;
  level: CourseLevel;
  is_private?: boolean;
  ai_enabled?: boolean;
  start_date?: string | null;
  end_date?: string | null;
  instructor: PersonRef;
  category?: Category | null;
  _count?: { lessons?: number; enrollments?: number; materials?: number; quizzes?: number; assignments?: number };
}

export interface CourseDetail extends Course {
  lessons: LessonSummary[];
  materials: Material[];
  quizzes: QuizSummary[];
}

export interface Enrollment {
  id: string;
  course_id: string;
  status: EnrollmentStatus;
  progress_percentage: number;
  enrolled_at: string;
  last_accessed_at: string;
  completed_at?: string | null;
  course: Course;
}

export interface VideoProgress {
  watched_seconds: number;
  duration_seconds: number;
  last_position: number;
  required_ratio: number;
  requirement_met: boolean;
}

export interface LessonDetail extends LessonSummary {
  course_id: string;
  materials: Material[];
  isCompleted: boolean;
  video_progress: VideoProgress | null;
  topics?: { id: string; name: string }[];
}

export interface CompleteLessonResult {
  lesson_id: string;
  progress_percentage: number;
  total_items: number;
  completed_items: number;
  is_completed: boolean;
  course_status: EnrollmentStatus;
}

export type CalendarEventType = 'CLASS_SESSION' | 'ASSIGNMENT_DEADLINE' | 'QUIZ_DEADLINE' | 'COURSE_EVENT';

export interface CalendarEvent {
  id: string;
  course_id: string;
  title: string;
  description?: string | null;
  event_type: CalendarEventType;
  start_time: string;
  end_time: string;
  location_or_url?: string | null;
  meeting_url?: string | null;
  is_mandatory?: boolean;
  assignment_id?: string | null;
  quiz_id?: string | null;
  course?: { id: string; title: string };
  /** Trạng thái của người xem với hạn nộp / hạn quiz (server gắn cho sinh viên). */
  metadata?: { is_submitted?: boolean; submission_status?: string | null; score?: number | null; is_passed?: boolean } | null;
}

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
  | 'MEETING_STARTED'
  | 'MESSAGE_MENTION';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

export type RecommendationReason = 'DEADLINE' | 'REMEDIATE' | 'PRACTICE' | 'NEXT' | 'REVIEW_FLASHCARDS';

export interface Recommendation {
  id: string;
  course_id: string;
  course_title?: string | null;
  reason_code: RecommendationReason;
  item_type: 'LESSON' | 'ASSIGNMENT' | 'QUIZ' | 'MATERIAL' | 'PRACTICE' | 'FLASHCARDS';
  item_id: string;
  score: number;
  reasoning: string;
  payload: Record<string, any>;
  status: 'PENDING' | 'ACCEPTED';
  created_at: string;
  expires_at: string | null;
}

export interface TopicMastery {
  topic_id: string;
  topic_name: string;
  mastery: number;
  attempts: number;
  /** Có khi đơn vị kiến thức là một bài học (khóa chưa gắn chủ đề). */
  lesson_id?: string | null;
  weak?: boolean;
}

// ---------- Analytics ----------

export type EngagementLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type RiskLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EngagementComponent {
  key: 'regularity' | 'time' | 'content' | 'assessment' | 'collaboration';
  weight: number;
  value: number | null;
  detail: string;
}

export interface RiskFactor {
  code: string;
  feature: string | null;
  text: string;
  severity: number;
}

export interface StudentMetrics {
  engagement_score: number;
  engagement_level: EngagementLevel;
  engagement_breakdown: EngagementComponent[] | null;
  progress_percentage: number;
  expected_progress: number | null;
  avg_score: number | null;
  on_time_rate: number | null;
  submitted_count: number;
  due_count: number;
  active_days_14d: number;
  active_minutes_14d: number;
  last_active_at: string | null;
  dropout_risk?: number | null;
  risk_level?: RiskLevel | null;
  risk_factors?: RiskFactor[] | null;
  projected_completion?: number | null;
}

export interface DailyPoint {
  date: string;
  active_minutes: number;
  events: number;
  lessons_completed: number;
  submissions: number;
}

export interface ScorePoint {
  title: string;
  type: string;
  graded_at: string;
  score_on_10: number;
}

export interface DeadlineItem {
  type: 'ASSIGNMENT' | 'QUIZ';
  id: string;
  title: string;
  due_date: string;
}

export interface MyCourseAnalytics {
  course: { id: string; title: string };
  progress_percentage: number;
  metrics: StudentMetrics | null;
  class_average: { students: number; progress_percentage: number; engagement_score: number; active_minutes_14d: number } | null;
  daily: DailyPoint[];
  deadlines: DeadlineItem[];
  scores: ScorePoint[];
}

export interface MyAnalyticsCourse {
  course: { id: string; title: string; thumbnail_url?: string | null };
  progress_percentage: number;
  metrics: StudentMetrics | null;
}

// ---------- Assignments & grades ----------

export type SubmissionStatus = 'NOT_SUBMITTED' | 'SUBMITTED' | 'LATE' | 'GRADED';

export interface Submission {
  id: string;
  assignment_id: string;
  user_id: string;
  content?: string | null;
  file_url?: string | null;
  status: SubmissionStatus;
  score: number | null;
  feedback?: string | null;
  submitted_at: string;
  edit_count?: number;
  graded_at?: string | null;
  student?: PersonRef & { student_code?: string | null };
}

export interface Assignment {
  id: string;
  course_id: string;
  lesson_id?: string | null;
  title: string;
  description?: string | null;
  attachments?: { name: string; url: string }[] | null;
  max_score: number;
  weight: number;
  due_date: string;
  type?: 'PRACTICE' | 'REGULAR' | 'MIDTERM' | 'FINAL';
  course?: { id: string; title: string };
  my_submission?: Submission | null;
  submission_count?: number;
  graded_count?: number;
}

export interface GradeColumn {
  id: string;
  title: string;
  type: string;
  weight: number;
  max_score: number;
  score: number | null;
}

export interface CourseGrades {
  course: { id: string; title: string; course_code?: string | null };
  columns: GradeColumn[];
  final_score: number | null;
  /** Do máy chủ quy đổi (bảng điểm toàn khóa): A/B/C…, hệ 4. */
  letter_grade?: string | null;
  gpa4?: number | null;
}
