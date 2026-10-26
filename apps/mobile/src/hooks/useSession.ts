import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { saveBiometricCredential, clearBiometricCredential } from '@/lib/biometric';
import { homeHref } from '@/lib/roles';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';
import type { Session } from '@/types/auth';

/** Kiểm tra phiên mỗi 30s và khi app trở lại: phát hiện bị khóa, đổi vai trò (thưa hơn web 5s để tiết kiệm pin). */
export function useSessionWatch() {
  const status = useAuth((state) => state.status);
  const setUser = useAuth((state) => state.setUser);

  useEffect(() => {
    if (status !== 'signedIn') return undefined;
    const check = () => {
      authService
        .me()
        .then((user) => {
          if (user) setUser(user);
        })
        .catch(() => undefined); // Lỗi khóa/hết phiên đã được client xử lý toàn cục.
    };
    const timer = setInterval(check, 30_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status, setUser]);
}

/** Hoàn tất đăng nhập: lưu phiên, cập nhật thông tin sinh trắc học, chuyển tới trang chủ theo vai trò. */
export function useCompleteSignIn() {
  const router = useRouter();
  const signIn = useAuth((state) => state.signIn);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);

  return useCallback(
    async (session: Session) => {
      await signIn(session);
      if (biometricEnabled) {
        const { id, full_name, role, email, student_code, instructor_code } = session.user;
        await saveBiometricCredential({ refreshToken: session.refreshToken, user: { id, full_name, role, email, student_code, instructor_code } });
      }
      router.replace(homeHref(session.user.role));
    },
    [router, signIn, biometricEnabled],
  );
}

/** Đăng xuất chủ động. Giữ thông tin sinh trắc học nếu người dùng bật (để lần sau mở bằng vân tay). */
export function useSignOut() {
  const router = useRouter();
  const signOut = useAuth((state) => state.signOut);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);
  return useCallback(async () => {
    if (!biometricEnabled) await clearBiometricCredential();
    await signOut();
    router.replace('/login');
  }, [router, signOut, biometricEnabled]);
}
