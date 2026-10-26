import { lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import * as db from '@/mocks/data';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import type { CompleteLessonResult, LessonDetail, VideoProgress } from '@/types/domain';

const VIDEO_REQUIRED_RATIO = 0.5;

function findLesson(id: string) {
  for (const course of db.courses) {
    const lesson = course.lessons.find((l) => l.id === id);
    if (lesson) return { course, lesson };
  }
  return null;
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

export const lessonsService = {
  get: async (id: string): Promise<LessonDetail> => {
    if (config.useMock) {
      return mockQuery(() => {
        const found = findLesson(id);
        if (!found) throw new ApiError('Bài học không tồn tại.', 404);
        const { course, lesson } = found;
        return {
          ...lesson,
          course_id: course.id,
          materials: course.materials.filter((m) => m.lesson_id === id),
          isCompleted: db.completedLessons.has(id),
          video_progress: lesson.video_url ? db.videoProgress[id] ?? { watched_seconds: 0, duration_seconds: 0, last_position: 0, required_ratio: VIDEO_REQUIRED_RATIO, requirement_met: false } : null,
          topics: [{ id: 't-1', name: lesson.title }],
        };
      });
    }
    return mapLesson((await lmsApi.get<{ lesson: RawLesson }>(`/lessons/${id}`)).lesson);
  },

  /** Heartbeat thời gian xem: `watched_delta` ≤ 60 giây. */
  heartbeat: async (id: string, body: { watched_delta: number; position: number; duration: number }): Promise<VideoProgress> => {
    if (config.useMock) {
      const current = db.videoProgress[id] ?? { watched_seconds: 0, duration_seconds: 0, last_position: 0, required_ratio: VIDEO_REQUIRED_RATIO, requirement_met: false };
      const duration = Math.max(current.duration_seconds, body.duration);
      const watched = Math.min(duration, current.watched_seconds + body.watched_delta);
      const next = { watched_seconds: watched, duration_seconds: duration, last_position: body.position, required_ratio: VIDEO_REQUIRED_RATIO, requirement_met: duration > 0 && watched / duration >= VIDEO_REQUIRED_RATIO };
      db.videoProgress[id] = next;
      return next;
    }
    return (await lmsApi.post<{ video_progress: VideoProgress }>(`/lessons/${id}/video-progress`, body)).video_progress;
  },

  complete: async (id: string): Promise<CompleteLessonResult> => {
    if (config.useMock) {
      return mockMutation(() => {
        const found = findLesson(id);
        if (!found) throw new ApiError('Bài học không tồn tại.', 404);
        const progress = db.videoProgress[id];
        if (found.lesson.video_url && progress && !progress.requirement_met && progress.duration_seconds > 0) {
          throw new ApiError('Bạn cần xem tối thiểu 50% video trước khi hoàn thành bài học.', 400, 'VIDEO_WATCH_REQUIRED', { video_progress: progress });
        }
        db.completedLessons.add(id);
        const total = found.course.lessons.length;
        const done = found.course.lessons.filter((l) => db.completedLessons.has(l.id)).length;
        const pct = Math.round((done / total) * 100);
        const enrollment = db.enrollments.find((e) => e.course_id === found.course.id);
        if (enrollment) {
          enrollment.progress_percentage = pct;
          if (pct >= 100) enrollment.status = 'COMPLETED';
        }
        return { lesson_id: id, progress_percentage: pct, total_items: total, completed_items: done, is_completed: pct >= 100, course_status: pct >= 100 ? 'COMPLETED' : 'ACTIVE' };
      });
    }
    return lmsApi.post<CompleteLessonResult>(`/lessons/${id}/complete`);
  },
};
