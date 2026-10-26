import { useRouter } from 'expo-router';
import { Clock, Lock } from 'lucide-react-native';
import { View } from 'react-native';
import { AppButton, AppText, BottomSheet } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

/** Thông báo toàn cục khi tài khoản bị khóa hoặc phiên hết hạn (không đóng bằng vuốt). */
export function SessionNoticeSheet() {
  const notice = useAuth((state) => state.notice);
  const clearNotice = useAuth((state) => state.clearNotice);
  const router = useRouter();
  const { colors } = useTheme();
  if (!notice) return null;
  const locked = notice.kind === 'LOCKED';
  const disabled = notice.kind === 'DISABLED';

  return (
    <BottomSheet
      visible
      dismissible={false}
      onClose={() => undefined}
      footer={
        <AppButton
          label="Về trang đăng nhập"
          size="lg"
          fullWidth
          variant={locked ? 'danger' : 'primary'}
          onPress={() => {
            clearNotice();
            router.replace('/login');
          }}
        />
      }
    >
      <View className="items-center gap-3 pt-2">
        <View className={`h-16 w-16 items-center justify-center rounded-full ${locked ? 'bg-danger-soft' : 'bg-warning-soft'}`}>
          {locked ? <Lock size={28} color={colors.danger} /> : <Clock size={28} color={colors.warning} />}
        </View>
        <AppText variant="h1" align="center" accessibilityRole="header">
          {locked ? 'Tài khoản đã bị khóa' : disabled ? 'Tài khoản không còn hoạt động' : 'Phiên đăng nhập đã hết hạn'}
        </AppText>
        <AppText variant="body" tone="fg2" align="center">
          {locked
            ? 'Bạn đã được đăng xuất khỏi thiết bị này. Liên hệ phòng đào tạo hoặc Quản trị viên nếu cần hỗ trợ.'
            : disabled
              ? 'Tài khoản này đã bị xóa hoặc vô hiệu hóa nên bạn đã được đăng xuất. Liên hệ Quản trị viên nếu đây là nhầm lẫn.'
              : 'Để bảo vệ tài khoản, vui lòng đăng nhập lại. Bài làm đang lưu nháp trên máy vẫn được giữ.'}
        </AppText>
        {locked ? (
          <View className="w-full rounded-card border border-border bg-bg p-4">
            <AppText variant="label" tone="muted">
              LÝ DO
            </AppText>
            <AppText variant="bodyStrong" className="mt-1">
              {notice.reason}
            </AppText>
          </View>
        ) : null}
      </View>
    </BottomSheet>
  );
}
