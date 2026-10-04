/**
 * Màu cho biểu đồ phân tích học tập (bảng màu tham chiếu đã kiểm tra mù màu, chế độ sáng).
 * - Chuỗi phân loại theo thứ tự cố định: slot 1 xanh dương, slot 2 cam.
 * - Độ lớn (heatmap, mức độ) dùng thang một sắc xanh dương từ nhạt đến đậm.
 * - Màu trạng thái chỉ dùng cho cảnh báo, luôn đi kèm biểu tượng + nhãn.
 * Chữ luôn dùng màu mực (ink), không dùng màu của chuỗi dữ liệu.
 */
export const CHART = {
  surface: '#fcfcfb',
  ink: '#0b0b0b',
  inkSecondary: '#52514e',
  inkMuted: '#898781',
  grid: '#e1e0d9',
  axis: '#c3c2b7',
  series1: '#2a78d6',
  series2: '#eb6834',
  /** Thang xanh dương 100 → 700. */
  blue: {
    100: '#cde2fb', 150: '#b7d3f6', 200: '#9ec5f4', 250: '#86b6ef', 300: '#6da7ec', 350: '#5598e7',
    400: '#3987e5', 450: '#2a78d6', 500: '#256abf', 550: '#1c5cab', 600: '#184f95', 650: '#104281', 700: '#0d366b',
  },
  empty: '#f0efec',
  status: { good: '#0ca30c', warning: '#fab219', serious: '#ec835a', critical: '#d03b3b' },
} as const;

/** Mức Engagement là dữ liệu thứ bậc: thang xanh (nhạt = thấp, đậm = cao), không dùng màu cảnh báo. */
export const ENGAGEMENT_LEVEL_COLOR = { LOW: CHART.blue[250], MEDIUM: CHART.blue[450], HIGH: CHART.blue[650] } as const;

/** Bước màu heatmap theo tỉ lệ so với ô lớn nhất (0 = không có hoạt động). */
export function heatColor(value: number, max: number): string {
  if (value <= 0 || max <= 0) return CHART.empty;
  const steps = [CHART.blue[150], CHART.blue[250], CHART.blue[350], CHART.blue[450], CHART.blue[550], CHART.blue[650]];
  const index = Math.min(steps.length - 1, Math.floor((value / max) * steps.length));
  return steps[index];
}
