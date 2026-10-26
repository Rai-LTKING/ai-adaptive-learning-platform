/** Định dạng câu trả lời & đáp án đúng khi xem lại bài (port từ apps/web/lib/quiz-attempt-review.ts). */

export interface AttemptReviewQuestion {
  type: string;
  options?: unknown;
  interaction_config?: unknown;
  answer_key?: unknown;
  correct_answer?: string | null;
}

export interface AttemptReviewAnswer {
  final_score: number | null;
  answer_payload: unknown;
  question: AttemptReviewQuestion;
}

export interface IndexedAttemptAnswer<T extends AttemptReviewAnswer> {
  answer: T;
  questionNumber: number;
}

export function partitionAttemptAnswers<T extends AttemptReviewAnswer>(answers: T[]): {
  needsGrading: IndexedAttemptAnswer<T>[];
  needsRetry: IndexedAttemptAnswer<T>[];
  reviewed: IndexedAttemptAnswer<T>[];
} {
  const indexed = answers.map((answer, index) => ({ answer, questionNumber: index + 1 }));
  return {
    needsGrading: indexed.filter(({ answer }) => answer.final_score === null && ['ESSAY', 'FILE_UPLOAD'].includes(answer.question.type)),
    needsRetry: indexed.filter(({ answer }) => answer.final_score === null && !['ESSAY', 'FILE_UPLOAD'].includes(answer.question.type)),
    reviewed: indexed.filter(({ answer }) => answer.final_score !== null),
  };
}

interface AnswerLabel {
  id: string;
  text: string;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function collectLabels(value: unknown, labels: Map<string, string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectLabels(item, labels));
    return;
  }
  const item = record(value);
  if (Object.keys(item).length === 0) return;

  const id = item.id ?? item.optionId ?? item.itemId ?? item.targetId ?? item.statementId;
  const text = item.text ?? item.label ?? item.title ?? item.prompt ?? item.statement ?? item.name;
  if (id !== undefined && typeof text === 'string' && text.trim()) labels.set(String(id), text.trim());

  Object.values(item).forEach((nested) => collectLabels(nested, labels));
}

function answerLabels(question: AttemptReviewQuestion): AnswerLabel[] {
  const labels = new Map<string, string>();
  const options = Array.isArray(question.options) ? question.options : [];
  options.forEach((option, index) => {
    if (typeof option === 'string') {
      labels.set(String.fromCharCode(65 + index), option.replace(/^\s*[A-Z][.)]\s*/i, '').trim());
      return;
    }
    const candidate = record(option);
    const id = candidate.id ?? String.fromCharCode(65 + index);
    const text = candidate.text ?? candidate.label ?? candidate.title;
    if (typeof text === 'string') labels.set(String(id), text.trim());
  });
  collectLabels(question.interaction_config, labels);
  return Array.from(labels, ([id, text]) => ({ id, text }));
}

function scalarLabel(question: AttemptReviewQuestion, labels: AnswerLabel[], value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Không trả lời';
  const raw = String(value);
  const option = labels.find((item) => item.id === raw);
  if (option) return option.text;

  const legacyIndex = raw.length === 1 ? raw.toUpperCase().charCodeAt(0) - 65 : -1;
  if (legacyIndex >= 0 && legacyIndex < labels.length) return labels[legacyIndex].text;

  const normalized = raw.toLowerCase();
  if (question.type === 'TRUE_FALSE') {
    if (['true', '1', 'đúng', 'dung'].includes(normalized)) return 'Đúng';
    if (['false', '0', 'sai'].includes(normalized)) return 'Sai';
  }
  if (question.type === 'YES_NO') {
    if (['true', '1', 'yes', 'có', 'co'].includes(normalized)) return 'Có';
    if (['false', '0', 'no', 'không', 'khong'].includes(normalized)) return 'Không';
  }
  return raw;
}

function pairLabel(question: AttemptReviewQuestion, labels: AnswerLabel[], value: unknown): string {
  const pair = record(value);
  const left = pair.leftId ?? pair.itemId ?? pair.sourceId ?? pair.dragId ?? pair.left;
  const right = pair.rightId ?? pair.targetId ?? pair.dropId ?? pair.zoneId ?? pair.right;
  if (left !== undefined && right !== undefined) {
    return `${scalarLabel(question, labels, left)} → ${scalarLabel(question, labels, right)}`;
  }
  return formatStructuredValue(question, labels, value);
}

