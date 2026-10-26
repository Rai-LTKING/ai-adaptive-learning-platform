import { Tabs } from 'expo-router';
import { CircleUser, ClipboardCheck, LayoutDashboard, Library, ShieldAlert } from 'lucide-react-native';
import { tabIcon, useTabScreenOptions } from '@/components/navigation/tabOptions';

export default function InstructorTabs() {
  const options = useTabScreenOptions();
  return (
    <Tabs screenOptions={options}>
      <Tabs.Screen name="index" options={{ title: 'Tổng quan', tabBarIcon: tabIcon(LayoutDashboard) }} />
      <Tabs.Screen name="courses" options={{ title: 'Khóa học', tabBarIcon: tabIcon(Library) }} />
      <Tabs.Screen name="grading" options={{ title: 'Chấm điểm', tabBarIcon: tabIcon(ClipboardCheck) }} />
      <Tabs.Screen name="analytics" options={{ title: 'Nguy cơ', tabBarIcon: tabIcon(ShieldAlert) }} />
      <Tabs.Screen name="profile" options={{ title: 'Tôi', tabBarIcon: tabIcon(CircleUser) }} />
    </Tabs>
  );
}
