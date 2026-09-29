import { Role } from '@prisma/client';
import { z } from 'zod';
import { questionInputSchema } from './question.types';

export const quizUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  time_limit: z.number().int().positive().optional(),
  pass_percentage: z.number().min(0).max(100).optional(),
  quiz_type: z.enum(['PRACTICE', 'REGULAR', 'MIDTERM', 'FINAL']).optional(),
  lesson_id: z.string().uuid().nullable().optional(),
  shuffle_options: z.boolean().optional(),
  shuffle_questions: z.boolean().optional(),
  question_limit: z.number().int().positive().nullable().optional(),
  result_visibility: z.enum(['FULL_REVIEW', 'SCORE_ONLY', 'AFTER_DUE_DATE', 'HIDDEN']).optional(),
  allow_retake: z.boolean().optional(),
  max_attempts: z.number().int().min(0).optional(),
  max_tab_switches: z.number().int().min(0).max(50).optional(),
  start_date: z.string().datetime().nullable().or(z.literal('')).optional(),
  due_date: z.string().datetime().nullable().or(z.literal('')).optional(),
  weight: z.number().min(0).max(100).optional(),
  answer_correction_reason: z.string().trim().min(10).max(2000).optional(),
  questions: z.array(questionInputSchema).optional(),
}).strict();

export type QuizUpdateInput = z.infer<typeof quizUpdateSchema>;

export function normalizeMaxAttempts(allowRetake: boolean, maxAttempts: number): number {
  return allowRetake ? Math.max(0, Math.trunc(maxAttempts)) : 1;
}

export function canManageCourseQuizzes(
  role: Role,
  userId: string,
  instructorId: string,
): boolean {
  return role === Role.ADMIN || (role === Role.INSTRUCTOR && userId === instructorId);
}

export function quizVisibilityWhere(canManage: boolean): { status?: 'PUBLISHED' } {
  return canManage ? {} : { status: 'PUBLISHED' };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, canonicalize(child)]),
  );
}

export function answerKeysEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left ?? null)) === JSON.stringify(canonicalize(right ?? null));
}

export function hasRetroactiveGradingCorrection(
  previousAnswerKey: unknown,
  nextAnswerKey: unknown,
  previousGradingConfig: unknown,
  nextGradingConfig: unknown,
): boolean {
  return !answerKeysEqual(previousAnswerKey, nextAnswerKey)
    || !answerKeysEqual(previousGradingConfig ?? {}, nextGradingConfig ?? {});
}
