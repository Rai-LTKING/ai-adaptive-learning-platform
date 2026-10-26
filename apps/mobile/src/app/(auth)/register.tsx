import { useRouter } from 'expo-router';
import { GraduationCap, Mail, Presentation, User as UserIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { AppButton, AppInput, AppText, PressableScale, Screen, StickyFooter } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { isEmail, isStrongPassword, validateFullName } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useRegistration } from '@/stores/registration';
import { useTheme } from '@/theme/ThemeProvider';

type RegisterRole = 'STUDENT' | 'INSTRUCTOR';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const setDraft = useRegistration((state) => state.setDraft);
  const [role, setRole] = useState<RegisterRole>('STUDENT');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [blurred, setBlurred] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const show = (field: string) => submitted || blurred[field];
  const nameError = show('name') ? validateFullName(fullName) : null;
  const emailError = show('email') && !isEmail(email) ? 'Email chưa đúng định dạng, ví dụ: ten@iuh.edu.vn.' : null;
  const passwordError = show('password') && !isStrongPassword(password) ? 'Mật khẩu chưa đủ các điều kiện bên dưới.' : null;

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    if (validateFullName(fullName) || !isEmail(email) || !isStrongPassword(password)) return;
    setLoading(true);
    try {
      const draft = { full_name: fullName.trim(), email, password, role };
      const { email: normalized } = await authService.register(draft);
      setDraft({ ...draft, email: normalized });
      router.push('/otp-verify');
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const roleOption = (value: RegisterRole, label: string, body: string, Icon: typeof GraduationCap) => {
    const active = role === value;
    return (
      <PressableScale
        accessibilityRole="radio"
        accessibilityState={{ checked: active }}
        accessibilityLabel={`${label}. ${body}`}
        onPress={() => setRole(value)}
        className={`flex-1 gap-2 rounded-card border p-4 ${active ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
        style={{ borderWidth: active ? 1.5 : 1 }}
      >
        <Icon size={22} color={active ? colors.primary : colors.muted} />
        <AppText variant="bodyStrong" tone={active ? 'primary' : 'fg'}>
          {label}
        </AppText>
        <AppText variant="caption" tone="muted">
          {body}
        </AppText>
      </PressableScale>
    );
  };

  return (
    <Screen
      title="Tạo tài khoản"
      subtitle="Bước 1/2 · Thông tin cơ bản"
      back
      footer={
        <StickyFooter>
          <View className="flex-1">
            <AppButton label="Gửi mã xác thực" size="lg" fullWidth loading={loading} onPress={submit} />
          </View>
        </StickyFooter>
      }
    >
      <View className="gap-5 px-5 pt-2">
        <View className="gap-2">
          <AppText variant="label" tone="fg2">
            BẠN LÀ
          </AppText>
          <View accessibilityRole="radiogroup" className="flex-row gap-3">
            {roleOption('STUDENT', 'Sinh viên', 'Nhận mã sinh viên ngay sau khi xác thực.', GraduationCap)}
            {roleOption('INSTRUCTOR', 'Giảng viên', 'Hồ sơ cần Quản trị viên phê duyệt.', Presentation)}
          </View>
        </View>
        <AppInput label="Họ và tên" icon={UserIcon} value={fullName} onChangeText={setFullName} onBlur={() => setBlurred((b) => ({ ...b, name: true }))} autoComplete="name" error={nameError} />
        <AppInput
          label="Email"
          icon={Mail}
          placeholder="ten@iuh.edu.vn"
          value={email}
          onChangeText={setEmail}
          onBlur={() => setBlurred((b) => ({ ...b, email: true }))}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={emailError}
          hint="Mã xác thực 6 số sẽ được gửi tới email này."
        />
        <AppInput label="Mật khẩu" password value={password} onChangeText={setPassword} onBlur={() => setBlurred((b) => ({ ...b, password: true }))} autoComplete="new-password" error={passwordError} />
        <PasswordChecklist password={password} />
        {serverError ? (
          <View accessibilityRole="alert" className="rounded-card bg-danger-soft p-3">
            <AppText variant="body" tone="danger">
              {serverError}
            </AppText>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
