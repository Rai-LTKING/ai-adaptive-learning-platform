/**
 * Ai được xem / quản lý một khóa học. Dùng chung cho các route theo khóa (bài tập, tài liệu, quiz, lịch, bảng điểm)
 * để không còn route nào chỉ kiểm "đã đăng nhập".
 */
import { EnrollmentStatus, Role } from '@prisma/client';
import { prisma } from '../../prisma';

export interface CourseFacts {
  id: string;
  instructor_id: string;
  status: string;
  is_private: boolean;
}

export interface Viewer {
  id: string;
  role: Role | string;
}

export interface CourseAccess {
  /** Admin hoặc giảng viên phụ trách. */
  manage: boolean;
  /** Đang học / đã học xong. */
  learn: boolean;
  /** Xem được trang giới thiệu (khóa công khai đã xuất bản, hoặc có quyền ở trên). */
  preview: boolean;
}

export function courseAccessDecision(course: CourseFacts, viewer: Viewer | null, enrollment: EnrollmentStatus | null): CourseAccess {
  const manage = !!viewer && (viewer.role === Role.ADMIN || course.instructor_id === viewer.id);
  const learn = enrollment === EnrollmentStatus.ACTIVE || enrollment === EnrollmentStatus.COMPLETED;
  const preview = manage || learn || (course.status === 'PUBLISHED' && !course.is_private);
  return { manage, learn, preview };
}

export class CourseAccessError extends Error {
  constructor(message: string, readonly status: 403 | 404) {
    super(message);
    this.name = 'CourseAccessError';
  }
}

export async function loadCourseAccess(courseId: string, viewer: Viewer | null): Promise<{ course: CourseFacts; access: CourseAccess } | null> {
  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { id: true, instructor_id: true, status: true, is_private: true, deleted_at: true } });
  if (!course || course.deleted_at) return null;
  const enrollment = viewer
    ? await prisma.enrollments.findFirst({ where: { course_id: courseId, user_id: viewer.id }, select: { status: true } })
    : null;
  return { course, access: courseAccessDecision(course, viewer, enrollment?.status ?? null) };
}

/** Giảng viên phụ trách hoặc admin; ném CourseAccessError (404/403). */
export async function requireCourseManager(courseId: string, viewer: Viewer) {
  const found = await loadCourseAccess(courseId, viewer);
  if (!found) throw new CourseAccessError('Khóa học không tồn tại.', 404);
  if (!found.access.manage) throw new CourseAccessError('Bạn không phụ trách khóa học này.', 403);
  return found.course;
}

/** Người quản lý hoặc sinh viên của khóa (nội dung học: bài tập, tài liệu…). */
export async function requireCourseMember(courseId: string, viewer: Viewer) {
  const found = await loadCourseAccess(courseId, viewer);
  if (!found) throw new CourseAccessError('Khóa học không tồn tại.', 404);
  if (!found.access.manage && !found.access.learn) throw new CourseAccessError('Bạn chưa tham gia khóa học này.', 403);
  return found;
}

/** Giảng viên có dạy sinh viên này (ở bất kỳ khóa nào) không. */
export async function teachesStudent(instructorId: string, studentId: string): Promise<boolean> {
  const shared = await prisma.enrollments.findFirst({ where: { user_id: studentId, course: { instructor_id: instructorId } }, select: { id: true } });
  return !!shared;
}

export function sendCourseAccessError(res: { status: (code: number) => { json: (body: unknown) => unknown } }, error: unknown): boolean {
  if (error instanceof CourseAccessError) {
    res.status(error.status).json({ success: false, code: error.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN', message: error.message });
    return true;
  }
  return false;
}
