import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { IconButton } from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { notificationsService } from '@/services/engagement';

/** Chuông thông báo trên header; tự làm mới mỗi 15s (dự phòng khi socket không có). */
export function NotificationBell({ onDark }: { onDark?: boolean } = {}) {
  const router = useRouter();
  const query = useQuery({ queryKey: qk.notifications, queryFn: notificationsService.list, refetchInterval: 15_000 });
  return <IconButton icon={Bell} label="Thông báo" badge={query.data?.unreadCount || undefined} onPress={() => router.push('/notifications')} color={onDark ? '#FFFFFF' : undefined} />;
}
