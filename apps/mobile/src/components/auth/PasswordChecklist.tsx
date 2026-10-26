import { Check, Circle } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/ui';
import { passwordRules, passwordStrength } from '@/lib/validation';
import { useTheme } from '@/theme/ThemeProvider';

const STRENGTH_LABEL = ['', 'Yếu', 'Trung bình', 'Khá', 'Mạnh'];

/** Thanh độ mạnh + danh sách điều kiện mật khẩu (khớp quy tắc của lms-api). */
export function PasswordChecklist({ password }: { password: string }) {
  const { colors } = useTheme();
  const strength = passwordStrength(password);
  const tones = [colors.border, colors.danger, colors.warning, colors.primary, colors.success];
  return (
    <View className="gap-2" accessibilityLabel={`Độ mạnh mật khẩu: ${STRENGTH_LABEL[strength] || 'chưa nhập'}`}>
      <View className="flex-row items-center gap-2">
        <View className="flex-1 flex-row gap-1">
          {[1, 2, 3, 4].map((step) => (
            <View key={step} className="h-1.5 flex-1 rounded-full" style={{ backgroundColor: step <= strength ? tones[strength] : colors.border }} />
          ))}
        </View>
        <AppText variant="caption" tone="muted" style={{ minWidth: 70, textAlign: 'right' }}>
          {STRENGTH_LABEL[strength]}
        </AppText>
      </View>
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        {passwordRules(password).map((rule) => (
          <View key={rule.id} className="flex-row items-center gap-1.5" style={{ minWidth: '45%' }}>
            {rule.ok ? <Check size={14} color={colors.success} /> : <Circle size={12} color={colors.muted} />}
            <AppText variant="caption" tone={rule.ok ? 'success' : 'muted'}>
              {rule.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}
