import { CODE_LANGUAGES, CodeJobSnapshot, codeJobSnapshotSchema, codeSubmissionSchema } from '@khoaluanlms/quiz-domain';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export class CodeSubmissionError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_CODE_SUBMISSION';
}

export function parseCodeSubmission(payload: unknown, interactionConfig: unknown): { language: CodeJobSnapshot['language']; code: string } | null {
  if (!isRecord(payload)) return null;
  if (typeof payload.code !== 'string' || payload.code.trim().length === 0) return null;
  const parsed = codeSubmissionSchema.safeParse(payload);
  if (!parsed.success) throw new CodeSubmissionError('Mã nguồn hoặc ngôn ngữ lập trình không hợp lệ.');
  const allowed = isRecord(interactionConfig) && Array.isArray(interactionConfig.languages)
    ? interactionConfig.languages
    : CODE_LANGUAGES;
  if (!allowed.includes(parsed.data.language)) throw new CodeSubmissionError('Ngôn ngữ này không được phép cho câu hỏi.');
  return parsed.data;
}

export function buildCodeJobSnapshot(questionId: string, points: number, submission: { language: CodeJobSnapshot['language']; code: string }, gradingConfig: unknown, previousAttemptScore?: number): CodeJobSnapshot {
  const config = isRecord(gradingConfig) ? gradingConfig : {};
  return codeJobSnapshotSchema.parse({
    ...submission,
    questionId,
    points,
    testCases: config.testCases,
    cpuLimitSeconds: config.cpuLimitSeconds,
    memoryLimitKb: config.memoryLimitKb,
    previousAttemptScore,
  });
}
