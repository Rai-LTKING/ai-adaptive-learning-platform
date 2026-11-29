import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { addNetworkStateListener } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import '@/components/ui/keyboard';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api/errors';
import { PERSIST_BUSTER, PERSIST_MAX_AGE_MS, shouldPersistQuery, staleTimeFor } from '@/lib/query-policy';
import { useAuth } from '@/stores/auth';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: (query) => staleTimeFor(query.queryKey),
        // Giữ đủ lâu để bản lưu trên máy (24h) còn dùng được khi mở lại app.
        gcTime: PERSIST_MAX_AGE_MS,
        retry: (failureCount, error) => {
          // Không thử lại lỗi nghiệp vụ (4xx); lỗi mạng/5xx thử lại 1 lần.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
          return failureCount < 1;
        },
      },
      mutations: { retry: false },
    },
  });
}

/** Lưu một phần cache xuống máy: mở app (kể cả offline) thấy ngay khóa học, lịch, điểm… đã tải lần trước. */
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'smartlms.query-cache', throttleTime: 2000 });
const persistOptions = {
  persister,
  maxAge: PERSIST_MAX_AGE_MS,
  buster: PERSIST_BUSTER,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
};

function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);

  useEffect(() => {
    // React Query biết trạng thái mạng & app để tự tải lại khi quay lại.
    // Cùng tiêu chí với OfflineBanner: có kết nối nhưng không ra được Internet cũng coi là offline.
    const network = addNetworkStateListener((state) => onlineManager.setOnline(state.isConnected !== false && state.isInternetReachable !== false));
    const app = AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'));
    return () => {
      network.remove();
      app.remove();
    };
  }, []);

  // Đăng xuất / hết phiên / bị khóa: xóa toàn bộ dữ liệu đã tải để tài khoản sau không thấy dữ liệu của người trước.
  useEffect(
    () =>
      useAuth.subscribe((state, prev) => {
        if (prev.status === 'signedIn' && state.status !== 'signedIn') client.clear();
      }),
    [client],
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        {/* App chạy edge-to-edge: Android không co cửa sổ khi bàn phím hiện, KeyboardAvoidingView của RN không biết bàn phím
            cao bao nhiêu nên ô nhập bị che. keyboard-controller đọc kích thước bàn phím trực tiếp từ hệ thống. */}
        <KeyboardProvider>
        <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
          <ThemeProvider>
            <ToastProvider>
              <ThemedStatusBar />
              {children}
            </ToastProvider>
          </ThemeProvider>
        </PersistQueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
