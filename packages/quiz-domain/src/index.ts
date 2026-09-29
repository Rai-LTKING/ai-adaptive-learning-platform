import { z } from 'zod';

export const MAX_CODE_TEST_CASES = 20;
export const MAX_CODE_SOURCE_BYTES = 64 * 1024;
export const MAX_CODE_TEST_INPUT_BYTES = 256 * 1024;
export const MAX_CODE_TEST_OUTPUT_BYTES = 256 * 1024;
export const CODE_LANGUAGES = ['javascript', 'typescript', 'python', 'java', 'c', 'cpp', 'csharp', 'go', 'rust', 'kotlin'] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number];

const limitedUtf8String = (maxBytes: number, minLength = 0) => z.string().min(minLength).refine(
  (value) => new TextEncoder().encode(value).length <= maxBytes,
  `Must be at most ${maxBytes} UTF-8 bytes.`,
);

export const codeSubmissionSchema = z.object({
  language: z.enum(CODE_LANGUAGES),
  code: limitedUtf8String(MAX_CODE_SOURCE_BYTES, 1),
});

export const codeJobSnapshotSchema = codeSubmissionSchema.extend({
  questionId: z.string().uuid(),
  points: z.number().positive(),
  testCases: z.array(z.object({
    stdin: limitedUtf8String(MAX_CODE_TEST_INPUT_BYTES).default(''),
    expectedOutput: limitedUtf8String(MAX_CODE_TEST_OUTPUT_BYTES, 1),
    weight: z.number().positive().max(100).default(1),
    hidden: z.boolean().default(false),
  })).min(1).max(MAX_CODE_TEST_CASES),
  cpuLimitSeconds: z.number().positive().max(5).default(3),
  memoryLimitKb: z.number().int().positive().max(1048576).default(1048576),
  previousAttemptScore: z.number().min(0).max(10).optional(),
});

export type CodeJobSnapshot = z.infer<typeof codeJobSnapshotSchema>;

export function normalizeCodeOutput(output: string): string {
  return output.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[\t ]+$/g, '')).join('\n').replace(/\n+$/g, '');
}

export const QUESTION_TYPES = [
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'TRUE_FALSE',
  'YES_NO',
  'SHORT_ANSWER',
  'FILL_BLANK',
  'ESSAY',
  'NUMERIC',
  'MATCHING',
  'ORDERING',
  'DROPDOWN',
  'RATING',
  'LIKERT',
  'IMAGE_CHOICE',
  'HOTSPOT',
  'DRAG_DROP',
  'CODE',
  'FILE_UPLOAD',
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];
export type LegacyQuestionType = QuestionType | 'MCQ';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  SINGLE_CHOICE: 'Một lựa chọn',
  MULTIPLE_CHOICE: 'Nhiều lựa chọn',
  TRUE_FALSE: 'Đúng / Sai',
  YES_NO: 'Có / Không',
  SHORT_ANSWER: 'Trả lời ngắn',
  FILL_BLANK: 'Điền vào chỗ trống',
  ESSAY: 'Tự luận',
  NUMERIC: 'Trả lời bằng số',
  MATCHING: 'Ghép cặp',
  ORDERING: 'Sắp xếp thứ tự',
  DROPDOWN: 'Danh sách lựa chọn',
  RATING: 'Thang đánh giá',
  LIKERT: 'Thang Likert',
  IMAGE_CHOICE: 'Lựa chọn bằng hình ảnh',
  HOTSPOT: 'Chọn vùng trên ảnh',
  DRAG_DROP: 'Kéo và thả',
  CODE: 'Lập trình',
  FILE_UPLOAD: 'Nộp tệp',
};

export const optionSchema = z.object({
  id: z.string().trim().min(1),
  text: z.string().trim(),
  imageUrl: z.string().url().optional(),
});

export type QuizOption = z.infer<typeof optionSchema>;

const idTextSchema = z.object({ id: z.string().min(1), text: z.string() });
const acceptedAnswersSchema = z.array(z.string().trim().min(1)).min(1);
const pointSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) });
const regionSchema = z.discriminatedUnion('shape', [
  z.object({ id: z.string().min(1), shape: z.literal('rect'), x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().positive().max(1), height: z.number().positive().max(1) }),
  z.object({ id: z.string().min(1), shape: z.literal('polygon'), points: z.array(pointSchema).min(3) }),
]);

const singleChoiceSchema = z.object({
  type: z.literal('SINGLE_CHOICE'),
  interaction: z.object({ options: z.array(optionSchema).min(2) }),
  answerKey: z.object({ optionId: z.string().min(1) }),
  grading: z.object({}).passthrough().default({}),
});

