export interface CodeGradingStatusResponse {
  attempt: {
    status: string;
    score: number;
    provisionalScore: number | null;
    totalCorrect: number;
    isPassed: boolean;
  };
  reviewDetails?: unknown[];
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
  };
}
