import { Stack } from 'expo-router';
import { PendingApproval } from '@/components/auth/PendingApproval';
import { isPendingInstructor } from '@/lib/roles';
import { useAuth } from '@/stores/auth';

export default function InstructorLayout() {
  const user = useAuth((state) => state.user);
  // Backend chặn mọi route khi hồ sơ giảng viên đang chờ duyệt → khóa toàn bộ khu vực giảng viên.
  if (isPendingInstructor(user)) return <PendingApproval />;
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}
