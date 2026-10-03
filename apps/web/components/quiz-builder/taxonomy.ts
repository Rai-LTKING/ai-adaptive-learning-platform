import { normalizeQuestionContentBlocks, QUESTION_TYPE_OPTIONS, type QuestionDraft, type QuestionType } from '../../lib/quiz-types';

export interface TaxonomyItem {
  id: string;
  code?: string;
  name?: string;
  description?: string;
}

export interface QuizTaxonomy {
  topics: TaxonomyItem[];
  outcomes: TaxonomyItem[];
}

export const BLOOM_LEVELS = [
  ['REMEMBER', 'Nhớ'],
  ['UNDERSTAND', 'Hiểu'],
  ['APPLY', 'Vận dụng'],
  ['ANALYZE', 'Phân tích'],
  ['EVALUATE', 'Đánh giá'],
  ['CREATE', 'Sáng tạo'],
] as const;

export const DIFFICULTY_LEVELS = [
  ['EASY', 'Dễ'],
  ['MEDIUM', 'Trung bình'],
  ['HARD', 'Khó'],
] as const;

export const QUESTION_TYPE_LABEL = new Map<string, string>(QUESTION_TYPE_OPTIONS);

/** The 18 question types grouped for the type picker. */
export const QUESTION_TYPE_GROUPS: ReadonlyArray<{ label: string; types: readonly QuestionType[] }> = [
  { label: 'Lựa chọn', types: ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'YES_NO', 'DROPDOWN', 'IMAGE_CHOICE'] },
  { label: 'Nhập câu trả lời', types: ['SHORT_ANSWER', 'FILL_BLANK', 'NUMERIC', 'ESSAY'] },
  { label: 'Tương tác', types: ['MATCHING', 'ORDERING', 'DRAG_DROP', 'HOTSPOT'] },
  { label: 'Khảo sát', types: ['RATING', 'LIKERT'] },
  { label: 'Lập trình & nộp tệp', types: ['CODE', 'FILE_UPLOAD'] },
];

/** One-line description of a question for lists: its first text, or what kind of content it has. */
export function questionPreviewText(question: Pick<QuestionDraft, 'content' | 'content_blocks'>): string {
  const blocks = normalizeQuestionContentBlocks(question.content, question.content_blocks);
  const text = blocks.find((block) => block.type === 'text' && block.text.trim());
  if (text?.type === 'text') return text.text.trim();
  if (blocks.some((block) => block.type === 'image' && block.url)) return '[Câu hỏi bằng hình ảnh]';
  if (blocks.some((block) => block.type === 'code' && block.code.trim())) return '[Câu hỏi bằng mã nguồn]';
  return '';
}

export const taxonomyLabel =(item: TaxonomyItem) => [item.code, item.name || item.description].filter(Boolean).join(' – ') || item.id;
