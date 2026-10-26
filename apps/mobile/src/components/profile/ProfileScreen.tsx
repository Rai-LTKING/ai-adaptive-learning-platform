import { useRouter } from 'expo-router';
import { Bell, Fingerprint, KeyRound, LayoutGrid, Lock, LogOut, Moon, Palette as PaletteIcon, PhoneIncoming, TimerOff, UserPen } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Switch, View } from 'react-native';
import { AppCard, AppText, Avatar, Badge, ConfirmSheet, Divider, ListItem, Screen, SegmentedControl, useToast } from '@/components/ui';
import { useSignOut } from '@/hooks/useSession';
import { biometricAvailable, clearBiometricCredential, promptBiometric, saveBiometricCredential } from '@/lib/biometric';
import { config } from '@/lib/config';
import { ROLE_LABEL } from '@/lib/roles';
import { simulateIncomingMeeting } from '@/mocks/collab';
import { useAuth } from '@/stores/auth';
import { usePrefs, type ThemePreference } from '@/stores/prefs';
import { useTheme } from '@/theme/ThemeProvider';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2 px-4">
      <AppText variant="label" tone="muted" className="px-1">
        {title}
      </AppText>
      <AppCard padded={false}>{children}</AppCard>
    </View>
  );
}

/** Tab "Tôi" dùng chung cho mọi vai trò; `extra` cho phép mỗi vai trò thêm mục riêng. */
export function ProfileScreen({ extra }: { extra?: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const { colors, preference, setPreference } = useTheme();
  const user = useAuth((state) => state.user);
  const refreshToken = useAuth((state) => state.refreshToken);
  const endSession = useAuth((state) => state.endSession);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);
  const setBiometricEnabled = usePrefs((state) => state.setBiometricEnabled);
  const pushEnabled = usePrefs((state) => state.pushEnabled);
  const setPushEnabled = usePrefs((state) => state.setPushEnabled);
  const signOut = useSignOut();
  const [confirmLogout, setConfirmLogout] = useState(false);

  if (!user) return null;
  const code = user.student_code ?? user.instructor_code;

  const toggleBiometric = async (next: boolean) => {
    if (!next) {
      setBiometricEnabled(false);
      await clearBiometricCredential();
      return;
    }
    if (!(await biometricAvailable())) {
      toast('Máy chưa cài vân tay/Face ID. Hãy bật trong Cài đặt của điện thoại.', 'warning');
      return;
    }
    if (!(await promptBiometric('Xác thực để bật đăng nhập nhanh'))) return;
    if (refreshToken) {
      await saveBiometricCredential({
        refreshToken,
        user: { id: user.id, full_name: user.full_name, role: user.role, email: user.email, student_code: user.student_code, instructor_code: user.instructor_code },
      });
    }
    setBiometricEnabled(true);
    toast('Đã bật đăng nhập bằng sinh trắc học', 'success');
  };

  return (
    <Screen title="Tài khoản" large>
      <View className="gap-6 pb-6 pt-2">
        <View className="mx-4 items-center gap-2 rounded-3xl border border-border bg-surface px-4 py-5">
          <Avatar name={user.full_name} uri={user.avatar_url} size={84} rounded={24} />
          <AppText variant="h1" align="center">
            {user.full_name}
          </AppText>
          <View className="flex-row flex-wrap justify-center gap-2">
            <Badge label={ROLE_LABEL[user.role]} tone="primary" />
            {code ? <Badge label={code} /> : null}
          </View>
          {user.email ? (
            <AppText variant="caption" tone="muted">
              {user.email}
            </AppText>
          ) : null}
        </View>

        {extra}

        <Group title="TÀI KHOẢN">
          <ListItem icon={UserPen} title="Thông tin cá nhân" subtitle="Ảnh đại diện, số điện thoại, khoa" onPress={() => router.push('/account/edit')} />
          <Divider inset={68} />
          <ListItem icon={KeyRound} title="Đổi mật khẩu" onPress={() => router.push('/account/password')} />
        </Group>

        <Group title="GIAO DIỆN & BẢO MẬT">
          <View className="gap-3 px-4 py-3">
            <View className="flex-row items-center gap-3">
              <PaletteIcon size={20} color={colors.primary} />
              <AppText variant="bodyStrong">Giao diện</AppText>
            </View>
            <SegmentedControl<ThemePreference>
              segments={[
                { value: 'system', label: 'Tự động' },
                { value: 'light', label: 'Sáng' },
                { value: 'dark', label: 'Tối' },
              ]}
              value={preference}
              onChange={setPreference}
            />
          </View>
          <Divider />
          <ListItem
            icon={Fingerprint}
            title="Đăng nhập bằng sinh trắc học"
            subtitle="Vân tay hoặc Face ID cho lần đăng nhập sau"
            right={<Switch value={biometricEnabled} onValueChange={toggleBiometric} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Đăng nhập bằng sinh trắc học" />}
          />
          <Divider inset={68} />
          <ListItem
            icon={Bell}
            title="Thông báo đẩy"
            subtitle="Hạn nộp, điểm mới, lời nhắc của giảng viên"
            right={<Switch value={pushEnabled} onValueChange={setPushEnabled} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Thông báo đẩy" />}
          />
        </Group>

        {config.useMock || __DEV__ ? (
          <Group title="DÀNH CHO NHÀ PHÁT TRIỂN">
            <ListItem icon={LayoutGrid} title="Component Gallery" subtitle="Đổi kịch bản dữ liệu: chậm · rỗng · lỗi · mất mạng" onPress={() => router.push('/dev/gallery')} />
            {config.useMock ? (
              <>
                <Divider inset={68} />
                <ListItem icon={Lock} title="Giả lập bị khóa tài khoản" onPress={() => void endSession({ kind: 'LOCKED', reason: 'Vi phạm quy chế thi (giả lập).' })} />
                <Divider inset={68} />
                <ListItem icon={TimerOff} title="Giả lập hết phiên đăng nhập" onPress={() => void endSession({ kind: 'EXPIRED' })} />
                <Divider inset={68} />
                <ListItem icon={PhoneIncoming} title="Giả lập cuộc gọi họp nhóm" subtitle="Hiện banner mời vào phòng Jitsi" onPress={() => simulateIncomingMeeting()} />
              </>
            ) : null}
          </Group>
        ) : null}

        <Group title="KHÁC">
          <ListItem icon={Moon} title="Phiên bản" meta="1.0.0" />
          <Divider inset={68} />
          <ListItem icon={LogOut} title="Đăng xuất" destructive onPress={() => setConfirmLogout(true)} />
        </Group>
      </View>
      <ConfirmSheet
        visible={confirmLogout}
        title="Đăng xuất khỏi thiết bị này?"
        message={biometricEnabled ? 'Bạn vẫn có thể đăng nhập lại nhanh bằng sinh trắc học.' : 'Bạn sẽ cần nhập lại mật khẩu ở lần sau.'}
        confirmLabel="Đăng xuất"
        tone="danger"
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          void signOut();
        }}
      />
    </Screen>
  );
}
