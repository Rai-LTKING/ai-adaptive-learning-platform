import '../../global.css';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_500Medium } from '@expo-google-fonts/be-vietnam-pro/500Medium';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro/700Bold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { SessionNoticeSheet } from '@/components/auth/SessionNoticeSheet';
import { RealtimeBridge } from '@/components/collab/RealtimeBridge';
import { HeadsUp } from '@/components/notify/HeadsUp';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useSessionWatch } from '@/hooks/useSession';
import { configurePushPresentation } from '@/lib/push';
import { homeHref } from '@/lib/roles';
import { AppProviders } from '@/providers/AppProviders';
import { useAuth } from '@/stores/auth';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
configurePushPresentation();

function RootNavigator() {
  const status = useAuth((state) => state.status);
  const role = useAuth((state) => state.user?.role);
  const signedIn = status === 'signedIn';
  // Nơi chuyển tới khi một nhóm bị khóa (đăng xuất, đăng nhập, đổi vai trò). Phải là URL không trùng: mặc định
  // expo-router chuyển về "/", mà "/" cũng là trang chủ của từng nhóm vai trò ((student)/(tabs)/index…), nên khi
  // đăng xuất nó lại rơi vào nhóm vừa bị khóa rồi bị đẩy ra tiếp: màn hình chớp liên tục, không tới được /login.
  const fallback = signedIn && role ? homeHref(role) : '/login';
  useSessionWatch();
  usePushNotifications();

  return (
    <>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Protected redirectTo={fallback} guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected redirectTo={fallback} guard={signedIn && role === 'STUDENT'}>
          <Stack.Screen name="(student)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected redirectTo={fallback} guard={signedIn && role === 'INSTRUCTOR'}>
          <Stack.Screen name="(instructor)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected redirectTo={fallback} guard={signedIn && role === 'ADMIN'}>
          <Stack.Screen name="(admin)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        {/* Làm bài: hiện ra nhẹ (mờ dần) và chặn vuốt lùi để không lỡ tay thoát giữa bài. */}
        <Stack.Screen name="quiz/[id]/take" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="practice/[sessionId]" options={{ animation: 'fade' }} />
        <Stack.Screen name="dev/gallery" />
      </Stack>
      <HeadsUp />
      <RealtimeBridge />
      <SessionNoticeSheet />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_600SemiBold, BeVietnamPro_700Bold });
  const status = useAuth((state) => state.status);
  const hydrate = useAuth((state) => state.hydrate);
  const ready = (fontsLoaded || !!fontError) && status !== 'booting';

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
