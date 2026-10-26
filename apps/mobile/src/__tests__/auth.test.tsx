import { render, screen } from '@testing-library/react-native';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { lmsApi } from '@/lib/api/client';
import { SESSION_EXPIRED_MESSAGE } from '@/lib/api/errors';
import { formatCountdown, identifierKind, isEmail, isStrongPassword, passwordRules, passwordStrength, validateIdentifier, validateOtp } from '@/lib/validation';
import { mockUserForIdentifier } from '@/mocks/users';
import { parseLoginResponse } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import type { User } from '@/types/auth';

const user: User = { id: 'u1', email: 'a@b.vn', full_name: 'A', role: 'STUDENT' };

describe('validation', () => {
  it('matches the backend strong-password rule', () => {
    expect(isStrongPassword('Matkhau@123')).toBe(true);
    expect(isStrongPassword('matkhau@123')).toBe(false);
    expect(isStrongPassword('Matkhau123')).toBe(false);
    expect(passwordRules('Ab1!').find((r) => r.id === 'length')?.ok).toBe(false);
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('Matkhau@123')).toBe(4);
  });

  it('recognises the three kinds of login identifier', () => {
    expect(identifierKind('sv@iuh.edu.vn')).toBe('EMAIL');
    expect(identifierKind('22692271')).toBe('STUDENT_CODE');
    expect(identifierKind('gv202601')).toBe('INSTRUCTOR_CODE');
    expect(validateIdentifier('')).toMatch(/mã giảng viên/);
    expect(validateIdentifier('abc@')).toMatch(/Email/);
    expect(validateIdentifier('GV202601')).toBeNull();
  });

  it('validates email, OTP and countdown formatting', () => {
    expect(isEmail('ten@iuh.edu.vn')).toBe(true);
    expect(isEmail('ten@iuh')).toBe(false);
    expect(validateOtp('12345')).not.toBeNull();
    expect(validateOtp('123456')).toBeNull();
    expect(formatCountdown(300)).toBe('5:00');
    expect(formatCountdown(59)).toBe('0:59');
    expect(formatCountdown(-4)).toBe('0:00');
  });
});

describe('login response parsing', () => {
  it('reads the session from data.tokens', () => {
    const result = parseLoginResponse({ user, tokens: { accessToken: 'a', refreshToken: 'r' } });
    expect(result).toEqual({ kind: 'SESSION', session: { user, accessToken: 'a', refreshToken: 'r' } });
  });

  it('detects the first-login setup flow (top-level, no data envelope)', () => {
    const result = parseLoginResponse({ requireFirstLoginSetup: true, tempToken: 't', user });
    expect(result).toEqual({ kind: 'FIRST_LOGIN', tempToken: 't', user });
  });

  it('rejects incomplete responses', () => {
    expect(() => parseLoginResponse({ user })).toThrow();
  });

  it('mock sign-in picks a role from the identifier', () => {
    expect(mockUserForIdentifier('GV202601')?.role).toBe('INSTRUCTOR');
    // Trùng tài khoản seed của backend & nút "Điền mẫu" của web.
    expect(mockUserForIdentifier('admin@lms.edu.vn')?.role).toBe('ADMIN');
    expect(mockUserForIdentifier('giangvien@lms.edu.vn')?.role).toBe('INSTRUCTOR');
    expect(mockUserForIdentifier('22692271')?.role).toBe('STUDENT');
    expect(mockUserForIdentifier('22692272')?.must_change_password).toBe(true);
    expect(mockUserForIdentifier('gvmoi@lms.edu.vn')?.instructor_status).toBe('PENDING');
    // Email @iuh.edu.vn của bản trước vẫn dùng được.
    expect(mockUserForIdentifier('admin@iuh.edu.vn')?.role).toBe('ADMIN');
    expect(mockUserForIdentifier('gv@iuh.edu.vn')?.role).toBe('INSTRUCTOR');
    expect(mockUserForIdentifier('22690001')?.must_change_password).toBe(true);
    expect(mockUserForIdentifier('')).toBeNull();
  });
});

describe('session store', () => {
  beforeEach(async () => {
    await useAuth.getState().signOut();
    useAuth.getState().clearNotice();
  });

  it('persists and restores the session', async () => {
    await useAuth.getState().signIn({ user, accessToken: 'a', refreshToken: 'r' });
    useAuth.setState({ status: 'booting', user: null, accessToken: null, refreshToken: null });
    await useAuth.getState().hydrate();
    expect(useAuth.getState()).toMatchObject({ status: 'signedIn', accessToken: 'a', refreshToken: 'r' });
  });

  it('ends the session with a lock notice', async () => {
    await useAuth.getState().signIn({ user, accessToken: 'a', refreshToken: 'r' });
    await useAuth.getState().endSession({ kind: 'LOCKED', reason: 'Vi phạm' });
    expect(useAuth.getState()).toMatchObject({ status: 'signedOut', accessToken: null, notice: { kind: 'LOCKED', reason: 'Vi phạm' } });
  });
});

describe('api client token refresh', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const response = (status: number, body: unknown) => ({ ok: status < 400, status, text: async () => JSON.stringify(body), json: async () => body }) as unknown as Response;

  it('refreshes once on an expired token and retries the request', async () => {
    await useAuth.getState().signIn({ user, accessToken: 'old', refreshToken: 'r' });
    const calls: string[] = [];
    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url} ${(init?.headers as Record<string, string>)?.Authorization ?? ''}`);
      if (url.endsWith('/auth/refresh')) return response(200, { success: true, data: { accessToken: 'new' } });
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      return auth === 'Bearer new' ? response(200, { success: true, data: { ok: true } }) : response(403, { success: false, message: SESSION_EXPIRED_MESSAGE });
    }) as unknown as typeof fetch;

    await expect(lmsApi.get('/courses')).resolves.toEqual({ ok: true });
    expect(useAuth.getState().accessToken).toBe('new');
    expect(calls.filter((c) => c.includes('/auth/refresh'))).toHaveLength(1);
  });

  it('signs out with an EXPIRED notice when refresh fails', async () => {
    await useAuth.getState().signIn({ user, accessToken: 'old', refreshToken: 'r' });
    globalThis.fetch = jest.fn(async (url: string) =>
      url.endsWith('/auth/refresh') ? response(401, { success: false }) : response(403, { success: false, message: SESSION_EXPIRED_MESSAGE }),
    ) as unknown as typeof fetch;
    await expect(lmsApi.get('/courses')).rejects.toBeTruthy();
    expect(useAuth.getState()).toMatchObject({ status: 'signedOut', notice: { kind: 'EXPIRED' } });
  });

  it('ends the session with the server lock reason', async () => {
    await useAuth.getState().signIn({ user, accessToken: 'a', refreshToken: 'r' });
    globalThis.fetch = jest.fn(async () => response(403, { success: false, code: 'ACCOUNT_LOCKED', lock_reason: 'Gian lận' })) as unknown as typeof fetch;
    await expect(lmsApi.get('/courses')).rejects.toBeTruthy();
    expect(useAuth.getState().notice).toEqual({ kind: 'LOCKED', reason: 'Gian lận' });
  });
});

describe('PasswordChecklist', () => {
  it('lists every rule so users see what is missing', async () => {
    await render(<PasswordChecklist password="abc" />);
    expect(screen.getByText('Ít nhất 8 ký tự')).toBeTruthy();
    expect(screen.getByText('Có ký tự đặc biệt (!@#…)')).toBeTruthy();
  });
});
