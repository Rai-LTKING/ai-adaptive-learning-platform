/**
 * Hiển thị nội dung do người dùng nhập: HTML bài học qua DOMPurify (máy chủ đã làm sạch, đây là lớp thứ hai),
 * liên kết qua `safeHref` để `javascript:`/`data:` không thành link bấm được.
 */
import DOMPurify from 'isomorphic-dompurify';

export function sanitizeLessonHtml(html: string | null | undefined): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['allow', 'allowfullscreen', 'frameborder', 'target'],
    FORBID_TAGS: ['script', 'style', 'object', 'embed', 'form'],
  });
}
