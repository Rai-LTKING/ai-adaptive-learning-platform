import { normalizeQuestionType, type QuestionType } from '@khoaluanlms/quiz-domain';
import type { AnswerValue, DeliveredQuestion, ReviewDetail } from '@/types/quiz';

export function questionType(question: Pick<DeliveredQuestion, 'type'>): QuestionType {
  return normalizeQuestionType(question.type);
}

const filled = (value: unknown) => typeof value === 'string' ? value.trim().length > 0 : value !== undefined && value !== null && value !== '';

/** Câu đã được trả lời đầy đủ chưa (dùng cho bảng câu hỏi và xác nhận nộp bài). */
export function isAnswered(question: Pick<DeliveredQuestion, 'type' | 'interaction_config' | 'options'>, value: AnswerValue | undefined | null): boolean {
  if (!value) return false;
  const config = question.interaction_config ?? {};
  switch (questionType(question)) {
    case 'SINGLE_CHOICE':
      return filled(value.optionId);
    case 'IMAGE_CHOICE':
      return config.selectionMode === 'MULTIPLE' ? Array.isArray(value.optionIds) && value.optionIds.length > 0 : filled(value.optionId);
    case 'MULTIPLE_CHOICE':
      return Array.isArray(value.optionIds) && value.optionIds.length > 0;
    case 'TRUE_FALSE':
    case 'YES_NO':
    case 'RATING':
      return filled(value.value);
    case 'NUMERIC':
      return typeof value.value === 'number' && Number.isFinite(value.value);
    case 'SHORT_ANSWER':
    case 'ESSAY':
      return filled(value.text);
    case 'FILL_BLANK': {
      const blanks: { id: string }[] = config.blanks ?? [{ id: 'blank-1' }];
      return blanks.every((blank) => filled(value.blanks?.[blank.id]));
    }
    case 'DROPDOWN': {
      const blanks: { id: string }[] = config.blanks ?? [];
      return blanks.length ? blanks.every((blank) => filled(value.selections?.[blank.id])) : filled(value.optionId);
    }
    case 'LIKERT': {
      const statements: { id: string }[] = config.statements ?? [{ id: 'statement-1' }];
      return statements.every((s, i) => filled(value.responses?.[s.id ?? `statement-${i + 1}`]));
    }
    case 'MATCHING': {
      const left: unknown[] = config.leftItems ?? config.pairs ?? [];
      return Array.isArray(value.pairs) && value.pairs.length >= Math.max(1, left.length);
    }
    case 'DRAG_DROP': {
      const items: unknown[] = config.items ?? [];
      return Array.isArray(value.placements) && value.placements.length >= Math.max(1, items.length);
    }
    case 'ORDERING':
      return Array.isArray(value.order) && value.order.length > 0;
    case 'HOTSPOT':
      return !!value.point || (Array.isArray(value.points) && value.points.length > 0);
    case 'CODE':
      return filled(value.code);
    case 'FILE_UPLOAD':
      return filled(value.fileUrl);
    default:
      return Object.keys(value).length > 0;
  }
}

export function countUnanswered(questions: DeliveredQuestion[], answers: Record<string, AnswerValue | undefined>): number {
  return questions.filter((q) => !isAnswered(q, answers[q.id])).length;
}

/** Giây còn lại của lượt làm (theo giờ bắt đầu do máy chủ ghi). time_limit = 0 → không giới hạn. */
export function remainingSeconds(startedAt: string, timeLimitMinutes: number, now: number = Date.now()): number | null {
  if (!(timeLimitMinutes > 0)) return null;
  const end = new Date(startedAt).getTime() + timeLimitMinutes * 60_000;
  return Math.max(0, Math.floor((end - now) / 1000));
}

export function formatRemaining(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
}

/** Danh sách đáp án gửi máy chủ (bỏ câu chưa làm). */
export function toAnswerPayload(answers: Record<string, AnswerValue | undefined>): { questionId: string; answer: AnswerValue }[] {
  return Object.entries(answers)
    .filter((entry): entry is [string, AnswerValue] => !!entry[1])
    .map(([questionId, answer]) => ({ questionId, answer }));
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Đếm câu đúng / sai / chờ chấm tay trong phần xem lại. */
export function reviewCounts(details: Pick<ReviewDetail, 'isCorrect' | 'maxScore'>[]) {
  return {
    correct: details.filter((d) => d.isCorrect === true).length,
    wrong: details.filter((d) => d.isCorrect === false).length,
    pending: details.filter((d) => d.isCorrect === null && d.maxScore > 0).length,
  };
}
