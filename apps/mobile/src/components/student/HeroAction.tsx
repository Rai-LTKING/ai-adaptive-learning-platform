import { LinearGradient } from 'expo-linear-gradient';
import { AlarmClock, BookOpenCheck, Layers, Sparkles, Target, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { dueLabel } from '@/lib/format';
import { REASON_META, recommendationTitle } from '@/lib/recommendations';
import type { Recommendation, RecommendationReason } from '@/types/domain';

const ICON: Record<RecommendationReason, LucideIcon> = {
  DEADLINE: AlarmClock,
  REMEDIATE: Target,
  PRACTICE: Sparkles,
  NEXT: BookOpenCheck,
  REVIEW_FLASHCARDS: Layers,
};

/** Màu thương hiệu cố định (không đổi theo theme) để chữ trắng luôn đủ tương phản. */
import { brandGradient } from '@/theme/tokens';
const GRADIENT = brandGradient;

export interface HeroActionProps {
  item: Recommendation;
  onStart: () => void;
  onSkip: () => void;
  skipping?: boolean;
}

/** Thẻ "Việc nên làm tiếp" nổi bật trên trang chủ (theo Adaptive Engine). */
export function HeroAction({ item, onStart, onSkip, skipping }: HeroActionProps) {
  const meta = REASON_META[item.reason_code];
  const Icon = ICON[item.reason_code];
  const due = item.reason_code === 'DEADLINE' ? (item.payload?.due_at as string | undefined) ?? item.expires_at : null;

  return (
    <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 20, padding: 18 }}>
      <View className="flex-row items-center gap-2">
        <View className="max-w-full flex-row items-center gap-1.5 rounded-full px-2.5 py-1" style={{ backgroundColor: 'rgba(255,255,255,0.18)' }}>
          <Icon size={14} color="#FFFFFF" />
          <AppText variant="caption" numberOfLines={1} style={{ color: '#FFFFFF', flexShrink: 1 }}>
            {meta.label}
            {due ? ` · ${dueLabel(due)}` : ''}
          </AppText>
        </View>
      </View>
      <AppText variant="h1" style={{ color: '#FFFFFF', marginTop: 12 }} numberOfLines={2}>
        {recommendationTitle(item)}
      </AppText>
      <AppText variant="body" style={{ color: 'rgba(255,255,255,0.86)', marginTop: 4 }} numberOfLines={3}>
        {item.reasoning}
      </AppText>
      {item.course_title ? (
        <AppText variant="caption" style={{ color: 'rgba(255,255,255,0.72)', marginTop: 6 }} numberOfLines={1}>
          {item.course_title}
        </AppText>
      ) : null}
      <View className="mt-4 flex-row items-center gap-3">
        <PressableScale accessibilityLabel={`${meta.cta}: ${recommendationTitle(item)}`} onPress={onStart} className="h-11 flex-1 items-center justify-center rounded-button bg-white">
          <AppText variant="bodyStrong" numberOfLines={1} style={{ color: '#4338CA' }}>
            {meta.cta}
          </AppText>
        </PressableScale>
        <PressableScale accessibilityLabel="Để sau" onPress={onSkip} disabled={skipping} className="h-11 items-center justify-center rounded-button px-4" style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}>
          <AppText variant="bodyStrong" style={{ color: '#FFFFFF' }}>
            {skipping ? 'Đang ẩn…' : 'Để sau'}
          </AppText>
        </PressableScale>
      </View>
    </LinearGradient>
  );
}
