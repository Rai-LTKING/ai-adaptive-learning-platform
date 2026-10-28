import { z } from 'zod';

/**
 * Ma trận đề do ai-service đề xuất (AI_Generated_Contents kind QUIZ_BLUEPRINT): các dòng ma trận + nhãn của từng câu,
 * tham chiếu chủ đề / CLO bằng khóa tạm (T1, O1 = danh mục sẵn có; N1, M1 = AI đề xuất mới). Khi giảng viên áp dụng,
 * lms-api tạo chủ đề / CLO mới, đổi khóa tạm sang id thật rồi lưu ma trận. Nhãn câu hỏi được trả về để trình soạn quiz
 * gắn vào câu và lưu cùng bản nháp (không ghi thẳng vào câu, tránh bị lần tự lưu sau ghi đè).
 */
export const aiBlueprintApplySchema = z.object({
  job_id: z.string().uuid(),
  title: z.string().trim().max(200).optional().nullable(),
});

const bloom = z.enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE']).nullable().catch(null);
const difficulty = z.enum(['EASY', 'MEDIUM', 'HARD']).nullable().catch(null);
const key = z.string().min(1).max(20).nullable().catch(null);

const proposalSchema = z.object({
  title: z.string().max(200).optional().catch(undefined),
  topics: z.array(z.object({ key: z.string().min(1).max(20), id: z.string().uuid().nullable(), code: z.string().max(20).nullable().optional(), name: z.string().min(1).max(200), new: z.boolean() })).max(200),
  outcomes: z.array(z.object({ key: z.string().min(1).max(20), id: z.string().uuid().nullable(), code: z.string().min(1).max(50), description: z.string().min(1).max(2000), new: z.boolean() })).max(200),
  rows: z.array(z.object({
    topic: key,
    outcome: key,
    bloom_level: bloom,
    difficulty,
    question_type: z.string().max(30).nullable().catch(null),
    target_count: z.number().int().min(0),
    points_per_question: z.number().positive(),
  })).min(1).max(500),
  questions: z.array(z.object({ id: z.string().uuid(), number: z.number().int().positive(), topic: key, outcome: key, bloom, difficulty })).max(1000),
});

export type BlueprintProposal = z.infer<typeof proposalSchema>;

export function readBlueprintProposal(content: unknown): BlueprintProposal | null {
  const parsed = proposalSchema.safeParse(content);
  return parsed.success ? parsed.data : null;
}

/** Mã chưa dùng: giữ mã AI đề xuất nếu còn trống, nếu không thì `${prefix}${n}` nhỏ nhất chưa có. */
export function uniqueCode(preferred: string | null | undefined, prefix: string, taken: Set<string>): string {
  const wanted = preferred?.trim();
  if (wanted && !taken.has(wanted.toLowerCase())) {
    taken.add(wanted.toLowerCase());
    return wanted;
  }
  for (let n = 1; ; n += 1) {
    const code = `${prefix}${n}`;
    if (!taken.has(code.toLowerCase())) {
      taken.add(code.toLowerCase());
      return code;
    }
  }
}

export interface KeyMaps {
  topics: Map<string, string>;
  outcomes: Map<string, string>;
}

/** Dòng ma trận với id thật; khóa không đổi được (danh mục đã bị xóa...) thành "Tất cả". */
export function resolveBlueprintRows(proposal: BlueprintProposal, maps: KeyMaps, questionTypes: readonly string[]) {
  return proposal.rows.map((row) => ({
    topic_id: (row.topic && maps.topics.get(row.topic)) || null,
    learning_outcome_id: (row.outcome && maps.outcomes.get(row.outcome)) || null,
    bloom_level: row.bloom_level,
    difficulty: row.difficulty,
    question_type: row.question_type && questionTypes.includes(row.question_type) ? row.question_type : null,
    target_count: row.target_count,
    points_per_question: row.points_per_question,
  }));
}

export function resolveQuestionTags(proposal: BlueprintProposal, maps: KeyMaps) {
  return proposal.questions.map((question) => ({
    id: question.id,
    number: question.number,
    topic_id: (question.topic && maps.topics.get(question.topic)) || null,
    learning_outcome_id: (question.outcome && maps.outcomes.get(question.outcome)) || null,
    bloom_level: question.bloom,
    difficulty: question.difficulty,
  }));
}
