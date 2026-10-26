import { Tabs } from 'expo-router';
import { BookOpen, CalendarDays, CircleUser, House, MessagesSquare } from 'lucide-react-native';
import { tabIcon, useTabScreenOptions } from '@/components/navigation/tabOptions';

export default function StudentTabs() {
  const options = useTabScreenOptions();
  return (
    <Tabs screenOptions={options}>
      <Tabs.Screen name="index" options={{ title: 'Trang chủ', tabBarIcon: tabIcon(House) }} />
      <Tabs.Screen name="courses" options={{ title: 'Học tập', tabBarIcon: tabIcon(BookOpen) }} />
      <Tabs.Screen name="workspaces" options={{ title: 'Nhóm & Chat', tabBarIcon: tabIcon(MessagesSquare) }} />
      <Tabs.Screen name="calendar" options={{ title: 'Lịch', tabBarIcon: tabIcon(CalendarDays) }} />
      <Tabs.Screen name="profile" options={{ title: 'Tôi', tabBarIcon: tabIcon(CircleUser) }} />
    </Tabs>
  );
}
