import { lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { attempts, deliver, gradeAttempt, QUESTIONS_BY_QUIZ, quizInfos } from '@/mocks/quiz';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import type { AnswerValue, AttemptSummary, DeliveredQuestion, GradingStatus, IntegrityResult, QuizInfo } from '@/types/quiz';

type AnswerList = { questionId: string; answer: AnswerValue }[];

function mockInfo(quizId: string): QuizInfo {
  const info = quizInfos[quizId];
  if (!info) throw new ApiError('Bài kiểm tra không tồn tại.', 404, 'QUIZ_NOT_FOUND');
  const mine = attempts.filter((a) => a.quiz_id === quizId);
  const active = mine.find((a) => a.status === 'IN_PROGRESS');
  const completed = mine.filter((a) => a.status !== 'IN_PROGRESS').length;
  const exhausted = info.max_attempts > 0 && completed >= info.max_attempts;
  return {
    ...info,
    my_attempts: mine.map(({ answers: _a, polls: _p, ...rest }) => rest),
    my_attempts_count: completed,
    questions: active ? (QUESTIONS_BY_QUIZ[quizId] ?? []).map(deliver) : [],
    availability: active
      ? { canStart: true, canResume: true, code: 'AVAILABLE', message: 'Bạn có một lượt làm bài đang diễn ra.' }
      : exhausted
        ? { canStart: false, code: 'MAX_ATTEMPTS_REACHED', message: 'Bạn đã sử dụng hết số lượt làm bài.' }
        : { canStart: true, code: 'AVAILABLE', message: 'Bài kiểm tra sẵn sàng.' },
  };
}

function findAttempt(id: string) {
  const attempt = attempts.find((a) => a.id === id);
  if (!attempt) throw new ApiError('Không tìm thấy lượt làm.', 404, 'ATTEMPT_NOT_FOUND');
  return attempt;
}

export const quizzesService = {
  detail: async (quizId: string): Promise<QuizInfo> => {
    if (config.useMock) return mockQuery(() => mockInfo(quizId));
    const data = await lmsApi.get<{ quiz: QuizInfo }>(`/quizzes/${quizId}`);
    return { ...data.quiz, questions: data.quiz.questions ?? [], my_attempts: data.quiz.my_attempts ?? [] };
  },

  start: async (quizId: string): Promise<{ attempt: AttemptSummary; questions: DeliveredQuestion[] }> => {
    if (config.useMock) {
      return mockMutation(() => {
        const info = mockInfo(quizId);
        if (!info.availability?.canStart) throw new ApiError(info.availability?.message ?? 'Không thể bắt đầu.', 409, info.availability?.code);
        let attempt = attempts.find((a) => a.quiz_id === quizId && a.status === 'IN_PROGRESS');
        if (!attempt) {
          attempt = { id: `att-${Date.now()}`, quiz_id: quizId, status: 'IN_PROGRESS', started_at: new Date().toISOString(), score: null, is_passed: null, tab_switch_count: 0, answers: {}, polls: 0 };
          attempts.unshift(attempt);
        }
        const { answers: _a, polls: _p, ...summary } = attempt;
        return { attempt: summary, questions: (QUESTIONS_BY_QUIZ[quizId] ?? []).map(deliver) };
      });
    }
    return lmsApi.post(`/quizzes/${quizId}/attempts/start`);
  },

  saveAnswers: async (attemptId: string, answers: AnswerList) => {
    if (config.useMock) {
      return mockMutation(() => {
        const attempt = findAttempt(attemptId);
        answers.forEach(({ questionId, answer }) => (attempt.answers[questionId] = answer));
        return { ok: true };
      });
    }
    return lmsApi.put(`/quizzes/attempts/${attemptId}/answers`, { answers });
  },

  submit: async (attemptId: string, answers: AnswerList) => {
    if (config.useMock) {
      return mockMutation(() => {
        const attempt = findAttempt(attemptId);
        answers.forEach(({ questionId, answer }) => (attempt.answers[questionId] = answer));
        attempt.status = 'AUTO_GRADING';
        attempt.submitted_at = new Date().toISOString();
        return { attempt: { id: attempt.id, status: attempt.status } };
      });
    }
    return lmsApi.post(`/quizzes/attempts/${attemptId}/submit`, { answers });
  },

  integrity: async (attemptId: string, event: { type: 'LEAVE_WINDOW' | 'RETURN'; duration_ms?: number; answers?: AnswerList }): Promise<IntegrityResult> => {
    if (config.useMock) {
      return mockMutation(() => {
        const attempt = findAttempt(attemptId);
        const max = quizInfos[attempt.quiz_id]?.max_tab_switches ?? 0;
        attempt.tab_switch_count = (attempt.tab_switch_count ?? 0) + 1;
        const exceeded = max > 0 && attempt.tab_switch_count > max;
        if (exceeded) {
          event.answers?.forEach(({ questionId, answer }) => (attempt.answers[questionId] = answer));
          attempt.status = 'AUTO_GRADING';
        }
        return { tab_switch_count: attempt.tab_switch_count, max_tab_switches: max, auto_submitted: exceeded };
      });
    }
    return lmsApi.post<IntegrityResult>(`/quizzes/attempts/${attemptId}/integrity-events`, event);
  },

  gradingStatus: async (attemptId: string): Promise<GradingStatus> => {
    if (config.useMock) {
      return mockQuery(() => {
        const attempt = findAttempt(attemptId);
        attempt.polls += 1;
        const result = gradeAttempt(attempt);
        attempt.status = result.attempt.status;
        attempt.score = result.attempt.score;
        attempt.is_passed = result.attempt.isPassed;
        return result;
      });
    }
    return lmsApi.get<GradingStatus>(`/quizzes/attempts/${attemptId}/grading-status`);
  },

};
