import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { homeHref } from '@/lib/roles';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

/**
 * Điểm vào: chuyển tới đúng nơi theo trạng thái phiên.
 * Dùng `useEffect` có chặn trùng đích thay vì `<Redirect />` của expo-router để tránh vòng lặp vô hạn
 * `Maximum update depth exceeded` ở `RoutingQueueDrainer` khi đăng xuất (`<Stack.Protected>` đổi trạng thái).
 */
export default function Index() {
  const router = useRouter();
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);
  const firstLogin = useAuth((state) => state.firstLogin);
  const onboardingSeen = usePrefs((state) => state.onboardingSeen);

  const target: Href =
    status === 'signedIn' && user
      ? homeHref(user.role)
      : firstLogin
        ? '/first-login-setup'
        : !onboardingSeen
          ? '/onboarding'
          : '/login';

  const navigatedTo = useRef<Href | null>(null);
  useEffect(() => {
    if (navigatedTo.current === target) return;
    navigatedTo.current = target;
    router.replace(target);
  }, [router, target]);

  return null;
}
