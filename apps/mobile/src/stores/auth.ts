import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import type { Session, User } from '@/types/auth';

const SESSION_KEY = 'smartlms.session';

export type SessionNotice = { kind: 'LOCKED'; reason: string } | { kind: 'EXPIRED' } | { kind: 'DISABLED' };

interface FirstLoginState {
  tempToken: string;
  user: User;
  /** Mật khẩu mặc định vừa nhập (chỉ giữ trong bộ nhớ cho bước đổi mật khẩu). */
  currentPassword: string;
}

interface AuthState {
  status: 'booting' | 'signedOut' | 'signedIn';
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  notice: SessionNotice | null;
  firstLogin: FirstLoginState | null;
  hydrate: () => Promise<void>;
  signIn: (session: Session) => Promise<void>;
  setTokens: (accessToken: string, refreshToken?: string) => Promise<void>;
  setUser: (user: User) => void;
  startFirstLogin: (state: FirstLoginState) => void;
  signOut: () => Promise<void>;
  /** Bị khóa / hết phiên: dọn phiên và hiện thông báo toàn cục. */
  endSession: (notice: SessionNotice) => Promise<void>;
  clearNotice: () => void;
}

async function persist(session: Session | null) {
  try {
    if (session) await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
    else await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // SecureStore có thể không khả dụng (web/test) — phiên vẫn giữ trong bộ nhớ.
  }
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'booting',
  user: null,
  accessToken: null,
  refreshToken: null,
  notice: null,
  firstLogin: null,

  hydrate: async () => {
    try {
      const raw = await SecureStore.getItemAsync(SESSION_KEY);
      if (raw) {
        const session = JSON.parse(raw) as Session;
        set({ status: 'signedIn', user: session.user, accessToken: session.accessToken, refreshToken: session.refreshToken });
        return;
      }
    } catch {
      // Bỏ qua phiên hỏng.
    }
    set({ status: 'signedOut' });
  },

  signIn: async (session) => {
    set({ status: 'signedIn', user: session.user, accessToken: session.accessToken, refreshToken: session.refreshToken, notice: null, firstLogin: null });
    await persist(session);
  },

  setTokens: async (accessToken, refreshToken) => {
    const { user } = get();
    const nextRefresh = refreshToken ?? get().refreshToken;
    set({ accessToken, refreshToken: nextRefresh });
    if (user && nextRefresh) await persist({ user, accessToken, refreshToken: nextRefresh });
  },

  setUser: (incoming) => {
    const { accessToken, refreshToken, user: current } = get();
    // Cùng tài khoản: gộp (phản hồi /auth/me hay bản rút gọn không làm rơi các trường hồ sơ đã có).
    const user = current && current.id === incoming.id ? { ...current, ...incoming } : incoming;
    set({ user });
    if (accessToken && refreshToken) void persist({ user, accessToken, refreshToken });
  },

  startFirstLogin: (firstLogin) => set({ firstLogin }),

  signOut: async () => {
    set({ status: 'signedOut', user: null, accessToken: null, refreshToken: null, firstLogin: null });
    await persist(null);
  },

  endSession: async (notice) => {
    if (get().status !== 'signedIn' && get().notice) return;
    set({ status: 'signedOut', user: null, accessToken: null, refreshToken: null, notice, firstLogin: null });
    await persist(null);
  },

  clearNotice: () => set({ notice: null }),
}));
