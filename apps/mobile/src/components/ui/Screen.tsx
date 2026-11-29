import { ArrowLeft } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { RefreshControl, View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { KEYBOARD_BOTTOM_OFFSET, KeyboardScrollView } from './keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { OfflineBanner } from './OfflineBanner';
import { ThemeToggle } from '@/components/shell/ThemeToggle';

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  /** Hiện nút quay lại (mặc định: có khi không phải tab gốc). */
  back?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  /** Tiêu đề lớn kiểu trang gốc của tab. */
  large?: boolean;
}

export function Header({ title, subtitle, back, onBack, right, large }: HeaderProps) {
  const router = useRouter();
  return (
    <View className={`flex-row items-center gap-1 px-2 ${large ? 'bg-bg' : 'border-b border-border bg-surface'}`} style={{ minHeight: 56 }}>
      {back ? <IconButton icon={ArrowLeft} label="Quay lại" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} /> : <View className="w-2" />}
      <View className="flex-1 py-1.5">
        {title ? (
          <AppText variant={large ? 'h1' : 'h2'} numberOfLines={1} accessibilityRole="header">
            {title}
          </AppText>
        ) : null}
        {subtitle ? (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right || large ? (
        <View className="flex-row items-center">
          {large ? <ThemeToggle /> : null}
          {right}
        </View>
      ) : null}
    </View>
  );
}

export interface ScreenProps extends HeaderProps {
  children: ReactNode;
  /** Nội dung cuộn (mặc định có). Tắt khi màn hình tự quản lý danh sách. */
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  /** Ẩn header (màn hình tự vẽ phần đầu). */
  headerless?: boolean;
  contentClassName?: string;
  floating?: ReactNode;
}

/** Khung chuẩn của mọi màn hình: safe-area, header, banner mất mạng, kéo để làm mới, chân trang dính. */
export function Screen({ children, scroll = true, refreshing, onRefresh, footer, headerless, contentClassName, floating, ...header }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      {headerless ? null : <Header {...header} />}
      <OfflineBanner />
      {scroll ? (
        // Tự cuộn ô đang gõ lên trên bàn phím (đăng ký, quên mật khẩu, OTP, ô tìm trong bài học...).
        <KeyboardScrollView
          className="flex-1"
          contentContainerClassName={contentClassName ?? 'pb-8'}
          keyboardShouldPersistTaps="handled"
          // Có thanh nút ở đáy (nổi lên theo bàn phím): chừa thêm chỗ để ô đang gõ không nằm dưới thanh nút.
          bottomOffset={footer ? KEYBOARD_BOTTOM_OFFSET + 96 : KEYBOARD_BOTTOM_OFFSET}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
        >
          {children}
        </KeyboardScrollView>
      ) : (
        <View className="flex-1">{children}</View>
      )}
      {footer ? <KeyboardStickyView>{footer}</KeyboardStickyView> : null}
      {floating}
    </View>
  );
}
