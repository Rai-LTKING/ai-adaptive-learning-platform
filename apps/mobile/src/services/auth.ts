import { lmsApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { mockMutation, mockQuery } from '@/mocks/runtime';
import { mockFirstLoginStudent, mockUserForIdentifier } from '@/mocks/users';
import { useAuth } from '@/stores/auth';
import type { LoginResult, Role, Session, User } from '@/types/auth';

interface RawLogin {
  requireFirstLoginSetup?: boolean;
  tempToken?: string;
  user?: User;
  accessToken?: string;
  refreshToken?: string;
  tokens?: { accessToken: string; refreshToken: string };
}

/** Chuẩn hóa phản hồi /auth/login (khi cần thiết lập lần đầu, backend trả ở cấp ngoài, không có `data`). */
export function parseLoginResponse(raw: RawLogin): LoginResult {
  if (raw.requireFirstLoginSetup && raw.tempToken && raw.user) {
    return { kind: 'FIRST_LOGIN', tempToken: raw.tempToken, user: raw.user };
  }
  const accessToken = raw.tokens?.accessToken ?? raw.accessToken;
  const refreshToken = raw.tokens?.refreshToken ?? raw.refreshToken;
  if (!raw.user || !accessToken || !refreshToken) throw new ApiError('Phản hồi đăng nhập không hợp lệ.', 500, 'BAD_LOGIN_RESPONSE');
  return { kind: 'SESSION', session: { user: raw.user, accessToken, refreshToken } };
}

const mockSession = (user: User): Session => ({ user, accessToken: `mock-access-${user.id}`, refreshToken: `mock-refresh-${user.id}` });

export const authService = {
  login: async (identifier: string, password: string): Promise<LoginResult> => {
    if (config.useMock) {
      return mockMutation(() => {
        const user = mockUserForIdentifier(identifier);
        if (!user || password.length < 8) throw new ApiError('Thông tin đăng nhập hoặc mật khẩu không chính xác.', 401);
        if (identifier.trim().toLowerCase().startsWith('locked')) throw new ApiError('Tài khoản đã bị khóa.', 403, 'ACCOUNT_LOCKED');
        if (user.must_change_password) return { kind: 'FIRST_LOGIN', tempToken: 'mock-temp', user } as LoginResult;
        return { kind: 'SESSION', session: mockSession(user) } as LoginResult;
      });
    }
    return parseLoginResponse(await lmsApi.post<RawLogin>('/auth/login', { identifier: identifier.trim(), password }, { auth: false }));
  },

  /** Bước 1 đăng ký (gửi OTP). Gọi lại để "Gửi lại mã" — backend có thời gian chờ (429). */
  register: async (input: { full_name: string; email: string; password: string; role: Exclude<Role, 'ADMIN'> }) => {
    if (config.useMock) return mockMutation(() => ({ email: input.email.trim().toLowerCase() }));
    await lmsApi.post('/auth/register', { ...input, email: input.email.trim().toLowerCase() }, { auth: false });
    return { email: input.email.trim().toLowerCase() };
  },

  verifyRegistration: async (email: string, otp: string): Promise<Session> => {
    if (config.useMock) {
      return mockMutation(() => {
        if (otp !== '123456') throw new ApiError('Mã OTP không đúng hoặc đã hết hạn. (Mock: dùng 123456)', 400);
        return mockSession({ ...mockUserForIdentifier(email)!, email });
      });
    }
    const data = await lmsApi.post<{ user: User; accessToken: string; refreshToken: string }>('/auth/verify-otp', { email, otp, purpose: 'REGISTRATION' }, { auth: false });
    return { user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken };
  },

  forgotRequest: async (email: string) => {
    if (config.useMock) return mockMutation(() => true);
    await lmsApi.post('/auth/forgot-password/request-otp', { email: email.trim().toLowerCase() }, { auth: false });
    return true;
  },

  forgotReset: async (email: string, otp: string, newPassword: string) => {
    if (config.useMock) {
      return mockMutation(() => {
        if (otp !== '123456') throw new ApiError('Mã OTP không đúng hoặc đã hết hạn. (Mock: dùng 123456)', 400);
        return true;
      });
    }
    await lmsApi.post('/auth/forgot-password/reset', { email: email.trim().toLowerCase(), otp, newPassword }, { auth: false });
    return true;
  },

  firstLoginChangePassword: async (tempToken: string, currentPassword: string, newPassword: string) => {
    if (config.useMock) return mockMutation(() => true);
    await lmsApi.post('/auth/first-login/change-password', { currentPassword, newPassword }, { token: tempToken });
    return true;
  },

  firstLoginSendOtp: async (tempToken: string, email: string) => {
    if (config.useMock) return mockMutation(() => true);
    await lmsApi.post('/auth/first-login/send-otp', { email: email.trim().toLowerCase() }, { token: tempToken });
    return true;
  },

  firstLoginVerify: async (tempToken: string, email: string, otp: string): Promise<Session> => {
    if (config.useMock) {
      return mockMutation(() => {
        if (otp !== '123456') throw new ApiError('Mã OTP không đúng hoặc đã hết hạn. (Mock: dùng 123456)', 400);
        return mockSession({ ...mockFirstLoginStudent, email, must_change_password: false, first_login_completed: true });
      });
    }
    const raw = await lmsApi.post<RawLogin>('/auth/first-login/verify-otp', { email: email.trim().toLowerCase(), otp }, { token: tempToken });
    const parsed = parseLoginResponse(raw);
    if (parsed.kind !== 'SESSION') throw new ApiError('Chưa hoàn tất thiết lập tài khoản.', 400);
    return parsed.session;
  },

  /** Kiểm tra phiên định kỳ: phát hiện khóa tài khoản / đổi vai trò. */
  me: async (): Promise<User> => {
    if (config.useMock) return mockQuery(() => useAuth.getState().user as User);
    const data = await lmsApi.get<{ user: User }>('/auth/me');
    return data.user;
  },

  changePassword: async (currentPassword: string, newPassword: string) => {
    if (config.useMock) return mockMutation(() => true);
    await lmsApi.put('/auth/change-password', { currentPassword, newPassword });
    return true;
  },

  updateProfile: async (patch: Partial<User>): Promise<User> => {
    if (config.useMock) return mockMutation(() => ({ ...(useAuth.getState().user as User), ...patch }));
    const data = await lmsApi.put<{ profile?: User; user?: User }>('/auth/profile', patch);
    return { ...(useAuth.getState().user as User), ...(data.user ?? data.profile) };
  },

  /** Đăng nhập lại bằng refresh token đã lưu (sinh trắc học). */
  refreshWith: async (refreshToken: string): Promise<string> => {
    if (config.useMock) return mockMutation(() => 'mock-access-biometric');
    const data = await lmsApi.post<{ accessToken: string }>('/auth/refresh', { refreshToken }, { auth: false });
    return data.accessToken;
  },
};
