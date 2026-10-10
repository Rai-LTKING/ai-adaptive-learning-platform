/** Hàm thuần cho giao diện AI (tìm kiếm, trích dẫn) — không phụ thuộc trình duyệt để test được. */

export interface SearchResult {
  source_type: 'MATERIAL' | 'LESSON_CONTENT';
  course_id: string;
  course_title: string | null;
  lesson_id: string | null;
  lesson_title: string | null;
  material_id: string | null;
  title: string;
  file_url: string | null;
  page: number | null;
  snippet: string;
  highlights: Array<[number, number]>;
  score: number;
  similarity: number | null;
  matches: number;
}

/** Tách đoạn trích thành các phần thường / tô sáng theo vị trí server trả về. */
export function highlightSegments(text: string, highlights: Array<[number, number]>): Array<{ text: string; mark: boolean }> {
  const segments: Array<{ text: string; mark: boolean }> = [];
  let cursor = 0;
  for (const [start, end] of [...highlights].sort((a, b) => a[0] - b[0])) {
    if (start < cursor || end > text.length || start >= end) continue;
    if (start > cursor) segments.push({ text: text.slice(cursor, start), mark: false });
    segments.push({ text: text.slice(start, end), mark: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), mark: false });
  return segments;
}

/** Link mở tài liệu; PDF nhảy tới đúng trang chứa đoạn khớp. */
export function materialHref(fileUrl: string, page: number | null): string {
  if (!page) return fileUrl;
  const isPdf = /\.pdf($|[?#])/i.test(fileUrl);
  return isPdf ? `${fileUrl.split('#')[0]}#page=${page}` : fileUrl;
}

/** ai-service trả thời gian UTC dạng "2026-10-10T12:30:00" (không có múi giờ): đọc như UTC, không phải giờ máy. */
export function parseServerTime(value: string): Date {
  return new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
}

export function relativeTime(value: string, now = Date.now()): string {
  const date = parseServerTime(value);
  const minutes = Math.round((now - date.getTime()) / 60_000);
  if (minutes < 1) return 'vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return date.toLocaleDateString('vi-VN');
}
