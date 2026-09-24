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
