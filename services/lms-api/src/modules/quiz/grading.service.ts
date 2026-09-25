import { ModernQuestionType } from './question.types';

export const CODE_GRADING_UNAVAILABLE_MESSAGE = 'Bộ chấm Code chưa được cấu hình. Bài làm đã được lưu và sẽ được chấm khi có bộ chấm mới.';

export interface GradingQuestion {
  type: ModernQuestionType | 'MCQ';
  points: number;
  answerKey: Record<string, any> | null;
  gradingConfig?: Record<string, any> | null;
  interactionConfig?: Record<string, any> | null;
}

export interface GradeResult {
  score: number | null;
  maxScore: number;
  isCorrect: boolean | null;
  requiresManualGrading: boolean;
  requiresExternalGrading: boolean;
  excludedFromScore: boolean;
  detail?: Record<string, unknown>;
}

export function preserveFinalizedCodeGrade(result: GradeResult, status: string, saved?: { final_score: number | null; is_correct: boolean | null }): GradeResult {
  if (!result.requiresExternalGrading || !['COMPLETED', 'PENDING_MANUAL'].includes(status) || saved?.final_score === null || saved?.final_score === undefined) return result;
  return { ...result, score: saved.final_score, isCorrect: saved.is_correct, requiresExternalGrading: false };
}

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const unique = (items: unknown[]) => [...new Set(items.map(String))];

function automatic(scoreRatio: number, points: number, detail?: Record<string, unknown>): GradeResult {
  const ratio = clamp(scoreRatio);
  return {
    score: Math.round(ratio * points * 10000) / 10000,
    maxScore: points,
    isCorrect: ratio === 1,
    requiresManualGrading: false,
    requiresExternalGrading: false,
    excludedFromScore: false,
    detail,
  };
}

function normalizeText(value: unknown, config: Record<string, any>): string {
  let result = String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!config.caseSensitive) result = result.toLocaleLowerCase('vi-VN');
  if (config.accentSensitive === false) {
    result = result.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }
  return result;
}

function acceptedTextScore(value: unknown, answers: unknown[], config: Record<string, any>): number {
  const normalized = normalizeText(value, config);
  return answers.some((answer) => normalizeText(answer, config) === normalized) ? 1 : 0;
}

function selectedIds(payload: any): string[] {
  if (Array.isArray(payload)) return unique(payload);
  if (Array.isArray(payload?.optionIds)) return unique(payload.optionIds);
  if (payload?.optionId !== undefined) return [String(payload.optionId)];
  if (payload?.value !== undefined) return [String(payload.value)];
  return [];
}

function mapPairs(value: unknown): Map<string, string> {
  const pairs = Array.isArray(value) ? value : [];
  return new Map(pairs.map((pair: any) => [
    String(pair.leftId ?? pair.sourceId ?? pair.itemId),
    String(pair.rightId ?? pair.targetId ?? pair.zoneId),
  ]));
}

function multipleChoiceScore(expectedInput: unknown, payload: any, mode = 'PARTIAL_WITH_PENALTY'): { ratio: number; detail: Record<string, number> } {
  const expected = new Set(unique(Array.isArray(expectedInput) ? expectedInput : []));
  const selected = new Set(selectedIds(payload));
  const truePositives = [...selected].filter((id) => expected.has(id)).length;
  const falsePositives = [...selected].filter((id) => !expected.has(id)).length;
  const exact = expected.size === selected.size && truePositives === expected.size;
  let ratio = exact ? 1 : 0;
  if (mode === 'PARTIAL_NO_PENALTY') ratio = expected.size ? truePositives / expected.size : 0;
  if (mode === 'PARTIAL_WITH_PENALTY') ratio = expected.size ? (truePositives - falsePositives) / expected.size : 0;
  return { ratio, detail: { truePositives, falsePositives, expected: expected.size } };
}

function pointInsidePolygon(point: { x: number; y: number }, vertices: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const a = vertices[i];
    const b = vertices[j];
    const intersects = ((a.y > point.y) !== (b.y > point.y)) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || Number.EPSILON) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInsideRegion(point: { x: number; y: number }, region: any): boolean {
  if (region.shape === 'rect') {
    return point.x >= region.x && point.x <= region.x + region.width && point.y >= region.y && point.y <= region.y + region.height;
  }
  return Array.isArray(region.points) && region.points.length >= 3 && pointInsidePolygon(point, region.points);
}

