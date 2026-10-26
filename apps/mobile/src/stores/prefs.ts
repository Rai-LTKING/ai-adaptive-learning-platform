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
      theme: 'system',
      onboardingSeen: false,
      biometricEnabled: false,
      pushEnabled: true,
      setTheme: (theme) => set({ theme }),
      markOnboardingSeen: () => set({ onboardingSeen: true }),
      setBiometricEnabled: (biometricEnabled) => set({ biometricEnabled }),
      setPushEnabled: (pushEnabled) => set({ pushEnabled }),
    }),
    { name: 'smartlms.prefs', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
