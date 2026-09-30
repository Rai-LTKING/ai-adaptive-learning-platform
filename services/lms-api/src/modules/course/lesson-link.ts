import { prisma } from '../../prisma';

/** Tài liệu / bài tập / quiz chỉ được gắn vào bài học của chính khóa học đó. Trả về thông báo lỗi nếu không hợp lệ. */
export async function lessonLinkError(lessonId: string | null | undefined, courseId: string): Promise<string | null> {
  if (!lessonId) return null;
  const lesson = await prisma.lessons.findUnique({ where: { id: lessonId }, select: { course_id: true } });
  return lesson && lesson.course_id === courseId ? null : 'Bài học được chọn không thuộc khóa học này.';
}
