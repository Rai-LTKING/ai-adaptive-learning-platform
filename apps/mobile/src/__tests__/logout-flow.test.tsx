/**
 * Đăng xuất phải về màn đăng nhập. Lỗi cũ: bấm "Đăng xuất" xong màn hình trắng trơn (màn khởi động `/` không chuyển tiếp).
 */
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { realtime } from '@/lib/realtime';
import { mockAdmin, mockInstructor, mockStudent } from '@/mocks/users';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';
import type { User } from '@/types/auth';

jest.mock('expo-font', () => ({ useFonts: () => [true, null], isLoaded: () => true, loadAsync: async () => undefined }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-screen-capture', () => ({ preventScreenCaptureAsync: async () => undefined, allowScreenCaptureAsync: async () => undefined }));

jest.setTimeout(120_000);

afterEach(() => {
  realtime.disconnect();
});

async function boot(user: User) {
  usePrefs.setState({ onboardingSeen: true });
  useAuth.setState({ status: 'booting', user: null, accessToken: null, refreshToken: null, notice: null, firstLogin: null });
  await SecureStore.setItemAsync('smartlms.session', JSON.stringify({ user, accessToken: `mock-access-${user.id}`, refreshToken: `mock-refresh-${user.id}` }));
  return renderRouter('./src/app', { initialUrl: '/' });
}

it.each([
  ['student', mockStudent, '/profile'],
  ['instructor', mockInstructor, '/profile'],
  ['admin', mockAdmin, '/profile'],
])('signing out as %s lands on the login screen', async (_role, user, profile) => {
  await boot(user);
  await act(async () => {
    router.push(profile as never);
  });
  const logout = await screen.findByText('Đăng xuất', {}, { timeout: 20_000 });
  await fireEvent.press(logout);
  const confirm = await screen.findAllByText('Đăng xuất', {}, { timeout: 20_000 });
  await fireEvent.press(confirm[confirm.length - 1]);
  expect(await screen.findByText('Mật khẩu', {}, { timeout: 20_000 })).toBeTruthy();
  expect(useAuth.getState().status).toBe('signedOut');
});
