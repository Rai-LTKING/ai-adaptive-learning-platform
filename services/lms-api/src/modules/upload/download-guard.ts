/**
 * Kiểm tra đầu vào cho proxy tải tệp `GET /api/upload/download`: chỉ tệp trong tài khoản Cloudinary của hệ thống
 * (chặn SSRF tới mạng nội bộ / dịch vụ khác) và tên tệp an toàn cho header Content-Disposition.
 */

export const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;
export const DOWNLOAD_TIMEOUT_MS = 20_000;

export function isAllowedDownloadUrl(raw: string, cloudName: string): boolean {
  if (!cloudName) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  if (url.hostname !== 'res.cloudinary.com') return false;
  return url.pathname.startsWith(`/${cloudName}/`);
}

/** Bỏ ký tự điều khiển, dấu nháy và đường dẫn; giữ tiếng Việt. */
export function safeDownloadName(name: string | undefined, url: string): string {
  let candidate = (name ?? '').trim();
  if (!candidate) {
    try {
      candidate = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
    } catch {
      candidate = '';
    }
  }
  const cleaned = candidate
    .replace(/[\u0000-\u001f\u007f"\/]/g, '')
    .replace(/^\.+/, '')
    .slice(0, 180)
    .trim();
  return cleaned || 'tep-tai-ve';
}
