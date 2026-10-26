import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ThemePreference = 'system' | 'light' | 'dark';

interface PrefsState {
  theme: ThemePreference;
  onboardingSeen: boolean;
  biometricEnabled: boolean;
  pushEnabled: boolean;
  setTheme: (theme: ThemePreference) => void;
  markOnboardingSeen: () => void;
  setBiometricEnabled: (enabled: boolean) => void;
  setPushEnabled: (enabled: boolean) => void;
}

/** Tùy chọn cá nhân trên máy (không phải dữ liệu bí mật). */
export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      // Mặc định Sáng như bản web; người dùng đổi Tối/Tự động trong tab Tôi hoặc nút ☀️/🌙 ở đầu trang.
      theme: 'light',
      onboardingSeen: false,
      biometricEnabled: false,
      pushEnabled: true,
      setTheme: (theme) => set({ theme }),
      markOnboardingSeen: () => set({ onboardingSeen: true }),
      setBiometricEnabled: (biometricEnabled) => set({ biometricEnabled }),
      setPushEnabled: (pushEnabled) => set({ pushEnabled }),
    }),
    {
      name: 'smartlms.prefs',
      storage: createJSONStorage(() => AsyncStorage),
      // v1: đổi mặc định từ "theo hệ thống" sang "Sáng" cho người đã cài bản cũ.
      version: 1,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<PrefsState>;
        return (version < 1 ? { ...state, theme: 'light' } : state) as PrefsState;
      },
    },
  ),
);
