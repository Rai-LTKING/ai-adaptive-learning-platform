import { useRouter } from 'expo-router';
import { KeyRound, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { AppButton, AppCard, AppInput, AppText, Screen, StickyFooter, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { haptics } from '@/lib/haptics';
import { isStrongPassword } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useTheme } from '@/theme/ThemeProvider';

/** Đổi mật khẩu: kiểm tra độ mạnh giống lms-api, báo lỗi sau khi rời ô (blur-first). */
export default function ChangePasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const errors = {
    current: current ? null : 'Nhập mật khẩu hiện tại.',
    next: !next ? 'Nhập mật khẩu mới.' : !isStrongPassword(next) ? 'Mật khẩu mới chưa đủ mạnh.' : next === current ? 'Mật khẩu mới phải khác mật khẩu hiện tại.' : null,
    confirm: confirm !== next ? 'Mật khẩu nhập lại chưa khớp.' : null,
  };
  const show = (field: keyof typeof errors) => (touched[field] ? errors[field] : null);

  const submit = async () => {
    setTouched({ current: true, next: true, confirm: true });
    if (errors.current || errors.next || errors.confirm) return;
    setSaving(true);
    setServerError(null);
    try {
      await authService.changePassword(current, next);
      haptics.success();
      toast('Đổi mật khẩu thành công', 'success');
      router.back();
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding">
      <Screen
        back
        title="Đổi mật khẩu"
        footer={
          <StickyFooter>
            <View className="flex-1">
              <AppButton label="Đổi mật khẩu" icon={KeyRound} size="lg" fullWidth loading={saving} onPress={() => void submit()} />
            </View>
          </StickyFooter>
        }
      >
        <View className="gap-4 px-4 pt-2">
          <AppCard className="flex-row gap-3">
            <ShieldCheck size={20} color={colors.success} />
            <AppText variant="body" tone="fg2" className="flex-1">
              Mật khẩu mạnh gồm chữ hoa, chữ thường, số và ký tự đặc biệt. Không dùng lại mật khẩu của tài khoản khác.
            </AppText>
          </AppCard>
          <AppInput label="Mật khẩu hiện tại" password value={current} onChangeText={(v) => { setCurrent(v); setServerError(null); }} onBlur={() => setTouched((t) => ({ ...t, current: true }))} error={show('current') ?? serverError} autoComplete="current-password" />
          <AppInput label="Mật khẩu mới" password value={next} onChangeText={setNext} onBlur={() => setTouched((t) => ({ ...t, next: true }))} error={show('next')} autoComplete="new-password" />
          <PasswordChecklist password={next} />
          <AppInput label="Nhập lại mật khẩu mới" password value={confirm} onChangeText={setConfirm} onBlur={() => setTouched((t) => ({ ...t, confirm: true }))} error={show('confirm')} autoComplete="new-password" />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}
