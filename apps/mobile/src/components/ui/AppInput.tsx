import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { forwardRef, useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { AppText } from './AppText';

export interface AppInputProps extends Omit<TextInputProps, 'style'> {
  /** Nhãn luôn hiển thị (placeholder chỉ để gợi ý định dạng). */
  label: string;
  hint?: string;
  error?: string | null;
  icon?: LucideIcon;
  /** Ô mật khẩu có nút hiện/ẩn. */
  password?: boolean;
  right?: React.ReactNode;
  containerClassName?: string;
}

export type TextInputRef = React.ComponentRef<typeof TextInput>;

export const AppInput = forwardRef<TextInputRef, AppInputProps>(function AppInput(
  { label, hint, error, icon: Icon, password, right, multiline, containerClassName, onFocus, onBlur, editable = true, ...rest },
  ref,
) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderClass = error ? 'border-danger' : focused ? 'border-primary' : 'border-border';

  return (
    <View className={`gap-1.5 ${containerClassName ?? ''}`}>
      <AppText variant="label" tone="fg2">
        {label}
      </AppText>
      <View
        className={`flex-row items-center gap-2 rounded-button border bg-surface px-3 ${borderClass} ${editable ? '' : 'opacity-60'}`}
        style={{ minHeight: multiline ? 112 : 48, borderWidth: focused || error ? 1.5 : 1 }}
      >
        {Icon ? <Icon size={18} color={error ? colors.danger : focused ? colors.primary : colors.muted} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.muted}
          secureTextEntry={password ? hidden : rest.secureTextEntry}
          multiline={multiline}
          editable={editable}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={{
            flex: 1,
            color: colors.fg,
            fontFamily: fonts.regular,
            fontSize: 15,
            paddingVertical: multiline ? 12 : 10,
            minHeight: multiline ? 112 : 46,
          }}
          {...rest}
        />
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Hiện mật khẩu' : 'Ẩn mật khẩu'}
            onPress={() => setHidden((value) => !value)}
            hitSlop={10}
            className="h-11 w-9 items-center justify-center"
          >
            {hidden ? <Eye size={18} color={colors.muted} /> : <EyeOff size={18} color={colors.muted} />}
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});
