export const REVIEWABLE_ATTEMPT_STATUSES = ['COMPLETED', 'PENDING_MANUAL', 'FAILED'] as const;

export function canReturnAttemptReview(status: string): boolean {
  return REVIEWABLE_ATTEMPT_STATUSES.includes(status as typeof REVIEWABLE_ATTEMPT_STATUSES[number]);
}

export function canRetryExternalGrading(status: string, gradingError: string | null): boolean {
  return status === 'FAILED' && Boolean(gradingError);
}
