import { LinearGradient } from 'expo-linear-gradient';
import { GraduationCap } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText } from '@/components/ui/AppText';
import { brandGradient } from '@/theme/tokens';

export function BrandMark({ size = 56, withName = true, subtitle }: { size?: number; withName?: boolean; subtitle?: string }) {
  return (
    <View className="items-center gap-3">
      <LinearGradient
        colors={brandGradient}
        start={{ x: 0, y: 1 }}
        end={{ x: 1, y: 0 }}
        style={{ width: size, height: size, borderRadius: size * 0.28, alignItems: 'center', justifyContent: 'center', shadowColor: '#4F46E5', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
      >
        <GraduationCap size={size * 0.55} color="#FFFFFF" />
      </LinearGradient>
      {withName ? (
        <View className="items-center gap-1">
          <AppText variant="display">Smart LMS</AppText>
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
