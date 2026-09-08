'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, AlertTriangle } from 'lucide-react';
import { fetchApi, API_BASE_URL } from './api';

export type Role = 'ADMIN' | 'INSTRUCTOR' | 'STUDENT';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  avatar_url?: string;
  is_verified?: boolean;
  instructor_status?: string | null;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  role: Role;
  admin_secret_key?: string;
}

export interface VerifyOtpPayload {
  email: string;
  otp: string;
  purpose: 'REGISTRATION' | 'LOGIN';
  tempToken?: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string, expectedRole?: Role) => Promise<{
    requireOtp: boolean;
    email?: string;
    tempToken?: string;
    role?: Role;
    message?: string;
  }>;
  register: (payload: RegisterPayload) => Promise<{
    requireOtp: boolean;
    email: string;
    role: Role;
    message: string;
  }>;
  verifyOtp: (payload: VerifyOtpPayload) => Promise<User>;
  resendOtp: (email: string, purpose: 'REGISTRATION' | 'LOGIN') => Promise<string>;
  quickLogin: (role: Role) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  const handleAccountLocked = (reason?: string) => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
    }
    setUser(null);
    setToken(null);
    setLockedReason(reason || 'Tài khoản của bạn đã bị tạm khóa bởi Quản trị viên hệ thống.');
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
      const res = await fetchApi('/auth/me');
      if (res.success && res.data.user) {
        setUser(res.data.user);
        setToken(savedToken);
      } else {
        logout();
      }
    } catch (e: any) {
      if (e.message?.includes('khóa') || e.message?.includes('locked')) {
        handleAccountLocked(e.message);
      } else {
        logout();
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    refreshUser();
  }, []);

  // Lắng nghe sự kiện tài khoản bị khóa từ fetchApi
  useEffect(() => {
    const onLockedEvent = (e: any) => {
      handleAccountLocked(e.detail?.reason);
    };
    window.addEventListener('lms:account_locked', onLockedEvent);
    return () => window.removeEventListener('lms:account_locked', onLockedEvent);
  }, []);

  // Kiểm tra định kỳ (heartbeat) trạng thái tài khoản đang đăng nhập
  useEffect(() => {
    if (!token && !user) return;

    const checkLockStatus = async () => {
      const savedToken = typeof window !== 'undefined' ? localStorage.getItem('lms_token') : null;
      if (!savedToken) return;

      try {
        const res = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: {
            'Authorization': `Bearer ${savedToken}`,
            'Content-Type': 'application/json',
          },
        });
        const data = await res.json();
        if (res.status === 403 && data.code === 'ACCOUNT_LOCKED') {
          handleAccountLocked(data.lock_reason || data.message);
        }
      } catch (err) {
        // Network error, ignore
      }
    };

    const interval = setInterval(checkLockStatus, 3000);
    const onFocus = () => checkLockStatus();
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [token, user]);

  const saveAuthSession = (accessToken: string, refreshToken: string, userData: User) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('lms_token', accessToken);
      localStorage.setItem('lms_refresh', refreshToken);
    }
    setUser(userData);
    setToken(accessToken);
  };

  const login = async (email: string, password: string, expectedRole?: Role) => {
    const res = await fetchApi('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, expectedRole }),
    });

    if (res.requireOtp) {
      return {
        requireOtp: true,
        email: res.email,
        tempToken: res.tempToken,
        role: res.role,
        message: res.message,
      };
    }

    const accessToken = res.data?.tokens?.accessToken || res.data?.accessToken;
    const refreshToken = res.data?.tokens?.refreshToken || res.data?.refreshToken;

    if (res.success && accessToken) {
      saveAuthSession(accessToken, refreshToken, res.data.user);
      return {
        requireOtp: false,
        email: res.data.user.email,
        role: res.data.user.role,
        user: res.data.user,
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

  const verifyOtp = async (payload: VerifyOtpPayload): Promise<User> => {
    const res = await fetchApi('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (res.success && res.data?.accessToken) {
      saveAuthSession(res.data.accessToken, res.data.refreshToken, res.data.user);
      return res.data.user;
    }

    throw new Error(res.message || 'Xác thực OTP thất bại');
  };

  const resendOtp = async (email: string, purpose: 'REGISTRATION' | 'LOGIN'): Promise<string> => {
    const res = await fetchApi('/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    });

    return res.message || 'Mã OTP mới đã được gửi vào email.';
  };

  const quickLogin = async (role: Role): Promise<User> => {
    const res = await fetchApi('/auth/quick-login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });

    if (res.success && res.data?.accessToken) {
      saveAuthSession(res.data.accessToken, res.data.refreshToken, res.data.user);
      return res.data.user;
    }

    throw new Error(res.message || 'Đăng nhập thử nghiệm thất bại');
  };

  const logout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('lms_token');
      localStorage.removeItem('lms_refresh');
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
        verifyOtp,
        resendOtp,
        quickLogin,
        logout,
        refreshUser,
      }}
    >
      {children}

      {/* GLOBAL ACCOUNT LOCKED POPUP MODAL (CENTERED ON SCREEN) */}
      {mounted && lockedReason && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-red-100 text-center animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-3xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 ring-8 ring-red-50/50 shadow-inner">
              <Lock className="w-8 h-8 text-red-600" />
            </div>

            <div className="inline-block px-3 py-1 rounded-full bg-red-100 text-red-800 text-[11px] font-extrabold uppercase tracking-wider mb-2 border border-red-200">
              Tài Khoản Đã Bị Khóa
            </div>

            <h3 className="text-xl font-extrabold text-slate-900 mb-2">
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
              className="w-full py-3 px-4 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-lg shadow-red-500/25 transition-all"
            >
              Đã Hiểu & Quay Về Trang Đăng Nhập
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
