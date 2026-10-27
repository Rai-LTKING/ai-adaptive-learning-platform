import { aiApi, analyticsApi, lmsApi } from '@/lib/api/client';
import { mapCalendarEvent, mapMasteryUnit, type RawCalendarEvent, type RawMasteryUnit } from '@/lib/api-mappers';
export { mapCalendarEvent, mapMasteryUnit, type RawCalendarEvent, type RawMasteryUnit } from '@/lib/api-mappers';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import type { AppNotification, CalendarEvent, DailyPoint, MyAnalyticsCourse, MyCourseAnalytics, Recommendation, TopicMastery } from '@/types/domain';
import { mergeDaily } from '@/lib/learning-stats';

/** Gợi ý thích ứng (ai-service `GET /api/ai/recommendations`). */
export const adaptiveService = {
  recommendations: async (courseId?: string): Promise<Recommendation[]> => {
    if (config.useMock) return mockQuery(() => db.recommendations.filter((r) => r.status === 'PENDING' && (!courseId || r.course_id === courseId)), () => []);
    return (await aiApi.get<{ items: Recommendation[] }>('/recommendations', { query: { course_id: courseId, limit: 10 } })).items;
  },
  accept: async (id: string) => {
    if (config.useMock) return mockMutation(() => db.recommendations.find((r) => r.id === id) && Object.assign(db.recommendations.find((r) => r.id === id)!, { status: 'ACCEPTED' }));
    return aiApi.post(`/recommendations/${id}/accept`);
  },
  skip: async (id: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const index = db.recommendations.findIndex((r) => r.id === id);
        if (index >= 0) db.recommendations.splice(index, 1);
        return true;
      });
    }
    return aiApi.post(`/recommendations/${id}/skip`);
  },
  mastery: async (courseId: string): Promise<TopicMastery[]> => {
    if (config.useMock) return mockQuery(() => db.mastery[courseId] ?? [], () => []);
    const data = await aiApi.get<{ units?: RawMasteryUnit[] }>('/mastery', { query: { course_id: courseId } });
    return (data.units ?? []).map(mapMasteryUnit);
  },
};

export const calendarService = {
  /** Sự kiện của tháng (backend trả thêm 7 ngày trước, 14 ngày sau). */
  events: async (month: number, year: number, courseId?: string): Promise<CalendarEvent[]> => {
    if (config.useMock) return mockQuery(() => db.calendarEvents.filter((e) => !courseId || e.course_id === courseId), () => []);
    return (await lmsApi.get<{ events: RawCalendarEvent[] }>('/calendar/events', { query: { month, year, course_id: courseId } })).events.map(mapCalendarEvent);
  },
};

export const analyticsService = {
  me: async (): Promise<MyAnalyticsCourse[]> => {
    if (config.useMock) {
      return mockQuery(
        () =>
          Object.values(db.myCourseAnalytics).map((item) => ({
            course: { ...item.course, thumbnail_url: db.courses.find((c) => c.id === item.course.id)?.thumbnail_url ?? null },
            progress_percentage: item.progress_percentage,
            metrics: item.metrics,
          })),
        () => [],
      );
    }
    return (await analyticsApi.get<{ courses: MyAnalyticsCourse[] }>('/me')).courses;
  },
  /** Phút học theo ngày cộng mọi khóa đang học — 1 request thay cho chi tiết từng khóa (Home sinh viên). */
  myDaily: async (days = 14): Promise<DailyPoint[]> => {
    if (config.useMock) return mockQuery(() => mergeDaily(Object.values(db.myCourseAnalytics).map((c) => c.daily)) as DailyPoint[], () => []);
    return (await analyticsApi.get<{ daily: DailyPoint[] }>('/me/daily', { query: { days } })).daily;
  },
  meCourse: async (courseId: string): Promise<MyCourseAnalytics> => {
    if (config.useMock) {
      return mockQuery(() => {
        const item = db.myCourseAnalytics[courseId];
        if (!item) throw new ApiError('Bạn chưa ghi danh khóa học này.', 404);
        return item;
      });
    }
    return analyticsApi.get<MyCourseAnalytics>(`/me/courses/${courseId}`);
  },
};

export const notificationsService = {
  list: async (): Promise<{ notifications: AppNotification[]; unreadCount: number }> => {
    if (config.useMock) {
      return mockQuery(
        () => ({ notifications: db.notifications, unreadCount: db.notifications.filter((n) => !n.is_read).length }),
        () => ({ notifications: [], unreadCount: 0 }),
      );
    }
    const data = await lmsApi.get<{ notifications: AppNotification[]; unreadCount?: number; unread_count?: number }>('/notifications', { query: { limit: 50 } });
    return { notifications: data.notifications, unreadCount: data.unreadCount ?? data.unread_count ?? 0 };
  },
  /** Chỉ số chưa đọc (chuông trên header) — không tải cả danh sách. */
  unreadCount: async (): Promise<number> => {
    if (config.useMock) return mockQuery(() => db.notifications.filter((n) => !n.is_read).length, () => 0);
    const data = await lmsApi.get<{ unreadCount?: number; unread_count?: number }>('/notifications/unread-count');
    return data.unreadCount ?? data.unread_count ?? 0;
  },
  markRead: async (id: string) => {
    if (config.useMock) return mockMutation(() => db.notifications.filter((n) => n.id === id).forEach((n) => (n.is_read = true)));
    return lmsApi.put(`/notifications/${id}/read`);
  },
  markAllRead: async () => {
    if (config.useMock) return mockMutation(() => db.notifications.forEach((n) => (n.is_read = true)));
    return lmsApi.put('/notifications/mark-all-read');
  },
  remove: async (id: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        const index = db.notifications.findIndex((n) => n.id === id);
        if (index >= 0) db.notifications.splice(index, 1);
      });
    }
    return lmsApi.del(`/notifications/${id}`);
  },
};