const multipleChoiceSchema = z.object({
  type: z.literal('MULTIPLE_CHOICE'),
  interaction: z.object({ options: z.array(optionSchema).min(2) }),
  answerKey: z.object({ optionIds: z.array(z.string().min(1)).min(1) }),
  grading: z.object({ mode: z.enum(['ALL_OR_NOTHING', 'PARTIAL_NO_PENALTY', 'PARTIAL_WITH_PENALTY']).default('PARTIAL_WITH_PENALTY') }),
});

const trueFalseSchema = z.object({ type: z.literal('TRUE_FALSE'), interaction: z.object({}).passthrough().default({}), answerKey: z.object({ value: z.enum(['true', 'false']) }), grading: z.object({}).passthrough().default({}) });
const yesNoSchema = z.object({ type: z.literal('YES_NO'), interaction: z.object({}).passthrough().default({}), answerKey: z.object({ value: z.enum(['yes', 'no']) }), grading: z.object({}).passthrough().default({}) });
const shortAnswerSchema = z.object({
  type: z.literal('SHORT_ANSWER'), interaction: z.object({}).passthrough().default({}),
  answerKey: z.object({ acceptedAnswers: acceptedAnswersSchema }),
  grading: z.object({ caseSensitive: z.boolean().default(false), accentSensitive: z.boolean().default(true), collapseWhitespace: z.boolean().default(true) }),
});
const fillBlankSchema = z.object({
  type: z.literal('FILL_BLANK'),
  interaction: z.object({ blanks: z.array(idTextSchema.extend({ label: z.string().optional() })).min(1) }),
  answerKey: z.object({ blanks: z.array(z.object({ id: z.string().min(1), acceptedAnswers: acceptedAnswersSchema })).min(1) }),
  grading: shortAnswerSchema.shape.grading,
});
const essaySchema = z.object({ type: z.literal('ESSAY'), interaction: z.object({ minWords: z.number().int().nonnegative().optional(), maxWords: z.number().int().positive().optional() }).passthrough(), answerKey: z.object({}).passthrough().default({}), grading: z.object({ mode: z.literal('MANUAL').default('MANUAL'), rubric: z.array(z.string()).default([]) }) });
const numericSchema = z.object({ type: z.literal('NUMERIC'), interaction: z.object({ unitLabel: z.string().optional() }).passthrough(), answerKey: z.object({ value: z.number(), unit: z.string().optional() }), grading: z.object({ absoluteTolerance: z.number().nonnegative().default(0), relativeTolerance: z.number().nonnegative().default(0) }) });
const matchingSchema = z.object({
  type: z.literal('MATCHING'),
  interaction: z.object({ leftItems: z.array(idTextSchema).min(1), rightItems: z.array(idTextSchema).min(1) }),
  answerKey: z.object({ pairs: z.array(z.object({ leftId: z.string().min(1), rightId: z.string().min(1) })).min(1) }),
  grading: z.object({ partialCredit: z.boolean().default(true) }),
});
const orderingSchema = z.object({ type: z.literal('ORDERING'), interaction: z.object({ items: z.array(idTextSchema).min(2) }), answerKey: z.object({ order: z.array(z.string().min(1)).min(2) }), grading: z.object({ partialCredit: z.boolean().default(true) }) });
const dropdownSchema = z.object({
  type: z.literal('DROPDOWN'),
  interaction: z.object({ blanks: z.array(z.object({ id: z.string().min(1), label: z.string().optional(), options: z.array(optionSchema).min(2) })).min(1) }),
  answerKey: z.object({ selections: z.record(z.string().min(1)) }),
  grading: z.object({ partialCredit: z.boolean().default(true) }),
});
const ratingSchema = z.object({ type: z.literal('RATING'), interaction: z.object({ min: z.number().int(), max: z.number().int(), minLabel: z.string().optional(), maxLabel: z.string().optional() }).refine((value) => value.max > value.min, 'Maximum rating must be greater than minimum rating.'), answerKey: z.object({ value: z.number().optional(), scores: z.record(z.number().min(0).max(1)).optional() }), grading: z.object({ scored: z.boolean().default(false) }) });
const likertSchema = z.object({ type: z.literal('LIKERT'), interaction: z.object({ statements: z.array(idTextSchema).min(1), levels: z.array(idTextSchema).min(2) }), answerKey: z.object({ scores: z.record(z.record(z.number().min(0).max(1))).default({}) }), grading: z.object({ scored: z.boolean().default(false) }) });
const imageChoiceSchema = z.object({ type: z.literal('IMAGE_CHOICE'), interaction: z.object({ options: z.array(optionSchema.extend({ imageUrl: z.string().url() })).min(2), selectionMode: z.enum(['SINGLE', 'MULTIPLE']).default('SINGLE') }), answerKey: z.union([z.object({ optionId: z.string().min(1) }), z.object({ optionIds: z.array(z.string().min(1)).min(1) })]), grading: z.object({ mode: z.enum(['ALL_OR_NOTHING', 'PARTIAL_NO_PENALTY', 'PARTIAL_WITH_PENALTY']).default('ALL_OR_NOTHING') }) });
const hotspotSchema = z.object({ type: z.literal('HOTSPOT'), interaction: z.object({ imageUrl: z.string().url(), selectionMode: z.enum(['SINGLE', 'MULTIPLE']).default('SINGLE') }), answerKey: z.object({ regions: z.array(regionSchema).min(1) }), grading: z.object({ partialCredit: z.boolean().default(true) }) });
const dragDropSchema = z.object({ type: z.literal('DRAG_DROP'), interaction: z.object({ items: z.array(idTextSchema).min(1), zones: z.array(idTextSchema).min(1) }), answerKey: z.object({ placements: z.array(z.object({ itemId: z.string().min(1), zoneId: z.string().min(1) })).min(1) }), grading: z.object({ partialCredit: z.boolean().default(true) }) });
const codeSchema = z.object({ type: z.literal('CODE'), interaction: z.object({ languages: z.array(z.enum(CODE_LANGUAGES)).min(1), starterCode: z.string().optional() }), answerKey: z.object({}).passthrough().default({}), grading: z.object({ mode: z.literal('EXTERNAL').default('EXTERNAL'), testCases: z.array(z.object({ stdin: limitedUtf8String(MAX_CODE_TEST_INPUT_BYTES), expectedOutput: limitedUtf8String(MAX_CODE_TEST_OUTPUT_BYTES, 1), weight: z.number().positive().max(100).default(1), hidden: z.boolean().default(false) })).min(1).max(MAX_CODE_TEST_CASES), cpuLimitSeconds: z.number().positive().max(5).optional(), memoryLimitKb: z.number().int().positive().max(1048576).optional() }) });
const fileUploadSchema = z.object({ type: z.literal('FILE_UPLOAD'), interaction: z.object({ allowedExtensions: z.array(z.string().min(1)).min(1), maxSizeMb: z.number().positive().max(100) }), answerKey: z.object({}).passthrough().default({}), grading: z.object({ mode: z.literal('MANUAL').default('MANUAL'), rubric: z.array(z.string()).default([]) }) });

