import type { Material } from '@/types/domain';

/** Mở tài liệu trong trình xem của app. */
export function materialHref(material: Pick<Material, 'file_url' | 'file_name'>): string {
  return `/viewer?url=${encodeURIComponent(material.file_url)}&title=${encodeURIComponent(material.file_name)}`;
}

/** PDF/Word/PowerPoint xem qua trình xem của Google (WebView Android không tự hiển thị PDF). */
export function viewerUrl(url: string): string {
  const ext = /\.([a-z0-9]+)(?:\?|#|$)/i.exec(url)?.[1]?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4'].includes(ext)) return url;
  return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url)}`;
}
