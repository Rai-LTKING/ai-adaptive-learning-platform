/**
 * "Cơ sở dữ liệu" mock trong bộ nhớ: các thao tác ghi (ghi danh, hoàn thành bài, đọc thông báo...)
 * sửa trực tiếp vào đây để luồng demo trên Expo Go có trạng thái nhất quán.
 */
import type {
  AppNotification,
  Assignment,
  CalendarEvent,
  Category,
  CourseDetail,
  CourseGrades,
  Enrollment,
  LessonDetail,
  MyCourseAnalytics,
  Recommendation,
  TopicMastery,
} from '@/types/domain';
import { mockInstructor } from './users';
import { isoInDays, isoInHours, isoMinutesAgo } from './runtime';

const instructorRef = { id: mockInstructor.id, full_name: mockInstructor.full_name, avatar_url: null, email: mockInstructor.email };
const instructor2 = { id: 'u-instructor-2', full_name: 'ThS. Võ Hoàng Nam', avatar_url: null, email: 'nam.vo@iuh.edu.vn' };

export const categories: Category[] = [
  { id: 'cat-web', name: 'Phát triển Web', slug: 'web', _count: { courses: 2 } },
  { id: 'cat-data', name: 'Khoa học dữ liệu', slug: 'data', _count: { courses: 1 } },
  { id: 'cat-se', name: 'Kỹ thuật phần mềm', slug: 'se', _count: { courses: 1 } },
  { id: 'cat-net', name: 'Mạng máy tính', slug: 'network', _count: { courses: 1 } },
];

const lessonHtml = (title: string) => `
<h2>${title}</h2>
<p>Trong bài này bạn sẽ nắm được khái niệm cốt lõi, cách áp dụng vào dự án thực tế và các lỗi thường gặp.</p>
<ul><li>Hiểu <strong>vì sao</strong> cần kỹ thuật này</li><li>Đọc và viết được đoạn mã mẫu</li><li>Tự kiểm tra bằng câu hỏi cuối bài</li></ul>
<pre><code>function greet(name) {
  return \`Xin chào, \${name}!\`;
}
console.log(greet('Smart LMS'));</code></pre>
<blockquote>Mẹo: xem hết video trước khi làm bài tập để nhớ lâu hơn.</blockquote>
<p>Công thức độ phức tạp: \\(O(n \\log n)\\).</p>`;

function lessons(courseId: string, titles: string[], videos: (string | null)[]): CourseDetail['lessons'] {
  return titles.map((title, index) => ({
    id: `${courseId}-l${index + 1}`,
    title,
    order_index: index,
    is_preview: index === 0,
    summary: index % 2 === 0 ? `Tóm tắt: ${title.toLowerCase()} — các ý chính và ví dụ minh họa.` : null,
    content: lessonHtml(title),
    video_url: videos[index] ?? null,
    quizzes: index === 2 ? [{ id: `${courseId}-q1`, title: `Kiểm tra nhanh: ${title}`, time_limit: 15, pass_percentage: 60 }] : [],
  }));
}

const CLOUD_VIDEO = 'https://res.cloudinary.com/demo/video/upload/dog.mp4';
const YT_VIDEO = 'https://www.youtube.com/watch?v=SqcY0GlETPk';

