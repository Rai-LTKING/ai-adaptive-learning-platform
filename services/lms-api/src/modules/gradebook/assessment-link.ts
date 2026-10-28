import type { Assessments, Prisma } from '@prisma/client';

type Db = Prisma.TransactionClient;
export type AssessmentLink = { quiz_id: string } | { assignment_id: string };

/**
 * Cột điểm gắn với một quiz / bài tập (mỗi quiz / bài tập đúng một cột — unique index một phần trong migration
 * 202610280004). Hai request chấm cùng lúc có thể cùng thấy "chưa có cột": `createMany({ skipDuplicates })` là
 * INSERT ... ON CONFLICT DO NOTHING nên request đến sau không lỗi (và không làm hỏng transaction đang mở), rồi
 * cả hai đọc lại cùng một cột.
 */
export async function ensureLinkedAssessment(db: Db, link: AssessmentLink, data: Omit<Prisma.AssessmentsCreateManyInput, 'quiz_id' | 'assignment_id'>): Promise<Assessments> {
  const existing = await db.assessments.findFirst({ where: link });
  if (existing) return existing;
  await db.assessments.createMany({ data: [{ ...data, ...link }], skipDuplicates: true });
  return db.assessments.findFirstOrThrow({ where: link });
}

/** Trọng số một cột điểm luôn nằm trong 0–100 (điểm tổng kết tính theo loại cột: TK 20%, GK 30%, CK 50%). */
export function clampWeight(value: unknown, fallback: number): number {
  const weight = Number(value);
  if (!Number.isFinite(weight)) return fallback;
  return Math.min(100, Math.max(0, weight));
}
