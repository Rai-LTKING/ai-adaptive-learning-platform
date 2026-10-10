import { z } from 'zod';
import { questionInputSchema } from './question.types';
import { validateQuestionsForPublish } from './quiz-publish.service';

/**
 * Câu hỏi do ai-service sinh (AI_Generated_Contents kind QUIZ_DRAFT) được giảng viên chọn để thêm vào quiz.
 * lms-api đọc nội dung trực tiếp từ bảng (không nhận câu hỏi từ trình duyệt) rồi kiểm tra lại bằng
 * questionInputSchema + questionContractSchema, để mọi quy tắc nghiệp vụ của câu hỏi chỉ nằm ở một chỗ.
 */
export const aiDraftInsertSchema = z.object({
  job_id: z.string().uuid(),
  indices: z.array(z.number().int().min(0)).max(50).optional(),
});

export interface AiDraftSelection {
  accepted: Array<{ index: number; input: z.infer<typeof questionInputSchema>; source: Record<string, unknown> | null }>;
  rejected: Array<{ index: number; reason: string }>;
  skipped: number[];
}

export function selectAiDraftQuestions(content: unknown, indices?: number[]): AiDraftSelection {
  const data = (content && typeof content === 'object' ? content : {}) as { questions?: unknown[]; inserted?: number[] };
  const questions = Array.isArray(data.questions) ? data.questions : [];
  const inserted = new Set(Array.isArray(data.inserted) ? data.inserted : []);
  const wanted = Array.from(new Set(indices ?? questions.map((_, index) => index))).filter((index) => index < questions.length);
  const result: AiDraftSelection = { accepted: [], rejected: [], skipped: wanted.filter((index) => inserted.has(index)) };

  for (const index of wanted) {
    if (inserted.has(index)) continue;
    const raw = (questions[index] || {}) as Record<string, any>;
    const parsed = questionInputSchema.safeParse({
      type: raw.type,
      content: raw.content,
      options: raw.options,
      interaction_config: raw.interaction_config,
      answer_key: raw.answer_key,
      grading_config: raw.grading_config,
      explanation: raw.explanation,
      points: raw.points,
      topic_id: raw.topic_id ?? null,
      bloom_level: raw.bloom_level ?? null,
      difficulty: raw.difficulty ?? null,
    });
    if (!parsed.success) {
      result.rejected.push({ index, reason: parsed.error.errors[0]?.message || 'Câu hỏi không hợp lệ.' });
      continue;
    }
    const issues = validateQuestionsForPublish([{
      id: String(index),
      type: parsed.data.type,
      content: parsed.data.content,
      options: parsed.data.options,
      interaction_config: parsed.data.interaction_config,
      answer_key: parsed.data.answer_key,
      grading_config: parsed.data.grading_config,
    }]);
    if (issues.length) {
      result.rejected.push({ index, reason: `${issues[0].path || 'câu hỏi'}: ${issues[0].message}` });
      continue;
    }
    result.accepted.push({ index, input: parsed.data, source: raw.ai_source && typeof raw.ai_source === 'object' ? raw.ai_source : null });
  }
  return result;
}
