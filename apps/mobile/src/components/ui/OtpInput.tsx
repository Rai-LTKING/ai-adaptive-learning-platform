import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { AppText } from './AppText';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Gọi khi đủ số ký tự (tự gửi mã). */
  onComplete?: (value: string) => void;
  length?: number;
  error?: string | null;
  label?: string;
}

/** 6 ô mã OTP; hỗ trợ dán cả mã và tự gửi khi nhập đủ. */
export function OtpInput({ value, onChange, onComplete, length = 6, error, label = 'Mã xác thực' }: OtpInputProps) {
  const { colors } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const digits = value.split('');

  return (
    <View className="gap-2">
      <AppText variant="label" tone="fg2">
        {label}
      </AppText>
      <Pressable accessibilityRole="none" onPress={() => inputRef.current?.focus()} className="flex-row justify-between gap-2">
        {Array.from({ length }, (_, index) => {
          const active = focused && index === Math.min(value.length, length - 1);
          return (
            <View
              key={index}
              className={`h-14 flex-1 items-center justify-center rounded-button bg-surface ${error ? 'border-danger' : active ? 'border-primary' : 'border-border'}`}
              style={{ borderWidth: active || error ? 1.5 : 1, maxWidth: 52 }}
            >
              <AppText variant="h1">{digits[index] ?? ''}</AppText>
            </View>
          );
        })}
      </Pressable>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        value={value}
        onChangeText={(text) => {
          const next = text.replace(/\D/g, '').slice(0, length);
          onChange(next);
          if (next.length === length) onComplete?.(next);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus
        caretHidden
        style={{ position: 'absolute', opacity: 0, height: 1, width: 1, color: colors.fg, fontFamily: fonts.regular }}
      />
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
