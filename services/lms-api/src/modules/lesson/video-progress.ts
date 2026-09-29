import { z } from 'zod';

/** Sinh viên phải xem tối thiểu tỉ lệ này của video mới được hoàn thành bài học. */
export const VIDEO_REQUIRED_RATIO = 0.5;
/** Trình phát gửi tiến độ khoảng 10 giây một lần; một lần gửi không được cộng quá mức này. */
export const MAX_HEARTBEAT_SECONDS = 60;
const FIRST_HEARTBEAT_SECONDS = 15;
const PLAYBACK_TOLERANCE = 1.25;
const CLOCK_SLACK_SECONDS = 3;
const MAX_VIDEO_SECONDS = 24 * 60 * 60;

export const videoHeartbeatSchema = z.object({
  watched_delta: z.number().min(0).max(MAX_HEARTBEAT_SECONDS),
  position: z.number().min(0).max(MAX_VIDEO_SECONDS),
  duration: z.number().positive().max(MAX_VIDEO_SECONDS),
});

export type VideoHeartbeat = z.infer<typeof videoHeartbeatSchema>;

export interface VideoProgressState {
  videoUrl: string;
  durationSeconds: number;
  watchedSeconds: number;
  lastPosition: number;
  lastHeartbeatAt: Date | null;
}

export interface VideoProgressSummary {
  watched_seconds: number;
  duration_seconds: number;
  last_position: number;
  required_ratio: number;
  requirement_met: boolean;
}

export function lessonHasVideo(lesson: { video_url?: string | null }): boolean {
  return Boolean(lesson.video_url?.trim());
}

/**
 * Cộng thời gian xem thật. Thời gian cộng thêm bị giới hạn theo thời gian thực trôi qua kể từ lần gửi trước,
 * nên không thể "xem" nhanh hơn tốc độ phát bình thường (tua bằng cách sửa request).
 */
export function applyVideoHeartbeat(
  previous: VideoProgressState | null,
  videoUrl: string,
  input: VideoHeartbeat,
  now: Date,
): VideoProgressState {
  const current: VideoProgressState = previous && previous.videoUrl === videoUrl
    ? previous
    : { videoUrl, durationSeconds: 0, watchedSeconds: 0, lastPosition: 0, lastHeartbeatAt: null };
  const elapsedLimit = current.lastHeartbeatAt
    ? Math.max(0, (now.getTime() - current.lastHeartbeatAt.getTime()) / 1000) * PLAYBACK_TOLERANCE + CLOCK_SLACK_SECONDS
    : FIRST_HEARTBEAT_SECONDS;
  const durationSeconds = Math.max(current.durationSeconds, input.duration);
  const watchedSeconds = Math.min(durationSeconds, current.watchedSeconds + Math.min(input.watched_delta, elapsedLimit));
  return {
    videoUrl,
    durationSeconds,
    watchedSeconds,
    lastPosition: Math.min(input.position, durationSeconds),
    lastHeartbeatAt: now,
  };
}

export function isVideoRequirementMet(state: Pick<VideoProgressState, 'durationSeconds' | 'watchedSeconds'> | null): boolean {
  if (!state || state.durationSeconds <= 0) return false;
  // Nửa giây dung sai cho sai số làm tròn giữa trình phát và server.
  return state.watchedSeconds + 0.5 >= state.durationSeconds * VIDEO_REQUIRED_RATIO;
}

export function summarizeVideoProgress(state: VideoProgressState | null): VideoProgressSummary {
  return {
    watched_seconds: Math.round((state?.watchedSeconds ?? 0) * 10) / 10,
    duration_seconds: Math.round((state?.durationSeconds ?? 0) * 10) / 10,
    last_position: Math.round((state?.lastPosition ?? 0) * 10) / 10,
    required_ratio: VIDEO_REQUIRED_RATIO,
    requirement_met: isVideoRequirementMet(state),
  };
}

type ProgressRow = {
  video_url: string;
  duration_seconds: number;
  watched_seconds: number;
  last_position: number;
  last_heartbeat_at: Date;
};

export function toVideoProgressState(row: ProgressRow | null, currentVideoUrl: string): VideoProgressState | null {
  if (!row || row.video_url !== currentVideoUrl) return null;
  return {
    videoUrl: row.video_url,
    durationSeconds: row.duration_seconds,
    watchedSeconds: row.watched_seconds,
    lastPosition: row.last_position,
    lastHeartbeatAt: row.last_heartbeat_at,
  };
}
