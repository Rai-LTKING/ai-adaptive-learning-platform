/**
 * Thông báo đẩy khi app đã tắt / chạy nền (Expo Push → FCM). collab-service gửi cho tin nhắn mới và mọi thông báo
 * trong chuông (nhắc hạn nộp bài, chấm điểm…). Khi app đang mở, bong bóng trong app (components/notify/HeadsUp) lo
 * phần hiển thị nên thông báo hệ thống không bật banner nữa (tránh hiện hai lần).
 *
 * Bản build chưa có google-services.json (Firebase) thì không lấy được token: bỏ qua êm, app vẫn chạy bình thường.
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { collabApi } from '@/lib/api/client';
import { config } from '@/lib/config';
import { resolveDeepLink } from '@/lib/deep-link';
import type { Role } from '@/types/auth';

/** Kênh Android (tên hiện trong Cài đặt → Thông báo của máy). Mức HIGH để hiện nổi trên màn hình như Messenger. */
export const PUSH_CHANNELS = [
  { id: 'messages', name: 'Tin nhắn' },
  { id: 'reminders', name: 'Nhắc hạn nộp bài & lịch học' },
  { id: 'default', name: 'Thông báo chung' },
] as const;

const PUSH_TOKENS_PATH = '/collab/push-tokens';
let currentToken: string | null = null;

/** Gọi một lần khi khởi động: app đang mở thì chỉ đưa vào khay thông báo, không bật banner / âm thanh. */
export function configurePushPresentation(): void {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ensureChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  for (const channel of PUSH_CHANNELS) {
    await Notifications.setNotificationChannelAsync(channel.id, {
      name: channel.name,
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#4F46E5',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

function projectId(): string | undefined {
  return (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/** Xin quyền (Android 13+ hỏi một lần), lấy Expo push token và gửi lên máy chủ. Trả về token hoặc null. */
export async function registerForPush(): Promise<string | null> {
  if (config.useMock || Platform.OS === 'web') return null;
  try {
    await ensureChannels();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return null;
    const id = projectId();
    const { data } = await Notifications.getExpoPushTokenAsync(id ? { projectId: id } : undefined);
    await collabApi.post(PUSH_TOKENS_PATH, { token: data, platform: Platform.OS });
    currentToken = data;
    return data;
  } catch (error) {
    console.warn('[push] Không bật được thông báo đẩy:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Đăng xuất / tắt "Thông báo đẩy": máy này thôi nhận thông báo của tài khoản. Phải gọi khi còn phiên đăng nhập. */
export async function unregisterPush(): Promise<void> {
  const token = currentToken;
  if (!token) return;
  currentToken = null;
  await collabApi.del(PUSH_TOKENS_PATH, { token }).catch(() => undefined);
}

/** Màn cần mở khi chạm thông báo: `href` (tin nhắn) hoặc `link_url` web của thông báo; không rõ thì mở trang Thông báo. */
export function pushTarget(data: unknown, role?: Role | null): string | null {
  const payload = (data ?? {}) as { href?: unknown; link_url?: unknown; notification_id?: unknown };
  if (typeof payload.href === 'string' && payload.href.startsWith('/')) return payload.href;
  const target = resolveDeepLink(typeof payload.link_url === 'string' ? payload.link_url : null, role);
  if (target?.kind === 'route') return target.href;
  return payload.notification_id ? '/notifications' : null;
}
