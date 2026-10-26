import { Check, ChevronDown, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { SearchBar } from './Misc';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** Dòng phụ trong danh sách (VD mã khóa học). */
  description?: string;
  count?: number;
  icon?: LucideIcon;
}

export interface SelectProps<T extends string> {
  /** Nhãn luôn hiển thị phía trên giá trị đang chọn. */
  label: string;
  value: T | null | undefined;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  /** Tiêu đề sheet chọn (mặc định = nhãn). */
  title?: string;
  /** Ô tìm kiếm trong sheet; mặc định bật khi có trên 8 lựa chọn. */
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Combo box: ô hiển thị nhãn + giá trị đang chọn + mũi tên; chạm mở sheet danh sách có dấu ✓.
 * Thay cho hàng chip cuộn ngang ở các bộ lọc / trường chọn loại — gọn, thẳng hàng và đọc được ngay giá trị.
 */
export function Select<T extends string>({ label, value, options, onChange, placeholder = 'Chọn…', title, searchable, disabled, className }: SelectProps<T>) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value);
  const withSearch = searchable ?? options.length > 8;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((o) => `${o.label} ${o.description ?? ''}`.toLowerCase().includes(needle));
  }, [options, q]);

  const close = () => {
    setOpen(false);
    setQ('');
  };
  const CurrentIcon = current?.icon;

  return (
    <View className={className}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        accessibilityHint="Mở danh sách lựa chọn"
        accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={`flex-row items-center gap-2 rounded-xl border bg-surface px-3.5 ${open ? 'border-primary' : 'border-border'} ${disabled ? 'opacity-60' : ''}`}
        style={{ minHeight: 52, borderWidth: open ? 1.5 : 1 }}
      >
        {CurrentIcon ? <CurrentIcon size={16} color={colors.muted} /> : null}
        <View className="flex-1 py-1.5">
          <AppText variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 11, lineHeight: 15 }}>
            {label}
          </AppText>
          <AppText variant="bodyStrong" tone={current ? 'fg' : 'muted'} numberOfLines={1}>
            {current ? current.label : placeholder}
            {current?.count !== undefined ? <AppText variant="caption" tone="muted">{` · ${current.count}`}</AppText> : null}
          </AppText>
        </View>
        <ChevronDown size={18} color={colors.muted} />
      </Pressable>

      <BottomSheet visible={open} onClose={close} title={title ?? label}>
        {withSearch ? <SearchBar value={q} onChangeText={setQ} placeholder="Tìm trong danh sách" label={`Tìm ${label.toLowerCase()}`} /> : null}
        <View accessibilityRole="radiogroup" className="overflow-hidden rounded-2xl border border-border">
          {shown.length === 0 ? (
            <AppText variant="caption" tone="muted" className="p-4">
              Không có lựa chọn phù hợp.
            </AppText>
          ) : (
            shown.map((option, index) => {
              const checked = option.value === value;
              const Icon = option.icon;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={option.count !== undefined ? `${option.label}, ${option.count}` : option.label}
                  onPress={() => {
                    haptics.selection();
                    onChange(option.value);
                    close();
                  }}
                  className={`flex-row items-center gap-3 px-4 ${checked ? 'bg-primary-soft' : 'bg-surface'} ${index > 0 ? 'border-t border-border' : ''}`}
                  style={{ minHeight: 52 }}
                >
                  {Icon ? <Icon size={18} color={checked ? colors.primary : colors.muted} /> : null}
                  <View className="flex-1 py-2.5">
                    <AppText variant="body" tone={checked ? 'primary' : 'fg'} style={{ fontFamily: checked ? fonts.bold : fonts.semibold }}>
                      {option.label}
                    </AppText>
                    {option.description ? (
                      <AppText variant="caption" tone="muted" numberOfLines={1}>
                        {option.description}
                      </AppText>
                    ) : null}
                  </View>
                  {option.count !== undefined ? (
                    <View className="min-w-[28px] items-center rounded-full bg-subtle px-2 py-0.5">
                      <AppText variant="caption" tone="fg2" style={{ fontFamily: fonts.bold }}>
                        {option.count}
                      </AppText>
                    </View>
                  ) : null}
                  {checked ? <Check size={18} color={colors.primary} strokeWidth={2.5} /> : <View style={{ width: 18 }} />}
                </Pressable>
              );
            })
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

