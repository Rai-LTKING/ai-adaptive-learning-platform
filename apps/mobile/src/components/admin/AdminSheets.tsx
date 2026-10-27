import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileUp, GraduationCap, Upload, UserPlus } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { TempPasswordCard } from '@/components/admin/TempPasswordCard';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { AppButton, AppInput, AppText, BottomSheet, Select, useToast } from '@/components/ui';
import { parseStudentImport, validateNewStudent } from '@/lib/admin';
import { errorMessage } from '@/lib/api/errors';
import { haptics } from '@/lib/haptics';
import { pickFile } from '@/lib/pick-file';
import { qk } from '@/lib/query-keys';
import { ROLE_LABEL } from '@/lib/roles';
import { isEmail, isStrongPassword } from '@/lib/validation';
import { usersAdminService } from '@/services/admin';
import type { ImportResult, IssuedPassword } from '@/types/admin';
import type { Role } from '@/types/auth';

function useRefreshUsers() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: qk.adminUsers });
    void queryClient.invalidateQueries({ queryKey: qk.adminOverview });
  };
}

/** Thêm 1 sinh viên theo MSSV. Máy chủ cấp mật khẩu tạm (hiện một lần ngay sau khi tạo), buộc đổi khi đăng nhập lần đầu. */
export function CreateStudentSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshUsers();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [className, setClassName] = useState('');
  const [major, setMajor] = useState('');
  const [touched, setTouched] = useState(false);
  const [issued, setIssued] = useState<IssuedPassword | null>(null);

  useEffect(() => {
    if (!visible) return;
    setCode('');
    setName('');
    setEmail('');
    setClassName('');
    setMajor('');
    setTouched(false);
    setIssued(null);
  }, [visible]);

  const errors = validateNewStudent({ student_code: code, full_name: name, email });
  const create = useMutation({
    mutationFn: () => usersAdminService.createStudent({ student_code: code, full_name: name, email, class_name: className, major }),
    onSuccess: ({ user, temporaryPassword }) => {
      haptics.success();
      toast(`Đã thêm ${user.full_name}`, 'success');
      refresh();
      // Giữ sheet mở để quản trị viên lấy mật khẩu tạm (chỉ hiện một lần).
      setIssued({ student_code: user.student_code, full_name: user.full_name, temporaryPassword });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Thêm sinh viên"
      full
      footer={
        issued ? (
          <AppButton label="Xong" size="lg" fullWidth onPress={onClose} />
        ) : (
        <AppButton
          label="Thêm sinh viên"
          icon={GraduationCap}
          size="lg"
          fullWidth
          loading={create.isPending}
          onPress={() => {
            setTouched(true);
            if (!errors.student_code && !errors.full_name && !errors.email) create.mutate();
          }}
        />
        )
      }
    >
      {issued ? (
        <View className="gap-3 pb-2">
          <AppText variant="body">
            {issued.full_name} · MSSV {issued.student_code}
          </AppText>
          <TempPasswordCard rows={[issued]} />
        </View>
      ) : (
      <View className="gap-4 pb-2">
        <AppInput label="Mã số sinh viên" value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="Để trống để hệ thống tự cấp" error={touched ? errors.student_code : null} />
        <AppInput label="Họ và tên" value={name} onChangeText={setName} error={touched ? errors.full_name : null} autoComplete="name" />
        <AppInput label="Email (không bắt buộc)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={touched ? errors.email : null} />
        <AppInput label="Lớp sinh hoạt (không bắt buộc)" value={className} onChangeText={setClassName} autoCapitalize="characters" placeholder="VD: DHKTPM18A" />
        <AppInput label="Chuyên ngành (không bắt buộc)" value={major} onChangeText={setMajor} placeholder="VD: Kỹ thuật Phần mềm" />
      </View>
      )}
    </BottomSheet>
  );
}

const ROLES: Role[] = ['INSTRUCTOR', 'ADMIN', 'STUDENT'];

/** Tạo tài khoản khác (web: "+ Tạo Tài Khoản Khác"): giảng viên tạo ở đây được duyệt sẵn. */
export function CreateUserSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshUsers();
  const [role, setRole] = useState<Role>('INSTRUCTOR');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setRole('INSTRUCTOR');
    setName('');
    setEmail('');
    setPassword('');
    setCode('');
    setTouched(false);
  }, [visible]);

  const errors = {
    name: name.trim().length < 2 ? 'Họ tên phải từ 2 ký tự.' : null,
    email: !isEmail(email) ? 'Email chưa đúng định dạng.' : null,
    password: !isStrongPassword(password) ? 'Mật khẩu chưa đủ mạnh.' : null,
  };
  const create = useMutation({
    mutationFn: () =>
      usersAdminService.createUser({
        role,
        full_name: name,
        email,
        password,
        student_code: role === 'STUDENT' ? code : undefined,
        instructor_code: role === 'INSTRUCTOR' ? code : undefined,
      }),
    onSuccess: (user) => {
      haptics.success();
      toast(`Đã tạo tài khoản ${ROLE_LABEL[user.role]}: ${user.full_name}`, 'success');
      refresh();
      onClose();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Tạo tài khoản"
      subtitle="Giảng viên tạo tại đây được duyệt sẵn, đăng nhập được ngay"
      full
      footer={
        <AppButton
          label="Tạo tài khoản"
          icon={UserPlus}
          size="lg"
          fullWidth
          loading={create.isPending}
          onPress={() => {
            setTouched(true);
            if (!errors.name && !errors.email && !errors.password) create.mutate();
          }}
        />
      }
    >
      <View className="gap-4 pb-2">
        <Select label="Vai trò tài khoản" value={role} onChange={setRole} options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
        <AppInput label="Họ và tên" value={name} onChangeText={setName} error={touched ? errors.name : null} />
        <AppInput label="Email đăng nhập" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={touched ? errors.email : null} />
        {role !== 'ADMIN' ? (
          <AppInput label={role === 'INSTRUCTOR' ? 'Mã giảng viên (không bắt buộc)' : 'Mã số sinh viên (không bắt buộc)'} value={code} onChangeText={setCode} autoCapitalize="characters" placeholder={role === 'INSTRUCTOR' ? 'VD: GV202603' : 'Để trống để hệ thống tự cấp'} />
        ) : null}
        <AppInput label="Mật khẩu ban đầu" value={password} onChangeText={setPassword} password error={touched ? errors.password : null} autoComplete="new-password" />
        <PasswordChecklist password={password} />
      </View>
    </BottomSheet>
  );
}

/** Import danh sách sinh viên (web: "📥 Import Danh Sách SV"): dán văn bản hoặc chọn tệp CSV, xem trước rồi gửi. */
export function ImportStudentsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshUsers();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const parsed = useMemo(() => parseStudentImport(text), [text]);

  useEffect(() => {
    if (!visible) return;
    setText('');
    setFileName(null);
    setResult(null);
  }, [visible]);

  const pickCsv = async () => {
    try {
      const file = await pickFile('document');
      if (!file) return;
      const content = await (await fetch(file.uri)).text();
      setText(content);
      setFileName(file.name);
      setResult(null);
    } catch (error) {
      toast(`${errorMessage(error)} Bạn có thể dán nội dung CSV vào ô bên dưới.`, 'error');
    }
  };

  const submit = useMutation({
    mutationFn: () => usersAdminService.importStudents(parsed.rows),
    onSuccess: (data) => {
      haptics.success();
      setResult(data);
      toast(`Import xong: ${data.addedCount} thêm mới, ${data.duplicateCount} trùng, ${data.invalidCount} lỗi`, data.addedCount ? 'success' : 'info');
      refresh();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Import danh sách sinh viên"
      subtitle="Mỗi dòng: MSSV, Họ tên, Email — hoặc tệp CSV có dòng tiêu đề"
      full
      footer={
        result ? (
          <AppButton label="Xong" size="lg" fullWidth onPress={onClose} />
        ) : (
          <AppButton label={parsed.rows.length ? `Import ${parsed.rows.length} sinh viên` : 'Import'} icon={Upload} size="lg" fullWidth disabled={!parsed.rows.length} loading={submit.isPending} onPress={() => submit.mutate()} />
        )
      }
    >
      <View className="gap-4 pb-2">
        <AppButton label={fileName ? `Đã chọn: ${fileName}` : 'Chọn tệp CSV'} icon={FileUp} variant="secondary" fullWidth onPress={() => void pickCsv()} />
        <AppInput
          label="Hoặc dán danh sách"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setResult(null);
          }}
          multiline
          textAlignVertical="top"
          autoCapitalize="none"
          placeholder={'22692271, Nguyễn Văn A, a@gmail.com\n22692272, Trần Văn B'}
        />
        {text.trim() ? (
          <View className="gap-1 rounded-xl border border-border bg-bg p-3">
            <AppText variant="bodyStrong">
              {parsed.rows.length} sinh viên hợp lệ{parsed.skipped.length ? ` · bỏ qua ${parsed.skipped.length} dòng` : ''}
            </AppText>
            {parsed.rows.slice(0, 3).map((row) => (
              <AppText key={row.student_code} variant="caption" tone="fg2" numberOfLines={1}>
                {row.student_code} · {row.full_name}
                {row.email ? ` · ${row.email}` : ''}
              </AppText>
            ))}
            {parsed.rows.length > 3 ? (
              <AppText variant="caption" tone="muted">
                … và {parsed.rows.length - 3} sinh viên khác
              </AppText>
            ) : null}
            {parsed.skipped.slice(0, 3).map((s) => (
              <AppText key={s.line} variant="caption" tone="warning">
                Dòng {s.line}: {s.reason}
              </AppText>
            ))}
          </View>
        ) : null}
        {result ? (
          <View className="gap-1 rounded-xl border border-success bg-success-soft p-3">
            <AppText variant="bodyStrong" tone="success">
              Đã thêm {result.addedCount}/{result.total} sinh viên
            </AppText>
            <AppText variant="caption" tone="fg2">
              {result.duplicateCount} trùng MSSV · {result.invalidCount} lỗi
            </AppText>
            {result.duplicate.slice(0, 3).map((d) => (
              <AppText key={d.student_code} variant="caption" tone="muted">
                Trùng: {d.student_code} · {d.full_name}
              </AppText>
            ))}
          </View>
        ) : null}
        {result?.successful?.length ? <TempPasswordCard rows={result.successful} /> : null}
      </View>
    </BottomSheet>
  );
}
