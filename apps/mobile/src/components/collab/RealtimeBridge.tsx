import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { PhoneIncoming, X } from 'lucide-react-native';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppText, Avatar } from '@/components/ui';
import { refreshAccessToken } from '@/lib/api/client';
import { haptics } from '@/lib/haptics';
import { qk } from '@/lib/query-keys';
import { realtime, type ConnectionState } from '@/lib/realtime';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';
import type { IncomingMeeting } from '@/types/collab';

let connection: ConnectionState = 'offline';
const stateListeners = new Set<() => void>();
realtime.onState((state) => {
  connection = state;
  stateListeners.forEach((l) => l());
});

/** Trạng thái kết nối Socket.IO hiện tại (online / connecting / offline). */
export function useRealtimeState(): ConnectionState {
  return useSyncExternalStore(
    (listener) => {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    () => connection,
  );
}

/** App ở nền quá lâu thì ngắt socket để đỡ pin; quay lại thì nối lại và làm mới dữ liệu có thể đã lỡ. */
export const BACKGROUND_DISCONNECT_MS = 30_000;

/**
 * Gắn ở gốc app: kết nối collab-service khi đăng nhập (token mới chỉ cập nhật tại chỗ, không tạo lại socket),
 * làm mới token khi máy chủ từ chối, ngắt khi app ở nền lâu, làm mới danh sách hội thoại/thông báo theo sự kiện,
 * và hiện banner khi có người bắt đầu cuộc họp nhóm.
 */
export function RealtimeBridge() {
  const token = useAuth((s) => (s.status === 'signedIn' ? s.accessToken : null));
  const queryClient = useQueryClient();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [meeting, setMeeting] = useState<IncomingMeeting | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const signedIn = !!token;
  useEffect(() => {
    if (!signedIn) return undefined;
    realtime.connect(useAuth.getState().accessToken ?? '');
    realtime.onAuthError(() => {
      void refreshAccessToken().then((ok) => {
        if (!ok) void useAuth.getState().endSession({ kind: 'EXPIRED' });
      });
    });
    return () => {
      realtime.onAuthError(null);
      realtime.disconnect();
    };
  }, [signedIn]);

  // Token làm mới (REST hoặc socket): chỉ đổi auth cho lần bắt tay sau, nối lại nếu đang bị từ chối.
  useEffect(() => {
    if (token) realtime.setToken(token);
  }, [token]);

  useEffect(() => {
    if (!signedIn) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        if (timer) clearTimeout(timer);
        timer = null;
        realtime.resume();
        void queryClient.invalidateQueries({ queryKey: qk.notifications });
        void queryClient.invalidateQueries({ queryKey: qk.conversations });
      } else if (next === 'background' && !timer) {
        timer = setTimeout(() => {
          timer = null;
          realtime.pause();
        }, BACKGROUND_DISCONNECT_MS);
      }
    });
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [signedIn, queryClient]);

  useEffect(() => {
    const refreshConversations = () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => void queryClient.invalidateQueries({ queryKey: qk.conversations }), 400);
    };
    const offs = [
      realtime.on('new_message', refreshConversations),
      realtime.on('conversation_created', refreshConversations),
      realtime.on('conversation_updated', refreshConversations),
      // Máy chủ từ chối thao tác (vd. thu hồi tin của người khác): tải lại tin nhắn để bỏ thay đổi lạc quan.
      realtime.on('error_event', () => void queryClient.invalidateQueries({ queryKey: ['messages'] })),
      realtime.on('notification:new', () => void queryClient.invalidateQueries({ queryKey: qk.notifications })),
      realtime.on('task_assigned_to_me', () => void queryClient.invalidateQueries({ queryKey: qk.notifications })),
      // lms-api thu hồi phiên (đặt lại mật khẩu, khóa, xóa tài khoản): đăng xuất ngay.
      realtime.on('session_revoked', (payload: { reason?: string } | undefined) => {
        void useAuth.getState().endSession(payload?.reason === 'ACCOUNT_LOCKED' ? { kind: 'LOCKED', reason: 'Tài khoản đã bị Quản trị viên tạm khóa.' } : { kind: 'EXPIRED' });
      }),
      realtime.on('meeting_incoming_banner', (payload: IncomingMeeting) => {
        haptics.warning();
        setMeeting(payload);
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [queryClient]);

  useEffect(() => {
    if (!meeting) return undefined;
    const timer = setTimeout(() => setMeeting(null), 45_000);
    return () => clearTimeout(timer);
  }, [meeting]);

  if (!meeting) return null;
  return (
    <Animated.View entering={FadeInUp} exiting={FadeOutUp} className="absolute left-3 right-3" style={{ top: insets.top + 8 }} accessibilityRole="alert" accessibilityLiveRegion="assertive">
      <View className="gap-3 rounded-card border border-border bg-elevated p-3" style={{ shadowColor: colors.overlay, shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 8 }}>
        <View className="flex-row items-center gap-3">
          <Avatar name={meeting.caller.full_name} uri={meeting.caller.avatar_url} size={40} />
          <View className="flex-1">
            <AppText variant="bodyStrong" numberOfLines={1}>
              {meeting.caller.full_name}
            </AppText>
            <AppText variant="caption" tone="muted">
              đang mời bạn vào cuộc họp nhóm
            </AppText>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Bỏ qua cuộc họp" onPress={() => setMeeting(null)} className="h-11 w-11 items-center justify-center">
            <X size={18} color={colors.muted} />
          </Pressable>
        </View>
        <AppButton
          label="Tham gia ngay"
          icon={PhoneIncoming}
          fullWidth
          onPress={() => {
            setMeeting(null);
            router.push(`/meeting/${meeting.roomCode}?workspaceId=${meeting.workspaceId}`);
          }}
        />
      </View>
    </Animated.View>
  );
}
