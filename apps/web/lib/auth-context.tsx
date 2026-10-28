'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, AlertTriangle, TimerReset } from 'lucide-react';
import { fetchApi, API_BASE_URL } from './api';
import { authorizedFetch, storeTokens } from './session';

export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';

export interface User {
  id: string;
  email?: string | null;
  student_code?: string | null;
  instructor_code?: string | null;
  full_name: string;
  role: Role;
  avatar_url?: string | null;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  address?: string | null;
  department?: string | null;
  academic_title?: string | null;
  specialization?: string | null;
  bio?: string | null;
  is_verified?: boolean;
  instructor_status?: string | null;
  major?: string | null;
  class_name?: string | null;
  must_change_password?: boolean;
  first_login_completed?: boolean;
  last_login_at?: string | null;
  student?: {
    id: string;
    student_code: string;
    major?: string | null;
    class_name?: string | null;
  } | null;
  instructor?: {
    id: string;
    instructor_code: string;
    department?: string | null;
    academic_title?: string | null;
    specialization?: string | null;
    bio?: string | null;
  } | null;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  role: Role;
  avatar_url?: string;
}

export interface LoginResult {
  requireFirstLoginSetup?: boolean;
  tempToken?: string;
  user?: User;
  role?: Role;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<LoginResult>;
  register: (payload: RegisterPayload) => Promise<{
    requireOtp: boolean;
    email: string;
    role: Role;
    message: string;
  }>;
  verifyRegistrationOtp: (email: string, otp: string) => Promise<User>;
  verifyOtp: (data: { email: string; otp: string; purpose?: string }) => Promise<User>;
  resendOtp: (email: string, purpose?: string) => Promise<string>;
  firstLoginChangePassword: (currentPassword: string, newPassword: string, tempToken?: string) => Promise<void>;
  firstLoginSendOtp: (email: string, tempToken?: string) => Promise<string>;
  firstLoginVerifyOtp: (email: string, otp: string, tempToken?: string) => Promise<User>;
  requestPasswordResetOtp: (email: string) => Promise<string>;
  resetPasswordWithOtp: (email: string, otp: string, newPassword: string) => Promise<string>;
  updateProfile: (data: Partial<User>) => Promise<User>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
  logout: (redirectUrl?: string | false) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [mounted, setMounted] = useState(false);

