/**
 * Sửa nội dung bài học trên điện thoại bằng ô chữ thường: chuyển HTML (soạn trên web) sang chữ để sửa, và ngược lại.
 * Bài có định dạng phong phú (tiêu đề, mã nguồn, ảnh, bảng, danh sách) sẽ mất định dạng nếu lưu lại từ ô chữ, nên màn
 * sửa chỉ gửi nội dung khi người dùng thật sự đổi phần chữ.
 */
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** HTML → chữ: mỗi khối (đoạn, tiêu đề, mục danh sách, khối mã) cách nhau một dòng trống, giải mã &gt; &amp;… */
export function htmlToEditableText(html: string | null | undefined): string {
  if (!html) return '';
  return decodeEntities(
    html
      .replace(/\r\n?/g, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<\/(p|div|h[1-6]|li|pre|blockquote|tr|table|ul|ol)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Chữ → HTML: đoạn cách nhau bằng dòng trống thành <p>, xuống dòng thành <br/>; ký tự < & được giữ nguyên nghĩa. */
export function editableTextToHtml(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  return trimmed
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

/** Bài có định dạng mà ô chữ không giữ được. */
export function hasRichFormatting(html: string | null | undefined): boolean {
  return !!html && /<(pre|code|img|table|h[1-6]|ul|ol|iframe|video)\b/i.test(html);
}
