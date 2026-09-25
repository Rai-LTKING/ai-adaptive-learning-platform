export type ResultVisibility = 'FULL_REVIEW' | 'SCORE_ONLY' | 'AFTER_DUE_DATE' | 'HIDDEN';

export interface QuizResultPolicy {
  result_visibility: string;
  due_date: Date | string | null;
  grades_released_at: Date | string | null;
}

export function resultAccess(quiz: QuizResultPolicy, now = new Date()): { showScore: boolean; showReview: boolean } {
  const mode = quiz.result_visibility as ResultVisibility;
  if (mode === 'FULL_REVIEW') return { showScore: true, showReview: true };
  if (mode === 'SCORE_ONLY') return { showScore: true, showReview: false };
  if (mode === 'AFTER_DUE_DATE') return { showScore: Boolean(quiz.due_date && new Date(quiz.due_date) <= now), showReview: false };
  if (mode === 'HIDDEN') return { showScore: Boolean(quiz.grades_released_at), showReview: false };
  return { showScore: false, showReview: false };
}

export function studentAttemptResult<T extends Record<string, unknown>>(attempt: T, showScore: boolean, showReview = showScore): T {
  const safe = { ...attempt };
  delete safe.answers;
  if (showScore) return showReview ? safe : { ...safe, earned_points: null, total_correct: null };
  return { ...safe, score: null, provisional_score: null, earned_points: null, total_correct: null, is_passed: null };
}