  const handleAccountLocked = (reason?: string) => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
      sessionStorage.removeItem('lms_temp_token');
    }
    setUser(null);
    setToken(null);
    setLockedReason(reason || 'Tài khoản của bạn đã bị tạm khóa bởi Quản trị viên hệ thống.');
  };

  // Access token ngắn hạn được đổi tự động bằng refresh token (lib/session.ts, tối đa 7 ngày, dùng một lần).
  // Khi refresh thất bại hoặc phiên bị thu hồi (đặt lại mật khẩu, khóa…), tab đang mở được báo hết phiên
  // thay vì lặng lẽ lỗi mọi request trong khi giao diện vẫn như đang đăng nhập.
  const handleSessionExpired = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
      localStorage.removeItem('lms_user');
      sessionStorage.removeItem('lms_temp_token');
      sessionStorage.removeItem('lms_temp_user');
    }
    setUser(null);
    setToken(null);
    setSessionExpired(true);
  };

  const refreshUser = async () => {
    const savedToken = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
    if (!savedToken) {
      setUser(null);
      setToken(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await fetchApi('/auth/profile');
      if (res.success && res.data.profile) {
        setUser(res.data.profile);
        setToken(savedToken);
      } else {
        logout();
      }
    } catch (e: any) {
      if (e.message?.includes('khóa') || e.message?.includes('locked')) {
        handleAccountLocked(e.message);
      } else if (e.message === 'Token không hợp lệ hoặc đã hết hạn.') {
        handleSessionExpired();
      } else {
        logout();
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    // F5: hiện ngay hồ sơ đã lưu (nếu còn token) để header/trang không nháy về trạng thái "chưa đăng nhập",
    // rồi xác thực lại ở nền — token sai/hết hạn thì refreshUser vẫn đăng xuất như trước.
    try {
      const savedToken = localStorage.getItem('lms_token');
      const cached = localStorage.getItem('lms_user');
      if (savedToken && cached) {
        setUser(JSON.parse(cached));
        setToken(savedToken);
        setIsLoading(false);
      }
    } catch {
      /* bản lưu hỏng hoặc bộ nhớ bị chặn: chờ xác thực như bình thường */
    }
    refreshUser();
  }, []);

  // Giữ bản hồ sơ gần nhất cho lần tải trang sau (xóa khi đăng xuất).
  useEffect(() => {
    if (!mounted) return;
    try {
      if (user) localStorage.setItem('lms_user', JSON.stringify(user));
    } catch {
      /* bộ nhớ đầy/bị chặn: bỏ qua, lần sau chỉ chậm hơn một chút */
    }
  }, [user, mounted]);

  useEffect(() => {
    const onLockedEvent = (e: any) => {
      handleAccountLocked(e.detail?.reason);
    };
    window.addEventListener('lms:account_locked', onLockedEvent);
    return () => window.removeEventListener('lms:account_locked', onLockedEvent);
  }, []);

  // Fired by fetchApi/fetchCollabApi (REST 403 "token expired") and the collab socket's
  // connect_error (same check) — an already-open tab whose token expired mid-session gets
  // funneled through the same forced-re-login flow as a fresh page load with a stale token.
  useEffect(() => {
    const onSessionExpired = () => handleSessionExpired();
    window.addEventListener('lms:session_expired', onSessionExpired);
    return () => window.removeEventListener('lms:session_expired', onSessionExpired);
  }, []);

  // Heartbeat check lock status
  useEffect(() => {
    if (!token && !user) return;

    const checkLockStatus = async () => {
      const savedToken = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
      if (!savedToken) return;

      try {
        // authorizedFetch tự đổi refresh token khi access token hết hạn và báo hết phiên nếu không đổi được.
        const res = await authorizedFetch(`${API_BASE_URL}/auth/me`, { headers: { 'Content-Type': 'application/json' } });
        const data = await res.json();
        if (res.status === 403 && data.code === 'ACCOUNT_LOCKED') {
          handleAccountLocked(data.lock_reason || data.message);
        }
      } catch (err) {
        // Network error, ignore
      }
    };

    // Không poll định kỳ nữa (trước đây 5 giây/tab): khóa/thu hồi phiên được đẩy qua socket (`session_revoked`),
    // còn khi quay lại tab sau một lúc thì kiểm tra tối đa 1 lần/phút.
    let lastCheck = 0;
    const checkWhenBack = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 60_000) return;
      lastCheck = Date.now();
      void checkLockStatus();
    };
    window.addEventListener('focus', checkWhenBack);
    document.addEventListener('visibilitychange', checkWhenBack);

    return () => {
      window.removeEventListener('focus', checkWhenBack);
      document.removeEventListener('visibilitychange', checkWhenBack);
    };
  }, [token, user]);

  const saveAuthSession = (accessToken: string, refreshToken: string, userData: User) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('lms_token', accessToken);
      localStorage.setItem('lms_refresh', refreshToken);
      sessionStorage.removeItem('lms_temp_token');
    }
    setUser(userData);
    setToken(accessToken);
  };

  const login = async (identifier: string, password: string): Promise<LoginResult> => {
    const res = await fetchApi('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });

    if (res.requireFirstLoginSetup) {
      if (typeof window !== 'undefined' && res.tempToken) {
        sessionStorage.setItem('lms_temp_token', res.tempToken);
        sessionStorage.setItem('lms_temp_user', JSON.stringify(res.user));
      }
      return {
        requireFirstLoginSetup: true,
        tempToken: res.tempToken,
        user: res.user,
        role: res.user?.role,
        message: res.message,
      };
    }

    const accessToken = res.data?.tokens?.accessToken || res.data?.accessToken;
    const refreshToken = res.data?.tokens?.refreshToken || res.data?.refreshToken;

    if (res.success && accessToken) {
      saveAuthSession(accessToken, refreshToken, res.data.user);
      return {
        requireFirstLoginSetup: false,
        user: res.data.user,
        role: res.data.user.role,
        message: res.message,
      };
    }

    throw new Error(res.message || 'Đăng nhập không thành công');
  };

  const register = async (payload: RegisterPayload) => {
    const res = await fetchApi('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    return {
      requireOtp: res.requireOtp,
      email: res.email,
      role: res.role,
      message: res.message,
    };
  };

  const verifyRegistrationOtp = async (email: string, otp: string): Promise<User> => {
    const res = await fetchApi('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp, purpose: 'REGISTRATION' }),
    });

    if (res.success && res.data?.accessToken) {
      saveAuthSession(res.data.accessToken, res.data.refreshToken, res.data.user);
      return res.data.user;
    }

    throw new Error(res.message || 'Xác thực OTP thất bại');
  };

  const verifyOtp = async ({ email, otp, purpose = 'REGISTRATION' }: { email: string; otp: string; purpose?: string }): Promise<User> => {
    const res = await fetchApi('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp, purpose }),
    });

    if (res.success && res.data?.accessToken) {
      saveAuthSession(res.data.accessToken, res.data.refreshToken, res.data.user);
      return res.data.user;
    }

    throw new Error(res.message || 'Xác thực OTP thất bại');
  };

  const resendOtp = async (email: string, purpose: string = 'REGISTRATION'): Promise<string> => {
    const res = await fetchApi('/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    });
    if (res.success) {
      return res.message || 'Mã OTP mới đã được gửi thành công.';
    }
    throw new Error(res.message || 'Không thể gửi lại OTP');
  };

  const firstLoginChangePassword = async (currentPassword: string, newPassword: string, tempToken?: string) => {
    const tokenToUse = tempToken || (typeof window !== 'undefined' ? sessionStorage.getItem('lms_temp_token') : null);
    const res = await fetch(`${API_BASE_URL}/auth/first-login/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenToUse}`,
      },
      body: JSON.stringify({ currentPassword, newPassword, tempToken: tokenToUse }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Không thể đổi mật khẩu');
    }
  };

  const firstLoginSendOtp = async (email: string, tempToken?: string): Promise<string> => {
    const tokenToUse = tempToken || (typeof window !== 'undefined' ? sessionStorage.getItem('lms_temp_token') : null);
    const res = await fetch(`${API_BASE_URL}/auth/first-login/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenToUse}`,
      },
      body: JSON.stringify({ email, tempToken: tokenToUse }),
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Không thể gửi mã OTP');
    }
    return data.message;
  };

  const firstLoginVerifyOtp = async (email: string, otp: string, tempToken?: string): Promise<User> => {
    const tokenToUse = tempToken || (typeof window !== 'undefined' ? sessionStorage.getItem('lms_temp_token') : null);
    const res = await fetch(`${API_BASE_URL}/auth/first-login/verify-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenToUse}`,
      },
      body: JSON.stringify({ email, otp, tempToken: tokenToUse }),
    });
    const data = await res.json();
    if (!data.success || !data.data?.accessToken) {
      throw new Error(data.message || 'Xác thực mã OTP thất bại');
    }

    saveAuthSession(data.data.accessToken, data.data.refreshToken, data.data.user);
    return data.data.user;
  };

  const requestPasswordResetOtp = async (email: string): Promise<string> => {
    const res = await fetchApi('/auth/forgot-password/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    if (!res.success) {
      throw new Error(res.message || 'Không thể gửi yêu cầu đặt lại mật khẩu');
    }
    return res.message;
  };

  const resetPasswordWithOtp = async (email: string, otp: string, newPassword: string): Promise<string> => {
    const res = await fetchApi('/auth/forgot-password/reset', {
      method: 'POST',
      body: JSON.stringify({ email, otp, newPassword }),
    });
    if (!res.success) {
      throw new Error(res.message || 'Không thể đặt lại mật khẩu');
    }
    return res.message;
  };

  const updateProfile = async (data: Partial<User>): Promise<User> => {
    const res = await fetchApi('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    if (!res.success) {
      throw new Error(res.message || 'Không thể cập nhật hồ sơ');
    }
    setUser(res.data.profile);
    return res.data.profile;
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<string> => {
    const res = await fetchApi('/auth/change-password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.success) {
      throw new Error(res.message || 'Không thể đổi mật khẩu');
    }
    // Đổi mật khẩu thu hồi mọi phiên cũ; máy chủ cấp phiên mới cho tab này.
    if (res.data?.accessToken) {
      storeTokens(res.data.accessToken, res.data.refreshToken);
      setToken(res.data.accessToken);
    }
    return res.message;
  };

  const logout = (redirectUrl?: string | false) => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
      localStorage.removeItem('lms_user');
      sessionStorage.removeItem('lms_temp_token');
      sessionStorage.removeItem('lms_temp_user');
      sessionStorage.clear();
    }
    if (redirectUrl !== false && typeof window !== 'undefined') {
      // Chuyển trang bằng tải lại toàn bộ: giữ nguyên user trong state cho tới khi trang cũ đóng, nếu không các trang
      // có kiểm tra quyền (admin, giảng viên...) kịp vẽ lại màn "không có quyền truy cập" trước khi rời đi.
      window.location.href = redirectUrl || '/';
      return;
    }
    setUser(null);
    setToken(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        verifyRegistrationOtp,
        verifyOtp,
        resendOtp,
        firstLoginChangePassword,
        firstLoginSendOtp,
        firstLoginVerifyOtp,
        requestPasswordResetOtp,
        resetPasswordWithOtp,
        updateProfile,
        changePassword,
        logout,
        refreshUser,
      }}
    >
      {children}

      {/* Global Account Locked Modal — overlay-esc: blocking (phải đăng nhập lại, không đóng bằng Esc) */}
      {mounted && lockedReason && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div role="alertdialog" aria-modal="true" className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-pop border border-red-100 text-center animate-pop">
            <div className="w-16 h-16 rounded-3xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-red-50/50 shadow-inner">
              <Lock className="w-8 h-8 text-red-600" />
            </div>

            <div className="inline-block px-3 py-1 rounded-full bg-red-100 text-red-800 text-xs font-bold mb-2 border border-red-200">
              Tài Khoản Đã Bị Khóa
            </div>

            <h3 className="text-xl font-bold text-slate-900 mb-2">
              Phiên Đăng Nhập Đã Bị Chấm Dứt
            </h3>

            <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-4 my-4 text-left">
              <div className="text-xs font-bold text-amber-900 mb-1 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                Lý do khóa từ Quản trị viên:
              </div>
              <p className="text-xs text-amber-800 font-medium leading-relaxed">
                {lockedReason}
              </p>
            </div>

            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              Tài khoản của bạn đã bị tạm khóa bởi Ban Quản trị hệ thống. Bạn đã bị đăng xuất và không thể tiếp tục phiên thao tác. Vui lòng liên hệ hỗ trợ để được giải quyết.
            </p>

            <button
              type="button"
              onClick={() => {
                setLockedReason(null);
                window.location.href = '/login';
              }}
              className="w-full py-3 px-4 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-lg shadow-red-500/25 transition-ui"
            >
              Đã Hiểu & Quay Về Trang Đăng Nhập
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Global Session Expired Modal — expired/invalid token, distinct from account-locked */}
      {mounted && sessionExpired && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          <div role="alertdialog" aria-modal="true" className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-pop border border-amber-100 text-center animate-pop">
            <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-amber-50/50 shadow-inner">
              <TimerReset className="w-8 h-8 text-amber-600" />
            </div>

            <div className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold mb-2 border border-amber-200">
              Phiên Đăng Nhập Đã Hết Hạn
            </div>

            <h3 className="text-xl font-bold text-slate-900 mb-2">
              Vui Lòng Đăng Nhập Lại
            </h3>

            <p className="text-xs text-slate-500 mb-6 leading-relaxed">
              Bạn đã không hoạt động trong một thời gian dài nên phiên đăng nhập đã hết hạn. Vì lý do bảo mật, vui lòng đăng nhập lại để tiếp tục.
            </p>

            <button
              type="button"
              onClick={() => {
                setSessionExpired(false);
                window.location.href = '/login';
              }}
              className="w-full py-3 px-4 bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-lg shadow-brand-500/25 transition-ui"
            >
              Đăng Nhập Lại
            </button>
          </div>
        </div>,
        document.body
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
