import { Moon, Sun } from 'lucide-react-native';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/theme/ThemeProvider';

/** Nút đổi nhanh Sáng ↔ Tối ở đầu các trang chính (chọn "Tự động" trong tab Tôi). */
export function ThemeToggle({ onDark }: { onDark?: boolean }) {
  const { scheme, setPreference } = useTheme();
  const dark = scheme === 'dark';
  return (
    <IconButton
      icon={dark ? Sun : Moon}
      label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      tone="fg2"
      color={onDark ? '#FFFFFF' : undefined}
      onPress={() => setPreference(dark ? 'light' : 'dark')}
    />
  );
}
