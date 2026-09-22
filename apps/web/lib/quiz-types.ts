export const QUESTION_TYPE_OPTIONS = [
  ['SINGLE_CHOICE', 'Single Choice'],
  ['MULTIPLE_CHOICE', 'Multiple Choice'],
  ['TRUE_FALSE', 'True / False'],
  ['YES_NO', 'Yes / No'],
  ['SHORT_ANSWER', 'Short Answer'],
  ['FILL_BLANK', 'Fill in the Blank'],
  ['ESSAY', 'Long Answer / Essay'],
  ['NUMERIC', 'Numeric Answer'],
  ['MATCHING', 'Matching'],
  ['ORDERING', 'Ordering / Ranking'],
  ['DROPDOWN', 'Dropdown'],
  ['RATING', 'Rating / Scale'],
  ['LIKERT', 'Likert Scale'],
  ['IMAGE_CHOICE', 'Image Choice'],
  ['HOTSPOT', 'Hotspot'],
  ['DRAG_DROP', 'Drag & Drop'],
  ['CODE', 'Code Answer'],
  ['FILE_UPLOAD', 'File Upload'],
] as const;

export type QuestionType = typeof QUESTION_TYPE_OPTIONS[number][0];

export type QuestionContentBlock =
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; url: string; alt?: string; width?: number; height?: number }
  | { id: string; type: 'code'; language: string; code: string };

export interface QuestionDraft {
  id?: string;
  content: string;
  type: QuestionType;
  options: string[];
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
    const index = value.length === 1 ? value.toUpperCase().charCodeAt(0) - 65 : -1;
    return index >= 0 && index < question.options.length && question.options[index]
      ? `${value.toUpperCase()} — ${question.options[index]}`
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
  const options = type === 'TRUE_FALSE' ? ['True', 'False'] : type === 'YES_NO' ? ['Yes', 'No'] : ['', '', '', ''];
  const answerKey = type === 'TRUE_FALSE'
    ? { value: 'true' }
    : type === 'YES_NO'
      ? { value: 'yes' }
      : ['SHORT_ANSWER', 'FILL_BLANK'].includes(type)
        ? { acceptedAnswers: [] }
        : ['ESSAY', 'FILE_UPLOAD', 'CODE', 'LIKERT'].includes(type)
          ? {}
          : type === 'MULTIPLE_CHOICE'
            ? { optionIds: [] }
            : { optionId: 'A' };
  return {
    content: '',
    type,
    options,
    correct_answer: type === 'TRUE_FALSE' ? 'true' : type === 'YES_NO' ? 'yes' : 'A',
    correct_answers: [],
    answer_key: answerKey,
    interaction_config: {},
    grading_config: type === 'RATING' || type === 'LIKERT' ? { scored: false } : { partialCredit: true },
    content_blocks: [{ id: 'text-1', type: 'text', text: '' }],
    explanation: '',
    points: 1,
  };
}

export function normalizeQuestionDraft(input: any): QuestionDraft {
  const type: QuestionType = input.type === 'MCQ' || !input.type ? 'SINGLE_CHOICE' : input.type;
  const base = createEmptyQuestion(type);
  const options = Array.isArray(input.options)
    ? input.options.map((option: any) => typeof option === 'string' ? option : String(option.text || ''))
    : base.options;
  const answerKey = input.answer_key || base.answer_key;
  const correctAnswer = input.correct_answer || answerKey.optionId || answerKey.value || base.correct_answer;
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
    content: question.content.trim(),
    content_blocks: contentBlocks.length ? contentBlocks : undefined,
    type: question.type,
    options: question.options.map((text, index) => ({ id: String.fromCharCode(65 + index), text: text.trim(), imageUrl: question.interaction_config?.optionImages?.[index] || undefined })),
    correct_answer: question.correct_answer,
    answer_key: question.answer_key,
    interaction_config: question.interaction_config,
    grading_config: question.grading_config,
    explanation: question.explanation.trim() || undefined,
    points: Number(question.points) || 1,
    order_index: orderIndex,
    bloom_level: question.bloom_level || undefined,
    difficulty: question.difficulty || undefined,
    topic_id: question.topic_id || undefined,
    learning_outcome_id: question.learning_outcome_id || undefined,
    bank_revision_id: question.bank_revision_id || undefined,
  };
}

export function questionNeedsOptions(type: QuestionType) {
  return ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN', 'IMAGE_CHOICE'].includes(type);
}
