import type { Material } from '@/types/domain';

/** Mở tài liệu trong trình xem của app. */
export function materialHref(material: Pick<Material, 'file_url' | 'file_name'>): string {
  return `/viewer?url=${encodeURIComponent(material.file_url)}&title=${encodeURIComponent(material.file_name)}`;
}
