export interface CodeGradingStatusResponse {
  attempt: {
    status: string;
    score: number | null;
    provisionalScore: number | null;
    totalCorrect: number | null;
    isPassed: boolean | null;
  };
  reviewDetails?: unknown[];
  resultAccess?: { showScore: boolean; showReview: boolean };
}

export function shouldPollCodeGrading(status: string | null | undefined): boolean {
  return status === 'AUTO_GRADING';
}

export function codeGradingResultUpdate(data: CodeGradingStatusResponse) {
  return {
    status: data.attempt.status,
    score: data.attempt.status === 'COMPLETED' ? data.attempt.score : data.attempt.provisionalScore,
    totalCorrect: data.attempt.totalCorrect,
    isPassed: data.attempt.isPassed,
    reviewDetails: data.reviewDetails || [],
    ...(data.resultAccess ? { resultAccess: data.resultAccess } : {}),
  };
}
