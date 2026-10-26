import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { AppText } from './AppText';

/** Chỉ báo các bước (VD: thiết lập tài khoản 3 bước). */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-start" accessibilityLabel={`Bước ${current + 1} trên ${steps.length}: ${steps[current]}`}>
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <View key={label} className="flex-1 items-center gap-1.5">
            <View className="w-full flex-row items-center">
              <View className={`h-0.5 flex-1 ${index === 0 ? 'opacity-0' : done || active ? 'bg-primary' : 'bg-border'}`} />
              <View className={`h-8 w-8 items-center justify-center rounded-full ${done ? 'bg-primary' : active ? 'border-2 border-primary bg-primary-soft' : 'border border-border bg-surface'}`}>
                {done ? (
                  <Check size={16} color={colors.onPrimary} />
                ) : (
                  <AppText variant="caption" tone={active ? 'primary' : 'muted'}>
                    {index + 1}
                  </AppText>
                )}
              </View>
              <View className={`h-0.5 flex-1 ${index === steps.length - 1 ? 'opacity-0' : done ? 'bg-primary' : 'bg-border'}`} />
            </View>
            <AppText variant="caption" tone={active ? 'fg' : 'muted'} align="center" numberOfLines={2}>
              {label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}
