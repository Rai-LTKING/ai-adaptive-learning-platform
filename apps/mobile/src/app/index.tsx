import { Redirect } from 'expo-router';
import { homeHref } from '@/lib/roles';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

/** Điểm vào: chuyển tới đúng nơi theo trạng thái phiên. */
export default function Index() {
  const status = useAuth((state) => state.status);
  const user = useAuth((state) => state.user);
  const firstLogin = useAuth((state) => state.firstLogin);
  const onboardingSeen = usePrefs((state) => state.onboardingSeen);

  if (status === 'signedIn' && user) return <Redirect href={homeHref(user.role)} />;
  if (firstLogin) return <Redirect href="/first-login-setup" />;
  if (!onboardingSeen) return <Redirect href="/onboarding" />;
  return <Redirect href="/login" />;
}
