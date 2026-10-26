import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import type { User } from '@/types/auth';

const KEY = 'smartlms.biometric';

export interface BiometricCredential {
  refreshToken: string;
  user: Pick<User, 'id' | 'full_name' | 'role' | 'email' | 'student_code' | 'instructor_code'>;
}

export async function biometricAvailable(): Promise<boolean> {
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

export async function saveBiometricCredential(credential: BiometricCredential): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(credential));
  } catch {
    // Máy không hỗ trợ SecureStore: bỏ qua, người dùng vẫn đăng nhập bằng mật khẩu.
  }
}

export async function readBiometricCredential(): Promise<BiometricCredential | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as BiometricCredential) : null;
  } catch {
    return null;
  }
}

/** Refresh token vừa xoay vòng: cập nhật bản đã lưu cho đăng nhập vân tay (nếu người dùng đã bật). */
export async function updateBiometricRefreshToken(refreshToken: string): Promise<void> {
  const current = await readBiometricCredential();
  if (current) await saveBiometricCredential({ ...current, refreshToken });
}

export async function clearBiometricCredential(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // ignore
  }
}

export async function promptBiometric(reason = 'Xác thực để đăng nhập Smart LMS'): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Dùng mật khẩu', disableDeviceFallback: false });
    return result.success;
  } catch {
    return false;
  }
}
