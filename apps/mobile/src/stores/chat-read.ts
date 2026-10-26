import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface ChatReadState {
  /** Mốc đã đọc của từng hội thoại (ISO) — backend chưa có read receipt nên lưu trên máy. */
  lastRead: Record<string, string>;
  markRead: (conversationId: string, at?: string) => void;
}

export const useChatRead = create<ChatReadState>()(
  persist(
    (set) => ({
      lastRead: {},
      markRead: (conversationId, at) => set((state) => ({ lastRead: { ...state.lastRead, [conversationId]: at ?? new Date().toISOString() } })),
    }),
    { name: 'smartlms.chat-read', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
