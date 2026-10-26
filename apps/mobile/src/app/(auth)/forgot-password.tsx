import { useRouter } from 'expo-router';
import { KeyRound, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { AppButton, AppInput, AppText, OtpInput, Screen, StickyFooter, useToast } from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';
import { useCountdown } from '@/hooks/useCountdown';
import { errorMessage } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { formatCountdown, isEmail, isStrongPassword, validateOtp } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const resend = useCountdown(0);
  const [step, setStep] = useState<0 | 1>(0);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requestCode = async () => {
    if (!isEmail(email)) {
      setError('Email chưa đúng định dạng, ví dụ: ten@iuh.edu.vn.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await authService.forgotRequest(email);
      resend.restart(60);
      setStep(1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const reset = async () => {
    const otpError = validateOtp(otp);
    if (otpError) return setError(otpError);
    if (!isStrongPassword(password)) return setError('Mật khẩu mới chưa đủ các điều kiện.');
    if (password !== confirm) return setError('Hai mật khẩu chưa khớp nhau.');
    setError(null);
    setLoading(true);
    try {
      await authService.forgotReset(email, otp, password);
      toast('Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.', 'success');
      router.replace('/login');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      title="Quên mật khẩu"
      back
      footer={
        <StickyFooter>
          <View className="flex-1">
            {step === 0 ? (
              <AppButton label="Gửi mã đặt lại" size="lg" fullWidth loading={loading} onPress={requestCode} />
            ) : (
              <AppButton label="Đặt mật khẩu mới" icon={KeyRound} size="lg" fullWidth loading={loading} onPress={reset} />
            )}
          </View>
        </StickyFooter>
      }
    >
      <View className="gap-5 px-5 pt-2">
        <Stepper steps={['Email', 'Mã & mật khẩu mới']} current={step} />
        {step === 0 ? (
          <>
            <AppText variant="body" tone="fg2">
              Nhập email đã đăng ký. Chúng tôi sẽ gửi mã 6 số để bạn đặt mật khẩu mới.
            </AppText>
            <AppInput label="Email" icon={Mail} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={error} />
          </>
        ) : (
          <>
            <View className="flex-row items-center gap-2 rounded-card bg-primary-soft p-3">
              <Mail size={16} color={colors.primary} />
              <AppText variant="caption" tone="primary" className="flex-1">
                Đã gửi mã tới {email}
                {config.useMock ? ' · mock: 123456' : ''}
              </AppText>
            </View>
            <OtpInput value={otp} onChange={setOtp} />
            <View className="flex-row justify-end">
              {resend.done ? (
                <Pressable accessibilityRole="button" onPress={requestCode} hitSlop={8} className="min-h-[44px] justify-center">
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
            <AppInput label="Mật khẩu mới" password value={password} onChangeText={setPassword} autoComplete="new-password" />
            <PasswordChecklist password={password} />
            <AppInput label="Nhập lại mật khẩu mới" password value={confirm} onChangeText={setConfirm} error={error} />
          </>
        )}
      </View>
    </Screen>
  );
}
