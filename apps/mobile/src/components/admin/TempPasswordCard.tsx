import { KeyRound, Share2 } from 'lucide-react-native';
import { Share, View } from 'react-native';
import { AppButton, AppText } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import type { IssuedPassword } from '@/types/admin';

/** Chuỗi chia sẻ (CSV: MSSV,Họ tên,Mật khẩu tạm) để quản trị viên gửi cho sinh viên. */
export function tempPasswordCsv(rows: IssuedPassword[]): string {
  return ['MSSV,Họ tên,Mật khẩu tạm', ...rows.map((r) => `${r.student_code ?? ''},"${r.full_name.replace(/"/g, '""')}",${r.temporaryPassword}`)].join('\n');
}

/** Mật khẩu tạm vừa cấp: chỉ hiện một lần, chữ chọn được để sao chép, kèm nút chia sẻ. */
export function TempPasswordCard({ rows }: { rows: IssuedPassword[] }) {
  const { colors } = useTheme();
  if (rows.length === 0) return null;
  const single = rows.length === 1 ? rows[0] : null;
  return (
    <View className="gap-3 rounded-card border border-warning bg-warning-soft p-4">
      <View className="flex-row items-center gap-2">
        <KeyRound size={16} color={colors.warning} />
        <AppText variant="bodyStrong">Mật khẩu tạm · chỉ hiện một lần</AppText>
      </View>
      {single ? (
        <AppText selectable variant="h2" style={{ fontFamily: fonts.bold, letterSpacing: 1 }} accessibilityLabel={`Mật khẩu tạm ${single.temporaryPassword.split('').join(' ')}`}>
          {single.temporaryPassword}
        </AppText>
      ) : (
        <View className="gap-1">
          {rows.slice(0, 8).map((row) => (
            <AppText key={row.student_code ?? row.full_name} selectable variant="caption" tone="fg2" numberOfLines={1}>
              {row.student_code} · {row.full_name} · <AppText variant="caption" style={{ fontFamily: fonts.bold }}>{row.temporaryPassword}</AppText>
            </AppText>
          ))}
          {rows.length > 8 ? (
            <AppText variant="caption" tone="muted">
              … và {rows.length - 8} sinh viên khác (có trong tệp chia sẻ)
            </AppText>
          ) : null}
        </View>
      )}
      <AppButton
        label={single ? 'Chia sẻ mật khẩu' : `Chia sẻ ${rows.length} mật khẩu (CSV)`}
        icon={Share2}
        variant="secondary"
        fullWidth
        onPress={() => void Share.share({ message: single ? `${single.full_name} (${single.student_code ?? ''}): ${single.temporaryPassword}` : tempPasswordCsv(rows) })}
      />
    </View>
  );
}
