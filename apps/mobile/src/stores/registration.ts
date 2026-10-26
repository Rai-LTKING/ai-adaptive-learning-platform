import { create } from 'zustand';

/** Bản nháp đăng ký chỉ giữ trong bộ nhớ (để "Gửi lại mã" gọi lại /auth/register), không lưu xuống máy. */
export interface RegistrationDraft {
  full_name: string;
  email: string;
  password: string;
  role: 'STUDENT' | 'INSTRUCTOR';
}

interface RegistrationState {
  draft: RegistrationDraft | null;
  setDraft: (draft: RegistrationDraft | null) => void;
}

export const useRegistration = create<RegistrationState>((set) => ({
  draft: null,
  setDraft: (draft) => set({ draft }),
}));
