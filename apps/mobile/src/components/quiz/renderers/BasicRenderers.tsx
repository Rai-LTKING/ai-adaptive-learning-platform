import { Image } from 'expo-image';
import { Check, ChevronDown, CircleCheck, CircleX, ListChecks, Star, ThumbsDown, ThumbsUp, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText, BottomSheet, PressableScale } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { questionType, wordCount } from '@/lib/quiz-answer';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import type { RendererProps } from './types';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Bóng nhẹ cho thẻ đáp án (chỉ chế độ sáng) — tách từng đáp án thành một khối rõ ràng. */
function useOptionShadow() {
  const { scheme } = useTheme();
  return scheme === 'light' ? { shadowColor: '#0F172A', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 } : null;
}

/**
 * Một lựa chọn / Nhiều lựa chọn / Lựa chọn bằng hình ảnh: mỗi đáp án là một thẻ riêng có ô chữ cái A, B, C…;
 * đáp án đang chọn có viền đậm, nền màu và dấu ✓ để nhìn là biết.
 */
export function ChoiceList({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const shadow = useOptionShadow();
  const type = questionType(question);
  const multiple = type === 'MULTIPLE_CHOICE' || (type === 'IMAGE_CHOICE' && question.interaction_config?.selectionMode === 'MULTIPLE');
  const selected: string[] = multiple ? value?.optionIds ?? [] : value?.optionId ? [value.optionId] : [];
  const imageGrid = type === 'IMAGE_CHOICE';
  const [zoom, setZoom] = useState<string | null>(null);

  const toggle = (id: string) => {
    haptics.selection();
    if (!multiple) return onChange({ optionId: id });
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    onChange(next.length ? { optionIds: next } : undefined);
  };

  return (
    <View className="gap-3">
      {multiple ? (
        <View className="flex-row items-center gap-2 self-start rounded-full bg-info-soft px-3 py-1">
          <ListChecks size={14} color={colors.info} />
          <AppText variant="caption" tone="info" style={{ fontFamily: fonts.semibold }}>
            Chọn tất cả đáp án đúng{selected.length ? ` · đã chọn ${selected.length}` : ''}
          </AppText>
        </View>
      ) : null}
      <View className={imageGrid ? 'flex-row flex-wrap justify-between gap-y-3' : 'gap-3'} accessibilityRole={multiple ? undefined : 'radiogroup'}>
        {question.options.map((option, index) => {
          const checked = selected.includes(option.id);
          return (
            <PressableScale
              key={option.id}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked, disabled }}
              accessibilityLabel={`${LETTERS[index]}. ${option.text}`}
              disabled={disabled}
              onPress={() => toggle(option.id)}
              onLongPress={() => option.imageUrl && setZoom(option.imageUrl)}
              className={`rounded-2xl border ${checked ? 'border-primary bg-primary-soft' : 'border-border bg-surface'} ${imageGrid ? 'p-2' : 'flex-row items-center gap-3 px-3.5 py-3'}`}
              style={[{ borderWidth: checked ? 2 : 1 }, checked ? null : shadow, imageGrid ? { width: '48%' } : { minHeight: 60 }]}
            >
              {option.imageUrl ? (
                <Image source={{ uri: option.imageUrl }} style={{ width: '100%', aspectRatio: imageGrid ? 1 : 16 / 9, borderRadius: 12 }} contentFit="cover" accessibilityIgnoresInvertColors />
              ) : null}
              <View className={`flex-row items-center gap-3 ${imageGrid ? 'pt-2' : 'flex-1'}`}>
                <View className={`h-9 w-9 items-center justify-center ${multiple ? 'rounded-lg' : 'rounded-full'} ${checked ? 'bg-primary' : 'bg-subtle'}`}>
                  <AppText variant="bodyStrong" tone={checked ? 'white' : 'fg2'} style={{ fontFamily: fonts.bold }}>
                    {LETTERS[index]}
                  </AppText>
                </View>
                <AppText variant="body" tone={checked ? 'fg' : 'fg2'} className="flex-1" style={{ fontSize: 15, lineHeight: 22, fontFamily: checked ? fonts.semibold : fonts.regular }}>
                  {option.text}
                </AppText>
                {checked ? (
                  <View className="h-6 w-6 items-center justify-center rounded-full bg-primary">
                    <Check size={14} color="#FFFFFF" strokeWidth={3} />
                  </View>
                ) : (
                  <View className={`h-6 w-6 border-2 border-border ${multiple ? 'rounded-md' : 'rounded-full'}`} />
                )}
              </View>
            </PressableScale>
          );
        })}
      </View>
      {imageGrid ? (
        <AppText variant="caption" tone="muted">
          Chạm giữ một hình để phóng to.
        </AppText>
      ) : null}
      <BottomSheet visible={!!zoom} onClose={() => setZoom(null)} title="Xem hình">
        {zoom ? <Image source={{ uri: zoom }} style={{ width: '100%', aspectRatio: 1, borderRadius: 12 }} contentFit="contain" /> : null}
      </BottomSheet>
    </View>
  );
}

