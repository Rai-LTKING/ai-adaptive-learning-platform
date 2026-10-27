import { useFocusEffect, useRouter } from 'expo-router';
import { AlertCircle, ArrowRight, Fingerprint, GraduationCap, IdCard, Lock, Mail } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { AppButton, AppInput, AppText, OfflineBanner, SegmentedControl, type TextInputRef } from '@/components/ui';
import { useCompleteSignIn } from '@/hooks/useSession';
import { ApiError, errorMessage, lockReasonOf } from '@/lib/api/errors';
import { biometricAvailable, promptBiometric, readBiometricCredential, type BiometricCredential } from '@/lib/biometric';
import { config, configError } from '@/lib/config';
import { haptics } from '@/lib/haptics';
import { identifierKind, validateIdentifier } from '@/lib/validation';
import { authService } from '@/services/auth';
import { useAuth } from '@/stores/auth';
import { DEMO_LOGINS } from '@/mocks/users';
import { usePrefs } from '@/stores/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

type LoginMode = 'EMAIL' | 'CODE';

/** Thẻ tài khoản mẫu như trang đăng nhập web (trùng seed backend, dùng được cả mock lẫn API thật). */
const DEMO_ACCOUNTS: { label: string; identifier: string; password: string; mockOnly?: boolean }[] = [
  { label: 'Admin', ...DEMO_LOGINS.admin },
  { label: 'Giảng viên', ...DEMO_LOGINS.instructor },
  { label: 'Sinh viên', ...DEMO_LOGINS.student },
  { label: 'Đăng nhập lần đầu', ...DEMO_LOGINS.firstLogin },
  { label: 'GV chờ duyệt', ...DEMO_LOGINS.pendingInstructor, mockOnly: true },
];

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const completeSignIn = useCompleteSignIn();
  const startFirstLogin = useAuth((state) => state.startFirstLogin);
  const biometricEnabled = usePrefs((state) => state.biometricEnabled);
  const passwordRef = useRef<TextInputRef>(null);
  const { colors, scheme } = useTheme();
  const [mode, setMode] = useState<LoginMode>('CODE');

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
    <View className="flex-1 bg-bg">
      <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
        <OfflineBanner />
        <View className="flex-row justify-end px-2">
          <ThemeToggle />
        </View>
        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerClassName="flex-grow justify-center px-4 pb-8 gap-6" keyboardShouldPersistTaps="handled">
            <View className="items-center gap-3">
              <View style={{ width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
                <GraduationCap size={30} color="#FFFFFF" />
              </View>
              <AppText variant="display" align="center">
                Đăng nhập
              </AppText>
            </View>

            <View className="overflow-hidden rounded-3xl border border-border bg-surface" style={scheme === 'light' ? { shadowColor: '#64748B', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 8 } : undefined}>
              <View className="gap-4 p-5">
                {configError ? (
                  <View className="rounded-xl border border-danger bg-danger-soft p-3" accessibilityRole="alert">
                    <AppText variant="caption" tone="danger">
                      {configError}
                    </AppText>
                  </View>
                ) : null}
                <SegmentedControl<LoginMode>
                  segments={[
                    { value: 'EMAIL', label: 'Email' },
                    { value: 'CODE', label: 'Mã SV / Mã GV' },
                  ]}
                  value={mode}
                  onChange={(next) => {
                    setMode(next);
                    setFormError(null);
                  }}
                />

                {lockReason ? (
                  <View accessibilityRole="alert" className="flex-row gap-3 rounded-2xl border border-danger bg-danger-soft p-4">
                    <Lock size={20} color={colors.danger} />
                    <View className="flex-1 gap-1">
                      <AppText variant="bodyStrong" tone="danger">
                        Tài khoản đang bị khóa
                      </AppText>
                      <AppText variant="body" tone="fg2">
                        {lockReason}
                      </AppText>
                    </View>
                  </View>
                ) : null}
                {formError ? (
                  <View accessibilityRole="alert" className="flex-row gap-3 rounded-2xl border border-danger bg-danger-soft p-4">
                    <AlertCircle size={20} color={colors.danger} />
                    <AppText variant="body" tone="danger" className="flex-1" style={{ fontFamily: fonts.semibold }}>
                      {formError}
                    </AppText>
                  </View>
                ) : null}

                <AppInput
                  label={mode === 'EMAIL' ? 'Địa chỉ email' : 'Mã sinh viên / Mã giảng viên'}
                  placeholder={mode === 'EMAIL' ? 'ten@iuh.edu.vn' : '22692271 hoặc GV202601'}
                  icon={mode === 'EMAIL' ? Mail : IdCard}
                  value={identifier}
                  onChangeText={(text) => {
                    setIdentifier(text);
                    setFormError(null);
                  }}
                  onBlur={() => setTouched(true)}
                  keyboardType={mode === 'EMAIL' ? 'email-address' : 'default'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  error={idError}
                  hint={idError ? undefined : kind === 'STUDENT_CODE' ? 'Mã sinh viên' : kind === 'INSTRUCTOR_CODE' ? 'Mã giảng viên' : undefined}
                />
                <View className="gap-1">
                  <AppInput
                    ref={passwordRef}
                    label="Mật khẩu"
                    icon={Lock}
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
                  />
                  <Pressable accessibilityRole="link" onPress={() => router.push('/forgot-password')} hitSlop={8} className="min-h-[40px] justify-center self-end">
                    <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
                      Quên mật khẩu?
                    </AppText>
                  </Pressable>
                </View>

                <AppButton label="Đăng nhập ngay" iconRight={ArrowRight} size="lg" fullWidth loading={loading} onPress={submit} />
                {biometric ? (
                  <AppButton label={`Đăng nhập nhanh · ${biometric.user.full_name}`} icon={Fingerprint} variant="secondary" size="lg" fullWidth disabled={loading} onPress={loginWithBiometric} />
                ) : null}

                <View className="gap-2 border-t border-border pt-4">
                    <AppText variant="label" tone="muted">
                      {config.useMock ? 'Tài khoản demo · mock (OTP 123456)' : 'Tài khoản demo'}
                    </AppText>
                    {DEMO_ACCOUNTS.filter((account) => config.useMock || !account.mockOnly).map((account) => (
                      <Pressable
                        key={account.identifier}
                        accessibilityRole="button"
                        accessibilityLabel={`Điền tài khoản mẫu ${account.label}`}
                        onPress={() => {
                          setMode(account.identifier.includes('@') ? 'EMAIL' : 'CODE');
                          setIdentifier(account.identifier);
                          setPassword(account.password);
                          setFormError(null);
                        }}
                        className="flex-row items-center gap-2 rounded-xl border border-border bg-bg px-3 py-2.5"
                      >
                        <AppText variant="caption" className="flex-1" numberOfLines={1}>
                          <AppText variant="caption" style={{ fontFamily: fonts.bold }}>
                            {account.label}:{' '}
                          </AppText>
                          <AppText variant="caption" tone="fg2">
                            {account.identifier} · {account.password}
                          </AppText>
                        </AppText>
                        <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.semibold }}>
                          Điền
                        </AppText>
                      </Pressable>
                    ))}
                    {config.useMock ? <AppButton label="Mở Component Gallery" variant="ghost" size="sm" onPress={() => router.push('/dev/gallery')} /> : null}
                  </View>
              </View>
            </View>

            <View className="flex-row items-center justify-center gap-1">
              <AppText variant="caption" tone="muted" style={{ fontFamily: fonts.semibold }}>
                Chưa có tài khoản?
              </AppText>
              <Pressable accessibilityRole="link" onPress={() => router.push('/register')} hitSlop={8} className="min-h-[44px] justify-center">
                <AppText variant="caption" tone="primary" style={{ fontFamily: fonts.bold }}>
                  Đăng ký
                </AppText>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
        <View style={{ height: insets.bottom }} />
      </View>
    </View>
  );
}
