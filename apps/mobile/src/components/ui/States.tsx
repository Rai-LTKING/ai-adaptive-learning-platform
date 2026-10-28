import { CloudOff, RefreshCw, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import type { Palette } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: keyof Palette;
  compact?: boolean;
}

/** Trạng thái rỗng: luôn nói rõ vì sao trống và việc nên làm tiếp. */
export function EmptyState({ icon: Icon, title, body, actionLabel, onAction, tone = 'primary', compact }: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <View className={`items-center px-8 ${compact ? 'py-6' : 'py-12'}`} accessibilityRole="summary">
            <View className="mb-4 h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: colors[`${tone}Soft` as keyof typeof colors] ?? colors.primarySoft }}>
        <Icon size={28} color={colors[tone]} />
      </View>
      <AppText variant="h2" align="center" numberOfLines={2}>
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" tone="muted" align="center" className="mt-1.5">
          {body}
        </AppText>
      ) : null}
      {actionLabel && onAction ? <AppButton label={actionLabel} onPress={onAction} variant="soft" className="mt-5 self-center" /> : null}
    </View>
  );
}

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  compact?: boolean;
}

/** Lỗi tải dữ liệu: không đổ lỗi cho người dùng, luôn có cách thử lại. */
export function ErrorState({ title = 'Chưa tải được dữ liệu', message, onRetry, retrying, compact }: ErrorStateProps) {
  const { colors } = useTheme();
  return (
    <View className={`items-center px-8 ${compact ? 'py-6' : 'py-12'}`} accessibilityRole="alert">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-danger-soft">
        <CloudOff size={28} color={colors.danger} />
      </View>
      <AppText variant="h2" align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="muted" align="center" className="mt-1.5">
        {message ?? 'Có thể kết nối đang chập chờn hoặc máy chủ bận. Dữ liệu của bạn vẫn an toàn.'}
      </AppText>
      {onRetry ? <AppButton label="Thử lại" icon={RefreshCw} onPress={onRetry} loading={retrying} variant="secondary" className="mt-5 self-center" /> : null}
    </View>
  );
}
