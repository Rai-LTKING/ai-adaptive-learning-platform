import type { FlashGrade } from '@/services/ai';

export const GRADES: { grade: FlashGrade; label: string; tone: 'danger' | 'warning' | 'primary' | 'success' }[] = [
  { grade: 'AGAIN', label: 'Quên', tone: 'danger' },
  { grade: 'HARD', label: 'Khó', tone: 'warning' },
  { grade: 'GOOD', label: 'Nhớ', tone: 'success' },
  { grade: 'EASY', label: 'Dễ', tone: 'primary' },
];

/** Khoảng lặp lại dự kiến hiển thị dưới nút chấm (ngày → "<1 ngày", "3 ngày", "2 tháng"). */
export function intervalLabel(days: number | undefined): string {
  if (days === undefined || days === null) return '';
  if (days < 1) return '< 1 ngày';
  if (days < 30) return `${Math.round(days)} ngày`;
  if (days < 365) return `${Math.round(days / 30)} tháng`;
  return `${(days / 365).toFixed(1).replace('.', ',')} năm`;
}

/** Thẻ chấm "Quên" quay lại cuối hàng đợi để ôn lại trong phiên. */
export function nextQueue<T extends { id: string }>(queue: T[], current: T, grade: FlashGrade): T[] {
  const rest = queue.filter((card) => card.id !== current.id);
  return grade === 'AGAIN' ? [...rest, current] : rest;
}
