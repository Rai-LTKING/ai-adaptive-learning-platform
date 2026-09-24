import { Prisma } from '@prisma/client';
import { buildLegacyAnswerKey, normalizeOptions, QuestionInput } from './question.types';

export function automaticQuestionBankTitle(quizTitle: string, content: string, orderIndex: number): string {
  const normalized = content.replace(/\s+/g, ' ').trim();
  return normalized ? normalized.slice(0, 120) : `${quizTitle} – Câu ${orderIndex + 1}`;
}

export function questionBankRevisionData(input: QuestionInput, version: number) {
  const options = normalizeOptions(input.options);
  const answerKey = input.answer_key || buildLegacyAnswerKey(input.type, input.correct_answer, options) || {};
  return {
    version,
    type: input.type,
    content: input.content,
    content_blocks: input.content_blocks as Prisma.InputJsonValue | undefined,
    options: options as Prisma.InputJsonValue,
    interaction_config: (input.interaction_config || {}) as Prisma.InputJsonValue,
    answer_key: answerKey as Prisma.InputJsonValue,
    grading_config: (input.grading_config || {}) as Prisma.InputJsonValue,
    explanation: input.explanation,
    points: input.points,
    topic_id: input.topic_id,
    learning_outcome_id: input.learning_outcome_id,
    bloom_level: input.bloom_level,
    difficulty: input.difficulty,
    tags: (input.tags || []) as Prisma.InputJsonValue,
  };
}

export async function ensureQuestionBankRevision(
  tx: Pick<Prisma.TransactionClient, 'question_Bank_Items' | 'question_Bank_Revisions'>,
  input: {
    courseId: string;
    ownerId: string;
    quizTitle: string;
    orderIndex: number;
    question: QuestionInput;
    existingRevisionId?: string | null;
  },
): Promise<string> {
  if (input.existingRevisionId) {
    const accessibleRevision = await tx.question_Bank_Revisions.findFirst({
      where: { id: input.existingRevisionId, item: { course_id: input.courseId, is_archived: false } },
      select: { id: true },
    });
    if (accessibleRevision) return accessibleRevision.id;
  }
  const item = await tx.question_Bank_Items.create({
    data: {
      course_id: input.courseId,
      owner_id: input.ownerId,
      title: automaticQuestionBankTitle(input.quizTitle, input.question.content, input.orderIndex),
      revisions: { create: questionBankRevisionData(input.question, 1) },
    },
    include: { revisions: { select: { id: true }, take: 1 } },
  });
  return item.revisions[0].id;
}
