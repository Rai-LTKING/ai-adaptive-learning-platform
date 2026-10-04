import { prisma } from '../../prisma';
import { trackEvent } from '../../services/learning-events.service';
import { resultAccess } from './result-visibility.service';

/**
 * Sự kiện học tập của quiz. Phát sau khi transaction đã commit để analytics không
 * nhận trạng thái chưa tồn tại trong DB.
 */

interface AttemptRef {
  id: string;
  user_id: string;
  quiz_id: string;
}

export function emitQuizStarted(attempt: AttemptRef, courseId: string): void {
  void trackEvent({
    event_type: 'QUIZ_START',
    user_id: attempt.user_id,
    actor_role: 'STUDENT',
    course_id: courseId,
    entity_type: 'QUIZ',
    entity_id: attempt.quiz_id,
    metadata: { attempt_id: attempt.id },
  });
}

export function emitQuizSubmitted(
  attempt: AttemptRef & { status: string; started_at: Date; submitted_at: Date | null; tab_switch_count: number },
  courseId: string,
): void {
  const submittedAt = attempt.submitted_at ?? new Date();
  void trackEvent({
    event_type: 'QUIZ_SUBMIT',
    user_id: attempt.user_id,
    actor_role: 'STUDENT',
    course_id: courseId,
    entity_type: 'QUIZ',
    entity_id: attempt.quiz_id,
    metadata: {
      attempt_id: attempt.id,
      status: attempt.status,
      duration_seconds: Math.max(0, Math.round((submittedAt.getTime() - attempt.started_at.getTime()) / 1000)),
      tab_switch_count: attempt.tab_switch_count,
    },
  });
}

/**
 * Phát QUIZ_GRADED khi lượt làm đã có điểm cuối (tự chấm, chấm tay, chấm Code
 * hoặc chấm lại sau khi sửa đáp án). `results_released` cho biết sinh viên đã
 * được xem điểm hay chưa, để dashboard của sinh viên không lộ điểm chưa công bố.
 */
export async function emitQuizGraded(attemptId: string, options: { regrade?: boolean } = {}): Promise<void> {
  try {
    const attempt = await prisma.quiz_Attempts.findUnique({
      where: { id: attemptId },
      select: {
        id: true, user_id: true, quiz_id: true, status: true, score: true, is_passed: true,
        quiz: { select: { course_id: true, quiz_type: true, result_visibility: true, due_date: true, grades_released_at: true, lesson: { select: { course_id: true } } } },
      },
    });
    if (!attempt || attempt.status !== 'COMPLETED') return;
    const courseId = attempt.quiz.course_id || attempt.quiz.lesson?.course_id || null;
    await trackEvent({
      event_type: 'QUIZ_GRADED',
      user_id: attempt.user_id,
      actor_role: 'STUDENT',
      course_id: courseId,
      entity_type: 'QUIZ',
      entity_id: attempt.quiz_id,
      metadata: {
        attempt_id: attempt.id,
        score: attempt.score,
        is_passed: attempt.is_passed,
        quiz_type: attempt.quiz.quiz_type,
        results_released: resultAccess(attempt.quiz).showScore,
        regrade: Boolean(options.regrade),
      },
    });
  } catch (error: any) {
    console.warn('⚠️ [LearningEvents] QUIZ_GRADED skipped:', error.message);
  }
}
