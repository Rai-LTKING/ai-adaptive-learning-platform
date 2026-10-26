import { AlertTriangle, CheckCircle2, Info, XCircle, type LucideIcon } from 'lucide-react-native';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import { AppText } from './AppText';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

const KIND: Record<ToastKind, { icon: LucideIcon; tone: keyof Palette }> = {
  success: { icon: CheckCircle2, tone: 'success' },
  error: { icon: XCircle, tone: 'danger' },
  info: { icon: Info, tone: 'primary' },
  warning: { icon: AlertTriangle, tone: 'warning' },
};

type ShowToast = (message: string, kind?: ToastKind) => void;
const ToastContext = createContext<ShowToast>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const show = useCallback<ShowToast>((message, kind = 'info') => {
    const id = nextId.current++;
    if (kind === 'success') haptics.success();
    if (kind === 'error') haptics.error();
    setItems((current) => [...current.slice(-2), { id, kind, message }]);
    setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3200);
  }, []);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, gap: 8 }}>
        {items.map((item) => {
          const k = KIND[item.kind];
          const Icon = k.icon;
          return (
            <Animated.View key={item.id} entering={FadeInUp.duration(180)} exiting={FadeOutUp.duration(160)}>
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                className="flex-row items-center gap-3 rounded-card border border-border bg-elevated px-4 py-3"
                style={{ shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
              >
                <Icon size={20} color={colors[k.tone]} />
                <AppText variant="bodyStrong" className="flex-1">
                  {item.message}
                </AppText>
              </View>
            </Animated.View>
          );
        })}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  return useContext(ToastContext);
}
