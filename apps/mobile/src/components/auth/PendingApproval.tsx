import { useQueryClient } from '@tanstack/react-query';
import { Hourglass, LogOut, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AppButton, AppCard, AppText, KeyValue, Screen, useToast } from '@/components/ui';
import { useSignOut } from '@/hooks/useSession';
import { errorMessage } from '@/lib/api/errors';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

/** Giảng viên mới: hồ sơ chờ Quản trị viên duyệt, chưa dùng được chức năng giảng dạy. */
export function PendingApproval() {
  const user = useAuth((state) => state.user);
  const setUser = useAuth((state) => state.setUser);
  const signOut = useSignOut();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [checking, setChecking] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      const me = await authService.me();
      setUser(me);
      if (me.instructor_status === 'APPROVED') {
        await queryClient.invalidateQueries();
        toast('Hồ sơ đã được phê duyệt!', 'success');
      } else toast('Hồ sơ vẫn đang chờ duyệt.', 'info');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Screen title="Hồ sơ giảng viên" large>
      <View className="gap-5 px-5 pt-4">
        <View className="items-center gap-3">
          <View className="h-20 w-20 items-center justify-center rounded-full bg-warning-soft">
            <Hourglass size={34} color={colors.warning} />
          </View>
          <AppText variant="h1" align="center">
            Đang chờ phê duyệt
          </AppText>
          <AppText variant="body" tone="fg2" align="center">
            Quản trị viên sẽ kiểm tra thông tin chuyên môn của bạn. Khi được duyệt, bạn sẽ nhận thông báo và có thể tạo khóa học, chấm bài.
          </AppText>
        </View>
        <AppCard>
          <KeyValue label="Họ tên" value={user?.full_name ?? ''} />
          <KeyValue label="Email" value={user?.email ?? '—'} />
          <KeyValue label="Khoa" value={user?.department ?? 'Chưa cập nhật'} />
          <KeyValue label="Trạng thái" value="Chờ duyệt" />
        </AppCard>
        <AppButton label="Kiểm tra lại trạng thái" icon={RefreshCw} variant="secondary" size="lg" fullWidth loading={checking} onPress={check} />
        <AppButton label="Đăng xuất" icon={LogOut} variant="ghost" fullWidth onPress={signOut} />
      </View>
    </Screen>
  );
}
