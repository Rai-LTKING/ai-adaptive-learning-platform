import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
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
  /** Số lần sửa của từng câu: lưu xong chỉ gỡ "dirty" nếu câu không bị sửa tiếp trong lúc gửi. */
  versions?: Record<string, number>;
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
  /** Đã lưu lên máy chủ đúng các phiên bản này; câu sửa tiếp trong lúc gửi vẫn giữ "dirty". */
  markSaved: (attemptId: string, saved: Record<string, number>) => void;
  finish: (attemptId: string) => void;
}

const empty = (init: Pick<QuizDraft, 'quizId' | 'courseId' | 'title'>): QuizDraft => ({ ...init, answers: {}, flags: [], index: 0, dirty: [], versions: {}, updatedAt: Date.now() });

/** Phiên bản hiện tại của các câu đang "dirty" — gửi kèm lần lưu để markSaved so sánh. */
export function dirtySnapshot(draft: QuizDraft): Record<string, number> {
  return Object.fromEntries(draft.dirty.map((id) => [id, draft.versions?.[id] ?? 0]));
}

export const PERSIST_DEBOUNCE_MS = 400;

/**
 * Ghi AsyncStorage gộp theo nhịp 400ms (mỗi lần gõ phím trong câu tự luận không còn ghi lại cả kho nháp),
 * và ghi ngay khi app vào nền để không mất đáp án nếu hệ điều hành đóng app.
 */
export function debouncedStorage(base: StateStorage, delay = PERSIST_DEBOUNCE_MS): StateStorage & { flush: () => Promise<void> } {
  const pending = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const items = [...pending.entries()];
    pending.clear();
    await Promise.all(items.map(([name, value]) => base.setItem(name, value)));
  };
  return {
    getItem: (name) => pending.get(name) ?? base.getItem(name),
    setItem: (name, value) => {
      pending.set(name, value);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    removeItem: async (name) => {
      pending.delete(name);
      await base.removeItem(name);
    },
    flush,
  };
}

const draftStorage = debouncedStorage(AsyncStorage);
AppState.addEventListener('change', (state) => {
  if (state !== 'active') void draftStorage.flush();
});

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
          const versions = { ...draft.versions, [questionId]: (draft.versions?.[questionId] ?? 0) + 1 };
          return { drafts: { ...state.drafts, [attemptId]: { ...draft, answers, dirty, versions, updatedAt: Date.now() } } };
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
      markSaved: (attemptId, saved) =>
        set((state) => {
          const draft = state.drafts[attemptId];
          if (!draft) return state;
          const dirty = draft.dirty.filter((id) => !(id in saved) || (draft.versions?.[id] ?? 0) !== saved[id]);
          return { drafts: { ...state.drafts, [attemptId]: { ...draft, dirty } } };
        }),
      finish: (attemptId) =>
        set((state) => {
          const { [attemptId]: _done, ...rest } = state.drafts;
          return { drafts: rest, activeAttemptId: state.activeAttemptId === attemptId ? null : state.activeAttemptId };
        }),
    }),
    { name: 'smartlms.quiz-drafts', storage: createJSONStorage(() => draftStorage) },
  ),
);
