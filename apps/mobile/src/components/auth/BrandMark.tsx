import { LinearGradient } from 'expo-linear-gradient';
import { GraduationCap } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/theme/ThemeProvider';

export function BrandMark({ size = 56, withName = true, subtitle }: { size?: number; withName?: boolean; subtitle?: string }) {
  const { colors } = useTheme();
  return (
    <View className="items-center gap-3">
      <LinearGradient
        colors={[colors.primary, colors.violet]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center' }}
      >
        <GraduationCap size={size * 0.55} color="#FFFFFF" />
      </LinearGradient>
      {withName ? (
        <View className="items-center gap-1">
          <AppText variant="h1">Smart LMS</AppText>
          {subtitle ? (
            <AppText variant="body" tone="muted" align="center">
              {subtitle}
            </AppText>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
