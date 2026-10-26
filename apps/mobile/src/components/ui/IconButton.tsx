import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export interface IconButtonProps {
  icon: LucideIcon;
  /** Bắt buộc: nhãn đọc màn hình cho nút chỉ có biểu tượng. */
  label: string;
  onPress?: () => void;
  tone?: keyof Palette;
  variant?: 'plain' | 'surface' | 'soft';
  size?: number;
  badge?: number;
  disabled?: boolean;
  testID?: string;
  /** Màu cố định (VD: icon trắng trên banner gradient, ở cả hai chế độ). */
  color?: string;
}

export function IconButton({ icon: Icon, label, onPress, tone = 'fg', variant = 'plain', size = 22, badge, disabled, testID, color }: IconButtonProps) {
  const { colors } = useTheme();
  const box = variant === 'surface' ? 'bg-surface border border-border' : variant === 'soft' ? 'bg-primary-soft' : '';
  return (
    <PressableScale
      testID={testID}
      accessibilityLabel={badge ? `${label}, ${badge} mục mới` : label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      className={`h-11 w-11 items-center justify-center rounded-full ${box} ${disabled ? 'opacity-40' : ''}`}
    >
      <Icon size={size} color={color ?? colors[tone]} />
      {badge ? (
        <View className="absolute right-0.5 top-0.5 min-w-[18px] items-center rounded-full bg-danger px-1">
          <AppText variant="caption" tone="white" style={{ fontSize: 10, lineHeight: 16 }}>
            {badge > 99 ? '99+' : badge}
          </AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}
