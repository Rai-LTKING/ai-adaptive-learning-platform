import { Tabs } from 'expo-router';
import { CircleUser, Cpu, FolderTree, LayoutDashboard, Users } from 'lucide-react-native';
import { tabIcon, useTabScreenOptions } from '@/components/navigation/tabOptions';

export default function AdminTabs() {
  const options = useTabScreenOptions();
  return (
    <Tabs screenOptions={options}>
      <Tabs.Screen name="index" options={{ title: 'Tổng quan', tabBarIcon: tabIcon(LayoutDashboard) }} />
      <Tabs.Screen name="users" options={{ title: 'Người dùng', tabBarIcon: tabIcon(Users) }} />
      <Tabs.Screen name="catalog" options={{ title: 'Danh mục', tabBarIcon: tabIcon(FolderTree) }} />
      <Tabs.Screen name="ai-usage" options={{ title: 'AI', tabBarIcon: tabIcon(Cpu) }} />
      <Tabs.Screen name="profile" options={{ title: 'Tôi', tabBarIcon: tabIcon(CircleUser) }} />
    </Tabs>
  );
}
