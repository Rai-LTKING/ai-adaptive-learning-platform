import { X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { vars } from 'nativewind';
import { cssVariables } from '@/theme/tokens';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { useMotionOff } from './Motion';

/** Trượt lên êm rồi dừng hẳn (không lò xo, không nảy); trượt xuống nhanh hơn một chút. */
const OPEN = { duration: 260, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 200, easing: Easing.in(Easing.cubic) };
const SNAP_BACK = { duration: 180, easing: Easing.out(Easing.quad) };

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  /** Nút hành động dính đáy sheet (vùng ngón cái). */
  footer?: ReactNode;
  /** false: không đóng bằng vuốt/chạm nền (dùng cho thông báo bắt buộc). */
  dismissible?: boolean;
  /** Chiều cao tối đa theo tỉ lệ màn hình. */
  maxHeightRatio?: number;
  /** Chiếm gần hết chiều cao (VD: AI Tutor). */
  full?: boolean;
  scroll?: boolean;
}

export function BottomSheet({ visible, onClose, title, subtitle, children, footer, dismissible = true, maxHeightRatio = 0.88, full, scroll = true }: BottomSheetProps) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useMotionOff();
  const [mounted, setMounted] = useState(visible);
  const translateY = useSharedValue(height);
  const backdrop = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      translateY.value = reduceMotion ? 0 : withTiming(0, OPEN);
      backdrop.value = reduceMotion ? 1 : withTiming(1, { duration: 200 });
    } else if (mounted) {
      backdrop.value = withTiming(0, { duration: reduceMotion ? 0 : 160 });
      translateY.value = withTiming(height, reduceMotion ? { duration: 0 } : CLOSE, (finished) => {
        if (finished) runOnJS(setMounted)(false);
      });
    }
  }, [visible, height, reduceMotion, translateY, backdrop, mounted]);

  const pan = Gesture.Pan()
    .enabled(dismissible)
    .onUpdate((event) => {
      translateY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (event.translationY > 120 || event.velocityY > 900) runOnJS(onClose)();
      else translateY.value = withTiming(0, SNAP_BACK);
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value * 0.5 }));

  if (!mounted) return null;
  const maxHeight = height * (full ? 0.94 : maxHeightRatio);
  const Body = scroll ? ScrollView : View;

  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={() => (dismissible ? onClose() : undefined)}>
      <GestureHandlerRootView style={[{ flex: 1 }, vars(cssVariables(scheme))]}>
        <Animated.View style={[{ position: 'absolute', inset: 0, backgroundColor: colors.overlay }, backdropStyle]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng" style={{ flex: 1 }} onPress={() => (dismissible ? onClose() : undefined)} />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
          <Animated.View
            accessibilityViewIsModal
            style={[
              {
                maxHeight,
                height: full ? maxHeight : undefined,
                backgroundColor: colors.surface,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                paddingBottom: footer ? 0 : insets.bottom + 12,
              },
              sheetStyle,
            ]}
          >
            <GestureDetector gesture={pan}>
              <View className="items-center pb-1 pt-2.5">
                <View className="h-1.5 w-10 rounded-full bg-border" />
              </View>
            </GestureDetector>
            {title ? (
              <View className="flex-row items-start gap-2 px-5 pb-2 pt-1">
                <View className="flex-1">
                  <AppText variant="h2" accessibilityRole="header">
                    {title}
                  </AppText>
                  {subtitle ? (
                    <AppText variant="caption" tone="muted" className="mt-0.5">
                      {subtitle}
                    </AppText>
                  ) : null}
                </View>
                {dismissible ? <IconButton icon={X} label="Đóng" onPress={onClose} tone="muted" /> : null}
              </View>
            ) : null}
            <Body
              style={full ? { flex: 1 } : undefined}
              contentContainerStyle={scroll ? { paddingHorizontal: 20, paddingBottom: 16, gap: 12 } : undefined}
              keyboardShouldPersistTaps="handled"
            >
              {scroll ? children : <View style={{ flex: 1 }}>{children}</View>}
            </Body>
            {footer ? (
              <View className="gap-2 border-t border-border px-5 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
                {footer}
              </View>
            ) : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
