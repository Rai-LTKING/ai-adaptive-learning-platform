'use client';

import { useQuery, type QueryClient } from '@tanstack/react-query';
import { fetchApi } from './api';
import { fetchAnalytics } from './analytics-api';
import type { DailyMinutes } from './learning-streak';

/** Khóa truy vấn dùng chung; phần tử đầu quyết định staleTime (lib/query-policy.ts). */
export const qk = {
  myCourses: (userId: string) => ['my-courses', userId] as const,
  teachingCourses: (userId: string) => ['teaching-courses', userId] as const,
  teachingQuizzes: (userId: string) => ['teaching-quizzes', userId] as const,
  categories: ['categories'] as const,
  adminUsers: ['admin-users'] as const,
  profile: (userId: string) => ['profile', userId] as const,
  gradingQueue: (userId: string) => ['grading-queue', userId] as const,
  myDaily: (userId: string) => ['my-daily', userId] as const,
  course: (courseId: string) => ['course', courseId] as const,
  enrollStatus: (courseId: string) => ['enroll-status', courseId] as const,
  lesson: (lessonId: string) => ['lesson', lessonId] as const,
};

/** Đọc `data` của phản hồi `{ success, data }` hoặc ném lỗi để TanStack Query giữ trạng thái lỗi. */
async function getData<T>(path: string): Promise<T> {
  const res = await fetchApi(path);
  if (!res?.success) throw Object.assign(new Error(res?.message || 'Không tải được dữ liệu.'), { status: 500 });
  return res.data as T;
}

export function useMyEnrollments<T = unknown>(userId: string | null | undefined) {
  return useQuery({
    queryKey: qk.myCourses(userId ?? ''),
    queryFn: () => getData<{ enrollments: T[] }>('/enrollments/my-courses').then((data) => data.enrollments ?? []),
    enabled: Boolean(userId),
  });
}

export function useTeachingCourses<T = unknown>(userId: string | null | undefined) {
  return useQuery({
    queryKey: qk.teachingCourses(userId ?? ''),
    queryFn: () => getData<{ courses: T[] }>('/courses/instructor/my-created').then((data) => data.courses ?? []),
    enabled: Boolean(userId),
  });
}

export function useTeachingQuizzes<T = unknown>(userId: string | null | undefined) {
  return useQuery({
    queryKey: qk.teachingQuizzes(userId ?? ''),
    queryFn: () => getData<{ quizzes: T[] }>('/courses/instructor/my-quizzes').then((data) => data.quizzes ?? []),
    enabled: Boolean(userId),
  });
}

export function useCategories<T = unknown>(enabled = true) {
  return useQuery({
    queryKey: qk.categories,
    queryFn: () => getData<{ categories: T[] }>('/categories').then((data) => data.categories ?? []),
    enabled,
  });
}

export function useAdminUsers<T = unknown>(enabled: boolean) {
  return useQuery({
    queryKey: qk.adminUsers,
    queryFn: () => getData<{ users: T[] }>('/auth/users').then((data) => data.users ?? []),
    enabled,
  });
}

export function usePublicProfile<T = unknown>(userId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.profile(userId ?? ''),
    queryFn: () => getData<{ profile: T }>(`/auth/profile/${userId}`).then((data) => data.profile),
    enabled: Boolean(userId) && enabled,
  });
}

export interface GradingQueueData {
  assignments: Array<{ assignment: { id: string; title: string; course_id: string; due_date: string }; course: { id: string; title: string; course_code: string | null }; pending: number }>;
  quizzes: Array<{ quiz: { id: string; title: string; course_id: string }; course: { id: string; title: string; course_code: string | null }; pending: number }>;
  totals: { assignments: number; quizzes: number };
}

/** Số bài chờ chấm của giảng viên (bài tập + quiz chấm tay), cùng nguồn với ô "Bài chờ chấm" trên mobile. */
export function useGradingQueue(userId: string | null | undefined) {
  return useQuery({
    queryKey: qk.gradingQueue(userId ?? ''),
    queryFn: () => getData<GradingQueueData>('/grading/queue'),
    enabled: Boolean(userId),
  });
}

/** Số phút học 30 ngày gần nhất của sinh viên (gộp mọi khóa) — để tính chuỗi ngày học. Lỗi analytics thì bỏ qua. */
export function useMyDaily(userId: string | null | undefined) {
  return useQuery({
    queryKey: qk.myDaily(userId ?? ''),
    queryFn: () => fetchAnalytics<{ daily: DailyMinutes[] }>('/me/daily?days=30').then((data) => data?.daily ?? []),
    enabled: Boolean(userId),
    retry: false,
  });
}

/**
 * Trang khóa học và trang học bài dùng chung cache: chuyển qua lại, mở lại bài đã xem là hiện ngay.
 * queryFn trả phản hồi thô `{ success, data }` để mã cũ (vốn gọi fetchApi) dùng nguyên như trước.
 */
export const courseQuery = (courseId: string) => ({ queryKey: qk.course(courseId), queryFn: () => fetchApi(`/courses/${courseId}`) });
export const enrollStatusQuery = (courseId: string) => ({ queryKey: qk.enrollStatus(courseId), queryFn: () => fetchApi(`/enrollments/${courseId}/status`) });
export const lessonQuery = (lessonId: string) => ({ queryKey: qk.lesson(lessonId), queryFn: () => fetchApi(`/lessons/${lessonId}`) });

/** Tải trước dữ liệu khóa học khi rê chuột/chạm vào thẻ khóa học: lúc trang mở, dữ liệu đã có sẵn. */
export function prefetchCourse(client: QueryClient, courseId: string) {
  void client.prefetchQuery(courseQuery(courseId));
  void client.prefetchQuery(enrollStatusQuery(courseId));
}

export interface UpcomingEvent {
  id: string;
  course_id: string;
  course_title?: string;
  title: string;
  event_type: string;
  start_time: string;
  assignment_id?: string | null;
  quiz_id?: string | null;
  metadata?: { is_submitted?: boolean; submission_status?: string; attempts_count?: number } | null;
}

/** Sự kiện lịch tháng này + tháng sau của người dùng (đủ cho "Sắp đến hạn" 14 ngày, kể cả khi sắp sang tháng). */
export function useCalendarWindow(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['upcoming', userId ?? ''] as const,
    enabled: Boolean(userId),
    queryFn: async () => {
      const now = new Date();
      const months = [0, 1].map((offset) => new Date(now.getFullYear(), now.getMonth() + offset, 1));
      const pages = await Promise.all(
        months.map((m) => getData<{ events: UpcomingEvent[] }>(`/calendar/events?month=${m.getMonth() + 1}&year=${m.getFullYear()}`).then((d) => d.events ?? []).catch(() => [] as UpcomingEvent[])),
      );
      return pages.flat();
    },
  });
}
