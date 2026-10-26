import { useNetworkState } from 'expo-network';
import { WifiOff } from 'lucide-react-native';
import { View } from 'react-native';
import { useDevStore } from '@/stores/dev';
import { useTheme } from '@/theme/ThemeProvider';
import { AppText } from './AppText';

export function isOffline(state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** Hook trạng thái mạng; kịch bản mock "offline" giả lập mất mạng để duyệt UI. */
export function useIsOffline(): boolean {
  const network = useNetworkState();
  const simulated = useDevStore((state) => state.scenario === 'offline');
  return simulated || isOffline(network);
}

/** Banner mất kết nối: giữ nguyên dữ liệu đang hiển thị, chỉ báo cho người dùng. */
export function OfflineBanner() {
  const offline = useIsOffline();
  const { colors } = useTheme();
  if (!offline) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" className="flex-row items-center gap-2 bg-warning-soft px-4 py-2">
      <WifiOff size={16} color={colors.warning} />
      <AppText variant="caption" tone="warning" className="flex-1">
        Không có kết nối mạng. Bạn vẫn xem được nội dung đã tải; thay đổi sẽ gửi lại khi có mạng.
      </AppText>
    </View>
  );
}
