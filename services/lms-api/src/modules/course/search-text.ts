/** So khớp tìm kiếm không phân biệt dấu tiếng Việt: sinh viên hay gõ "mang may tinh" để tìm "Mạng máy tính". */
export function foldVietnamese(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesSearch(fields: Array<string | null | undefined>, query: string): boolean {
  const q = foldVietnamese(query);
  if (!q) return true;
  return foldVietnamese(fields.filter(Boolean).join(' ')).includes(q);
}
