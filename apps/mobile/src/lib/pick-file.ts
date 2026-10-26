import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { PickedFile } from '@/services/uploads';

export type PickSource = 'document' | 'library' | 'camera';

/**
 * Chọn tệp từ bộ nhớ, thư viện ảnh hoặc chụp bằng camera.
 * Trả về null khi người dùng hủy; ném lỗi tiếng Việt khi bị từ chối quyền.
 */
export async function pickFile(source: PickSource): Promise<PickedFile | null> {
  if (source === 'document') {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    const asset = result.canceled ? null : result.assets?.[0];
    return asset ? { uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size } : null;
  }

  const permission = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(source === 'camera' ? 'Cần quyền camera để chụp bài làm. Hãy bật trong Cài đặt của điện thoại.' : 'Cần quyền truy cập ảnh. Hãy bật trong Cài đặt của điện thoại.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  const name = asset.fileName ?? `anh-${Date.now()}.jpg`;
  return { uri: asset.uri, name, mimeType: asset.mimeType ?? 'image/jpeg', size: asset.fileSize ?? null };
}

/** Tên tệp hiển thị từ URL Cloudinary (bỏ query, giải mã %20…). */
export function fileNameFromUrl(url: string | null | undefined): string {
  if (!url) return '';
  const last = url.split('?')[0].split('#')[0].split('/').filter(Boolean).pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}
