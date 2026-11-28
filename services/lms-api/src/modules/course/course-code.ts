/**
 * Mã môn tự sinh khi tạo khóa: chữ cái đầu của tên khóa (bỏ dấu, tối đa 3 chữ) + số 4 chữ số không trùng,
 * cùng kiểu với mã có sẵn (NT1050, SE2020…). Ví dụ "Mạng máy tính" → MMT1001.
 */
const STOP_WORDS = new Set(['va', 'and', 'cho', 'voi', 'cua', 'the', 'of', 'for', 'with']);

export function courseCodePrefix(title: string): string {
  const words = title
    .replace(/^\s*(?:[\[(][^\])]*[\])]\s*)+/, '') // bỏ nhãn đầu tên như "[TEST]", "(Bản mới)"
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => /^[A-Za-z]/.test(word) && !STOP_WORDS.has(word.toLowerCase()));
  const initials = words.map((word) => word[0].toUpperCase()).join('').slice(0, 3);
  return initials.length >= 2 ? initials : 'MH';
}

export function nextCourseCode(prefix: string, existingCodes: Array<string | null | undefined>): string {
  const pattern = new RegExp(`^${prefix}(\\d{4})$`);
  const used = existingCodes
    .map((code) => code?.toUpperCase().match(pattern)?.[1])
    .filter((digits): digits is string => Boolean(digits))
    .map(Number);
  const next = used.length ? Math.max(...used) + 1 : 1001;
  return `${prefix}${next > 9999 ? 1001 + used.length : next}`;
}
