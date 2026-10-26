import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppText, useMotionOff } from '@/components/ui';

/** Thẻ ghi nhớ lật 3D (chạm để lật). Giảm chuyển động → đổi mặt tức thì. */
export function FlipCard({ front, back, flipped, onFlip, caption }: { front: string; back: string; flipped: boolean; onFlip: () => void; caption?: string }) {
  const reduceMotion = useMotionOff();
  const rotation = useSharedValue(flipped ? 180 : 0);
  useEffect(() => {
    rotation.value = reduceMotion ? (flipped ? 180 : 0) : withTiming(flipped ? 180 : 0, { duration: 320, easing: Easing.inOut(Easing.cubic) });
  }, [flipped, reduceMotion, rotation]);

  const frontStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 1000 }, { rotateY: `${rotation.value}deg` }], opacity: interpolate(rotation.value, [80, 100], [1, 0], 'clamp') }));
  const backStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 1000 }, { rotateY: `${rotation.value - 180}deg` }], opacity: interpolate(rotation.value, [80, 100], [0, 1], 'clamp') }));

  const face = (text: string, label: string, isBack: boolean) => (
    <View className={`flex-1 items-center justify-center rounded-sheet border p-6 ${isBack ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}>
      <AppText variant="label" tone={isBack ? 'primary' : 'muted'} className="absolute left-5 top-4">
        {label}
      </AppText>
      <AppText variant="h1" align="center">
        {text}
      </AppText>
      {caption && !isBack ? (
        <AppText variant="caption" tone="muted" className="absolute bottom-4">
          {caption}
        </AppText>
      ) : null}
    </View>
  );

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={flipped ? `Mặt sau: ${back}` : `Mặt trước: ${front}. Chạm để lật`} onPress={onFlip} style={{ height: 300 }}>
      <Animated.View style={[{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden' }, frontStyle]}>{face(front, 'CÂU HỎI', false)}</Animated.View>
      <Animated.View style={[{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden' }, backStyle]}>{face(back, 'ĐÁP ÁN', true)}</Animated.View>
    </Pressable>
  );
}
