import { lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import { mockStudent } from '@/mocks/users';
import type { Category, Course, CourseDetail, CourseLevel, Enrollment } from '@/types/domain';

export interface CourseFilters {
  search?: string;
  category_id?: string;
  level?: CourseLevel;
}

export function filterCourses<T extends Pick<Course, 'title' | 'description' | 'course_code' | 'level' | 'status'> & { category?: { id: string } | null }>(list: T[], filters: CourseFilters): T[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  return list.filter(
    (course) =>
      course.status === 'PUBLISHED' &&
      (!filters.level || course.level === filters.level) &&
      (!filters.category_id || course.category?.id === filters.category_id) &&
      (!q || `${course.title} ${course.description ?? ''} ${course.course_code ?? ''}`.toLowerCase().includes(q)),
  );
}

export interface EnrollmentState {
  isEnrolled: boolean;
  enrollment: Omit<Enrollment, 'course'> | null;
  completedLessonIds: string[];
}

export const LEVEL_LABEL: Record<CourseLevel, string> = { BEGINNER: 'Cơ bản', INTERMEDIATE: 'Trung cấp', ADVANCED: 'Nâng cao' };

export const coursesService = {
  list: async (filters: CourseFilters = {}): Promise<Course[]> => {
    if (config.useMock) return mockQuery(() => filterCourses(db.courses, filters), () => []);
    const data = await lmsApi.get<{ courses: Course[] }>('/courses', { query: { ...filters, status: 'PUBLISHED' } });
    return data.courses;
  },

  categories: async (): Promise<Category[]> => {
    if (config.useMock) return mockQuery(() => db.categories, () => []);
    return (await lmsApi.get<{ categories: Category[] }>('/categories')).categories;
  },

  detail: async (id: string): Promise<CourseDetail> => {
    if (config.useMock) {
      return mockQuery(() => {
        const course = db.courses.find((c) => c.id === id);
        if (!course) throw new ApiError('Khóa học không tồn tại.', 404);
        return course;
      });
    }
    return (await lmsApi.get<{ course: CourseDetail }>(`/courses/${id}`)).course;
  },

  myCourses: async (): Promise<Enrollment[]> => {
    if (config.useMock) return mockQuery(() => db.enrollments, () => []);
    return (await lmsApi.get<{ enrollments: Enrollment[] }>('/enrollments/my-courses')).enrollments;
  },

  enrollmentStatus: async (courseId: string): Promise<EnrollmentState> => {
    if (config.useMock) {
      return mockQuery(() => {
        const enrollment = db.enrollments.find((e) => e.course_id === courseId) ?? null;
        const lessonIds = new Set(db.courses.find((c) => c.id === courseId)?.lessons.map((l) => l.id) ?? []);
        return { isEnrolled: !!enrollment, enrollment, completedLessonIds: [...db.completedLessons].filter((id) => lessonIds.has(id)) };
      });
    }
    const data = await lmsApi.get<Partial<EnrollmentState>>(`/enrollments/${courseId}/status`);
    return { isEnrolled: !!data.isEnrolled, enrollment: data.enrollment ?? null, completedLessonIds: data.completedLessonIds ?? [] };
  },

  enroll: async (courseId: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const course = db.courses.find((c) => c.id === courseId);
        if (!course) throw new ApiError('Khóa học không tồn tại.', 404);
        if (!db.enrollments.some((e) => e.course_id === courseId)) {
          db.enrollments.unshift({ id: `e-${courseId}`, course_id: courseId, status: 'ACTIVE', progress_percentage: 0, enrolled_at: new Date().toISOString(), last_accessed_at: new Date().toISOString(), course });
          db.notifications.unshift({ id: `n-enroll-${courseId}`, title: 'Ghi danh thành công', message: `Bạn đã ghi danh khóa "${course.title}".`, type: 'COURSE_ENROLLMENT', link_url: `/courses/${courseId}`, is_read: false, created_at: new Date().toISOString() });
        }
        return { user_id: mockStudent.id };
      });
    }
    return lmsApi.post(`/enrollments/${courseId}`);
  },
};
