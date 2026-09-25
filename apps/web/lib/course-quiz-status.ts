export interface CourseQuizAvailability {
  canStart: boolean;
  canResume: boolean;
  code: string;
  message: string;
  attemptsUsed: number;
  attemptsRemaining: number | null;
}

export type CourseQuizDisplayKind = 'new' | 'resume' | 'retake' | 'locked';

export interface CourseQuizDisplay {
  kind: CourseQuizDisplayKind;
  badge: string | null;
  action: string;
  canStart: boolean;
  explanation: string | null;
}

export function completedQuizAttempts(
  attemptsAtLoad: Array<{ id: string; status: string }> | undefined,
  completedAtLoad: number,
  result?: { id?: string } | null,
): number {
  const submittedNow = Boolean(result?.id && !attemptsAtLoad?.some(
    (attempt) => attempt.id === result.id && attempt.status !== 'IN_PROGRESS',
  ));
  return completedAtLoad + (submittedNow ? 1 : 0);
}

export function canRetakeQuiz(allowRetake: boolean, maxAttempts: number, completedAttempts: number): boolean {
  return allowRetake && (maxAttempts === 0 || completedAttempts < maxAttempts);
}

export function quizOverviewHref(courseId: string, quizId: string): string {
  return `/courses/${encodeURIComponent(courseId)}/quiz/${encodeURIComponent(quizId)}`;
}

export function quizTakeHref(courseId: string, quizId: string): string {
  return `${quizOverviewHref(courseId, quizId)}/take?start=1`;
}

export function getCourseQuizDisplay(availability?: CourseQuizAvailability): CourseQuizDisplay {
  if (!availability) return { kind: 'new', badge: null, action: 'Bắt đầu làm Quiz', canStart: true, explanation: null };
  if (availability.canResume) return { kind: 'resume', badge: 'Đang làm', action: 'Tiếp tục làm bài', canStart: true, explanation: availability.message };
  if (!availability.canStart) {
    const alreadySubmitted = availability.attemptsUsed > 0;
    const action = availability.code === 'RETAKE_DISABLED'
      ? 'Không thể làm lại'
      : availability.code === 'MAX_ATTEMPTS_REACHED'
        ? 'Đã hết lượt làm'
        : availability.code === 'QUIZ_NOT_OPEN'
          ? 'Chưa mở'
          : availability.code === 'QUIZ_CLOSED' ? 'Đã đóng' : 'Chưa thể làm';
    return { kind: 'locked', badge: alreadySubmitted ? 'Đã làm' : null, action, canStart: false, explanation: availability.message };
  }
  if (availability.attemptsUsed > 0) {
    return {
      kind: 'retake',
      badge: `Đã làm ${availability.attemptsUsed} lần`,
      action: 'Làm lại quiz',
      canStart: true,
      explanation: availability.attemptsRemaining === null ? 'Có thể làm lại' : `Còn ${availability.attemptsRemaining} lượt làm`,
    };
  }
  return { kind: 'new', badge: null, action: 'Bắt đầu làm Quiz', canStart: true, explanation: null };
}
