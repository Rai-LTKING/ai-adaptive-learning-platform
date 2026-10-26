import * as DocumentPicker from 'expo-document-picker';
import { ArrowDown, ArrowUp, FileCheck2, GripVertical, Link2, UploadCloud, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { AppButton, AppText, PressableScale, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { formatBytes } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { uploadsService, validateFile } from '@/services/uploads';
import { useTheme } from '@/theme/ThemeProvider';
import type { RendererProps } from './types';

const PAIR_TONES = ['#4F46E5', '#0891B2', '#059669', '#B45309', '#DB2777', '#7C3AED'];

type Item = { id: string; text: string };

/** Ghép cặp: chạm mục bên trái rồi chạm mục bên phải để nối; mỗi cặp một màu + số thứ tự. */
export function MatchingAnswer({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const config = question.interaction_config ?? {};
  const legacy: { leftId: string; leftText: string; rightId: string; rightText: string }[] = config.pairs ?? [];
  const left: Item[] = config.leftItems ?? legacy.map((p) => ({ id: p.leftId, text: p.leftText }));
  const right: Item[] = config.rightItems ?? legacy.map((p) => ({ id: p.rightId, text: p.rightText }));
  const pairs: { leftId: string; rightId: string }[] = value?.pairs ?? [];
  const [active, setActive] = useState<string | null>(null);
  const pairIndex = (side: 'left' | 'right', id: string) => pairs.findIndex((p) => (side === 'left' ? p.leftId : p.rightId) === id);

  const connect = (rightId: string) => {
    if (!active) return;
    haptics.selection();
    const next = pairs.filter((p) => p.leftId !== active && p.rightId !== rightId);
    next.push({ leftId: active, rightId });
    onChange(next.length ? { pairs: next } : undefined);
    setActive(null);
  };

  const cell = (side: 'left' | 'right', item: Item) => {
    const index = pairIndex(side, item.id);
    const isActive = side === 'left' && active === item.id;
    const tone = index >= 0 ? PAIR_TONES[index % PAIR_TONES.length] : null;
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={`${side === 'left' ? 'Mục' : 'Ghép với'} ${item.text}${index >= 0 ? `, cặp ${index + 1}` : ''}`}
        disabled={disabled || (side === 'right' && !active)}
        onPress={() => (side === 'left' ? setActive(isActive ? null : item.id) : connect(item.id))}
        className={`flex-row items-center gap-2 rounded-card border bg-surface p-3 ${isActive ? 'border-primary bg-primary-soft' : 'border-border'}`}
        style={[{ minHeight: 56 }, tone ? { borderColor: tone, borderWidth: 2 } : null]}
      >
        {tone ? (
          <View className="h-6 w-6 items-center justify-center rounded-full" style={{ backgroundColor: tone }}>
            <AppText variant="caption" style={{ color: '#fff' }}>
              {index + 1}
            </AppText>
          </View>
        ) : null}
        <AppText variant="body" className="flex-1">
          {item.text}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2">
        <Link2 size={16} color={colors.muted} />
        <AppText variant="caption" tone="muted" className="flex-1">
          {active ? 'Giờ chạm vào mục bên phải để ghép.' : 'Chạm một mục bên trái, sau đó chạm mục tương ứng bên phải.'}
        </AppText>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1 gap-2">{left.map((item) => cell('left', item))}</View>
        <View className="flex-1 gap-2">{right.map((item) => cell('right', item))}</View>
      </View>
      {pairs.length ? <AppButton label="Xóa tất cả cặp" variant="ghost" size="sm" onPress={() => onChange(undefined)} /> : null}
    </View>
  );
}

const ROW_HEIGHT = 64;

/** Hàng có thể kéo (giữ biểu tượng ⋮⋮) để đổi vị trí; luôn kèm nút lên/xuống cho người không kéo được. */
function DraggableRow({ index, count, item, onMove, disabled }: { index: number; count: number; item: Item; onMove: (from: number, to: number) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const translateY = useSharedValue(0);
  const dragging = useSharedValue(0);
  const pan = Gesture.Pan()
    .enabled(!disabled)
    .onStart(() => {
      dragging.value = 1;
    })
    .onUpdate((event) => {
      translateY.value = event.translationY;
    })
    .onEnd((event) => {
      const offset = Math.round(event.translationY / ROW_HEIGHT);
      const to = Math.max(0, Math.min(count - 1, index + offset));
      // Thả tay là về chỗ ngay (không lò xo nảy) — làm bài cần thao tác chắc chắn.
      translateY.value = 0;
      dragging.value = 0;
      if (to !== index) runOnJS(onMove)(index, to);
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }, { scale: dragging.value ? 1.02 : 1 }], zIndex: dragging.value ? 10 : 0 }));

  return (
    <Animated.View style={[{ height: ROW_HEIGHT - 8, marginBottom: 8 }, style]}>
      <View className="flex-1 flex-row items-center gap-2 rounded-card border border-border bg-surface pr-1">
        <GestureDetector gesture={pan}>
          <View className="h-full w-11 items-center justify-center" accessibilityLabel="Giữ để kéo">
            <GripVertical size={20} color={colors.muted} />
          </View>
        </GestureDetector>
        <AppText variant="bodyStrong" tone="primary" style={{ width: 20 }}>
          {index + 1}
        </AppText>
        <AppText variant="body" className="flex-1" numberOfLines={2}>
          {item.text}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Đưa "${item.text}" lên`} disabled={disabled || index === 0} onPress={() => onMove(index, index - 1)} className="h-11 w-10 items-center justify-center">
          <ArrowUp size={18} color={index === 0 ? colors.border : colors.fg2} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Đưa "${item.text}" xuống`} disabled={disabled || index === count - 1} onPress={() => onMove(index, index + 1)} className="h-11 w-10 items-center justify-center">
          <ArrowDown size={18} color={index === count - 1 ? colors.border : colors.fg2} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Sắp xếp thứ tự: kéo thả hoặc dùng mũi tên. */
export function OrderingAnswer({ question, value, onChange, disabled }: RendererProps) {
  const items: Item[] = question.interaction_config?.items ?? question.options.map((o) => ({ id: o.id, text: o.text }));
  const order: string[] = value?.order?.length ? value.order : items.map((i) => i.id);
  const byId = new Map(items.map((i) => [i.id, i]));
  const move = (from: number, to: number) => {
    haptics.selection();
    onChange({ order: moveItem(order, from, to) });
  };
  return (
    <View>
      <AppText variant="caption" tone="muted" className="mb-2">
        Giữ biểu tượng ⋮⋮ và kéo, hoặc dùng mũi tên để đổi thứ tự.
      </AppText>
      {order.map((id, index) => (
        <DraggableRow key={id} index={index} count={order.length} item={byId.get(id) ?? { id, text: id }} onMove={move} disabled={disabled} />
      ))}
    </View>
  );
}

/** Kéo và thả: chạm một thẻ rồi chạm vùng đích (thao tác chạm thân thiện hơn kéo trên màn hình nhỏ). */
export function DragDropAnswer({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const items: Item[] = question.interaction_config?.items ?? [];
  const zones: Item[] = question.interaction_config?.zones ?? [];
  const placements: { itemId: string; zoneId: string }[] = value?.placements ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const placedIn = (itemId: string) => placements.find((p) => p.itemId === itemId)?.zoneId;
  const pool = items.filter((i) => !placedIn(i.id));

  const place = (zoneId: string) => {
    if (!picked) return;
    haptics.selection();
    const next = [...placements.filter((p) => p.itemId !== picked), { itemId: picked, zoneId }];
    onChange({ placements: next });
    setPicked(null);
  };
  const remove = (itemId: string) => {
    const next = placements.filter((p) => p.itemId !== itemId);
    onChange(next.length ? { placements: next } : undefined);
  };

  const chip = (item: Item, inZone: boolean) => (
    <PressableScale
      key={item.id}
      accessibilityLabel={inZone ? `Bỏ ${item.text} khỏi vùng` : `Chọn thẻ ${item.text}`}
      accessibilityState={{ selected: picked === item.id }}
      disabled={disabled}
      onPress={() => (inZone ? remove(item.id) : setPicked(picked === item.id ? null : item.id))}
      className={`flex-row items-center gap-1.5 rounded-full border px-3 py-2 ${picked === item.id ? 'border-primary bg-primary' : inZone ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
      style={{ minHeight: 40 }}
    >
      <AppText variant="bodyStrong" tone={picked === item.id ? 'onPrimary' : inZone ? 'primary' : 'fg'}>
        {item.text}
      </AppText>
      {inZone ? <X size={14} color={colors.primary} /> : null}
    </PressableScale>
  );

  return (
    <View className="gap-3">
      <AppText variant="caption" tone="muted">
        {picked ? 'Chạm vào vùng đích để thả thẻ.' : 'Chạm một thẻ để chọn, rồi chạm vùng đích. Chạm thẻ trong vùng để gỡ ra.'}
      </AppText>
      <View className="min-h-[52px] flex-row flex-wrap gap-2 rounded-card border border-dashed border-border p-3" accessibilityLabel="Các thẻ chưa đặt">
        {pool.length ? pool.map((item) => chip(item, false)) : <AppText variant="caption" tone="muted">Đã đặt hết thẻ.</AppText>}
      </View>
      {zones.map((zone) => (
        <Pressable
          key={zone.id}
          accessibilityRole="button"
          accessibilityLabel={`Vùng ${zone.text}`}
          disabled={disabled || !picked}
          onPress={() => place(zone.id)}
          className={`gap-2 rounded-card border p-3 ${picked ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
          style={{ minHeight: 76, borderWidth: picked ? 1.5 : 1 }}
        >
          <AppText variant="label" tone="fg2">
            {zone.text.toUpperCase()}
          </AppText>
          <View className="flex-row flex-wrap gap-2">{items.filter((i) => placedIn(i.id) === zone.id).map((item) => chip(item, true))}</View>
        </Pressable>
      ))}
    </View>
  );
}

/** Nộp tệp: chọn tệp → kiểm tra đuôi & dung lượng → tải lên → lưu URL vào câu trả lời. */
export function FileUploadAnswer({ question, value, onChange, disabled }: RendererProps) {
  const { colors } = useTheme();
  const toast = useToast();
  const rules = question.interaction_config ?? {};
  const [uploading, setUploading] = useState(false);

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const invalid = validateFile({ name: asset.name, size: asset.size }, rules);
    if (invalid) {
      toast(invalid, 'warning');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadsService.upload({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size }, 'quiz-submissions');
      onChange({ fileUrl: uploaded.url, fileName: uploaded.name, mimeType: uploaded.mimeType, size: uploaded.size });
      toast('Đã tải tệp lên', 'success');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <View className="gap-3">
      {value?.fileUrl ? (
        <View className="flex-row items-center gap-3 rounded-card border border-success bg-success-soft p-3">
          <FileCheck2 size={22} color={colors.success} />
          <View className="flex-1">
            <AppText variant="bodyStrong" numberOfLines={1}>
              {value.fileName}
            </AppText>
            <AppText variant="caption" tone="muted">
              {formatBytes(value.size)}
            </AppText>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Gỡ tệp" onPress={() => onChange(undefined)} className="h-11 w-11 items-center justify-center" disabled={disabled}>
            <X size={18} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
      <PressableScale accessibilityLabel={value?.fileUrl ? 'Chọn tệp khác' : 'Chọn tệp bài làm'} onPress={pick} disabled={disabled || uploading} className="items-center gap-2 rounded-card border-2 border-dashed border-border bg-surface p-6">
        <UploadCloud size={28} color={colors.primary} />
        <AppText variant="bodyStrong">{uploading ? 'Đang tải tệp lên…' : value?.fileUrl ? 'Chọn tệp khác' : 'Chọn tệp bài làm'}</AppText>
        <AppText variant="caption" tone="muted">
          Tối đa {rules.maxSizeMb ?? 25} MB{rules.allowedExtensions?.length ? ` · ${rules.allowedExtensions.join(', ')}` : ''}
        </AppText>
      </PressableScale>
    </View>
  );
}
