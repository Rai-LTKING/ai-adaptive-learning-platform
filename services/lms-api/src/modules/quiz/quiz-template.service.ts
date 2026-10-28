import { buildQuizPackageXml, parseQuizPackageXml, QuizPackageDocument } from './quiz-xml.service';
import { questionInputSchema } from './question.types';
import { z } from 'zod';

export const quizTemplateCopyInputSchema = z.object({
  course_id: z.string().uuid(),
  target_quiz_id: z.string().uuid().optional(),
  title: z.string().trim().min(3).optional(),
  version: z.number().int().positive().optional(),
  share_token: z.string().optional(),
  /** Chỉ thêm câu hỏi của đề vào sau các câu của quiz đích, giữ nguyên tiêu đề và thiết lập của quiz. */
  questions_only: z.boolean().optional(),
  /** Cùng với questions_only: xóa câu hiện có trước khi thêm (thiết lập quiz vẫn giữ nguyên). */
  replace_questions: z.boolean().optional(),
});

export function isInvalidTemplateCopyTarget(targetQuizId: string | undefined, targetQuiz: { status: string } | null): boolean {
  return Boolean(targetQuizId && targetQuiz && targetQuiz.status !== 'DRAFT');
}

export function nextQuizCopyTitle(title: string, existingTitles: readonly string[]): string {
  const base = title.trim();
  const taken = new Set(existingTitles.map((existing) => existing.trim().toLocaleLowerCase()));
  if (!taken.has(base.toLocaleLowerCase())) return base;
  for (let number = 2; ; number += 1) {
    const suffix = ` (${number})`;
    const candidate = `${base.slice(0, 200 - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

export interface InspectedQuizTemplateXml {
  document: QuizPackageDocument;
  canonicalXml: string;
  questionCount: number;
  totalPoints: number;
}

export function inspectQuizTemplateXml(xml: string | Buffer): InspectedQuizTemplateXml {
  const document = parseQuizPackageXml(xml);
  document.questions.forEach((question, index) => {
    const parsed = questionInputSchema.parse({
      type: question.type,
      content: question.content,
      content_blocks: question.contentBlocks,
      options: question.options,
      interaction_config: question.interactionConfig,
      answer_key: question.answerKey,
      grading_config: question.gradingConfig,
      explanation: question.explanation,
      points: question.points,
      order_index: question.orderIndex ?? index,
      bloom_level: question.taxonomy?.bloomLevel,
      difficulty: question.taxonomy?.difficulty,
    });
    const manuallyOrExternallyGraded = ['ESSAY', 'FILE_UPLOAD', 'CODE', 'LIKERT'].includes(parsed.type);
    if (!manuallyOrExternallyGraded && !parsed.correct_answer && Object.keys(parsed.answer_key || {}).length === 0) {
      throw new Error(`Question ${index + 1} requires a usable answer key.`);
    }
  });

  return {
    document,
    canonicalXml: buildQuizPackageXml(document),
    questionCount: document.questions.length,
    totalPoints: document.questions.reduce((sum, question) => sum + question.points, 0),
  };
}
