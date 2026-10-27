import { useQuery } from '@tanstack/react-query';
import { usePollInterval } from '@/hooks/usePolling';
import { useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import { IconButton } from '@/components/ui';
import { qk } from '@/lib/query-keys';
import { notificationsService } from '@/services/engagement';

/**
 * Chuông thông báo trên header: chỉ hỏi số chưa đọc. Socket báo `notification:new` thì tự làm mới; chỉ khi mất socket
 * và màn đang hiển thị mới hỏi lại định kỳ 30s.
 */
export function NotificationBell({ onDark }: { onDark?: boolean } = {}) {
  const router = useRouter();
  const refetchInterval = usePollInterval(30_000, true);
  const query = useQuery({ queryKey: qk.unreadCount, queryFn: notificationsService.unreadCount, refetchInterval });
  return <IconButton icon={Bell} label="Thông báo" badge={query.data || undefined} onPress={() => router.push('/notifications')} color={onDark ? '#FFFFFF' : undefined} />;
}
