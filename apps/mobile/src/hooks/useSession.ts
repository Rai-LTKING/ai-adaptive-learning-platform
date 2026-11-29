import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { saveBiometricCredential, clearBiometricCredential } from '@/lib/biometric';
import { unregisterPush } from '@/lib/push';
import { homeHref } from '@/lib/roles';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';
import type { Session } from '@/types/auth';

/** Hỏi lại phiên khi app trở lại và 5 phút/lần khi đang mở; bị khóa / hết phiên thì mọi request khác cũng phát hiện ngay. */
export const SESSION_CHECK_MS = 5 * 60_000;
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
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') check();
    }, SESSION_CHECK_MS);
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

/**
 * Đăng xuất chủ động. Hủy nhận thông báo đẩy (khi còn phiên), xóa cache truy vấn, giữ thông tin sinh trắc học nếu
 * người dùng bật; `<Stack.Protected>` tự chuyển về `/login`.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  const signOut = useAuth((state) => state.signOut);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);
  return useCallback(async () => {
    await unregisterPush();
    if (!biometricEnabled) await clearBiometricCredential();
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOut();
  }, [queryClient, signOut, biometricEnabled]);
}
