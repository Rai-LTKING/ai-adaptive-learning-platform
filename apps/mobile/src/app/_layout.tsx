import '../../global.css';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_500Medium } from '@expo-google-fonts/be-vietnam-pro/500Medium';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro/700Bold';
import { BeVietnamPro_800ExtraBold } from '@expo-google-fonts/be-vietnam-pro/800ExtraBold';
import { BeVietnamPro_900Black } from '@expo-google-fonts/be-vietnam-pro/900Black';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { SessionNoticeSheet } from '@/components/auth/SessionNoticeSheet';
import { RealtimeBridge } from '@/components/collab/RealtimeBridge';
import { useSessionWatch } from '@/hooks/useSession';
import { AppProviders } from '@/providers/AppProviders';
import { useAuth } from '@/stores/auth';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function RootNavigator() {
  const status = useAuth((state) => state.status);
  const role = useAuth((state) => state.user?.role);
  const signedIn = status === 'signedIn';
  useSessionWatch();

  return (
    <>
      <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && role === 'STUDENT'}>
          <Stack.Screen name="(student)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && role === 'INSTRUCTOR'}>
          <Stack.Screen name="(instructor)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && role === 'ADMIN'}>
          <Stack.Screen name="(admin)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Screen name="dev/gallery" />
      </Stack>
      <RealtimeBridge />
      <SessionNoticeSheet />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_600SemiBold, BeVietnamPro_700Bold, BeVietnamPro_800ExtraBold, BeVietnamPro_900Black });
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
