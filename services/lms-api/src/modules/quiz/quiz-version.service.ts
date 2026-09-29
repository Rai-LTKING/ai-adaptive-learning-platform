import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { normalizeOptions } from './question.types';

type DbClient = Prisma.TransactionClient;

export interface QuizVersionQuestion {
  id: string;
  content: string;
  content_blocks: unknown;
  type: string;
  options: Array<{ id: string; text: string; imageUrl?: string }>;
  interaction_config: Record<string, unknown>;
  answer_key: Record<string, unknown>;
  grading_config: Record<string, unknown>;
  correct_answer: string | null;
  explanation: string | null;
  points: number;
  order_index: number;
}

export interface QuizVersionSnapshot {
  schemaVersion: 1;
  settings: {
    title: string;
    time_limit: number;
    pass_percentage: number;
    quiz_type: string;
    shuffle_options: boolean;
    shuffle_questions?: boolean;
    question_limit?: number | null;
  };
  questions: QuizVersionQuestion[];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function buildQuizVersionSnapshot(quiz: any): QuizVersionSnapshot {
  return {
    schemaVersion: 1,
    settings: {
      title: String(quiz.title || ''),
      time_limit: Number(quiz.time_limit) || 15,
      pass_percentage: Number(quiz.pass_percentage) || 0,
      quiz_type: String(quiz.quiz_type || 'REGULAR'),
      shuffle_options: Boolean(quiz.shuffle_options),
      shuffle_questions: Boolean(quiz.shuffle_questions),
      question_limit: quiz.question_limit ?? null,
    },
    questions: (quiz.questions || [])
      .filter((question: any) => question.is_active !== false)
      .sort((left: any, right: any) => Number(left.order_index) - Number(right.order_index))
      .map((question: any) => ({
        id: String(question.id),
        content: String(question.content || ''),
        content_blocks: question.content_blocks || null,
        type: question.type === 'MCQ' ? 'SINGLE_CHOICE' : String(question.type),
        options: normalizeOptions(Array.isArray(question.options) ? question.options as any : []),
        interaction_config: record(question.interaction_config),
        answer_key: record(question.answer_key),
        grading_config: record(question.grading_config),
        correct_answer: question.correct_answer == null ? null : String(question.correct_answer),
        explanation: question.explanation == null ? null : String(question.explanation),
        points: Number(question.points) || 1,
        order_index: Number(question.order_index) || 0,
      })),
  };
}

export function parseQuizVersionSnapshot(value: unknown): QuizVersionSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Partial<QuizVersionSnapshot>;
  if (candidate.schemaVersion !== 1 || !candidate.settings || !Array.isArray(candidate.questions)) return null;
  return candidate as QuizVersionSnapshot;
}

function collectIds(value: unknown, keys: Set<string>, output: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectIds(entry, keys, output));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (keys.has(key) && (typeof child === 'string' || typeof child === 'number')) output.push(String(child));
    else if (key === 'optionIds' || key === 'order') {
      if (Array.isArray(child)) output.push(...child.map(String));
    } else if (key === 'selections' && child && typeof child === 'object' && !Array.isArray(child)) {
      output.push(...Object.keys(child), ...Object.values(child).map(String));
    } else {
      collectIds(child, keys, output);
    }
  }
}

export function isAnswerKeyCompatible(question: QuizVersionQuestion, answerKey: Record<string, unknown>): boolean {
  const availableIds: string[] = question.options.map((option) => option.id);
  collectIds(question.interaction_config, new Set(['id']), availableIds);
  const referencedIds: string[] = [];
  collectIds(answerKey, new Set(['optionId', 'leftId', 'rightId', 'itemId', 'zoneId']), referencedIds);
  if (referencedIds.length === 0) return true;
  const available = new Set(availableIds);
  return referencedIds.every((id) => available.has(id));
}

async function loadSnapshotSource(tx: DbClient, quizId: string) {
  const quiz = await tx.quizzes.findUnique({
    where: { id: quizId },
    include: { questions: { where: { is_active: true }, orderBy: { order_index: 'asc' } } },
  });
  if (!quiz) throw Object.assign(new Error('Quiz not found.'), { status: 404 });
  return quiz;
}

export async function createQuizVersionWithClient(
  tx: DbClient,
  quizId: string,
  createdBy?: string,
  changeReason?: string,
) {
  const quiz = await loadSnapshotSource(tx, quizId);
  const updated = await tx.quizzes.update({
    where: { id: quiz.id },
    data: { current_version: { increment: 1 } },
    select: { current_version: true },
  });
  return tx.quiz_Versions.create({
    data: {
      quiz_id: quiz.id,
      version: updated.current_version,
      snapshot: buildQuizVersionSnapshot(quiz) as unknown as Prisma.InputJsonValue,
      created_by: createdBy,
      change_reason: changeReason,
    },
  });
}

export async function createQuizVersion(quizId: string, createdBy?: string, changeReason?: string) {
  return prisma.$transaction((tx) => createQuizVersionWithClient(tx, quizId, createdBy, changeReason));
}

export async function ensureQuizVersion(quizId: string, createdBy?: string) {
  const quiz = await prisma.quizzes.findUnique({ where: { id: quizId }, select: { current_version: true } });
  if (!quiz) throw Object.assign(new Error('Quiz not found.'), { status: 404 });
  if (quiz.current_version > 0) {
    const existing = await prisma.quiz_Versions.findUnique({ where: { quiz_id_version: { quiz_id: quizId, version: quiz.current_version } } });
    if (existing) return existing;
  }
  return prisma.$transaction(async (tx) => {
    const version = await createQuizVersionWithClient(tx, quizId, createdBy, 'Initial published version');
    await tx.quiz_Attempts.updateMany({ where: { quiz_id: quizId, quiz_version_id: null }, data: { quiz_version_id: version.id } });
    return version;
  });
}
