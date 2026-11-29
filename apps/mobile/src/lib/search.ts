/**
 * Tìm kiếm không phân biệt dấu tiếng Việt ("tri tue" khớp "Trí Tuệ", "dang" khớp "Đặng"), giống lms-api
 * (services/lms-api/src/modules/course/search-text.ts). Dùng cho mọi ô lọc danh sách ngay trên app.
 */
const GROUPS: Record<string, string> = {
  a: 'àáạảãâầấậẩẫăằắặẳẵ',
  e: 'èéẹẻẽêềếệểễ',
  i: 'ìíịỉĩ',
  o: 'òóọỏõôồốộổỗơờớợởỡ',
  u: 'ùúụủũưừứựửữ',
  y: 'ỳýỵỷỹ',
  d: 'đ',
};
const MAP = new Map<string, string>(Object.entries(GROUPS).flatMap(([base, chars]) => [...chars].map((ch) => [ch, base] as [string, string])));

export function foldVietnamese(value: string | null | undefined): string {
  if (!value) return '';
  let text = value.toLowerCase();
  try {
    // NFC trước để chữ gõ kiểu tổ hợp (e + dấu) cũng khớp bảng; ký tự lạ còn dấu thì NFD rồi bỏ dấu.
    text = text.normalize('NFC');
  } catch {
    // Engine không có normalize: bảng chữ Việt bên dưới vẫn đủ dùng.
  }
  let out = '';
  for (const ch of text) out += MAP.get(ch) ?? ch;
  try {
    out = out.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch {
    // bỏ qua
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Một trong các trường (gộp lại) chứa từ khóa, bỏ qua dấu và hoa/thường. Từ khóa rỗng: luôn khớp. */
export function matchesSearch(fields: Array<string | null | undefined>, query: string | null | undefined): boolean {
  const q = foldVietnamese(query);
  if (!q) return true;
  return foldVietnamese(fields.filter(Boolean).join(' ')).includes(q);
}
