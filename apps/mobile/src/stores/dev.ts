import { create } from 'zustand';

/** Kịch bản dữ liệu mock để duyệt đủ 4 trạng thái UI trên Expo Go. */
export type MockScenario = 'normal' | 'empty' | 'error' | 'slow' | 'offline';

export const MOCK_SCENARIOS: { value: MockScenario; label: string }[] = [
  { value: 'normal', label: 'Bình thường' },
  { value: 'slow', label: 'Tải chậm' },
  { value: 'empty', label: 'Rỗng' },
  { value: 'error', label: 'Lỗi' },
  { value: 'offline', label: 'Mất mạng' },
];

interface DevState {
  scenario: MockScenario;
  setScenario: (scenario: MockScenario) => void;
}

export const useDevStore = create<DevState>((set) => ({
  scenario: 'normal',
  setScenario: (scenario) => set({ scenario }),
}));
