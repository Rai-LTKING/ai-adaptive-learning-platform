import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import { AlarmClock, Bell, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated as RNAnimated, AppState, PanResponder, Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Avatar } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { HEADS_UP_MS, HEADS_UP_URGENT_MS, messageHeadsUp, notificationHeadsUp, pushHeadsUp, type HeadsUpItem } from '@/lib/heads-up';
import { qk } from '@/lib/query-keys';
import { realtime } from '@/lib/realtime';
import { conversationsService } from '@/services/collab';
import { notificationsService } from '@/services/engagement';
import { useAuth } from '@/stores/auth';
import { usePrefs } from '@/stores/prefs';
import { useTheme } from '@/theme/ThemeProvider';
import type { ChatMessage, Conversation } from '@/types/collab';
import type { AppNotification } from '@/types/domain';

/**
 * Bong bóng nổi ở đầu màn hình khi có tin nhắn mới (cuộc trò chuyện riêng / nhóm) hoặc thông báo quan trọng như sắp hết
 * hạn nộp bài. Chạm để mở, vuốt lên hoặc bấm X để ẩn; tự ẩn sau vài giây. Tắt "Thông báo đẩy" trong Cá nhân thì không hiện.
 */
export function HeadsUp() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const meId = useAuth((s) => (s.status === 'signedIn' ? s.user?.id : undefined));
  const role = useAuth((s) => s.user?.role);
  const enabled = usePrefs((s) => s.pushEnabled) && !!meId;
  const [queue, setQueue] = useState<HeadsUpItem[]>([]);
  const current = queue[0];

  // Đọc trong handler qua ref để không phải đăng ký lại socket mỗi lần đổi màn.
  const ctx = useRef({ pathname, meId, role });
  ctx.current = { pathname, meId, role };

  useEffect(() => {
    if (!enabled) {
      setQueue([]);
      return undefined;
    }
    const add = (item: HeadsUpItem | null) => {
      if (!item || AppState.currentState === 'background') return;
      if (item.urgent) haptics.warning();
      else haptics.light();
      setQueue((q) => pushHeadsUp(q, item));
    };
    const offs = [
      realtime.on('new_message', (msg: ChatMessage) => {
        const cached = queryClient.getQueryData<Conversation[]>(qk.conversations);
        if (!msg.conversation_id || cached?.some((c) => c.id === msg.conversation_id)) {
          add(messageHeadsUp(msg, { ...ctx.current, conversations: cached }));
          return;
        }
        // Chưa có danh sách hội thoại (vd. đang ở trang chủ): tải để biết là nhóm (hiện tên nhóm) hay đã tắt thông báo.
        void queryClient
          .fetchQuery({ queryKey: qk.conversations, queryFn: conversationsService.list, staleTime: 30_000 })
          .catch(() => cached)
          .then((conversations) => add(messageHeadsUp(msg, { ...ctx.current, conversations })));
      }),
      realtime.on('notification:new', (n: AppNotification) => add(notificationHeadsUp(n, ctx.current))),
    ];
    return () => offs.forEach((off) => off());
  }, [enabled, queryClient]);

  const dismiss = useCallback(() => setQueue((q) => q.slice(1)), []);

  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(dismiss, current.urgent ? HEADS_UP_URGENT_MS : HEADS_UP_MS);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  // Mở đúng cuộc trò chuyện / trang thông báo thì bong bóng tương ứng không còn ý nghĩa.
  useEffect(() => {
    setQueue((q) => (q.some((item) => item.href === pathname) ? q.filter((item) => item.href !== pathname) : q));
  }, [pathname]);

  const dragY = useRef(new RNAnimated.Value(0)).current;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
      onPanResponderMove: (_, g) => dragY.setValue(Math.min(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30) dismissRef.current();
        RNAnimated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;

  if (!current) return null;

  const open = () => {
    dismiss();
    if (current.notificationId) {
      void notificationsService
        .markRead(current.notificationId)
        .catch(() => undefined)
        .finally(() => {
          void queryClient.invalidateQueries({ queryKey: qk.notifications });
        });
    }
    router.push((current.href ?? '/notifications') as never);
  };

  const Icon = current.urgent ? AlarmClock : Bell;
  return (
    <Animated.View
      key={current.key + current.body}
      entering={FadeInUp}
      exiting={FadeOutUp}
      className="absolute left-3 right-3"
      style={{ top: insets.top + 8, zIndex: 50 }}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <RNAnimated.View style={{ transform: [{ translateY: dragY }] }} {...pan.panHandlers}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={`${current.title}. ${current.body}. Chạm để mở`}
          className="flex-row items-center gap-3 rounded-card border bg-elevated p-3"
          style={{
            borderColor: current.urgent ? colors.warning : colors.border,
            shadowColor: colors.overlay,
            shadowOpacity: 0.18,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
          }}
        >
          {current.kind === 'message' ? (
            <Avatar name={current.avatarName ?? current.title} uri={current.avatarUri} size={40} />
          ) : (
            <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: current.urgent ? colors.warningSoft : colors.primarySoft }}>
              <Icon size={20} color={current.urgent ? colors.warning : colors.primary} />
            </View>
          )}
          <View className="flex-1">
            <AppText variant="bodyStrong" numberOfLines={1}>
              {current.title}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              {current.body}
            </AppText>
          </View>
          {queue.length > 1 ? (
            <AppText variant="caption" tone="muted">
              +{queue.length - 1}
            </AppText>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Ẩn thông báo" onPress={dismiss} hitSlop={8} className="h-9 w-9 items-center justify-center">
            <X size={18} color={colors.muted} />
          </Pressable>
        </Pressable>
      </RNAnimated.View>
    </Animated.View>
  );
}
