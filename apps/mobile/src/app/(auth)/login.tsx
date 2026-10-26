import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { AlertCircle, ArrowRight, Fingerprint, GraduationCap, IdCard, Lock, Mail, Sparkles } from 'lucide-react-native';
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
import { brandGradient, fonts, type Palette } from '@/theme/tokens';

type LoginMode = 'EMAIL' | 'CODE';

/** Thẻ tài khoản mẫu như trang đăng nhập web (trùng seed backend, dùng được cả mock lẫn API thật). */
const DEMO_ACCOUNTS: { label: string; identifier: string; password: string; emoji: string; tone: keyof Palette; soft: keyof Palette; mockOnly?: boolean }[] = [
  { label: 'Admin', ...DEMO_LOGINS.admin, emoji: '👑', tone: 'violet', soft: 'violetSoft' },
  { label: 'Giảng viên', ...DEMO_LOGINS.instructor, emoji: '👨‍🏫', tone: 'success', soft: 'successSoft' },
  { label: 'Sinh viên', ...DEMO_LOGINS.student, emoji: '🎓', tone: 'info', soft: 'infoSoft' },
  { label: 'Đăng nhập lần đầu', ...DEMO_LOGINS.firstLogin, emoji: '⚡', tone: 'warning', soft: 'warningSoft' },
  { label: 'GV chờ duyệt', ...DEMO_LOGINS.pendingInstructor, emoji: '⏳', tone: 'fg2', soft: 'subtle', mockOnly: true },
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
      <LinearGradient colors={scheme === 'light' ? ['#F8FAFC', '#EEF2FF', '#F1F5F9'] : [colors.bg, colors.bg, colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, paddingTop: insets.top }}>
        <OfflineBanner />
        <View className="flex-row justify-end px-2">
          <ThemeToggle />
        </View>
        <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerClassName="flex-grow justify-center px-4 pb-8 gap-6" keyboardShouldPersistTaps="handled">
            <View className="items-center gap-3">
              <LinearGradient colors={brandGradient} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', shadowColor: '#4F46E5', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
                <GraduationCap size={34} color="#FFFFFF" />
              </LinearGradient>
              <AppText variant="display" align="center">
                Smart LMS
              </AppText>
              <AppText variant="body" tone="muted" align="center" style={{ fontFamily: fonts.semibold }}>
                Đăng nhập để tiếp tục hành trình học tập cùng AI
              </AppText>
            </View>

            <View className="overflow-hidden rounded-3xl border border-border bg-surface" style={scheme === 'light' ? { shadowColor: '#64748B', shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 8 } : undefined}>
              <LinearGradient colors={['#4F46E5', '#4F46E5', '#9333EA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 6 }} />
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

                <View className="flex-row items-center gap-2 rounded-xl border border-border bg-bg px-3.5 py-2.5">
                  <Sparkles size={16} color={colors.primary} />
                  <AppText variant="caption" tone="fg2" className="flex-1">
                    {mode === 'EMAIL' ? 'Dành cho Quản trị viên, Giảng viên và Học viên đã có email.' : 'Dành cho Sinh viên (mã số trường cấp) và Giảng viên (mã GV).'}
                  </AppText>
                </View>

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
                  placeholder={mode === 'EMAIL' ? 'ví dụ: admin@lms.edu.vn' : 'Ví dụ: 22692271 hoặc GV202601'}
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
                  hint={idError ? undefined : kind === 'STUDENT_CODE' ? 'Đăng nhập bằng mã sinh viên' : kind === 'INSTRUCTOR_CODE' ? 'Đăng nhập bằng mã giảng viên' : undefined}
                />
                <View className="gap-1">
                  <AppInput
                    ref={passwordRef}
                    label="Mật khẩu"
                    icon={Lock}
                    password
                    placeholder={mode === 'CODE' ? 'Mật khẩu (lần đầu: 123456789)' : 'Nhập mật khẩu của bạn'}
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
                      {config.useMock ? 'Tài khoản mẫu · chế độ mock (OTP 123456)' : 'Tài khoản mẫu đánh giá đồ án'}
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
                        className="flex-row items-center gap-2 rounded-xl border px-3 py-2.5"
                        style={{ backgroundColor: colors[account.soft], borderColor: colors[account.soft] }}
                      >
                        <AppText variant="caption" className="flex-1" numberOfLines={1}>
                          <AppText variant="caption" style={{ fontFamily: fonts.bold, color: colors[account.tone] }}>
                            {account.emoji} {account.label}:{' '}
                          </AppText>
                          <AppText variant="caption" tone="fg2" >
                            {account.identifier} · {account.password}
                          </AppText>
                        </AppText>
                        <AppText variant="caption" style={{ fontFamily: fonts.semibold, color: colors[account.tone] }}>
                          Điền mẫu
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
                  Đăng ký học viên mới
                </AppText>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
        <View style={{ height: insets.bottom }} />
      </LinearGradient>
    </View>
  );
}
