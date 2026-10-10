import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma';

/** Danh sách chủ đề gắn với bài (đơn vị kiến thức của Adaptive Learning). */
export const topicIdsSchema = z.array(z.string().uuid()).max(20).optional();

/**
 * Thay toàn bộ chủ đề của bài. Chủ đề phải thuộc đúng khóa của bài; id lạ trả về lỗi thay vì bỏ qua
 * để giảng viên không tưởng đã gắn thành công.
 */
export async function replaceLessonTopics(
  lessonId: string,
  courseId: string,
  topicIds: string[],
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<void> {
  const unique = [...new Set(topicIds)];
  if (unique.length) {
    const found = await db.course_Question_Topics.count({ where: { id: { in: unique }, course_id: courseId } });
    if (found !== unique.length) throw Object.assign(new Error('Chủ đề không thuộc khóa học này.'), { status: 400 });
  }
  await db.lesson_Topics.deleteMany({ where: { lesson_id: lessonId, topic_id: { notIn: unique } } });
  if (unique.length) {
    await db.lesson_Topics.createMany({ data: unique.map((topicId) => ({ lesson_id: lessonId, topic_id: topicId })), skipDuplicates: true });
  }
}

/** Mã chủ đề tự sinh khi giảng viên tạo nhanh từ form bài học (T1, T2, ...), không trùng với mã đã có. */
export function nextTopicCode(existingCodes: Array<string | null>): string {
  const used = new Set(existingCodes.filter(Boolean));
  let index = used.size + 1;
  while (used.has(`T${index}`)) index++;
  return `T${index}`;
}
