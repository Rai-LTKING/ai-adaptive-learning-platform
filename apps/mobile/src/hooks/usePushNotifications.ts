import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { pushTarget, registerForPush, unregisterPush } from '@/lib/push';
import { qk } from '@/lib/query-keys';
import { notificationsService } from '@/services/engagement';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

const handled = new Set<string>();

/**
 * Gắn ở gốc app: đăng ký thiết bị nhận thông báo đẩy khi đã đăng nhập và bật "Thông báo đẩy"; chạm một thông báo
 * (kể cả lúc app đang tắt) thì mở đúng cuộc trò chuyện / bài tập.
 */
export function usePushNotifications() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const signedIn = useAuth((s) => s.status === 'signedIn');
  const userId = useAuth((s) => s.user?.id);
  const pushEnabled = usePrefs((s) => s.pushEnabled);

  useEffect(() => {
    if (!signedIn) return;
    if (pushEnabled) void registerForPush();
    else void unregisterPush();
  }, [signedIn, pushEnabled, userId]);

  useEffect(() => {
    if (!signedIn || Platform.OS === 'web') return undefined;
    const open = (response: Notifications.NotificationResponse) => {
      const id = response.notification.request.identifier;
      if (handled.has(id)) return;
      handled.add(id);
      const data = response.notification.request.content.data as { notification_id?: string } | undefined;
      if (data?.notification_id) {
        void notificationsService
          .markRead(data.notification_id)
          .catch(() => undefined)
          .finally(() => void queryClient.invalidateQueries({ queryKey: qk.notifications }));
      }
      const href = pushTarget(data, useAuth.getState().user?.role);
      if (href) router.push(href as never);
    };
    // App mở từ trạng thái tắt hẳn bằng cách chạm thông báo.
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      open(last);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [signedIn, router, queryClient]);
}
