import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { isVideoRequirementMet, lessonHasVideo, toVideoProgressState, type VideoProgressState } from './video-progress';

export async function loadVideoProgress(
  userId: string,
  lesson: { id: string; video_url: string | null },
  database: Prisma.TransactionClient = prisma,
): Promise<VideoProgressState | null> {
  if (!lessonHasVideo(lesson)) return null;
  const row = await database.lesson_Video_Progress.findUnique({ where: { user_id_lesson_id: { user_id: userId, lesson_id: lesson.id } } });
  return toVideoProgressState(row, lesson.video_url!.trim());
}

/** Bài học không có video luôn đạt; có video thì phải xem đủ tỉ lệ yêu cầu. */
export async function hasWatchedRequiredVideo(
  userId: string,
  lesson: { id: string; video_url: string | null },
  database: Prisma.TransactionClient = prisma,
): Promise<boolean> {
  if (!lessonHasVideo(lesson)) return true;
  return isVideoRequirementMet(await loadVideoProgress(userId, lesson, database));
}
