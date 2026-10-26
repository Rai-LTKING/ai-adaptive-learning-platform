import { useRouter } from 'expo-router';
import { CalendarPlus } from 'lucide-react-native';
import { CalendarScreen } from '@/components/calendar/CalendarScreen';
import { IconButton } from '@/components/ui';

/** Lịch dạy của giảng viên: dùng chung lịch, thêm nút tạo buổi học. */
export default function ScheduleScreen() {
  const router = useRouter();
  return <CalendarScreen back right={<IconButton icon={CalendarPlus} label="Tạo buổi học" tone="primary" onPress={() => router.push('/manage/event/new')} />} />;
}
