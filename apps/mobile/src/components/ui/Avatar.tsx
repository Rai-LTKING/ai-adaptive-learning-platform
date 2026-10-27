import { Image } from 'expo-image';
import { cdnImage } from '@/lib/cdn-image';
import { View } from 'react-native';
import { AppText } from './AppText';

/** "Nguyễn Văn An" → "NA". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

export interface AvatarProps {
  name?: string | null;
  uri?: string | null;
  size?: number;
  online?: boolean;
  /** Bo góc (mặc định tròn); web dùng rounded-2xl cho ảnh đại diện lớn. */
  rounded?: number;
}

export function Avatar({ name, uri, size = 40, online, rounded }: AvatarProps) {
  const radius = rounded ?? size / 2;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={name ? `Ảnh đại diện ${name}` : 'Ảnh đại diện'}>
      {uri ? (
        <Image source={{ uri: cdnImage(uri, size, size) ?? uri }} recyclingKey={uri} cachePolicy="memory-disk" style={{ width: size, height: size, borderRadius: radius }} contentFit="cover" transition={150} />
      ) : (
        <View className="items-center justify-center bg-primary-soft" style={{ width: size, height: size, borderRadius: radius }}>
          <AppText variant={size >= 56 ? 'h2' : 'bodyStrong'} tone="primary" style={size < 32 ? { fontSize: 11, lineHeight: 14 } : undefined}>
            {initials(name)}
          </AppText>
        </View>
      )}
      {online !== undefined ? (
        <View
          className={`absolute bottom-0 right-0 rounded-full border-2 border-surface ${online ? 'bg-success' : 'bg-muted'}`}
          style={{ width: Math.max(10, size / 4), height: Math.max(10, size / 4) }}
          accessibilityLabel={online ? 'Đang trực tuyến' : 'Ngoại tuyến'}
        />
      ) : null}
    </View>
  );
}
