import { useFocusEffect, useRouter } from 'expo-router';
import { Fingerprint, IdCard, LogIn, Mail } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/auth/BrandMark';
import { AppButton, AppCard, AppInput, AppText, Chip, OfflineBanner, type TextInputRef } from '@/components/ui';
import { useCompleteSignIn } from '@/hooks/useSession';
import { ApiError, errorMessage, lockReasonOf } from '@/lib/api/errors';
import { biometricAvailable, promptBiometric, readBiometricCredential, type BiometricCredential } from '@/lib/biometric';
import { config } from '@/lib/config';
import { haptics } from '@/lib/haptics';
import { identifierKind, validateIdentifier } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';

const DEMO_ACCOUNTS = [
  { label: 'Sinh viên', identifier: '22692271' },
  { label: 'Giảng viên', identifier: 'GV202601' },
  { label: 'Quản trị', identifier: 'admin@iuh.edu.vn' },
  { label: 'SV lần đầu', identifier: '22690001' },
  { label: 'GV chờ duyệt', identifier: 'gvmoi@iuh.edu.vn' },
];

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const completeSignIn = useCompleteSignIn();
  const startFirstLogin = useAuth((state) => state.startFirstLogin);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);
  const passwordRef = useRef<TextInputRef>(null);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lockReason, setLockReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [biometric, setBiometric] = useState<BiometricCredential | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        if (!biometricEnabled || !(await biometricAvailable())) return;
        const credential = await readBiometricCredential();
        if (active) setBiometric(credential);
      })();
      return () => {
        active = false;
      };
    }, [biometricEnabled]),
  );

  const idError = touched ? validateIdentifier(identifier) : null;
  const kind = identifierKind(identifier);
  const kindHint = kind === 'STUDENT_CODE' ? 'Đăng nhập bằng mã sinh viên' : kind === 'INSTRUCTOR_CODE' ? 'Đăng nhập bằng mã giảng viên' : 'Email, mã sinh viên (8 số) hoặc mã giảng viên (GV…)';

  const submit = async () => {
    setTouched(true);
    setFormError(null);
    setLockReason(null);
    if (validateIdentifier(identifier) || !password) {
      if (!password) setFormError('Nhập mật khẩu để tiếp tục.');
      haptics.error();
      return;
    }
    setLoading(true);
    try {
      const result = await authService.login(identifier, password);
      if (result.kind === 'FIRST_LOGIN') {
        startFirstLogin({ tempToken: result.tempToken, user: result.user, currentPassword: password });
        router.push('/first-login-setup');
        return;
      }
      await completeSignIn(result.session);
    } catch (error) {
      haptics.error();
      if (error instanceof ApiError && error.code === 'ACCOUNT_LOCKED') setLockReason(lockReasonOf(error.details as never));
      else setFormError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const loginWithBiometric = async () => {
    if (!biometric) return;
    if (!(await promptBiometric())) return;
    setLoading(true);
    try {
      const accessToken = await authService.refreshWith(biometric.refreshToken);
      const signInUser = { ...biometric.user };
      await completeSignIn({ user: signInUser as never, accessToken, refreshToken: biometric.refreshToken });
      const me = await authService.me().catch(() => null);
      if (me) useAuth.getState().setUser(me);
    } catch (error) {
      setFormError(`${errorMessage(error)} Vui lòng đăng nhập bằng mật khẩu.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <OfflineBanner />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerClassName="flex-grow justify-center px-5 py-8 gap-6" keyboardShouldPersistTaps="handled">
          <BrandMark subtitle="Học tập thích ứng cùng AI — đăng nhập để tiếp tục" />

          {lockReason ? (
            <View accessibilityRole="alert" className="gap-1 rounded-card border border-danger bg-danger-soft p-4">
              <AppText variant="bodyStrong" tone="danger">
                Tài khoản đang bị khóa
              </AppText>
              <AppText variant="body" tone="fg2">
                {lockReason}
              </AppText>
            </View>
          ) : null}

          <View className="gap-4">
            <AppInput
              label="Email, mã sinh viên hoặc mã giảng viên"
              placeholder="22692271 · GV202601 · ten@iuh.edu.vn"
              icon={kind === 'EMAIL' ? Mail : IdCard}
              value={identifier}
              onChangeText={(text) => {
                setIdentifier(text);
                setFormError(null);
              }}
              onBlur={() => setTouched(true)}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              error={idError}
              hint={kindHint}
            />
            <AppInput
              ref={passwordRef}
              label="Mật khẩu"
              password
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setFormError(null);
              }}
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submit}
              error={formError}
            />
            <Pressable accessibilityRole="link" onPress={() => router.push('/forgot-password')} hitSlop={8} className="min-h-[44px] justify-center self-end">
              <AppText variant="bodyStrong" tone="primary">
                Quên mật khẩu?
              </AppText>
            </Pressable>
          </View>

          <View className="gap-3">
            <AppButton label="Đăng nhập" icon={LogIn} size="lg" fullWidth loading={loading} onPress={submit} />
            {biometric ? (
              <AppButton
                label={`Đăng nhập nhanh · ${biometric.user.full_name}`}
                icon={Fingerprint}
                variant="secondary"
                size="lg"
                fullWidth
                disabled={loading}
                onPress={loginWithBiometric}
              />
            ) : null}
            <View className="flex-row items-center justify-center gap-1">
              <AppText variant="body" tone="muted">
                Chưa có tài khoản?
              </AppText>
              <Pressable accessibilityRole="link" onPress={() => router.push('/register')} hitSlop={8} className="min-h-[44px] justify-center">
                <AppText variant="bodyStrong" tone="primary">
                  Tạo tài khoản
                </AppText>
              </Pressable>
            </View>
          </View>

          {config.useMock ? (
            <AppCard className="gap-3">
              <AppText variant="label" tone="muted">
                TÀI KHOẢN DEMO (CHẾ ĐỘ MOCK · MẬT KHẨU BẤT KỲ ≥ 8 KÝ TỰ)
              </AppText>
              <View className="flex-row flex-wrap gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <Chip
                    key={account.identifier}
                    label={account.label}
                    selected={identifier === account.identifier}
                    onPress={() => {
                      setIdentifier(account.identifier);
                      setPassword('Matkhau@123');
                      setFormError(null);
                    }}
                  />
                ))}
              </View>
              <AppButton label="Mở Component Gallery" variant="ghost" size="sm" onPress={() => router.push('/dev/gallery')} />
            </AppCard>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <View style={{ height: insets.bottom }} />
    </View>
  );
}
