import { useRouter } from 'expo-router';
import { Mail, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { AppButton, AppInput, AppText, OtpInput, Screen, StickyFooter, useToast } from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';
import { useCountdown } from '@/hooks/useCountdown';
import { useCompleteSignIn } from '@/hooks/useSession';
import { errorMessage } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { formatCountdown, isEmail, isStrongPassword, validateOtp } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

const STEPS = ['Đổi mật khẩu', 'Email cá nhân', 'Xác thực'];

/** Sinh viên do nhà trường cấp tài khoản phải đổi mật khẩu mặc định và xác thực email (3 bước). */
export default function FirstLoginSetupScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const firstLogin = useAuth((state) => state.firstLogin);
  const completeSignIn = useCompleteSignIn();
  const expiry = useCountdown(0);
  const resend = useCountdown(0);
  const [step, setStep] = useState(0);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [email, setEmail] = useState(firstLogin?.user.email ?? '');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const redirected = useRef(false);

  useEffect(() => {
    if (!firstLogin && !redirected.current) {
      redirected.current = true;
      router.replace('/login');
    }
  }, [firstLogin, router]);

  if (!firstLogin) return null;
  const { tempToken, user, currentPassword } = firstLogin;

  const run = async (task: () => Promise<void>) => {
    setError(null);
    setLoading(true);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const sendOtp = () =>
    run(async () => {
      await authService.firstLoginSendOtp(tempToken, email);
      expiry.restart(300);
      resend.restart(60);
      setStep(2);
    });

  const next = () => {
    if (step === 0) {
      if (!isStrongPassword(password)) return setError('Mật khẩu mới chưa đủ các điều kiện.');
      if (password !== confirm) return setError('Hai mật khẩu chưa khớp nhau.');
      if (password === currentPassword) return setError('Mật khẩu mới cần khác mật khẩu mặc định.');
      return run(async () => {
        await authService.firstLoginChangePassword(tempToken, currentPassword, password);
        setStep(1);
      });
    }
    if (step === 1) {
      if (!isEmail(email)) return setError('Email chưa đúng định dạng, ví dụ: ten@gmail.com.');
      return sendOtp();
    }
    const otpError = validateOtp(otp);
    if (otpError) return setError(otpError);
    if (expiry.done) return setError('Mã đã hết hạn. Bấm "Gửi lại mã" để nhận mã mới.');
    return run(async () => {
      const session = await authService.firstLoginVerify(tempToken, email, otp);
      toast('Thiết lập tài khoản hoàn tất. Chào mừng bạn!', 'success');
      await completeSignIn(session);
    });
  };

  return (
    <Screen
      title="Thiết lập tài khoản"
      subtitle={`${user.full_name} · ${user.student_code ?? ''}`}
      back
      onBack={() => {
        useAuth.setState({ firstLogin: null });
        router.replace('/login');
      }}
      footer={
        <StickyFooter>
          <View className="flex-1">
            <AppButton label={step === 0 ? 'Đổi mật khẩu' : step === 1 ? 'Gửi mã xác thực' : 'Hoàn tất thiết lập'} size="lg" fullWidth loading={loading} onPress={next} />
          </View>
        </StickyFooter>
      }
    >
      <View className="gap-5 px-5 pt-2">
        <Stepper steps={STEPS} current={step} />
        <View className="flex-row items-start gap-3 rounded-card bg-primary-soft p-4">
          <ShieldCheck size={20} color={colors.primary} />
          <AppText variant="body" tone="fg2" className="flex-1">
            {step === 0
              ? 'Tài khoản của bạn đang dùng mật khẩu mặc định do nhà trường cấp. Hãy đặt mật khẩu riêng để bảo vệ tài khoản.'
              : step === 1
                ? 'Email cá nhân dùng để khôi phục mật khẩu và nhận thông báo học tập.'
                : `Nhập mã 6 số đã gửi tới ${email}.${config.useMock ? ' (mock: 123456)' : ''}`}
          </AppText>
        </View>

        {step === 0 ? (
          <>
            <AppInput label="Mật khẩu mới" password value={password} onChangeText={setPassword} autoComplete="new-password" />
            <PasswordChecklist password={password} />
            <AppInput label="Nhập lại mật khẩu mới" password value={confirm} onChangeText={setConfirm} error={error} />
          </>
        ) : step === 1 ? (
          <AppInput label="Email cá nhân" icon={Mail} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={error} />
        ) : (
          <>
            <OtpInput value={otp} onChange={setOtp} error={error} />
            <View className="flex-row items-center justify-between">
              <AppText variant="caption" tone={expiry.done ? 'danger' : 'muted'} accessibilityLiveRegion="polite">
                {expiry.done ? 'Mã đã hết hạn' : `Mã hết hạn sau ${formatCountdown(expiry.remaining)}`}
              </AppText>
              {resend.done ? (
                <Pressable accessibilityRole="button" onPress={sendOtp} hitSlop={8} className="min-h-[44px] justify-center">
                  <AppText variant="bodyStrong" tone="primary">
                    Gửi lại mã
                  </AppText>
                </Pressable>
              ) : (
                <AppText variant="caption" tone="muted">
                  Gửi lại sau {formatCountdown(resend.remaining)}
                </AppText>
              )}
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}
