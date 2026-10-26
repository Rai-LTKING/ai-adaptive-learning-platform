import { useRouter } from 'expo-router';
import { CalendarRange, MessagesSquare } from 'lucide-react-native';
import { View } from 'react-native';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { AppCard, AppText, Divider, ListItem } from '@/components/ui';

export default function InstructorProfile() {
  const router = useRouter();
  return (
    <ProfileScreen
      extra={
        <View className="gap-2 px-4">
          <AppText variant="label" tone="muted" className="px-1">
            GIẢNG DẠY
          </AppText>
          <AppCard padded={false}>
            <ListItem icon={CalendarRange} title="Lịch dạy" subtitle="Buổi học trực tuyến, hạn nộp của các lớp" onPress={() => router.push('/schedule')} chevron />
            <Divider inset={68} />
            <ListItem icon={MessagesSquare} iconTone="cyan" title="Tin nhắn & nhóm" subtitle="Trao đổi với sinh viên, nhóm đồ án" onPress={() => router.push('/inbox')} chevron />
          </AppCard>
        </View>
      }
    />
  );
}
