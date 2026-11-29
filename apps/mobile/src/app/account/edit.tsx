import { useRouter } from 'expo-router';
import { Camera, Images, Mail, Save } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AppButton, AppCard, AppInput, AppText, Avatar, BottomSheet, Divider, ListItem, OtpInput, Screen, Select, StickyFooter, useToast } from '@/components/ui';
import { useCountdown } from '@/hooks/useCountdown';
import { errorMessage } from '@/lib/api/errors';
import { pickFile, type PickSource } from '@/lib/pick-file';
import { formatCountdown, isEmail, parseVnDate, toVnDate, validateBirthDate, validateFullName, validateOtp, validatePhone } from '@/lib/validation';
import { authService } from '@/services/auth';
import { uploadsService } from '@/services/uploads';
import { useAuth } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';
import type { User } from '@/types/auth';

const GENDERS = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
] as const;

/** Sửa hồ sơ: ảnh đại diện, thông tin cá nhân/học thuật, đổi email bằng OTP. */
export default function EditProfileScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const user = useAuth((s) => s.user) as User;
  const setUser = useAuth((s) => s.setUser);
  const isInstructor = user.role === 'INSTRUCTOR';

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [birth, setBirth] = useState(toVnDate(user.date_of_birth));
  const [gender, setGender] = useState(user.gender ?? '');
  const [address, setAddress] = useState(user.address ?? '');
  const [department, setDepartment] = useState(user.department ?? '');
  const [academicTitle, setAcademicTitle] = useState(user.academic_title ?? '');
  const [specialization, setSpecialization] = useState(user.specialization ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [avatarSheet, setAvatarSheet] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [emailSheet, setEmailSheet] = useState(false);

  const errors = { fullName: validateFullName(fullName), phone: validatePhone(phone), birth: validateBirthDate(birth) };
  const show = (field: keyof typeof errors) => (touched[field] ? errors[field] : null);
  const blur = (field: string) => setTouched((t) => ({ ...t, [field]: true }));

  const changeAvatar = async (source: PickSource) => {
    setAvatarSheet(false);
    try {
      const file = await pickFile(source);
      if (!file) return;
      setAvatarUploading(true);
      const url = await uploadsService.uploadImage(file, 'avatars');
      setUser(await authService.updateProfile({ avatar_url: url }));
      toast('Đã cập nhật ảnh đại diện', 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setAvatarUploading(false);
    }
  };

  const save = async () => {
    setTouched({ fullName: true, phone: true, birth: true });
    if (errors.fullName || errors.phone || errors.birth) return;
    setSaving(true);
    try {
      const patch: Partial<User> = {
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        date_of_birth: birth.trim() ? parseVnDate(birth) : undefined,
        gender: gender || null,
        address: address.trim() || null,
        department: department.trim() || null,
        ...(isInstructor ? { academic_title: academicTitle.trim() || null, specialization: specialization.trim() || null, bio: bio.trim() || null } : {}),
      };
      setUser(await authService.updateProfile(patch));
      toast('Đã lưu thông tin cá nhân', 'success');
      router.back();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding">
      <Screen
        back
        title="Thông tin cá nhân"
        footer={
          <StickyFooter>
            <View className="flex-1">
              <AppButton label="Lưu thay đổi" icon={Save} size="lg" fullWidth loading={saving} onPress={() => void save()} />
            </View>
          </StickyFooter>
        }
      >
        <View className="gap-5 px-4 pt-2">
          <View className="items-center gap-2">
            <Pressable accessibilityRole="button" accessibilityLabel="Đổi ảnh đại diện" onPress={() => setAvatarSheet(true)} disabled={avatarUploading}>
              <Avatar name={user.full_name} uri={user.avatar_url} size={96} />
              <View className="absolute bottom-0 right-0 h-9 w-9 items-center justify-center rounded-full border-2 border-bg bg-primary">
                <Camera size={16} color={colors.onPrimary} />
              </View>
            </Pressable>
            <AppText variant="caption" tone="muted">
              {avatarUploading ? 'Đang tải ảnh lên…' : 'Chạm để đổi ảnh đại diện'}
            </AppText>
          </View>

          <AppCard padded={false}>
            <ListItem icon={Mail} title="Email" subtitle={user.email ?? 'Chưa có email'} meta="Đổi" onPress={() => setEmailSheet(true)} />
            {user.student_code || user.instructor_code ? (
              <>
                <Divider inset={68} />
                <ListItem title={user.student_code ? 'Mã sinh viên' : 'Mã giảng viên'} subtitle={(user.student_code ?? user.instructor_code) as string} meta="Không đổi được" />
              </>
            ) : null}
          </AppCard>

          <View className="gap-4">
            <AppInput label="Họ và tên" value={fullName} onChangeText={setFullName} onBlur={() => blur('fullName')} error={show('fullName')} autoComplete="name" />
            <AppInput label="Số điện thoại" value={phone} onChangeText={setPhone} onBlur={() => blur('phone')} error={show('phone')} keyboardType="phone-pad" placeholder="0901 234 567" autoComplete="tel" />
            <AppInput label="Ngày sinh" value={birth} onChangeText={setBirth} onBlur={() => blur('birth')} error={show('birth')} keyboardType="numbers-and-punctuation" placeholder="dd/mm/yyyy" />
            <View className="gap-2">
              <AppText variant="label" tone="fg2">
                Giới tính
              </AppText>
              <Select
                label="Giới tính"
                value={gender || 'NONE'}
                onChange={(v) => setGender(v === 'NONE' ? '' : v)}
                options={[{ value: 'NONE', label: 'Không nêu' }, ...GENDERS.map((g) => ({ value: g.value, label: g.label }))]}
              />
            </View>
            <AppInput label="Địa chỉ" value={address} onChangeText={setAddress} autoComplete="street-address" />
            <AppInput label="Khoa / Đơn vị" value={department} onChangeText={setDepartment} placeholder="VD: Khoa Công nghệ Thông tin" />
            {isInstructor ? (
              <>
                <AppInput label="Học hàm / học vị" value={academicTitle} onChangeText={setAcademicTitle} placeholder="VD: Tiến sĩ" />
                <AppInput label="Chuyên môn" value={specialization} onChangeText={setSpecialization} />
                <AppInput label="Giới thiệu" value={bio} onChangeText={setBio} multiline textAlignVertical="top" />
              </>
            ) : null}
          </View>
        </View>

        <BottomSheet visible={avatarSheet} onClose={() => setAvatarSheet(false)} title="Ảnh đại diện">
          <View className="rounded-card border border-border bg-surface">
            <ListItem icon={Images} title="Chọn từ thư viện" onPress={() => void changeAvatar('library')} />
            <Divider inset={68} />
            <ListItem icon={Camera} title="Chụp ảnh mới" onPress={() => void changeAvatar('camera')} />
          </View>
        </BottomSheet>
        <ChangeEmailSheet visible={emailSheet} onClose={() => setEmailSheet(false)} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Đổi email 2 bước: nhập email mới → nhập OTP (gửi lại sau 60s). */
function ChangeEmailSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const signIn = useAuth((s) => s.signIn);
  const resend = useCountdown(0);
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const close = () => {
    setStep('email');
    setEmail('');
    setOtp('');
    setError(null);
    onClose();
  };

  const send = async () => {
    if (!isEmail(email)) return setError('Email chưa đúng định dạng.');
    setLoading(true);
    setError(null);
    try {
      toast(await authService.sendChangeEmailOtp(email), 'info');
      setStep('otp');
      resend.restart(60);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const verify = async (code = otp) => {
    const invalid = validateOtp(code);
    if (invalid) return setError(invalid);
    setLoading(true);
    setError(null);
    try {
      await signIn(await authService.verifyChangeEmail(email, code));
      toast('Đổi email thành công', 'success');
      close();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title={step === 'email' ? 'Đổi email' : 'Nhập mã xác thực'}
      subtitle={step === 'otp' ? `Mã 6 số đã gửi tới ${email.trim().toLowerCase()}` : 'Email dùng để đăng nhập và khôi phục mật khẩu'}
      footer={step === 'email' ? <AppButton label="Gửi mã xác thực" fullWidth size="lg" loading={loading} onPress={() => void send()} /> : <AppButton label="Xác nhận đổi email" fullWidth size="lg" loading={loading} onPress={() => void verify()} />}
    >
      <View className="gap-3 pb-2">
        {step === 'email' ? (
          <AppInput label="Email mới" value={email} onChangeText={(v) => { setEmail(v); setError(null); }} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={error} placeholder="ten@iuh.edu.vn" />
        ) : (
          <>
            <OtpInput value={otp} onChange={(v) => { setOtp(v); setError(null); }} onComplete={(code) => void verify(code)} error={error} />
            <AppButton label={resend.done ? 'Gửi lại mã' : `Gửi lại sau ${formatCountdown(resend.remaining)}`} variant="ghost" size="sm" disabled={!resend.done || loading} onPress={() => void send()} />
            <AppButton label="Đổi email khác" variant="ghost" size="sm" onPress={() => setStep('email')} />
          </>
        )}
      </View>
    </BottomSheet>
  );
}
