'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { fetchApi } from './api';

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
    } catch (e) {
      logout();
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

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
