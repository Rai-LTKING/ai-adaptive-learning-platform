export interface GradingAttemptUser {
  id: string;
  full_name: string | null;
  student_code: string | null;
  email: string;
  avatar_url?: string | null;
}

export interface GradingAttemptSummary {
  id: string;
  status: string;
  score: number | null;
  provisional_score: number | null;
  submitted_at?: string | null;
  created_at?: string | null;
  user: GradingAttemptUser;
}

export interface StudentAttemptGroup<T extends GradingAttemptSummary = GradingAttemptSummary> {
  studentId: string;
  user: T['user'];
  attempts: T[];
  pendingCount: number;
  failedCount: number;
  completedCount: number;
  latestAttempt: T;
}

function attemptTime(attempt: GradingAttemptSummary): number {
  const value = attempt.submitted_at || attempt.created_at;
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

export function displayedAttemptScore(attempt: GradingAttemptSummary): number | null {
  return attempt.status === 'COMPLETED'
    ? attempt.score
    : attempt.provisional_score ?? attempt.score;
}

export function groupAttemptsByStudent<T extends GradingAttemptSummary>(attempts: T[]): StudentAttemptGroup<T>[] {
  const grouped = new Map<string, T[]>();

  for (const attempt of attempts) {
    const current = grouped.get(attempt.user.id) || [];
    current.push(attempt);
    grouped.set(attempt.user.id, current);
  }

  return Array.from(grouped.entries())
    .map(([studentId, studentAttempts]) => {
      const sortedAttempts = [...studentAttempts].sort((left, right) => attemptTime(right) - attemptTime(left));
      return {
        studentId,
        user: sortedAttempts[0].user,
        attempts: sortedAttempts,
        pendingCount: sortedAttempts.filter((attempt) => attempt.status === 'PENDING_MANUAL').length,
        failedCount: sortedAttempts.filter((attempt) => attempt.status === 'FAILED').length,
        completedCount: sortedAttempts.filter((attempt) => attempt.status === 'COMPLETED').length,
        latestAttempt: sortedAttempts[0],
      };
    })
    .sort((left, right) => attemptTime(right.latestAttempt) - attemptTime(left.latestAttempt));
}
