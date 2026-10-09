/**
 * Cùng quy tắc với lms-api (modules/quiz/result-visibility.service.ts): sinh viên chỉ thấy
 * điểm quiz khi chế độ hiển thị cho phép. Dashboard của sinh viên không được lộ điểm sớm hơn.
 */
export interface QuizResultPolicy {
  result_visibility: string;
  due_date: Date | string | null;
  grades_released_at: Date | string | null;
}

export function isQuizResultReleased(quiz: QuizResultPolicy, now = new Date()): boolean {
  switch (quiz.result_visibility) {
    case 'FULL_REVIEW':
    case 'SCORE_ONLY':
      return true;
    case 'AFTER_DUE_DATE':
      return Boolean(quiz.due_date && new Date(quiz.due_date) <= now);
    case 'HIDDEN':
      return Boolean(quiz.grades_released_at);
    default:
      return false;
  }
}
