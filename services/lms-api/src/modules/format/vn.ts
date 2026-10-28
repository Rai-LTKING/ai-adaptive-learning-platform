/** Múi giờ hiển thị cho người dùng; server có thể chạy UTC (Docker, cloud) nên luôn nêu rõ múi giờ khi định dạng. */
export const VN_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const VN_PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: VN_TIME_ZONE, hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hourCycle: 'h23' });

/** "14:30 05/11" theo giờ Việt Nam, bất kể TZ của máy chủ; ghép từng phần để không phụ thuộc dữ liệu ICU của Node. */
export function formatVN(date: Date | string | number): string {
  const parts = Object.fromEntries(VN_PARTS.formatToParts(new Date(date)).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}`;
}

/**
 * Làm tròn nửa lên đúng như tính tay (8.125 → 8.13, 1.005 → 1.01). `Math.round(x * 100) / 100` sai với các số
 * như 1.005 vì 1.005 * 100 = 100.49999… trong số thực nhị phân. Dùng cho điểm (không âm).
 */
export function roundHalfUp(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return value;
  return Number(`${Math.round(Number(`${value}e${digits}`))}e-${digits}`);
}
