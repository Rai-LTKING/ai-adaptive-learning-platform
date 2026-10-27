/**
 * Làm sạch HTML do giảng viên soạn (nội dung bài học) trước khi lưu và trước khi trả về: chỉ giữ thẻ/thuộc tính
 * trình soạn thảo tạo ra, bỏ script, sự kiện on*, iframe lạ và liên kết `javascript:`/`data:`.
 */
import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';

// Giá trị CSS an toàn: không url(), expression(), import, dấu ngoặc nhọn hay chấm phẩy.
const SAFE_CSS = [/^(?!.*(?:url|expression|import)\s*\()[\w\s#.,%()\-+'"]{0,200}$/i];
const STYLE_PROPS = [
  'color', 'background', 'background-color', 'border', 'border-left', 'border-right', 'border-top', 'border-bottom', 'border-color',
  'border-radius', 'border-collapse', 'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom', 'margin',
  'margin-left', 'margin-right', 'margin-top', 'margin-bottom', 'font-size', 'font-weight', 'font-style', 'font-family',
  'text-align', 'text-decoration', 'text-transform', 'line-height', 'display', 'width', 'max-width', 'height', 'vertical-align',
  'white-space', 'letter-spacing', 'list-style-type',
];

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ins', 'mark', 'sub', 'sup',
    'small', 'span', 'div', 'section', 'blockquote', 'pre', 'code', 'kbd', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'a', 'img', 'figure',
    'figcaption', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col', 'details', 'summary', 'iframe',
  ],
  allowedAttributes: {
    '*': ['class', 'style', 'title', 'dir', 'lang', 'data-callout', 'data-type'],
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    td: ['colspan', 'rowspan', 'align'],
    th: ['colspan', 'rowspan', 'align', 'scope'],
    ol: ['start', 'type'],
    code: ['class'],
    iframe: ['src', 'width', 'height', 'allow', 'allowfullscreen', 'frameborder', 'title'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
  // Chỉ nhúng video YouTube/Vimeo.
  allowedIframeHostnames: ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com'],
  allowedStyles: { '*': Object.fromEntries(STYLE_PROPS.map((prop) => [prop, SAFE_CSS])) },
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, ...(attribs.target === '_blank' ? { rel: 'noopener noreferrer' } : {}) },
    }),
  },
};

export function sanitizeRichHtml(html: string | null | undefined): string {
  if (!html) return '';
  return sanitizeHtml(html, OPTIONS);
}

/** URL người dùng nhập (tệp bài nộp, tài liệu, phòng học): chỉ http(s). */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const httpUrl = (message = 'Liên kết phải bắt đầu bằng http:// hoặc https://') =>
  z.string().trim().max(2048).refine(isHttpUrl, { message });
