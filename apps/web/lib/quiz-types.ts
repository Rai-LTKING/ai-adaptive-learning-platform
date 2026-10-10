import {
  defaultQuestionContract,
  normalizeQuestionType,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type QuestionType as DomainQuestionType,
} from '@khoaluanlms/quiz-domain';

export const QUESTION_TYPE_OPTIONS = QUESTION_TYPES.map((type) => [type, QUESTION_TYPE_LABELS[type]] as const);
export type QuestionType = DomainQuestionType;

export type QuestionContentBlock =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; alt?: string; width?: number; height?: number }
  | { id: string; type: 'code'; language: string; code: string };

export interface QuizOptionDraft {
  id: string;
  text: string;
  imageUrl?: string;
}

export function createQuizOptionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `option-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface QuestionDraft {
  id?: string;
  client_key: string;
  content: string;
  type: QuestionType;
  options: QuizOptionDraft[];
  correct_answer: string;
  correct_answers: string[];
  answer_key: Record<string, any>;
  interaction_config: Record<string, any>;
  grading_config: Record<string, any>;
  content_blocks?: QuestionContentBlock[];
  explanation: string;
  points: number;
  bloom_level?: string | null;
  difficulty?: string | null;
  topic_id?: string | null;
  learning_outcome_id?: string | null;
  bank_revision_id?: string | null;
  /** Câu do AI soạn (chỉ đọc, do lms-api đánh dấu khi thêm từ hộp thoại "Tạo câu hỏi bằng AI"). */
  is_ai_generated?: boolean;
  ai_source?: { title?: string; page?: number | null; snippet?: string } | null;
}

export function parseMultilineList(value: string): string[] {
  return value.split(/\r\n|\r|\n/).map((item) => item.trim()).filter(Boolean);
}

export function formatDropdownOptionLabel(option: Pick<QuizOptionDraft, 'text'>, index: number): string {
  return option.text.trim() || `Lựa chọn ${index + 1}`;
}

export type QuizQuestionReviewState = 'correct' | 'incorrect' | 'pending';

export function getQuizQuestionReviewState(isCorrect: unknown): QuizQuestionReviewState {
  if (isCorrect === true) return 'correct';
  if (isCorrect === false) return 'incorrect';
  return 'pending';
}

export interface LikertItem {
  id: string;
  text: string;
}

export type LikertScoreMap = Record<string, Record<string, number>>;

export function getLikertCorrectLevelId(
  scores: LikertScoreMap | undefined,
  statementId: string,
  levels: LikertItem[],
): string {
  const row = scores?.[statementId] || {};
  const valid = levels.filter((level) => Number.isFinite(Number(row[level.id])));
  if (valid.length === 0) return levels[levels.length - 1]?.id || '';
  return valid.reduce((best, level) => Number(row[level.id]) > Number(row[best.id]) ? level : best).id;
}

export function buildLikertAnswerScores(
  statements: LikertItem[],
  levels: LikertItem[],
  currentScores?: LikertScoreMap,
): LikertScoreMap {
  return Object.fromEntries(statements.map((statement) => {
    const correctLevelId = getLikertCorrectLevelId(currentScores, statement.id, levels);
    return [statement.id, Object.fromEntries(levels.map((level) => [level.id, level.id === correctLevelId ? 1 : 0]))];
  }));
}

export function setLikertCorrectLevel(
  scores: LikertScoreMap | undefined,
  statementId: string,
  levels: LikertItem[],
  correctLevelId: string,
): LikertScoreMap {
  return {
    ...(scores || {}),
    [statementId]: Object.fromEntries(levels.map((level) => [level.id, level.id === correctLevelId ? 1 : 0])),
  };
}

function isQuestionContentBlock(value: unknown): value is QuestionContentBlock {
  if (!value || typeof value !== 'object') return false;
  const block = value as Record<string, unknown>;
  if (typeof block.id !== 'string') return false;
  if (block.type === 'text') return typeof block.text === 'string';
  if (block.type === 'image') return typeof block.url === 'string';
  if (block.type === 'code') return typeof block.language === 'string' && typeof block.code === 'string';
  return false;
}

export function normalizeQuestionContentBlocks(content: string, blocks: unknown): QuestionContentBlock[] {
  const normalized = Array.isArray(blocks) ? blocks.filter(isQuestionContentBlock) : [];
  const legacyText = content.trim();
  const alreadyIncluded = normalized.some((block) => block.type === 'text' && block.text.trim() === legacyText);
  return legacyText && !alreadyIncluded
    ? [{ id: 'legacy-text', type: 'text', text: content }, ...normalized]
    : normalized;
}

export function hasQuestionContent(question: Pick<QuestionDraft, 'content' | 'content_blocks'> | { content?: string; content_blocks?: unknown }): boolean {
  if (question.content?.trim()) return true;
  return normalizeQuestionContentBlocks('', question.content_blocks).some((block) => {
    if (block.type === 'text') return Boolean(block.text.trim());
    if (block.type === 'code') return Boolean(block.code.trim());
    return Boolean(block.url.trim());
  });
}

export function withQuestionContentBlocks(question: QuestionDraft, blocks: QuestionContentBlock[]): QuestionDraft {
  const primaryText = blocks.find((block): block is Extract<QuestionContentBlock, { type: 'text' }> => block.type === 'text' && Boolean(block.text.trim()));
  return { ...question, content: primaryText?.text || '', content_blocks: blocks };
}

export function serializeAnswerCorrectionState(question: Pick<QuestionDraft, 'answer_key' | 'grading_config'>): string {
  return JSON.stringify({ answer_key: question.answer_key, grading_config: question.grading_config });
}

export function formatQuestionAnswerSummary(question: Pick<QuestionDraft, 'answer_key' | 'correct_answer' | 'options'>): string {
  const key = question.answer_key || {};
  const optionLabel = (id: unknown) => {
    const value = String(id);
    const stableOption = question.options.find((option) => option.id === value);
    if (stableOption) return `${value} — ${stableOption.text}`;
    const index = value.length === 1 ? value.toUpperCase().charCodeAt(0) - 65 : -1;
    return index >= 0 && index < question.options.length && question.options[index]
      ? `${value.toUpperCase()} — ${question.options[index].text}`
      : value;
  };
  if (typeof key.optionId === 'string') return optionLabel(key.optionId);
  if (Array.isArray(key.optionIds)) return key.optionIds.map(optionLabel).join(', ');
  if (key.value !== undefined && key.value !== null) return String(key.value);
  if (Array.isArray(key.acceptedAnswers)) return key.acceptedAnswers.join(' / ');
  if (Array.isArray(key.blanks)) {
    return (key.blanks as Array<Record<string, unknown>>).map((blank, index) => {
      const answers = Array.isArray(blank.acceptedAnswers) ? blank.acceptedAnswers.map(String) : [];
      return `${String(blank.id || `Ô ${index + 1}`)}: ${answers.join(' / ')}`;
    }).join('; ');
  }
  if (Array.isArray(key.pairs)) {
    return (key.pairs as Array<Record<string, unknown>>).map((pair) => `${String(pair.leftText || pair.leftId)} → ${String(pair.rightText || pair.rightId)}`).join('; ');
  }
  if (Array.isArray(key.placements)) {
    return (key.placements as Array<Record<string, unknown>>).map((pair) => `${String(pair.leftText || pair.leftId)} → ${String(pair.rightText || pair.rightId)}`).join('; ');
  }
  if (Array.isArray(key.order)) return key.order.map(optionLabel).join(' → ');
  if (Array.isArray(key.regions)) return `${key.regions.length} vùng đáp án trên ảnh`;
  if (key.scores && typeof key.scores === 'object') return JSON.stringify(key.scores);
  if (question.correct_answer) return optionLabel(question.correct_answer);
  return Object.keys(key).length ? JSON.stringify(key) : 'Chấm thủ công';
}

export function createEmptyQuestion(type: QuestionType = 'SINGLE_CHOICE'): QuestionDraft {
  const contract = defaultQuestionContract(type) as any;
  const options = Array.isArray(contract.interaction?.options)
    ? contract.interaction.options.map((option: any, index: number) => ({ id: String(option.id || String.fromCharCode(65 + index)), text: String(option.text || ''), imageUrl: option.imageUrl }))
    : (type === 'TRUE_FALSE' ? ['Đúng', 'Sai'] : type === 'YES_NO' ? ['Có', 'Không'] : ['', '', '', ''])
        .map((text, index) => ({ id: String.fromCharCode(65 + index), text }));
  return {
    client_key: createQuizOptionId(),
    content: '',
    type,
    options,
    correct_answer: type === 'TRUE_FALSE' ? 'true' : type === 'YES_NO' ? 'yes' : 'A',
    correct_answers: [],
    answer_key: contract.answerKey,
    interaction_config: contract.interaction,
    grading_config: contract.grading,
    content_blocks: [{ id: 'text-1', type: 'text', text: '' }],
    explanation: '',
    points: 1,
  };
}

export function mergePersistedQuestionIdentities(
  current: QuestionDraft[],
  submitted: QuestionDraft[],
  persisted: QuestionDraft[],
): QuestionDraft[] {
  const persistedByClientKey = new Map(submitted.map((question, index) => [question.client_key, persisted[index]]));
  return current.map((question) => {
    const saved = persistedByClientKey.get(question.client_key);
    return saved ? { ...question, id: saved.id, bank_revision_id: saved.bank_revision_id } : question;
  });
}

export function normalizeQuestionDraft(input: any): QuestionDraft {
  const type = normalizeQuestionType(input.type);
  const base = createEmptyQuestion(type);
  const options: QuizOptionDraft[] = Array.isArray(input.options)
    ? input.options.map((option: any, index: number) => typeof option === 'string'
      ? { id: String.fromCharCode(65 + index), text: option, imageUrl: input.interaction_config?.optionImages?.[index] }
      : { id: String(option.id || String.fromCharCode(65 + index)), text: String(option.text || ''), imageUrl: option.imageUrl })
    : base.options;
  const resolveOptionId = (value: unknown) => {
    const candidate = String(value ?? '');
    const exact = options.find((option) => option.id === candidate);
    if (exact) return exact.id;
    const legacyIndex = /^[A-Z]$/i.test(candidate) ? candidate.toUpperCase().charCodeAt(0) - 65 : -1;
    return legacyIndex >= 0 && legacyIndex < options.length ? options[legacyIndex].id : candidate;
  };
  const legacyChoiceKey = input.correct_answer && ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(type)
    ? type === 'MULTIPLE_CHOICE'
      ? { optionIds: String(input.correct_answer).split(/[,;|]/).map((value) => value.trim()).filter(Boolean) }
      : { optionId: input.correct_answer }
    : null;
  const sourceAnswerKey = input.answer_key || legacyChoiceKey || base.answer_key;
  const answerKey = sourceAnswerKey.optionId !== undefined
    ? { ...sourceAnswerKey, optionId: resolveOptionId(sourceAnswerKey.optionId) }
    : Array.isArray(sourceAnswerKey.optionIds)
      ? { ...sourceAnswerKey, optionIds: sourceAnswerKey.optionIds.map(resolveOptionId) }
      : sourceAnswerKey;
  const correctAnswer = answerKey.optionId || answerKey.value || (input.correct_answer ? resolveOptionId(input.correct_answer) : base.correct_answer);
  const content = String(input.content || '');
  return {
    ...base,
    ...input,
    type,
    options,
    correct_answer: String(correctAnswer),
    correct_answers: Array.isArray(answerKey.optionIds) ? answerKey.optionIds.map(String) : input.correct_answers || [],
    answer_key: answerKey,
    interaction_config: input.interaction_config || {},
    grading_config: input.grading_config || base.grading_config,
    content,
    content_blocks: normalizeQuestionContentBlocks(content, input.content_blocks),
    explanation: typeof input.explanation === 'string' ? input.explanation : '',
    points: Number(input.points) || 1,
  };
}

export function serializeQuestionDraft(question: QuestionDraft, orderIndex: number) {
  const contentBlocks = normalizeQuestionContentBlocks(question.content, question.content_blocks).filter((block) => {
    if (block.type === 'text') return Boolean(block.text.trim());
    if (block.type === 'code') return Boolean(block.code.trim());
    return Boolean(block.url.trim());
  });
  return {
    id: question.id,
    content: question.content.trim(),
    content_blocks: contentBlocks.length ? contentBlocks : undefined,
    type: question.type,
    options: question.options.map((option) => ({ id: option.id, text: option.text.trim(), imageUrl: option.imageUrl || undefined })),
    correct_answer: question.correct_answer,
    answer_key: question.answer_key,
    interaction_config: question.interaction_config,
    grading_config: question.grading_config,
    explanation: question.explanation.trim() || undefined,
    points: Number(question.points) || 1,
    order_index: orderIndex,
    // null clears a classification on the server; undefined leaves it unchanged.
    bloom_level: question.bloom_level || (question.bloom_level === null ? null : undefined),
    difficulty: question.difficulty || (question.difficulty === null ? null : undefined),
    topic_id: question.topic_id || (question.topic_id === null ? null : undefined),
    learning_outcome_id: question.learning_outcome_id || (question.learning_outcome_id === null ? null : undefined),
    bank_revision_id: question.bank_revision_id || undefined,
  };
}

export function questionNeedsOptions(type: QuestionType) {
  return ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'IMAGE_CHOICE'].includes(type);
}
