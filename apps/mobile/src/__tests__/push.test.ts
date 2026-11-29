/**
 * Thông báo đẩy khi app tắt: chạm thông báo phải mở đúng màn; chế độ mock (Expo Go / test) không đăng ký thiết bị.
 */
import * as Notifications from 'expo-notifications';
import { PUSH_CHANNELS, pushTarget, registerForPush } from '@/lib/push';

describe('push notifications', () => {
  it('opens the chat for a message push', () => {
    expect(pushTarget({ href: '/chat/cv-1' })).toBe('/chat/cv-1');
  });

  it('maps a notification web link to the app screen', () => {
    expect(pushTarget({ link_url: '/courses/c1?tab=assignments&assignmentId=a1', notification_id: 'n1' })).toBe('/assignment/a1');
    expect(pushTarget({ link_url: '/courses/c1/quiz/q1', notification_id: 'n2' })).toBe('/quiz/q1?courseId=c1');
  });

  it('falls back to the notification list, and ignores foreign payloads', () => {
    expect(pushTarget({ link_url: null, notification_id: 'n3' })).toBe('/notifications');
    expect(pushTarget({ href: 'https://evil.example' })).toBeNull();
    expect(pushTarget(undefined)).toBeNull();
  });

  it('declares the Android channels the server sends to', () => {
    expect(PUSH_CHANNELS.map((c) => c.id)).toEqual(['messages', 'reminders', 'default']);
  });

  it('does not register a device in mock mode', async () => {
    await expect(registerForPush()).resolves.toBeNull();
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });
});
