import { AttemptStatus, EnrollmentStatus } from '@prisma/client';

export type QuizAvailabilityCode =
  | 'AVAILABLE'
  | 'QUIZ_DRAFT'
  | 'QUIZ_NOT_OPEN'
  | 'QUIZ_CLOSED'
  | 'RETAKE_DISABLED'
  | 'MAX_ATTEMPTS_REACHED';

export interface QuizAvailabilityInput {
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  startDate?: Date | null;
  dueDate?: Date | null;
  allowRetake: boolean;
  maxAttempts: number;
  completedAttempts: number;
  hasActiveAttempt?: boolean;
  now?: Date;
}

export interface QuizAvailability {
  canStart: boolean;
  canResume: boolean;
  code: QuizAvailabilityCode;
  message: string;
  attemptsUsed: number;
  attemptsRemaining: number | null;
  opensAt: string | null;
  closesAt: string | null;
}

export class QuizAccessError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly details?: unknown) {
    super(message);
    this.name = 'QuizAccessError';
  }
}

export function hasLearningAccess(status: EnrollmentStatus | null | undefined): boolean {
  return status === EnrollmentStatus.ACTIVE || status === EnrollmentStatus.COMPLETED;
}

export function availabilityFromAttempts(
  quiz: Omit<QuizAvailabilityInput, 'completedAttempts' | 'hasActiveAttempt'>,
  statuses: AttemptStatus[],
): QuizAvailability {
  return evaluateQuizAvailability({
    ...quiz,
    completedAttempts: statuses.filter((status) => status !== AttemptStatus.IN_PROGRESS).length,
    hasActiveAttempt: statuses.includes(AttemptStatus.IN_PROGRESS),
  });
}

export function evaluateQuizAvailability(input: QuizAvailabilityInput): QuizAvailability {
  const now = input.now || new Date();
  const effectiveLimit = input.allowRetake ? input.maxAttempts : 1;
  const remaining = effectiveLimit > 0 ? Math.max(0, effectiveLimit - input.completedAttempts) : null;
  const base = {
    canStart: false,
    canResume: false,
    attemptsUsed: input.completedAttempts,
    attemptsRemaining: remaining,
    opensAt: input.startDate?.toISOString() || null,
    closesAt: input.dueDate?.toISOString() || null,
  };

  if (input.status !== 'PUBLISHED') {
    return { ...base, code: 'QUIZ_DRAFT', message: input.status === 'CLOSED' ? 'Bài kiểm tra đã được đóng.' : 'Bài kiểm tra chưa được phát hành.' };
  }
  if (input.startDate && now < input.startDate) {
    return { ...base, code: 'QUIZ_NOT_OPEN', message: 'Bài kiểm tra chưa đến thời gian mở.' };
  }
  if (input.dueDate && now > input.dueDate) {
    return { ...base, code: 'QUIZ_CLOSED', message: 'Đã hết hạn làm bài kiểm tra.' };
  }
  if (input.hasActiveAttempt) {
    return { ...base, canStart: true, canResume: true, code: 'AVAILABLE', message: 'Bạn có một lượt làm bài đang diễn ra.' };
  }
  if (!input.allowRetake && input.completedAttempts >= 1) {
    return { ...base, code: 'RETAKE_DISABLED', message: 'Bài kiểm tra không cho phép làm lại.' };
  }
  if (input.maxAttempts > 0 && input.completedAttempts >= input.maxAttempts) {
    return { ...base, code: 'MAX_ATTEMPTS_REACHED', message: 'Bạn đã sử dụng hết số lượt làm bài.' };
  }
  return { ...base, canStart: true, code: 'AVAILABLE', message: 'Bài kiểm tra sẵn sàng.' };
}

export function assertQuizAvailable(availability: QuizAvailability): void {
  if (!availability.canStart) throw new QuizAccessError(409, availability.code, availability.message, { availability });
}
