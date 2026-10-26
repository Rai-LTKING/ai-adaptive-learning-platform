import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AnswerValue } from '@/types/quiz';

export interface QuizDraft {
  quizId: string;
  courseId: string | null;
  title: string;
  answers: Record<string, AnswerValue>;
  flags: string[];
  index: number;
  /** Câu đã đổi nhưng chưa lưu lên máy chủ (mất mạng). */
  dirty: string[];
  updatedAt: number;
}

interface QuizDraftState {
  drafts: Record<string, QuizDraft>;
  /** Lượt đang làm dở (để hiện "Tiếp tục làm bài" khi mở lại app). */
  activeAttemptId: string | null;
  begin: (attemptId: string, init: Pick<QuizDraft, 'quizId' | 'courseId' | 'title'>) => void;
  setAnswer: (attemptId: string, questionId: string, value: AnswerValue | undefined) => void;
  toggleFlag: (attemptId: string, questionId: string) => void;
  setIndex: (attemptId: string, index: number) => void;
  markSaved: (attemptId: string, questionIds: string[]) => void;
  finish: (attemptId: string) => void;
}

const empty = (init: Pick<QuizDraft, 'quizId' | 'courseId' | 'title'>): QuizDraft => ({ ...init, answers: {}, flags: [], index: 0, dirty: [], updatedAt: Date.now() });

/** Nháp bài thi lưu xuống máy NGAY khi chọn đáp án — rớt mạng / tắt app không mất bài. */
export const useQuizDrafts = create<QuizDraftState>()(
  persist(
    (set) => ({
      drafts: {},
      activeAttemptId: null,
      begin: (attemptId, init) =>
        set((state) => ({ activeAttemptId: attemptId, drafts: { ...state.drafts, [attemptId]: state.drafts[attemptId] ?? empty(init) } })),
      setAnswer: (attemptId, questionId, value) =>
        set((state) => {
          const draft = state.drafts[attemptId];
          if (!draft) return state;
          const answers = { ...draft.answers };
          if (value === undefined) delete answers[questionId];
          else answers[questionId] = value;
          const dirty = draft.dirty.includes(questionId) ? draft.dirty : [...draft.dirty, questionId];
          return { drafts: { ...state.drafts, [attemptId]: { ...draft, answers, dirty, updatedAt: Date.now() } } };
        }),
      toggleFlag: (attemptId, questionId) =>
        set((state) => {
          const draft = state.drafts[attemptId];
          if (!draft) return state;
          const flags = draft.flags.includes(questionId) ? draft.flags.filter((id) => id !== questionId) : [...draft.flags, questionId];
          return { drafts: { ...state.drafts, [attemptId]: { ...draft, flags } } };
        }),
      setIndex: (attemptId, index) =>
        set((state) => {
          const draft = state.drafts[attemptId];
          return draft ? { drafts: { ...state.drafts, [attemptId]: { ...draft, index } } } : state;
        }),
      markSaved: (attemptId, questionIds) =>
        set((state) => {
          const draft = state.drafts[attemptId];
          return draft ? { drafts: { ...state.drafts, [attemptId]: { ...draft, dirty: draft.dirty.filter((id) => !questionIds.includes(id)) } } } : state;
        }),
      finish: (attemptId) =>
        set((state) => {
          const { [attemptId]: _done, ...rest } = state.drafts;
          return { drafts: rest, activeAttemptId: state.activeAttemptId === attemptId ? null : state.activeAttemptId };
        }),
    }),
    { name: 'smartlms.quiz-drafts', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
