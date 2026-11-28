/** Đăng nhập thật qua giao diện (chế độ mock) cho từng vai trò, kiểm tra vào đúng khu vực. */
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { realtime } from '@/lib/realtime';
import { DEMO_LOGINS } from '@/mocks/users';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

jest.mock('expo-font', () => ({ useFonts: () => [true, null], isLoaded: () => true, loadAsync: async () => undefined }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-screen-capture', () => ({ preventScreenCaptureAsync: async () => undefined, allowScreenCaptureAsync: async () => undefined }));

jest.setTimeout(60_000);

/** Màn đăng nhập không còn nút "Điền mẫu", nên gõ thẳng tài khoản seed vào form như người dùng thật. */
async function loginAs(account: keyof typeof DEMO_LOGINS) {
  const { identifier, password } = DEMO_LOGINS[account];
  useAuth.setState({ status: 'booting', user: null, accessToken: null, refreshToken: null, notice: null, firstLogin: null });
  usePrefs.setState({ onboardingSeen: true, biometricEnabled: false });
  await SecureStore.deleteItemAsync('smartlms.session');
  await renderRouter('./src/app', { initialUrl: '/' });
  const isEmail = identifier.includes('@');
  await screen.findByLabelText('Mật khẩu', {}, { timeout: 20_000 });
  await act(async () => {
    fireEvent.press(screen.getByText(isEmail ? 'Email' : 'Mã SV / Mã GV'));
  });
  await act(async () => {
    fireEvent.changeText(screen.getByLabelText(isEmail ? 'Địa chỉ email' : 'Mã sinh viên / Mã giảng viên'), identifier);
    fireEvent.changeText(screen.getByLabelText('Mật khẩu'), password);
  });
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Đăng nhập ngay'));
  });
}

afterEach(() => realtime.disconnect());

describe('login flow (mock mode)', () => {
  it('signs in as admin and lands on the admin overview', async () => {
    await loginAs('admin');
    expect(await screen.findByText('Sức khỏe dịch vụ', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('ADMIN');
  });

  it('signs in as an instructor', async () => {
    await loginAs('instructor');
    expect(await screen.findByText('Thao tác nhanh', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('INSTRUCTOR');
  });

  it('signs in as a student', async () => {
    await loginAs('student');
    expect(await screen.findByText('Việc nên làm tiếp', {}, { timeout: 20_000 })).toBeTruthy();
    expect(useAuth.getState().user?.role).toBe('STUDENT');
  });
});