function mapValues(question: AttemptReviewQuestion, labels: AnswerLabel[], value: unknown, prefix: string): string {
  const entries = Object.entries(record(value));
  if (entries.length === 0) return 'Không trả lời';
  return entries
    .map(([key, item], index) => {
      const keyLabel = labels.find((label) => label.id === key)?.text || `${prefix} ${index + 1}`;
      return `${keyLabel}: ${scalarLabel(question, labels, item)}`;
    })
    .join('; ');
}

function formatStructuredValue(question: AttemptReviewQuestion, labels: AnswerLabel[], value: unknown): string {
  if (value === null || value === undefined) return 'Không trả lời';
  if (Array.isArray(value)) return value.map((item) => scalarLabel(question, labels, item)).join(' → ');
  if (typeof value !== 'object') return scalarLabel(question, labels, value);

  const payload = record(value);
  if (Object.keys(payload).length === 0) return 'Không trả lời';
  if (payload.optionId !== undefined) return scalarLabel(question, labels, payload.optionId);
  if (Array.isArray(payload.optionIds)) return payload.optionIds.map((item) => scalarLabel(question, labels, item)).join(', ');
  if (payload.value !== undefined) return scalarLabel(question, labels, payload.value);
  if (payload.text !== undefined) return scalarLabel(question, labels, payload.text);
  if (Array.isArray(payload.acceptedAnswers)) return payload.acceptedAnswers.map(String).join(' / ');
  if (Array.isArray(payload.order)) return payload.order.map((item) => scalarLabel(question, labels, item)).join(' → ');
  if (payload.blanks !== undefined) {
    if (Array.isArray(payload.blanks)) {
      return payload.blanks.map((item, index) => `Ô ${index + 1}: ${formatStructuredValue(question, labels, item)}`).join('; ');
    }
    return mapValues(question, labels, payload.blanks, 'Ô');
  }
  if (payload.selections !== undefined) return mapValues(question, labels, payload.selections, 'Danh sách');
  if (payload.responses !== undefined) return mapValues(question, labels, payload.responses, 'Phát biểu');
  if (Array.isArray(payload.pairs)) return payload.pairs.map((item) => pairLabel(question, labels, item)).join('; ');
  if (Array.isArray(payload.placements)) return payload.placements.map((item) => pairLabel(question, labels, item)).join('; ');
  if (Array.isArray(payload.points)) {
    return payload.points.map((point) => {
      const coordinates = record(point);
      return coordinates.x !== undefined && coordinates.y !== undefined
        ? `(${coordinates.x}, ${coordinates.y})`
        : JSON.stringify(point);
    }).join(', ');
  }
  return JSON.stringify(payload);
}

export function formatAttemptResponse(answer: AttemptReviewAnswer): string {
  return formatStructuredValue(answer.question, answerLabels(answer.question), answer.answer_payload);
}

export function formatCorrectResponse(question: AttemptReviewQuestion): string | null {
  const answerKey = record(question.answer_key);
  if (question.type === 'LIKERT' && Object.keys(record(answerKey.scores)).length > 0) {
    const interaction = record(question.interaction_config);
    const statements = Array.isArray(interaction.statements) ? interaction.statements : [];
    const levels = Array.isArray(interaction.levels) ? interaction.levels : [];
    const scores = record(answerKey.scores);
    const levelText = new Map(levels.map((level, index) => {
      const item = record(level);
      return [String(item.id ?? `level-${index + 1}`), String(item.text ?? level)];
    }));
    const summaries = statements.map((statement, index) => {
      const item = record(statement);
      const statementId = String(item.id ?? `statement-${index + 1}`);
      const statementText = String(item.text ?? statement);
      const row = record(scores[statementId]);
      const correctLevelId = Object.keys(row).reduce<string | null>((best, levelId) => (
        best === null || Number(row[levelId]) > Number(row[best]) ? levelId : best
      ), null);
      return correctLevelId ? `${statementText}: ${levelText.get(correctLevelId) || correctLevelId}` : '';
    }).filter(Boolean);
    if (summaries.length > 0) return summaries.join('; ');
  }
  if (Object.keys(answerKey).length > 0) {
    return formatStructuredValue(question, answerLabels(question), answerKey);
  }
  return question.correct_answer?.trim() || null;
}
