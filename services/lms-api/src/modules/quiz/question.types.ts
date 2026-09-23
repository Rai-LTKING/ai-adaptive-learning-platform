import { z } from 'zod';
import {
  legacyAnswerKey,
  legacyCorrectAnswer,
  normalizeOptions as normalizeDomainOptions,
  QUESTION_TYPES,
  QuestionType as ModernQuestionType,
} from '@khoaluanlms/quiz-domain';

export { QUESTION_TYPES } from '@khoaluanlms/quiz-domain';
export type { QuestionType as ModernQuestionType } from '@khoaluanlms/quiz-domain';

export type RichContentBlock =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; alt?: string; width?: number; height?: number }
  | { id: string; type: 'code'; language: string; code: string };

export const richContentBlockSchema = z.discriminatedUnion('type', [
  z.object({ id: z.string().min(1), type: z.literal('text'), text: z.string().max(20_000) }),
  z.object({
    id: z.string().min(1),
    type: z.literal('image'),
    url: z.string().url(),
    alt: z.string().max(500).optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
  }),
  z.object({
    id: z.string().min(1),
    type: z.literal('code'),
    language: z.string().trim().min(1).max(50),
    code: z.string().max(100_000),
  }),
]);

export const answerKeyCorrectionSchema = z.object({
  answer_key: z.record(z.unknown()),
  grading_config: z.record(z.unknown()).optional(),
  reason: z.string().trim().min(10).max(2000),
});

const taxonomySchema = z.object({
  topic_id: z.string().uuid().optional().nullable(),
  learning_outcome_id: z.string().uuid().optional().nullable(),
  bloom_level: z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']).optional().nullable(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional().nullable(),
  tags: z.array(z.string().trim().min(1)).max(30).optional(),
});

export const questionInputSchema = taxonomySchema.extend({
  id: z.string().uuid().optional(),
  bank_revision_id: z.string().uuid().optional().nullable(),
  type: z.enum(QUESTION_TYPES).default('SINGLE_CHOICE'),
  content: z.string().trim().max(20_000).default(''),
  content_blocks: z.array(richContentBlockSchema).optional().nullable(),
  options: z.array(z.union([
    z.string(),
    z.object({
      id: z.string().min(1),
      text: z.string().default(''),
      imageUrl: z.string().url().optional(),
    }),
  ])).optional().nullable(),
  interaction_config: z.record(z.unknown()).optional().nullable(),
  answer_key: z.record(z.unknown()).optional().nullable(),
  grading_config: z.record(z.unknown()).optional().nullable(),
  correct_answer: z.string().optional().nullable(),
  explanation: z.string().optional().nullable(),
  points: z.number().positive().max(1000).default(1),
  order_index: z.number().int().min(0).optional(),
}).superRefine((question, ctx) => {
  const hasMeaningfulBlock = question.content_blocks?.some((block) => {
    if (block.type === 'text') return Boolean(block.text.trim());
    if (block.type === 'code') return Boolean(block.code.trim());
    return Boolean(block.url);
  });
  if (!question.content.trim() && !hasMeaningfulBlock) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['content'],
      message: 'Question content must include text, image, or code.',
    });
  }

  const needsOptions: ModernQuestionType[] = [
    'SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN', 'IMAGE_CHOICE',
  ];
  if (needsOptions.includes(question.type) && (!question.options || question.options.length < 2)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Question type requires at least two options.',
    });
  }

  if (!['ESSAY', 'FILE_UPLOAD'].includes(question.type) && !question.answer_key && !question.correct_answer) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['answer_key'],
      message: 'An answer key is required for automatically graded questions.',
    });
  }
});

export type QuestionInput = z.infer<typeof questionInputSchema>;

export function normalizeOptions(options: QuestionInput['options']): Array<{ id: string; text: string; imageUrl?: string }> {
  return normalizeDomainOptions(options);
}

export function buildLegacyAnswerKey(
  type: ModernQuestionType,
  correctAnswer: string | null | undefined,
  options: ReturnType<typeof normalizeOptions>,
): Record<string, unknown> | null {
  return legacyAnswerKey(type, correctAnswer, options);
}

export function toLegacyOptions(options: ReturnType<typeof normalizeOptions>): string[] {
  return options.map((option) => option.text);
}

export function toLegacyCorrectAnswer(answerKey: Record<string, unknown> | null | undefined): string | null {
  return legacyCorrectAnswer(answerKey);
}
