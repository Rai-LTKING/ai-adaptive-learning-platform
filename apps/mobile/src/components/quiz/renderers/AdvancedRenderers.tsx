import { CODE_LANGUAGES, MAX_CODE_SOURCE_BYTES } from '@khoaluanlms/quiz-domain';
import { Image } from 'expo-image';
import { Crosshair, Trash2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { AppButton, AppText, Chip } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import type { RendererProps } from './types';

type Point = { x: number; y: number };

/** Tọa độ chạm (px) → tọa độ chuẩn hóa 0..1 theo kích thước ảnh, làm tròn 3 chữ số. */
export function normalizePoint(locationX: number, locationY: number, width: number, height: number): Point {
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
  return { x: clamp(width ? locationX / width : 0), y: clamp(height ? locationY / height : 0) };
}

/** Chọn vùng trên ảnh: chạm để đặt điểm (chế độ nhiều điểm thì cộng dồn). */
export function HotspotAnswer({ question, value, onChange, disabled }: RendererProps) {
  const config = question.interaction_config ?? {};
  const multiple = config.selectionMode === 'MULTIPLE';
  const points: Point[] = value?.points ?? (value?.point ? [value.point] : []);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const onLayout = (event: LayoutChangeEvent) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height });

  return (
    <View className="gap-2">
      <AppText variant="caption" tone="muted">
        {multiple ? 'Chạm vào tất cả các vị trí đúng trên hình.' : 'Chạm vào vị trí đúng trên hình. Chạm lại để đổi vị trí.'}
      </AppText>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={`${config.imageAlt ?? 'Ảnh câu hỏi'}. ${points.length ? `Đã chọn ${points.length} vị trí` : 'Chưa chọn vị trí'}`}
        disabled={disabled}
        onLayout={onLayout}
        onPress={(event) => {
          const point = normalizePoint(event.nativeEvent.locationX, event.nativeEvent.locationY, size.width, size.height);
          haptics.selection();
          onChange(multiple ? { points: [...points, point] } : { point });
        }}
        className="overflow-hidden rounded-card border border-border bg-elevated"
      >
        <Image source={{ uri: config.imageUrl }} style={{ width: '100%', aspectRatio: 4 / 3 }} contentFit="contain" accessibilityIgnoresInvertColors />
        {points.map((p, i) => (
          <View
            key={`${p.x}-${p.y}-${i}`}
            pointerEvents="none"
            className="absolute items-center justify-center rounded-full border-2 border-white bg-primary"
            style={{ width: 28, height: 28, left: p.x * size.width - 14, top: p.y * size.height - 14 }}
          >
            {multiple ? (
              <AppText variant="caption" tone="onPrimary">
                {i + 1}
              </AppText>
            ) : (
              <Crosshair size={14} color="#fff" />
            )}
          </View>
        ))}
      </Pressable>
      {points.length ? <AppButton label="Xóa lựa chọn" icon={Trash2} variant="ghost" size="sm" onPress={() => onChange(undefined)} /> : null}
      {points.length ? (
        <AppText variant="caption" tone="muted">
          {`Đã chọn ${points.length} vị trí`}
        </AppText>
      ) : null}
    </View>
  );
}

const KEYS = ['Tab', '{', '}', '(', ')', '[', ']', ';', '=', '"', "'", '<', '>', '/', ':', '_'];

const LANGUAGE_LABEL: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  rust: 'Rust',
  kotlin: 'Kotlin',
};

/** Chèn ký tự tại vị trí con trỏ (Tab = 2 dấu cách). */
export function insertAt(text: string, selection: { start: number; end: number }, key: string): { text: string; cursor: number } {
  const insert = key === 'Tab' ? '  ' : key;
  const next = text.slice(0, selection.start) + insert + text.slice(selection.end);
  return { text: next, cursor: selection.start + insert.length };
}

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Câu Lập trình: chọn ngôn ngữ, soạn mã đơn sắc với thanh ký tự đặc biệt. Không chạy mã trên máy. */
export function CodeAnswer({ question, value, onChange, disabled }: RendererProps) {
  const config = question.interaction_config ?? {};
  const languages: string[] = (config.languages ?? [config.language ?? 'java']).filter((l: string) => (CODE_LANGUAGES as readonly string[]).includes(l));
  const language: string = value?.language ?? languages[0] ?? 'java';
  const code: string = value?.code ?? config.starterCode ?? '';
  const selection = useRef({ start: code.length, end: code.length });
  const [cursor, setCursor] = useState<{ start: number; end: number } | undefined>(undefined);
  const bytes = utf8Bytes(code);

  const update = (next: string) => onChange({ language, code: next });
  const press = (key: string) => {
    const result = insertAt(code, selection.current, key);
    selection.current = { start: result.cursor, end: result.cursor };
    setCursor({ start: result.cursor, end: result.cursor });
    update(result.text);
  };

  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap gap-2">
        {languages.map((lang) => (
          <Chip key={lang} label={LANGUAGE_LABEL[lang] ?? lang} selected={language === lang} onPress={() => onChange({ language: lang, code })} />
        ))}
      </View>
      <View className="overflow-hidden rounded-card" style={{ backgroundColor: '#0F172A' }}>
        <TextInput
          accessibilityLabel={`Trình soạn mã ${LANGUAGE_LABEL[language] ?? language}`}
          value={code}
          editable={!disabled}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardType="ascii-capable"
          textAlignVertical="top"
          selection={cursor}
          onSelectionChange={(event) => {
            selection.current = event.nativeEvent.selection;
            setCursor(undefined);
          }}
          onChangeText={update}
          placeholder="Viết code tại đây…"
          placeholderTextColor="#64748B"
          style={{ minHeight: 260, color: '#A7F3D0', fontFamily: 'monospace', fontSize: 14, lineHeight: 21, padding: 14 }}
        />
        <ScrollView horizontal keyboardShouldPersistTaps="always" className="border-t" style={{ borderTopColor: '#1E293B' }} contentContainerStyle={{ padding: 6, gap: 6 }}>
          {KEYS.map((key) => (
            <Pressable key={key} accessibilityRole="button" accessibilityLabel={key === 'Tab' ? 'Thụt lề' : `Chèn ${key}`} disabled={disabled} onPress={() => press(key)} className="h-10 min-w-[40px] items-center justify-center rounded-md px-2" style={{ backgroundColor: '#1E293B' }}>
              <AppText variant="mono" style={{ color: '#E2E8F0' }}>
                {key}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <AppText variant="caption" tone={bytes > MAX_CODE_SOURCE_BYTES ? 'danger' : 'muted'}>
        {`${(bytes / 1024).toFixed(1)}/${MAX_CODE_SOURCE_BYTES / 1024} KB · Mã được chấm bằng bộ test sau khi nộp.`}
      </AppText>
    </View>
  );
}
