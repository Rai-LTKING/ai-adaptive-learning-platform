/** Đăng nhập thật qua giao diện (chế độ mock) cho từng vai trò, kiểm tra vào đúng khu vực. */
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { realtime } from '@/lib/realtime';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

jest.mock('expo-font', () => ({ useFonts: () => [true, null], isLoaded: () => true, loadAsync: async () => undefined }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-screen-capture', () => ({ preventScreenCaptureAsync: async () => undefined, allowScreenCaptureAsync: async () => undefined }));

jest.setTimeout(60_000);

async function loginAs(demoLabel: string) {
  useAuth.setState({ status: 'booting', user: null, accessToken: null, refreshToken: null, notice: null, firstLogin: null });
  usePrefs.setState({ onboardingSeen: true, biometricEnabled: false });
  await SecureStore.deleteItemAsync('smartlms.session');
  await renderRouter('./src/app', { initialUrl: '/' });
  await act(async () => {
    fireEvent.press(await screen.findByLabelText(`Điền tài khoản mẫu ${demoLabel}`, {}, { timeout: 20_000 }));
  });
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Đăng nhập ngay'));
  });
}

afterEach(() => realtime.disconnect());

describe('login flow (mock mode)', () => {
  it('signs in as admin and lands on the admin overview', async () => {
    await loginAs('Admin');
    expect(await screen.findByText('Sức khỏe dịch vụ', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('ADMIN');
  });

  it('signs in as an instructor', async () => {
    await loginAs('Giảng viên');
    expect(await screen.findByText('Thao tác nhanh', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('INSTRUCTOR');
  });

  it('signs in as a student', async () => {
    await loginAs('Sinh viên');
    expect(await screen.findByText('Việc nên làm tiếp', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('STUDENT');
  });
});
