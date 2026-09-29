export function copiedQuizSetupPath(courseId: string, draftId: string): string {
  return `/courses/${encodeURIComponent(courseId)}/quizzes/new?draftId=${encodeURIComponent(draftId)}`;
}