export function gradeQuestion(question: GradingQuestion, payload: any): GradeResult {
  const type = question.type === 'MCQ' ? 'SINGLE_CHOICE' : question.type;
  const key = question.answerKey || {};
  const config = question.gradingConfig || {};
  const points = Math.max(0, Number(question.points) || 0);

  if (type === 'ESSAY' || type === 'FILE_UPLOAD') {
    return { score: null, maxScore: points, isCorrect: null, requiresManualGrading: true, requiresExternalGrading: false, excludedFromScore: false };
  }
  if (type === 'CODE') {
    return { score: null, maxScore: points, isCorrect: null, requiresManualGrading: false, requiresExternalGrading: true, excludedFromScore: false };
  }
  if ((type === 'RATING' || type === 'LIKERT') && config.scored === false) {
    return { score: 0, maxScore: 0, isCorrect: null, requiresManualGrading: false, requiresExternalGrading: false, excludedFromScore: true };
  }

  if (type === 'SINGLE_CHOICE') {
    return automatic(selectedIds(payload)[0] === String(key.optionId) ? 1 : 0, points);
  }
  if (type === 'TRUE_FALSE' || type === 'YES_NO') {
    return automatic(normalizeText(payload?.value ?? payload, {}) === normalizeText(key.value, {}) ? 1 : 0, points);
  }
  if (type === 'MULTIPLE_CHOICE') {
    const result = multipleChoiceScore(key.optionIds, payload, config.mode);
    return automatic(result.ratio, points, result.detail);
  }
  if (type === 'SHORT_ANSWER') {
    return automatic(acceptedTextScore(payload?.text ?? payload, key.acceptedAnswers || [], config), points);
  }
  if (type === 'FILL_BLANK') {
    const blanks = Array.isArray(key.blanks) ? key.blanks : [];
    const values = payload?.blanks || {};
    const correct = blanks.filter((blank: any) => acceptedTextScore(values[blank.id], blank.acceptedAnswers || [], config)).length;
    return automatic(blanks.length ? correct / blanks.length : 0, points, { correct, total: blanks.length });
  }
  if (type === 'NUMERIC') {
    const actual = Number(payload?.value ?? payload);
    const expected = Number(key.value);
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) return automatic(0, points);
    if (key.unit && payload?.unit && normalizeText(key.unit, {}) !== normalizeText(payload.unit, {})) return automatic(0, points);
    const absoluteTolerance = Math.max(0, Number(config.absoluteTolerance) || 0);
    const relativeTolerance = Math.max(0, Number(config.relativeTolerance) || 0);
    const allowed = Math.max(absoluteTolerance, Math.abs(expected) * relativeTolerance);
    return automatic(Math.abs(actual - expected) <= allowed ? 1 : 0, points, { expected, actual, allowed });
  }
  if (type === 'MATCHING' || type === 'DRAG_DROP') {
    const expected = mapPairs(key.pairs || key.placements);
    const actual = mapPairs(payload?.pairs || payload?.placements);
    const correct = [...expected].filter(([left, right]) => actual.get(left) === right).length;
    return automatic(expected.size ? correct / expected.size : 0, points, { correct, total: expected.size });
  }
  if (type === 'DROPDOWN') {
    if (key.selections && typeof key.selections === 'object') {
      const expected = Object.entries(key.selections as Record<string, unknown>);
      const actual = recordValue(payload?.selections);
      const correct = expected.filter(([blankId, optionId]) => String(actual[blankId]) === String(optionId)).length;
      return automatic(expected.length ? correct / expected.length : 0, points, { correct, total: expected.length });
    }
    return automatic(selectedIds(payload)[0] === String(key.optionId) ? 1 : 0, points);
  }
  if (type === 'ORDERING') {
    const expected = (key.order || []).map(String);
    const actual = (payload?.order || payload || []).map(String);
    const correct = expected.filter((id: string, index: number) => actual[index] === id).length;
    return automatic(expected.length ? correct / expected.length : 0, points, { correct, total: expected.length });
  }
  if (type === 'HOTSPOT') {
    const regions = Array.isArray(key.regions) ? key.regions : [];
    const selectedPoints = Array.isArray(payload?.points) ? payload.points : payload?.point ? [payload.point] : [];
    const matched = regions.filter((region: any) => selectedPoints.some((point: any) => pointInsideRegion(point, region))).length;
    return automatic(regions.length ? matched / regions.length : 0, points, { matched, total: regions.length });
  }
  if (type === 'RATING') {
    const value = String(payload?.value ?? payload);
    if (key.scores && key.scores[value] !== undefined) return automatic(Number(key.scores[value]), points);
    return automatic(value === String(key.value) ? 1 : 0, points);
  }
  if (type === 'LIKERT') {
    const expectedScores = key.scores || {};
    const responses = payload?.responses || {};
    const statementIds = Object.keys(expectedScores);
    const earned = statementIds.reduce((sum, id) => sum + clamp(Number(expectedScores[id]?.[responses[id]]) || 0), 0);
    return automatic(statementIds.length ? earned / statementIds.length : 0, points);
  }
  if (type === 'IMAGE_CHOICE') {
    const multiple = question.interactionConfig?.selectionMode === 'MULTIPLE' || Array.isArray(key.optionIds);
    if (multiple) {
      const result = multipleChoiceScore(key.optionIds, payload, config.mode || 'ALL_OR_NOTHING');
      return automatic(result.ratio, points, result.detail);
    }
    return automatic(selectedIds(payload)[0] === String(key.optionId) ? 1 : 0, points);
  }

  return automatic(0, points, { unsupportedType: type });
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function gradeCodeTestResults(points: number, tests: Array<{ passed: boolean; weight?: number }>): GradeResult {
  const totalWeight = tests.reduce((sum, test) => sum + Math.max(0, test.weight ?? 1), 0);
  const earnedWeight = tests.reduce((sum, test) => sum + (test.passed ? Math.max(0, test.weight ?? 1) : 0), 0);
  return automatic(totalWeight ? earnedWeight / totalWeight : 0, points, { passed: tests.filter((test) => test.passed).length, total: tests.length });
}
