// Bản sao của services/lms-api/src/modules/upload/upload-check.ts — giữ đồng bộ khi sửa.
import path from 'path';

/** Loại tệp mà endpoint chờ đợi: ảnh, video/âm thanh, hoặc tài liệu bất kỳ an toàn. */
export type UploadKind = 'image' | 'video' | 'file';

export interface DetectedType {
  mime: string;
  ext: string;
}

export type UploadVerdict = { ok: true; mime: string } | { ok: false; message: string };

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/heic', 'image/heif']);

/** Tệp chạy được hoặc hiển thị như trang web (SVG/HTML có thể chứa script) không nhận ở bất kỳ endpoint nào. */
const BLOCKED_MIME = /^(application\/(x-msdownload|x-dosexec|x-elf|x-mach-binary|x-sharedlib|x-executable|java-archive|wasm)|text\/html|image\/svg)/;
const BLOCKED_EXT = new Set(['.svg', '.svgz', '.html', '.htm', '.xhtml', '.shtml', '.xml', '.js', '.mjs', '.cjs', '.exe', '.dll', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.php', '.jar', '.vbs', '.scr', '.apk', '.com']);

/** Tệp văn bản thuần (mã nguồn, CSV…) không có chữ ký nhị phân: nhận khi đuôi nằm trong danh sách và nội dung là chữ. */
const TEXT_EXT = new Set(['.txt', '.csv', '.md', '.json', '.sql', '.py', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.ts', '.tsx', '.jsx', '.go', '.rb', '.kt', '.swift', '.ipynb', '.log', '.tex', '.yml', '.yaml']);

export function looksLikeText(buffer: Uint8Array): boolean {
  const sample = buffer.subarray(0, 8192);
  return !sample.includes(0);
}

/**
 * Quyết định nhận hay từ chối tệp dựa trên chữ ký nhị phân thật (magic bytes) thay vì `Content-Type` do trình
 * duyệt khai báo. `detected` là kết quả của file-type (undefined khi không nhận ra, ví dụ tệp văn bản).
 */
export function judgeUpload(kind: UploadKind, detected: DetectedType | undefined, originalName: string, buffer: Uint8Array): UploadVerdict {
  const ext = path.extname(originalName || '').toLowerCase();
  if (BLOCKED_EXT.has(ext) || (detected && BLOCKED_MIME.test(detected.mime))) {
    return { ok: false, message: 'Không nhận loại tệp này.' };
  }
  if (kind === 'image') {
    return detected && IMAGE_MIME.has(detected.mime) ? { ok: true, mime: detected.mime } : { ok: false, message: 'Tệp không phải ảnh hợp lệ (JPG, PNG, GIF, WEBP).' };
  }
  if (kind === 'video') {
    return detected && (detected.mime.startsWith('video/') || detected.mime.startsWith('audio/'))
      ? { ok: true, mime: detected.mime }
      : { ok: false, message: 'Tệp không phải video hợp lệ (MP4, WEBM, MOV).' };
  }
  if (detected) return { ok: true, mime: detected.mime };
  if (TEXT_EXT.has(ext) && looksLikeText(buffer)) return { ok: true, mime: 'text/plain' };
  return { ok: false, message: 'Không nhận dạng được tệp. Hãy gửi PDF, Office, ảnh, video, ZIP hoặc tệp văn bản.' };
}

type Detector = (buffer: Uint8Array) => Promise<DetectedType | undefined>;
// file-type chỉ có bản ESM; dùng import() gốc của Node để TypeScript (CommonJS) không đổi thành require().
const importEsm = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<{ fileTypeFromBuffer: Detector }>;
let detector: Promise<Detector> | null = null;

export async function detectFileType(buffer: Uint8Array): Promise<DetectedType | undefined> {
  detector ??= importEsm('file-type').then((module) => module.fileTypeFromBuffer);
  return (await detector)(buffer);
}

export async function checkUpload(kind: UploadKind, buffer: Uint8Array, originalName: string): Promise<UploadVerdict> {
  return judgeUpload(kind, await detectFileType(buffer), originalName, buffer);
}

const FOLDER_ROOTS = new Set([
  'avatars', 'thumbnails', 'courses', 'images', 'videos', 'lessons', 'materials', 'assignments', 'general',
  'quiz-submissions', 'quiz-image-choices', 'quiz-hotspots', 'quiz-content',
]);

/** Thư mục Cloudinary chỉ nằm trong danh sách đã biết (cho phép thư mục con chữ thường); khác thì dùng mặc định. */
export function safeUploadFolder(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const segments = input.trim().toLowerCase().split('/').filter(Boolean);
  if (!segments.length || !FOLDER_ROOTS.has(segments[0]) || segments.length > 3) return fallback;
  return segments.every((segment) => /^[a-z0-9_-]{1,40}$/.test(segment)) ? segments.join('/') : fallback;
}
