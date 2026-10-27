import { PixelRatio } from 'react-native';

/**
 * Ảnh Cloudinary đúng kích thước hiển thị: chèn phép biến đổi (cắt/thu, định dạng & chất lượng tự động) vào URL,
 * để ảnh đại diện 40px hay ảnh chat 200px không phải tải ảnh gốc vài MB. URL khác Cloudinary, hoặc đã có sẵn
 * phép biến đổi, giữ nguyên. Không dùng cho ảnh có tọa độ (câu hỏi điểm nóng) — cắt ảnh sẽ lệch vị trí.
 */
export function cdnImage(url: string | null | undefined, width: number, height?: number, mode: 'fill' | 'limit' = 'fill', pixelRatio = PixelRatio.get()): string | null {
  if (!url) return null;
  const match = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/.exec(url);
  if (!match) return url;
  const [, prefix, rest] = match;
  const firstSegment = rest.split('/')[0];
  // Đoạn đầu dạng "w_200,c_fill" là phép biến đổi có sẵn; "v1712345678" là phiên bản.
  if (/(^|,)[a-z]{1,3}_[^/]+/.test(firstSegment) && !/^v\d+$/.test(firstSegment)) return url;
  const scale = Math.min(3, Math.max(1, pixelRatio));
  const w = Math.round(width * scale);
  const h = height ? Math.round(height * scale) : null;
  const transform = [`c_${mode}`, `w_${w}`, h ? `h_${h}` : null, 'f_auto', 'q_auto'].filter(Boolean).join(',');
  return `${prefix}${transform}/${rest}`;
}
