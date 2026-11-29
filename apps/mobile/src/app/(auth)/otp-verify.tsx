import { useRouter } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppButton, AppText, OtpInput, Screen, StickyFooter, useToast } from '@/components/ui';
import { useCountdown } from '@/hooks/useCountdown';
import { useCompleteSignIn } from '@/hooks/useSession';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { formatCountdown, validateOtp } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useRegistration } from '@/stores/registration';
import { useTheme } from '@/theme/ThemeProvider';

export default function OtpVerifyScreen() {
  const router = useRouter();
  const draft = useRegistration((state) => state.draft);
  const setDraft = useRegistration((state) => state.setDraft);
  const completeSignIn = useCompleteSignIn();
  const toast = useToast();
  const { colors } = useTheme();
  const resend = useCountdown(60);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const redirected = useRef(false);

  useEffect(() => {
    if (!draft && !redirected.current) {
      redirected.current = true;
      router.replace('/register');
    }
  }, [draft, router]);

  if (!draft) return null;

  const verify = async (code = otp) => {
    const invalid = validateOtp(code);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const session = await authService.verifyRegistration(draft.email, code);
      toast(draft.role === 'INSTRUCTOR' ? 'Đã gửi hồ sơ giảng viên chờ phê duyệt' : 'Kích hoạt tài khoản thành công', 'success');
      setDraft(null);
      await completeSignIn(session);
    } catch (err) {
      setError(errorMessage(err));
      setOtp('');
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async () => {
    setResending(true);
    try {
      await authService.register(draft);
      resend.restart(60);
      toast('Đã gửi lại mã xác thực', 'info');
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const seconds = Number((err.details as { cooldownRemaining?: number })?.cooldownRemaining) || 60;
        resend.restart(seconds);
      }
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen
      title="Xác thực email"
      subtitle="Bước 2/2"
      back
      footer={
        <StickyFooter>
          <View className="flex-1">
            <AppButton label="Xác thực & kích hoạt" size="lg" fullWidth loading={loading} onPress={() => verify()} />
          </View>
        </StickyFooter>
      }
    >
      <View className="gap-6 px-5 pt-4">
        <View className="items-center gap-3">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
            <MailCheck size={28} color={colors.primary} />
          </View>
          <AppText variant="body" tone="fg2" align="center">
            Nhập mã 6 số đã gửi tới{'\n'}
            <AppText variant="bodyStrong">{draft.email}</AppText>
          </AppText>
          {config.useMock ? (
            <AppText variant="caption" tone="muted">
              Chế độ mock: mã đúng là 123456
            </AppText>
          ) : null}
        </View>
        <OtpInput value={otp} onChange={setOtp} onComplete={(code) => verify(code)} error={error} />
        <View className="flex-row items-center justify-center gap-1">
          <AppText variant="body" tone="muted">
            Không nhận được mã?
          </AppText>
          {resend.done ? (
            <Pressable accessibilityRole="button" onPress={resendCode} disabled={resending} hitSlop={8} className="min-h-[44px] justify-center">
              <AppText variant="bodyStrong" tone="primary">
                {resending ? 'Đang gửi…' : 'Gửi lại mã'}
              </AppText>
            </Pressable>
          ) : (
            <AppText variant="bodyStrong" tone="muted" accessibilityLiveRegion="polite">
              Gửi lại sau {formatCountdown(resend.remaining)}
            </AppText>
          )}
        </View>
      </View>
    </Screen>
  );
}
