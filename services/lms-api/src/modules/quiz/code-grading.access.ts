export function canViewCodeGradingStatus(role: string, userId: string, studentId: string, instructorId: string | null): boolean {
  return userId === studentId || role === 'ADMIN' || (role === 'INSTRUCTOR' && userId === instructorId);
}

export function canRetryCodeGrading(role: string, userId: string, instructorId: string | null): boolean {
  return role === 'ADMIN' || (role === 'INSTRUCTOR' && userId === instructorId);
}

export function isRetriableCodeAttempt(status: string, answers: Array<{ type: string; finalScore: number | null }>): boolean {
  return status === 'FAILED' && answers.some((answer) => answer.type === 'CODE' && answer.finalScore === null);
}
