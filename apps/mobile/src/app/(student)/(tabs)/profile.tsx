import { useRouter } from 'expo-router';
import { BarChart3, GraduationCap, Layers } from 'lucide-react-native';
import { View } from 'react-native';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { AppCard, AppText, Divider, ListItem } from '@/components/ui';

export default function StudentProfile() {
  const router = useRouter();
  return (
    <ProfileScreen
      extra={
        <View className="gap-2 px-4">
          <AppText variant="label" tone="muted" className="px-1">
            HỌC TẬP
          </AppText>
          <AppCard padded={false}>
            <ListItem icon={GraduationCap} title="Bảng điểm" subtitle="Điểm tất cả khóa học, xếp loại" onPress={() => router.push('/grades')} chevron />
            <Divider inset={68} />
            <ListItem icon={BarChart3} iconTone="violet" title="Phân tích học tập" subtitle="Gắn kết, thời gian học, tiến độ" onPress={() => router.push('/learning-analytics')} chevron />
            <Divider inset={68} />
            <ListItem icon={Layers} iconTone="success" title="Ôn thẻ ghi nhớ" subtitle="Lặp lại ngắt quãng theo SM-2" onPress={() => router.push('/flashcards')} chevron />
          </AppCard>
        </View>
      }
    />
  );
}