export const questionContractSchema = z.discriminatedUnion('type', [
  singleChoiceSchema, multipleChoiceSchema, trueFalseSchema, yesNoSchema, shortAnswerSchema,
  fillBlankSchema, essaySchema, numericSchema, matchingSchema, orderingSchema, dropdownSchema,
  ratingSchema, likertSchema, imageChoiceSchema, hotspotSchema, dragDropSchema, codeSchema,
  fileUploadSchema,
]);

export type QuestionContract = z.infer<typeof questionContractSchema>;

export function normalizeQuestionType(type: unknown): QuestionType {
  return type === 'MCQ' || !QUESTION_TYPES.includes(type as QuestionType) ? 'SINGLE_CHOICE' : type as QuestionType;
}

export function normalizeOptions(options: unknown): QuizOption[] {
  if (!Array.isArray(options)) return [];
  return options.map((option, index) => typeof option === 'string'
    ? { id: String.fromCharCode(65 + index), text: option }
    : {
      id: String(option?.id || String.fromCharCode(65 + index)),
      text: String(option?.text || ''),
      ...(option?.imageUrl ? { imageUrl: String(option.imageUrl) } : {}),
    });
}

export function defaultQuestionContract(typeInput: LegacyQuestionType): QuestionContract {
  const type = normalizeQuestionType(typeInput);
  const options = ['A', 'B', 'C', 'D'].map((id) => ({ id, text: '' }));
  const defaults: Record<QuestionType, unknown> = {
    SINGLE_CHOICE: { type, interaction: { options }, answerKey: { optionId: 'A' }, grading: {} },
    MULTIPLE_CHOICE: { type, interaction: { options }, answerKey: { optionIds: [] }, grading: { mode: 'PARTIAL_WITH_PENALTY' } },
    TRUE_FALSE: { type, interaction: {}, answerKey: { value: 'true' }, grading: {} },
    YES_NO: { type, interaction: {}, answerKey: { value: 'yes' }, grading: {} },
    SHORT_ANSWER: { type, interaction: {}, answerKey: { acceptedAnswers: ['Đáp án'] }, grading: { caseSensitive: false, accentSensitive: true, collapseWhitespace: true } },
    FILL_BLANK: { type, interaction: { blanks: [{ id: 'blank-1', text: '', label: 'Chỗ trống 1' }] }, answerKey: { blanks: [{ id: 'blank-1', acceptedAnswers: ['Đáp án'] }] }, grading: { caseSensitive: false, accentSensitive: true, collapseWhitespace: true } },
    ESSAY: { type, interaction: {}, answerKey: {}, grading: { mode: 'MANUAL', rubric: [] } },
    NUMERIC: { type, interaction: {}, answerKey: { value: 0 }, grading: { absoluteTolerance: 0, relativeTolerance: 0 } },
    MATCHING: { type, interaction: { leftItems: [{ id: 'left-1', text: '' }], rightItems: [{ id: 'right-1', text: '' }] }, answerKey: { pairs: [{ leftId: 'left-1', rightId: 'right-1' }] }, grading: { partialCredit: true } },
    ORDERING: { type, interaction: { items: [{ id: 'A', text: '' }, { id: 'B', text: '' }] }, answerKey: { order: ['A', 'B'] }, grading: { partialCredit: true } },
    DROPDOWN: { type, interaction: { blanks: [{ id: 'blank-1', label: 'Lựa chọn 1', options }] }, answerKey: { selections: { 'blank-1': 'A' } }, grading: { partialCredit: true } },
    RATING: { type, interaction: { min: 1, max: 5 }, answerKey: {}, grading: { scored: false } },
    LIKERT: { type, interaction: { statements: [{ id: 'statement-1', text: '' }], levels: [1, 2, 3, 4, 5].map((value) => ({ id: String(value), text: String(value) })) }, answerKey: { scores: {} }, grading: { scored: false } },
    IMAGE_CHOICE: { type, interaction: { options: options.map((option) => ({ ...option, imageUrl: 'https://example.com/placeholder.png' })), selectionMode: 'SINGLE' }, answerKey: { optionId: 'A' }, grading: { mode: 'ALL_OR_NOTHING' } },
    HOTSPOT: { type, interaction: { imageUrl: 'https://example.com/placeholder.png', selectionMode: 'SINGLE' }, answerKey: { regions: [{ id: 'region-1', shape: 'rect', x: 0.25, y: 0.25, width: 0.5, height: 0.5 }] }, grading: { partialCredit: true } },
    DRAG_DROP: { type, interaction: { items: [{ id: 'item-1', text: '' }], zones: [{ id: 'zone-1', text: '' }] }, answerKey: { placements: [{ itemId: 'item-1', zoneId: 'zone-1' }] }, grading: { partialCredit: true } },
    CODE: { type, interaction: { languages: ['java'], starterCode: '' }, answerKey: {}, grading: { mode: 'EXTERNAL', testCases: [{ stdin: '', expectedOutput: '', weight: 1, hidden: false }] } },
    FILE_UPLOAD: { type, interaction: { allowedExtensions: ['pdf'], maxSizeMb: 25 }, answerKey: {}, grading: { mode: 'MANUAL', rubric: [] } },
  };
  return defaults[type] as QuestionContract;
}

