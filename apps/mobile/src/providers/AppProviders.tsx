import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { addNetworkStateListener } from 'expo-network';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/lib/api/errors';
import { useAuth } from '@/stores/auth';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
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

function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);

  useEffect(() => {
    // React Query biết trạng thái mạng & app để tự tải lại khi quay lại.
    const network = addNetworkStateListener((state) => onlineManager.setOnline(state.isConnected !== false));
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
        <QueryClientProvider client={client}>
          <ThemeProvider>
            <ToastProvider>
              <ThemedStatusBar />
              {children}
            </ToastProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
