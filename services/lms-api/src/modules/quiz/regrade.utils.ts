export function groupByUser<T extends { user_id: string }>(attempts: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const attempt of attempts) {
    const group = groups.get(attempt.user_id) || [];
    group.push(attempt);
    groups.set(attempt.user_id, group);
  }
  return [...groups.values()];
}

export function displayedAttemptScore(attempt: { status: string; score: number; provisional_score: number | null }): number | null {
  return attempt.status === 'COMPLETED' ? attempt.score : attempt.provisional_score;
}
