/** Liên kết từ dữ liệu người dùng: chỉ http(s)/mailto, còn lại trả `undefined` (thẻ <a> không bấm được). */
export function safeHref(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