export function legacyAnswerKey(typeInput: LegacyQuestionType, correctAnswer: unknown, optionsInput: unknown): Record<string, unknown> | null {
  const type = normalizeQuestionType(typeInput);
  const correct = String(correctAnswer ?? '').trim();
  if (!correct) return null;
  const options = normalizeOptions(optionsInput);
  const resolveOptionId = (value: string) => {
    const match = options.find((option) => option.id.toLowerCase() === value.toLowerCase() || option.text.trim().toLowerCase() === value.toLowerCase());
    if (match) return match.id;
    const legacyIndex = /^[A-Z]$/i.test(value) ? value.toUpperCase().charCodeAt(0) - 65 : -1;
    return legacyIndex >= 0 && legacyIndex < options.length ? options[legacyIndex].id : value;
  };
  if (type === 'MULTIPLE_CHOICE') return { optionIds: correct.split(/[,;|]/).map((value) => resolveOptionId(value.trim())).filter(Boolean) };
  if (['SINGLE_CHOICE', 'DROPDOWN', 'IMAGE_CHOICE'].includes(type)) {
    return { optionId: resolveOptionId(correct) };
  }
  if (type === 'TRUE_FALSE' || type === 'YES_NO') return { value: correct.toLowerCase() };
  if (type === 'NUMERIC') return Number.isFinite(Number(correct)) ? { value: Number(correct) } : null;
  return { acceptedAnswers: [correct] };
}

export function legacyCorrectAnswer(answerKey: Record<string, unknown> | null | undefined): string | null {
  if (!answerKey) return null;
  if (typeof answerKey.optionId === 'string') return answerKey.optionId;
  if (Array.isArray(answerKey.optionIds)) return answerKey.optionIds.map(String).join(',');
  if (typeof answerKey.value === 'string' || typeof answerKey.value === 'number') return String(answerKey.value);
  if (Array.isArray(answerKey.acceptedAnswers) && answerKey.acceptedAnswers.length) return String(answerKey.acceptedAnswers[0]);
  return null;
}
