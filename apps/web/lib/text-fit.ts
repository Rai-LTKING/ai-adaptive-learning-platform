/**
 * Giữ số và đơn vị trên cùng một dòng ("12 phút", "4 ngày", "80 %"): thay khoảng trắng ngay sau chữ số bằng khoảng
 * trắng không ngắt (U+00A0). Cùng quy tắc với `keepNumbersTogether` của app mobile.
 */
export function nbsp(text: string | number | null | undefined): string {
  if (text === null || text === undefined) return '';
  return String(text).replace(/(\d)[ \t]+(?=\S)/g, '$1 ');
}