/** Đúng/Sai, Có/Không: hai thẻ lớn có biểu tượng, tô màu theo lựa chọn. */
export function BinaryChoice({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const shadow = useOptionShadow();
  const trueFalse = questionType(question) === 'TRUE_FALSE';
  const choices: { id: string; label: string; icon: LucideIcon; tone: 'success' | 'danger' }[] = trueFalse
    ? [
        { id: 'true', label: 'Đúng', icon: CircleCheck, tone: 'success' },
        { id: 'false', label: 'Sai', icon: CircleX, tone: 'danger' },
      ]
    : [
        { id: 'yes', label: 'Có', icon: ThumbsUp, tone: 'success' },
        { id: 'no', label: 'Không', icon: ThumbsDown, tone: 'danger' },
      ];
  return (
    <View className="flex-row gap-3" accessibilityRole="radiogroup">
      {choices.map((choice) => {
        const checked = value?.value === choice.id;
        const Icon = choice.icon;
        return (
          <PressableScale
            key={choice.id}
            accessibilityRole="radio"
            accessibilityState={{ checked, disabled }}
            accessibilityLabel={choice.label}
            disabled={disabled}
            onPress={() => {
              haptics.selection();
              onChange({ value: choice.id });
            }}
            className={`flex-1 items-center justify-center gap-2 rounded-2xl border ${checked ? (choice.tone === 'success' ? 'border-success bg-success-soft' : 'border-danger bg-danger-soft') : 'border-border bg-surface'}`}
            style={[{ minHeight: 108, borderWidth: checked ? 2 : 1 }, checked ? null : shadow]}
          >
            <View className={`h-12 w-12 items-center justify-center rounded-full ${checked ? (choice.tone === 'success' ? 'bg-success' : 'bg-danger') : 'bg-subtle'}`}>
              <Icon size={24} color={checked ? '#FFFFFF' : colors.muted} />
            </View>
            <AppText variant="h2" tone={checked ? choice.tone : 'fg2'}>
              {choice.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Field({ value, onChangeText, placeholder, multiline, keyboardType, disabled, label, minHeight = 52 }: { value: string; onChangeText: (t: string) => void; placeholder?: string; multiline?: boolean; keyboardType?: 'default' | 'decimal-pad'; disabled?: boolean; label: string; minHeight?: number }) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      multiline={multiline}
      keyboardType={keyboardType}
      editable={!disabled}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      textAlignVertical={multiline ? 'top' : 'center'}
      style={{
        minHeight,
        borderWidth: focused ? 1.5 : 1,
        borderColor: focused ? colors.primary : colors.border,
        borderRadius: 14,
        backgroundColor: colors.surface,
        color: colors.fg,
        fontFamily: fonts.regular,
        fontSize: 16,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    />
  );
}

/** Trả lời ngắn / Tự luận (đếm số từ, gợi ý độ dài). */
export function TextAnswer({ question, value, onChange, disabled }: RendererProps) {
  const essay = questionType(question) === 'ESSAY';
  const text: string = value?.text ?? '';
  const words = wordCount(text);
  const { minWords, maxWords } = question.interaction_config ?? {};
  const outOfRange = (minWords && words < minWords) || (maxWords && words > maxWords);
  return (
    <View className="gap-2">
      <Field label={essay ? 'Bài tự luận' : 'Câu trả lời'} value={text} onChangeText={(t) => onChange(t ? { text: t } : undefined)} placeholder={essay ? 'Viết bài làm của bạn…' : 'Nhập câu trả lời'} multiline={essay} minHeight={essay ? 220 : 52} disabled={disabled} />
      {essay ? (
        <AppText variant="caption" tone={outOfRange && words > 0 ? 'warning' : 'muted'} align="right">
          {words} từ{minWords || maxWords ? ` · yêu cầu ${minWords ?? 0}–${maxWords ?? '∞'} từ` : ''}
        </AppText>
      ) : null}
    </View>
  );
}

/** Điền vào chỗ trống: mỗi ô một trường nhập. */
export function FillBlank({ question, value, onChange, disabled }: RendererProps) {
  const blanks: { id: string; label?: string }[] = question.interaction_config?.blanks ?? [{ id: 'blank-1', label: 'Chỗ trống 1' }];
  return (
    <View className="gap-3">
      {blanks.map((blank, index) => (
        <View key={blank.id} className="gap-1.5">
          <AppText variant="label" tone="fg2">
            {blank.label || `Chỗ trống ${index + 1}`}
          </AppText>
          <Field label={blank.label || `Chỗ trống ${index + 1}`} value={value?.blanks?.[blank.id] ?? ''} onChangeText={(t) => onChange({ blanks: { ...(value?.blanks ?? {}), [blank.id]: t } })} disabled={disabled} />
        </View>
      ))}
    </View>
  );
}

/** Trả lời bằng số (bàn phím số, chấp nhận dấu phẩy thập phân). */
export function NumericAnswer({ question, value, onChange, disabled }: RendererProps) {
  const [raw, setRaw] = useState(value?.value != null ? String(value.value).replace('.', ',') : '');
  const unit: string | undefined = question.interaction_config?.unitLabel;
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <Field
          label="Đáp số"
          value={raw}
          keyboardType="decimal-pad"
          placeholder="Nhập số"
          disabled={disabled}
          onChangeText={(t) => {
            setRaw(t);
            const parsed = Number(t.replace(',', '.'));
            onChange(t.trim() && Number.isFinite(parsed) ? { ...value, value: parsed } : undefined);
          }}
        />
      </View>
      {unit ? (
        <AppText variant="bodyStrong" tone="muted">
          {unit}
        </AppText>
      ) : null}
    </View>
  );
}

/** Danh sách lựa chọn: mở bottom sheet để chọn (thân thiện hơn select của web). */
export function DropdownAnswer({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const config = question.interaction_config ?? {};
  const blanks: { id: string; label?: string; options: { id: string; text: string }[] }[] = config.blanks?.length ? config.blanks : [{ id: '__single', label: 'Đáp án', options: question.options }];
  const single = !config.blanks?.length;
  const [open, setOpen] = useState<string | null>(null);
  const current = (blankId: string) => (single ? value?.optionId : value?.selections?.[blankId]);
  const openBlank = blanks.find((b) => b.id === open);

  return (
    <View className="gap-3">
      {blanks.map((blank, index) => {
        const chosen = blank.options.find((o) => o.id === current(blank.id));
        return (
          <View key={blank.id} className="gap-1.5">
            <AppText variant="label" tone="fg2">
              {blank.label || `Lựa chọn ${index + 1}`}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${blank.label ?? 'Lựa chọn'}: ${chosen?.text ?? 'chưa chọn'}`}
              disabled={disabled}
              onPress={() => setOpen(blank.id)}
              className={`flex-row items-center justify-between gap-2 rounded-button border bg-surface px-4 ${chosen ? 'border-primary' : 'border-border'}`}
              style={{ minHeight: 52 }}
            >
              <AppText variant="bodyL" tone={chosen ? 'fg' : 'muted'} className="flex-1" numberOfLines={2} style={{ fontSize: 15 }}>
                {chosen?.text ?? 'Chọn đáp án'}
              </AppText>
              <ChevronDown size={18} color={colors.muted} />
            </Pressable>
          </View>
        );
      })}
      <BottomSheet visible={!!open} onClose={() => setOpen(null)} title={openBlank?.label ?? 'Chọn đáp án'}>
        {openBlank?.options.map((option) => {
          const checked = current(openBlank.id) === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => {
                haptics.selection();
                onChange(single ? { optionId: option.id } : { selections: { ...(value?.selections ?? {}), [openBlank.id]: option.id } });
                setOpen(null);
              }}
              className={`flex-row items-center justify-between gap-2 rounded-button border px-4 ${checked ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
              style={{ minHeight: 52 }}
            >
              <AppText variant="bodyL" className="flex-1" style={{ fontSize: 15 }}>
                {option.text}
              </AppText>
              {checked ? <Check size={18} color={colors.primary} /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>
    </View>
  );
}

/** Thang đánh giá (sao). */
export function RatingAnswer({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const min = Number(question.interaction_config?.min ?? 1);
  const max = Number(question.interaction_config?.max ?? 5);
  const current: number | undefined = value?.value;
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap justify-center gap-2" accessibilityRole="radiogroup">
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((rating) => {
          const active = current !== undefined && rating <= current;
          return (
            <Pressable
              key={rating}
              accessibilityRole="radio"
              accessibilityState={{ checked: current === rating }}
              accessibilityLabel={`${rating} trên ${max}`}
              disabled={disabled}
              onPress={() => {
                haptics.selection();
                onChange({ value: rating });
              }}
              className="h-12 w-12 items-center justify-center"
            >
              <Star size={34} color={active ? colors.warning : colors.border} fill={active ? colors.warning : 'transparent'} />
            </Pressable>
          );
        })}
      </View>
      {question.interaction_config?.minLabel || question.interaction_config?.maxLabel ? (
        <View className="flex-row justify-between">
          <AppText variant="caption" tone="muted">
            {question.interaction_config.minLabel}
          </AppText>
          <AppText variant="caption" tone="muted">
            {question.interaction_config.maxLabel}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Thang Likert: mỗi phát biểu một hàng mức độ. */
export function LikertAnswer({ question, value, onChange, disabled }: RendererProps) {
  const config = question.interaction_config ?? {};
  const levels: { id: string; text: string }[] = (config.levels ?? ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý']).map((l: string | { id: string; text: string }) => (typeof l === 'string' ? { id: l, text: l } : l));
  const statements: { id: string; text: string }[] = (config.statements ?? [{ id: 'statement-1', text: question.content }]).map((s: string | { id: string; text: string }, i: number) => (typeof s === 'string' ? { id: `statement-${i + 1}`, text: s } : s));
  return (
    <View className="gap-4">
      {statements.map((statement) => (
        <View key={statement.id} className="gap-2">
          <AppText variant="bodyStrong">{statement.text}</AppText>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {levels.map((level) => {
              const checked = value?.responses?.[statement.id] === level.id;
              return (
                <Pressable
                  key={level.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`${statement.text}: ${level.text}`}
                  disabled={disabled}
                  onPress={() => {
                    haptics.selection();
                    onChange({ responses: { ...(value?.responses ?? {}), [statement.id]: level.id } });
                  }}
                  className={`rounded-full border px-3 py-2 ${checked ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
                  style={{ minHeight: 40, justifyContent: 'center' }}
                >
                  <AppText variant="caption" tone={checked ? 'primary' : 'fg2'}>
                    {level.text}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}
