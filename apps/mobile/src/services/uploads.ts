import { uploadImageToLms, uploadToCollab, uploadToLms } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { fileExtension } from '@/lib/format';
import { mockMutation } from '@/mocks/runtime';

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}

export interface UploadedFile {
  url: string;
  name: string;
  mimeType: string;
  size: number;
}

/** Kiểm tra đuôi tệp & dung lượng trước khi tải lên (giống web). Trả về thông điệp lỗi hoặc null. */
export function validateFile(file: Pick<PickedFile, 'name' | 'size'>, rules: { allowedExtensions?: string[]; maxSizeMb?: number }): string | null {
  const allowed = (rules.allowedExtensions ?? []).map((ext) => ext.replace(/^\./, '').toLowerCase());
  const ext = fileExtension(file.name);
  if (allowed.length && !allowed.includes(ext)) return `Định dạng .${ext || '?'} không được chấp nhận. Chấp nhận: ${allowed.join(', ')}.`;
  const max = (rules.maxSizeMb ?? 100) * 1024 * 1024;
  if (file.size && file.size > max) return `Tệp vượt quá giới hạn ${rules.maxSizeMb ?? 100} MB.`;
  return null;
}

export const uploadsService = {
  /** Tải tệp lên lms-api (Cloudinary). `endpoint=collab` dùng cho tệp đính kèm chat. */
  upload: async (file: PickedFile, folder: string, endpoint: 'lms' | 'collab' = 'lms'): Promise<UploadedFile> => {
    const mimeType = file.mimeType ?? 'application/octet-stream';
    if (config.useMock) {
      return mockMutation(() => {
        if (!file.uri) throw new ApiError('Không đọc được tệp.', 400);
        return { url: `https://res.cloudinary.com/demo/raw/upload/${folder}/${encodeURIComponent(file.name)}`, name: file.name, mimeType, size: file.size ?? 0 };
      });
    }
    if (endpoint === 'collab') {
      const data = await uploadToCollab(file);
      return { url: data.url, name: data.fileName, mimeType: data.mimeType, size: data.fileSize };
    }
    const data = await uploadToLms(file, folder);
    return { url: data.secure_url ?? data.url ?? '', name: file.name, mimeType, size: file.size ?? 0 };
  },

  /** Ảnh (ảnh đại diện `avatars`, ảnh bìa `thumbnails`) — chỉ nhận tệp hình. */
  uploadImage: async (file: PickedFile, folder: 'avatars' | 'thumbnails' | 'images'): Promise<string> => {
    if (file.mimeType && !file.mimeType.startsWith('image/')) throw new ApiError('Tệp đã chọn không phải hình ảnh.', 400);
    if (config.useMock) return mockMutation(() => file.uri);
    const data = await uploadImageToLms(file, folder);
    return data.secure_url ?? data.url ?? '';
  },
};
