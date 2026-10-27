import { aiApi, analyticsApi, lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import type { AppNotification, CalendarEvent, DailyPoint, MyAnalyticsCourse, MyCourseAnalytics, Recommendation, TopicMastery } from '@/types/domain';
import { mergeDaily } from '@/lib/learning-stats';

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
