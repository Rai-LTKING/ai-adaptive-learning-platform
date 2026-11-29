import { useLocalSearchParams, useRouter } from 'expo-router';
import { ExternalLink, PhoneOff, VideoOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, PermissionsAndroid, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppText, EmptyState, Header, IconButton, OfflineBanner } from '@/components/ui';
import { lmsApi } from '@/lib/api/client';
import { isMeetingEndUrl, jitsiUrl, sanitizeRoomCode } from '@/lib/chat';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

type PermissionState = 'checking' | 'granted' | 'denied';

/** Xin quyền camera + micro cho WebView (Android cần quyền runtime của app chủ). */
async function requestMediaPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const result = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO]);
  return Object.values(result).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
}

/** Phòng họp Jitsi chạy trong app; có lối thoát mở bằng trình duyệt khi WebView không hỗ trợ. */
export default function MeetingScreen() {
  const { roomId, eventId } = useLocalSearchParams<{ roomId: string; workspaceId?: string; eventId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const name = useAuth((s) => s.user?.full_name);
  const room = sanitizeRoomCode(roomId ?? '');
  const url = jitsiUrl(room, name);
  const [permission, setPermission] = useState<PermissionState>('checking');
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  // Điểm danh buổi học (mở từ lịch học): ghi lúc vào, đóng lúc rời màn hình. Họp nhóm (không có eventId) bỏ qua.
  const [attendance, setAttendance] = useState<'none' | 'checking' | 'recorded' | { blocked: string }>(eventId ? 'checking' : 'none');

  useEffect(() => {
    requestMediaPermissions()
      .then((granted) => setPermission(granted ? 'granted' : 'denied'))
      .catch(() => setPermission('denied'));
  }, []);

  useEffect(() => {
    if (!eventId) return;
    let joined = false;
    let cancelled = false;
    lmsApi
      .post<{ recorded: boolean }>(`/calendar/events/${encodeURIComponent(eventId)}/attendance/join`)
      .then((data) => {
        joined = Boolean(data?.recorded);
        if (!cancelled) setAttendance(joined ? 'recorded' : 'none');
      })
      .catch((err: Error) => !cancelled && setAttendance({ blocked: err.message || 'Không vào được lớp học.' }));
    return () => {
      cancelled = true;
      if (joined) void lmsApi.post(`/calendar/events/${encodeURIComponent(eventId)}/attendance/leave`).catch(() => undefined);
    };
  }, [eventId]);

  const openExternal = () => void Linking.openURL(`https://meet.jit.si/${room}`);
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const blocked = typeof attendance === 'object' ? attendance.blocked : null;

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header back onBack={leave} title="Họp trực tuyến" subtitle={`Phòng: ${room}`} right={<IconButton icon={ExternalLink} label="Mở bằng trình duyệt" onPress={openExternal} />} />
      <OfflineBanner />
      {!room ? (
        <EmptyState icon={VideoOff} title="Mã phòng không hợp lệ" body="Liên kết cuộc họp bị thiếu mã phòng." actionLabel="Quay lại" onAction={leave} />
      ) : blocked ? (
        <EmptyState icon={VideoOff} title="Chưa vào được lớp" body={blocked} actionLabel="Quay lại" onAction={leave} />
      ) : permission === 'checking' || attendance === 'checking' ? (
        <View className="flex-1 items-center justify-center gap-3">
          <ActivityIndicator color={colors.primary} />
          <AppText variant="body" tone="muted">
            Đang xin quyền camera và micro…
          </AppText>
        </View>
      ) : failed ? (
        <EmptyState icon={VideoOff} title="Không mở được phòng họp trong app" body="Bạn vẫn có thể tham gia bằng trình duyệt hoặc ứng dụng Jitsi Meet." actionLabel="Mở bằng trình duyệt" onAction={openExternal} />
      ) : (
        <View className="flex-1">
          {attendance === 'recorded' ? (
            <View className="bg-success-soft px-4 py-2" accessibilityRole="text">
              <AppText variant="caption" tone="success">
                Đã điểm danh buổi học.
              </AppText>
            </View>
          ) : null}
          {permission === 'denied' ? (
            <View className="bg-warning-soft px-4 py-2" accessibilityRole="alert">
              <AppText variant="caption" tone="warning">
                Chưa có quyền camera/micro — bạn vẫn xem và nghe được. Bật quyền trong Cài đặt để nói và chia sẻ hình.
              </AppText>
            </View>
          ) : null}
          <WebView
            source={{ uri: url }}
            style={{ flex: 1, backgroundColor: '#000' }}
            javaScriptEnabled
            domStorageEnabled
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            mediaCapturePermissionGrantType="grant"
            allowsFullscreenVideo
            onLoadEnd={() => setLoading(false)}
            onError={() => setFailed(true)}
            onShouldStartLoadWithRequest={(request) => {
              // Chặn chuyển sang app Jitsi/Play Store: giữ người dùng trong phòng họp web.
              if (/^(intent|market|org\.jitsi):/i.test(request.url)) return false;
              // Đã cúp máy trong Jitsi: quay về màn trước thay vì hiện trang quảng cáo của Jitsi.
              if (isMeetingEndUrl(request.url)) {
                leave();
                return false;
              }
              return true;
            }}
          />
          {loading ? (
            <View className="absolute inset-0 items-center justify-center bg-bg">
              <ActivityIndicator color={colors.primary} />
              <AppText variant="body" tone="muted" className="mt-3">
                Đang vào phòng họp…
              </AppText>
            </View>
          ) : null}
        </View>
      )}
      <View className="flex-row gap-3 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom + 4) }}>
        <View className="flex-1">
          <AppButton label="Rời phòng" icon={PhoneOff} variant="danger" fullWidth onPress={leave} />
        </View>
      </View>
    </View>
  );
}