export const courses: CourseDetail[] = [
  {
    id: 'c-web',
    title: 'Lập trình Web nâng cao',
    description: 'Xây dựng ứng dụng web hiện đại với React, REST API và triển khai thực tế. Môn học có đồ án nhóm và kiểm tra định kỳ.',
    course_code: 'IT4409',
    thumbnail_url: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=800&auto=format&fit=crop&q=70',
    status: 'PUBLISHED',
    level: 'INTERMEDIATE',
    ai_enabled: true,
    instructor: instructorRef,
    category: categories[0],
    start_date: isoInDays(-40),
    end_date: isoInDays(50),
    _count: { lessons: 6, enrollments: 64, materials: 3, quizzes: 2, assignments: 3 },
    lessons: lessons('c-web', ['Tổng quan kiến trúc Web', 'HTML ngữ nghĩa & Accessibility', 'JavaScript bất đồng bộ', 'React: Component & State', 'Gọi REST API với fetch', 'Triển khai ứng dụng'], [CLOUD_VIDEO, YT_VIDEO, CLOUD_VIDEO, null, CLOUD_VIDEO, null]),
    materials: [
      { id: 'm-1', course_id: 'c-web', lesson_id: 'c-web-l1', file_name: 'Slide-Chuong1-KienTrucWeb.pdf', file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', file_type: 'application/pdf', uploaded_at: isoInDays(-35) },
      { id: 'm-2', course_id: 'c-web', lesson_id: 'c-web-l3', file_name: 'BaiTap-Async.docx', file_url: 'https://example.com/baitap.docx', file_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', uploaded_at: isoInDays(-20) },
      { id: 'm-3', course_id: 'c-web', lesson_id: null, file_name: 'De-cuong-mon-hoc.pdf', file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', file_type: 'application/pdf', uploaded_at: isoInDays(-40) },
    ],
    quizzes: [
      { id: 'c-web-q1', title: 'Kiểm tra nhanh: JavaScript bất đồng bộ', time_limit: 15, pass_percentage: 60, lesson_id: 'c-web-l3', due_date: isoInDays(3), max_attempts: 2, max_tab_switches: 3, _count: { attempts: 1, questions: 8 } },
      { id: 'c-web-q2', title: 'Kiểm tra giữa kỳ (đủ dạng câu hỏi)', time_limit: 45, pass_percentage: 50, lesson_id: null, due_date: isoInDays(9), max_attempts: 1, max_tab_switches: 2, _count: { attempts: 0, questions: 18 } },
    ],
  },
  {
    id: 'c-ds',
    title: 'Nhập môn Khoa học dữ liệu',
    description: 'Thu thập, làm sạch và trực quan hóa dữ liệu với Python, pandas và các mô hình học máy cơ bản.',
    course_code: 'DS2001',
    thumbnail_url: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=800&auto=format&fit=crop&q=70',
    status: 'PUBLISHED',
    level: 'BEGINNER',
    ai_enabled: true,
    instructor: instructor2,
    category: categories[1],
    _count: { lessons: 5, enrollments: 120, materials: 2, quizzes: 1, assignments: 2 },
    lessons: lessons('c-ds', ['Python cho dữ liệu', 'pandas căn bản', 'Trực quan hóa với matplotlib', 'Hồi quy tuyến tính', 'Đánh giá mô hình'], [CLOUD_VIDEO, CLOUD_VIDEO, null, YT_VIDEO, null]),
    materials: [{ id: 'm-4', course_id: 'c-ds', lesson_id: 'c-ds-l2', file_name: 'pandas-cheatsheet.pdf', file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf', file_type: 'application/pdf', uploaded_at: isoInDays(-12) }],
    quizzes: [{ id: 'c-ds-q1', title: 'Kiểm tra nhanh: Trực quan hóa', time_limit: 10, pass_percentage: 60, lesson_id: 'c-ds-l3', due_date: isoInDays(5), max_attempts: 0, max_tab_switches: 0, _count: { attempts: 0, questions: 6 } }],
  },
  {
    id: 'c-se',
    title: 'Kiến trúc phần mềm',
    description: 'Các mẫu kiến trúc (layered, microservices, event-driven), nguyên lý SOLID và thiết kế hệ thống có khả năng mở rộng.',
    course_code: 'SE3010',
    thumbnail_url: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=800&auto=format&fit=crop&q=70',
    status: 'PUBLISHED',
    level: 'ADVANCED',
    ai_enabled: false,
    instructor: instructorRef,
    category: categories[2],
    _count: { lessons: 4, enrollments: 41, materials: 1, quizzes: 0, assignments: 1 },
    lessons: lessons('c-se', ['Nguyên lý SOLID', 'Kiến trúc phân lớp', 'Microservices', 'Event-driven & Message queue'], [null, CLOUD_VIDEO, null, null]),
    materials: [],
    quizzes: [],
  },
  {
    id: 'c-net',
    title: 'Mạng máy tính căn bản',
    description: 'Mô hình OSI/TCP-IP, định tuyến, chuyển mạch và bảo mật mạng ở mức nhập môn.',
    course_code: 'NW1001',
    thumbnail_url: null,
    status: 'PUBLISHED',
    level: 'BEGINNER',
    ai_enabled: true,
    instructor: instructor2,
    category: categories[3],
    _count: { lessons: 3, enrollments: 88, materials: 0, quizzes: 0, assignments: 0 },
    lessons: lessons('c-net', ['Mô hình OSI', 'Địa chỉ IP & Subnet', 'Định tuyến tĩnh'], [CLOUD_VIDEO, null, null]),
    materials: [],
    quizzes: [],
  },
  {
    id: 'c-draft',
    title: 'Điện toán đám mây (bản nháp)',
    description: 'Khóa học đang được biên soạn.',
    course_code: 'CC4001',
    thumbnail_url: null,
    status: 'DRAFT',
    level: 'INTERMEDIATE',
    ai_enabled: true,
    instructor: instructorRef,
    category: categories[2],
    _count: { lessons: 1, enrollments: 0 },
    lessons: lessons('c-draft', ['Giới thiệu Cloud'], [null]),
    materials: [],
    quizzes: [],
  },
];

export const enrollments: Enrollment[] = [
  { id: 'e-1', course_id: 'c-web', status: 'ACTIVE', progress_percentage: 62, enrolled_at: isoInDays(-38), last_accessed_at: isoMinutesAgo(90), course: courses[0] },
  { id: 'e-2', course_id: 'c-ds', status: 'ACTIVE', progress_percentage: 24, enrolled_at: isoInDays(-15), last_accessed_at: isoInDays(-2), course: courses[1] },
  { id: 'e-3', course_id: 'c-se', status: 'COMPLETED', progress_percentage: 100, enrolled_at: isoInDays(-120), last_accessed_at: isoInDays(-30), completed_at: isoInDays(-30), course: courses[2] },
];

/** Bài đã hoàn thành theo khóa (để tính trạng thái cây giáo trình). */
export const completedLessons = new Set<string>(['c-web-l1', 'c-web-l2', 'c-web-l3', 'c-ds-l1', 'c-se-l1', 'c-se-l2', 'c-se-l3', 'c-se-l4']);

export const videoProgress: Record<string, LessonDetail['video_progress']> = {
  'c-web-l4': null,
  'c-web-l5': { watched_seconds: 18, duration_seconds: 60, last_position: 18, required_ratio: 0.5, requirement_met: false },
};

export const recommendations: Recommendation[] = [
  { id: 'r-1', course_id: 'c-web', course_title: 'Lập trình Web nâng cao', reason_code: 'DEADLINE', item_type: 'ASSIGNMENT', item_id: 'a-1', score: 0.95, reasoning: 'Bài tập "Xây dựng REST API" hết hạn sau 20 giờ nữa.', payload: { due_at: isoInHours(20), title: 'Xây dựng REST API' }, status: 'PENDING', created_at: isoMinutesAgo(30), expires_at: isoInHours(20) },
  { id: 'r-2', course_id: 'c-web', course_title: 'Lập trình Web nâng cao', reason_code: 'REMEDIATE', item_type: 'PRACTICE', item_id: 'c-web-l3', score: 0.8, reasoning: 'Mức thành thạo "JavaScript bất đồng bộ" mới đạt 42%. Ôn 5 câu để củng cố.', payload: { topic_id: 't-async', topic_name: 'JavaScript bất đồng bộ', mastery: 0.42, lesson_id: 'c-web-l3' }, status: 'PENDING', created_at: isoMinutesAgo(60), expires_at: null },
  { id: 'r-3', course_id: 'c-web', course_title: 'Lập trình Web nâng cao', reason_code: 'NEXT', item_type: 'LESSON', item_id: 'c-web-l4', score: 0.7, reasoning: 'Bài tiếp theo trong lộ trình: React — Component & State.', payload: { title: 'React: Component & State' }, status: 'PENDING', created_at: isoMinutesAgo(60), expires_at: null },
  { id: 'r-4', course_id: 'c-ds', course_title: 'Nhập môn Khoa học dữ liệu', reason_code: 'REVIEW_FLASHCARDS', item_type: 'FLASHCARDS', item_id: 'c-ds', score: 0.6, reasoning: '12 thẻ ghi nhớ đến hạn ôn hôm nay.', payload: { due: 12 }, status: 'PENDING', created_at: isoMinutesAgo(120), expires_at: null },
];

export const mastery: Record<string, TopicMastery[]> = {
  'c-web': [
    { topic_id: 't-html', topic_name: 'HTML/CSS', mastery: 0.86, attempts: 14 },
    { topic_id: 't-async', topic_name: 'JS bất đồng bộ', mastery: 0.42, attempts: 9 },
    { topic_id: 't-react', topic_name: 'React', mastery: 0.58, attempts: 6 },
    { topic_id: 't-rest', topic_name: 'REST API', mastery: 0.71, attempts: 8 },
    { topic_id: 't-deploy', topic_name: 'Triển khai', mastery: 0.3, attempts: 2 },
  ],
  'c-ds': [
    { topic_id: 't-py', topic_name: 'Python', mastery: 0.74, attempts: 10 },
    { topic_id: 't-pandas', topic_name: 'pandas', mastery: 0.51, attempts: 5 },
    { topic_id: 't-viz', topic_name: 'Trực quan hóa', mastery: 0.39, attempts: 3 },
  ],
};

export const assignments: Assignment[] = [
  { id: 'a-1', course_id: 'c-web', lesson_id: 'c-web-l5', title: 'Xây dựng REST API', description: 'Xây dựng API quản lý sinh viên (CRUD) bằng Express, có kiểm tra dữ liệu đầu vào và tài liệu Postman.', attachments: [{ name: 'yeu-cau.pdf', url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' }], max_score: 10, weight: 15, due_date: isoInHours(20), type: 'REGULAR', course: { id: 'c-web', title: 'Lập trình Web nâng cao' }, my_submission: null },
  { id: 'a-2', course_id: 'c-web', lesson_id: 'c-web-l2', title: 'Trang cá nhân chuẩn Accessibility', description: 'Thiết kế trang giới thiệu bản thân đạt chuẩn WCAG AA.', max_score: 10, weight: 10, due_date: isoInDays(-5), type: 'PRACTICE', course: { id: 'c-web', title: 'Lập trình Web nâng cao' }, my_submission: { id: 's-1', assignment_id: 'a-2', user_id: 'u-student-1', content: 'Link repo: github.com/khoa/a11y-profile', status: 'GRADED', score: 8.5, feedback: 'Bố cục tốt, cần bổ sung nhãn cho các nút icon.', submitted_at: isoInDays(-6), graded_at: isoInDays(-3) } },
  { id: 'a-3', course_id: 'c-web', lesson_id: null, title: 'Đồ án giữa kỳ: Ứng dụng quản lý công việc', description: 'Làm theo nhóm 3–4 người, nộp link demo và báo cáo.', max_score: 10, weight: 30, due_date: isoInDays(12), type: 'MIDTERM', course: { id: 'c-web', title: 'Lập trình Web nâng cao' }, my_submission: { id: 's-2', assignment_id: 'a-3', user_id: 'u-student-1', content: 'Bản nháp báo cáo tuần 1', status: 'SUBMITTED', score: null, submitted_at: isoInDays(-1) } },
  { id: 'a-4', course_id: 'c-ds', lesson_id: 'c-ds-l2', title: 'Làm sạch bộ dữ liệu điểm thi', description: 'Dùng pandas xử lý giá trị thiếu và ngoại lai.', max_score: 10, weight: 20, due_date: isoInDays(4), type: 'REGULAR', course: { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu' }, my_submission: null },
];

export const grades: Record<string, CourseGrades> = {
  'c-web': {
    course: { id: 'c-web', title: 'Lập trình Web nâng cao' },
    columns: [
      { id: 'g-1', title: 'Chuyên cần', type: 'OTHER', weight: 10, max_score: 10, score: 9 },
      { id: 'g-2', title: 'Bài tập Accessibility', type: 'PRACTICE', weight: 10, max_score: 10, score: 8.5 },
      { id: 'g-3', title: 'Quiz JavaScript bất đồng bộ', type: 'QUIZ', weight: 10, max_score: 10, score: 7 },
      { id: 'g-4', title: 'Giữa kỳ', type: 'MIDTERM', weight: 30, max_score: 10, score: null },
      { id: 'g-5', title: 'Cuối kỳ', type: 'FINAL', weight: 40, max_score: 10, score: null },
    ],
    final_score: null,
  },
  'c-ds': { course: { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu' }, columns: [{ id: 'g-6', title: 'Chuyên cần', type: 'OTHER', weight: 10, max_score: 10, score: 10 }], final_score: null },
  'c-se': {
    course: { id: 'c-se', title: 'Kiến trúc phần mềm' },
    columns: [
      { id: 'g-7', title: 'Quá trình', type: 'REGULAR', weight: 30, max_score: 10, score: 8 },
      { id: 'g-8', title: 'Cuối kỳ', type: 'FINAL', weight: 70, max_score: 10, score: 7.5 },
    ],
    final_score: 7.65,
  },
};

const at = (days: number, hour: number, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

export const calendarEvents: CalendarEvent[] = [
  { id: 'ev-1', course_id: 'c-web', title: 'Buổi học trực tuyến: React Hooks', event_type: 'CLASS_SESSION', start_time: at(0, 19, 30), end_time: at(0, 21), meeting_url: 'https://meet.jit.si/smartlms-web-react', is_mandatory: true, course: { id: 'c-web', title: 'Lập trình Web nâng cao' } },
  { id: 'ev-2', course_id: 'c-web', title: 'Hạn nộp: Xây dựng REST API', event_type: 'ASSIGNMENT_DEADLINE', start_time: isoInHours(20), end_time: isoInHours(20), assignment_id: 'a-1', course: { id: 'c-web', title: 'Lập trình Web nâng cao' } },
  { id: 'ev-3', course_id: 'c-web', title: 'Hạn làm: Kiểm tra JavaScript bất đồng bộ', event_type: 'QUIZ_DEADLINE', start_time: at(3, 23, 59), end_time: at(3, 23, 59), quiz_id: 'c-web-q1', course: { id: 'c-web', title: 'Lập trình Web nâng cao' } },
  { id: 'ev-4', course_id: 'c-ds', title: 'Hạn nộp: Làm sạch bộ dữ liệu điểm thi', event_type: 'ASSIGNMENT_DEADLINE', start_time: at(4, 23, 59), end_time: at(4, 23, 59), assignment_id: 'a-4', course: { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu' } },
  { id: 'ev-5', course_id: 'c-ds', title: 'Seminar: Dữ liệu lớn trong giáo dục', event_type: 'COURSE_EVENT', start_time: at(6, 9), end_time: at(6, 11), location_or_url: 'Phòng A2.04', course: { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu' } },
  { id: 'ev-6', course_id: 'c-web', title: 'Kiểm tra giữa kỳ', event_type: 'QUIZ_DEADLINE', start_time: at(9, 8), end_time: at(9, 9), quiz_id: 'c-web-q2', is_mandatory: true, course: { id: 'c-web', title: 'Lập trình Web nâng cao' } },
  { id: 'ev-7', course_id: 'c-web', title: 'Buổi học trực tuyến: Triển khai ứng dụng', event_type: 'CLASS_SESSION', start_time: at(7, 19, 30), end_time: at(7, 21), meeting_url: 'https://meet.jit.si/smartlms-web-deploy', course: { id: 'c-web', title: 'Lập trình Web nâng cao' } },
];

export const notifications: AppNotification[] = [
  { id: 'n-1', title: 'Lời nhắc từ giảng viên', message: 'Em đã 4 ngày chưa vào học môn Lập trình Web. Cô tin em sẽ bắt kịp, cần hỗ trợ cứ nhắn cô nhé!', type: 'REMINDER', link_url: '/courses/c-web', is_read: false, created_at: isoMinutesAgo(25) },
  { id: 'n-2', title: 'Bài tập của bạn đã được chấm điểm! 🎓', message: 'Bài tập "Trang cá nhân chuẩn Accessibility" đã có điểm: 8.5/10.', type: 'ASSIGNMENT_GRADED', link_url: '/courses/c-web?tab=grades', is_read: false, created_at: isoMinutesAgo(180) },
  { id: 'n-3', title: 'Lịch học trực tuyến mới 🎥', message: 'Giảng viên đã xếp lịch "React Hooks" vào 19:30 hôm nay.', type: 'CLASS_SESSION_REMINDER', link_url: 'https://meet.jit.si/smartlms-web-react', is_read: false, created_at: isoMinutesAgo(300) },
  { id: 'n-4', title: 'Quiz mới đã mở', message: 'Kiểm tra giữa kỳ đã mở, hạn làm trong 9 ngày.', type: 'QUIZ_AVAILABLE', link_url: '/courses/c-web/quiz/c-web-q2', is_read: true, created_at: isoInDays(-1) },
  { id: 'n-5', title: 'Bạn được giao một công việc', message: 'Nhóm "Web Warriors": Thiết kế màn hình đăng nhập (hạn 3 ngày).', type: 'TASK_ASSIGNED', link_url: '/workspaces/w-1', is_read: true, created_at: isoInDays(-2) },
  { id: 'n-6', title: 'Ghi danh thành công', message: 'Bạn đã ghi danh khóa "Nhập môn Khoa học dữ liệu".', type: 'COURSE_ENROLLMENT', link_url: '/courses/c-ds', is_read: true, created_at: isoInDays(-15) },
];

function daily(days: number, base: number): MyCourseAnalytics['daily'] {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    const minutes = Math.max(0, Math.round(base + Math.sin(i * 1.3) * base * 0.8 + (i % 4 === 0 ? -base : 0)));
    return { date: d.toISOString().slice(0, 10), active_minutes: minutes, events: Math.round(minutes / 4), lessons_completed: i % 5 === 0 ? 1 : 0, submissions: i % 6 === 0 ? 1 : 0 };
  });
}

export const myCourseAnalytics: Record<string, MyCourseAnalytics> = {
  'c-web': {
    course: { id: 'c-web', title: 'Lập trình Web nâng cao' },
    progress_percentage: 62,
    metrics: {
      engagement_score: 72,
      engagement_level: 'HIGH',
      engagement_breakdown: [
        { key: 'regularity', weight: 0.25, value: 0.8, detail: '11/14 ngày có học' },
        { key: 'time', weight: 0.2, value: 0.7, detail: '412 phút trong 14 ngày' },
        { key: 'content', weight: 0.2, value: 0.62, detail: 'Hoàn thành 3/6 bài' },
        { key: 'assessment', weight: 0.25, value: 0.78, detail: 'Nộp đúng hạn 2/2 bài' },
        { key: 'collaboration', weight: 0.1, value: 0.55, detail: '18 tin nhắn nhóm' },
      ],
      progress_percentage: 62,
      expected_progress: 55,
      avg_score: 7.75,
      on_time_rate: 1,
      submitted_count: 2,
      due_count: 2,
      active_days_14d: 11,
      active_minutes_14d: 412,
      last_active_at: isoMinutesAgo(90),
    },
    class_average: { students: 64, progress_percentage: 51, engagement_score: 58, active_minutes_14d: 300 },
    daily: daily(14, 30),
    deadlines: [
      { type: 'ASSIGNMENT', id: 'a-1', title: 'Xây dựng REST API', due_date: isoInHours(20) },
      { type: 'QUIZ', id: 'c-web-q1', title: 'Kiểm tra nhanh: JavaScript bất đồng bộ', due_date: isoInDays(3) },
    ],
    scores: [
      { title: 'Bài tập Accessibility', type: 'ASSIGNMENT', graded_at: isoInDays(-3), score_on_10: 8.5 },
      { title: 'Quiz JS', type: 'QUIZ', graded_at: isoInDays(-8), score_on_10: 7 },
    ],
  },
  'c-ds': {
    course: { id: 'c-ds', title: 'Nhập môn Khoa học dữ liệu' },
    progress_percentage: 24,
    metrics: {
      engagement_score: 38,
      engagement_level: 'LOW',
      engagement_breakdown: [
        { key: 'regularity', weight: 0.25, value: 0.35, detail: '5/14 ngày có học' },
        { key: 'time', weight: 0.2, value: 0.3, detail: '96 phút trong 14 ngày' },
        { key: 'content', weight: 0.2, value: 0.24, detail: 'Hoàn thành 1/5 bài' },
        { key: 'assessment', weight: 0.25, value: null, detail: 'Chưa có bài đến hạn' },
        { key: 'collaboration', weight: 0.1, value: 0.1, detail: '2 tin nhắn nhóm' },
      ],
      progress_percentage: 24,
      expected_progress: 40,
      avg_score: null,
      on_time_rate: null,
      submitted_count: 0,
      due_count: 0,
      active_days_14d: 5,
      active_minutes_14d: 96,
      last_active_at: isoInDays(-2),
    },
    class_average: { students: 120, progress_percentage: 35, engagement_score: 52, active_minutes_14d: 210 },
    daily: daily(14, 8),
    deadlines: [{ type: 'ASSIGNMENT', id: 'a-4', title: 'Làm sạch bộ dữ liệu điểm thi', due_date: isoInDays(4) }],
    scores: [],
  },
};
