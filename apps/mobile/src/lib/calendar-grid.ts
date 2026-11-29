/** Lưới lịch tháng (tuần bắt đầu thứ Hai, kiểu Việt Nam) và gom sự kiện theo ngày — hàm thuần, test được. */
import { parseServerDate } from './format';

export interface MonthCell {
  date: Date;
  key: string;
  inMonth: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Khóa ngày theo giờ địa phương: "2026-10-26". */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 5–6 hàng × 7 ô, gồm các ngày tràn của tháng trước/sau để lưới luôn đủ hàng. `month` tính từ 0. */
export function monthGrid(year: number, month: number): MonthCell[][] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // T2 = 0 … CN = 6
  const start = new Date(year, month, 1 - offset);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: 7 }, (_, col) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + row * 7 + col);
      return { date, key: dayKey(date), inMonth: date.getMonth() === month };
    }),
  );
}

export const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

export function monthTitle(year: number, month: number): string {
  return `Tháng ${month + 1}, ${year}`;
}

/** Lùi/tiến tháng, tự đổi năm. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** Gom sự kiện theo ngày bắt đầu và sắp theo giờ. */
export function groupEventsByDay<T extends { start_time: string }>(events: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  const sorted = [...events].sort((a, b) => (parseServerDate(a.start_time)?.getTime() ?? 0) - (parseServerDate(b.start_time)?.getTime() ?? 0));
  for (const event of sorted) {
    const date = parseServerDate(event.start_time);
    if (!date) continue;
    const key = dayKey(date);
    const list = map.get(key);
    if (list) list.push(event);
    else map.set(key, [event]);
  }
  return map;
}

/** Danh sách theo ngày (chế độ "Lịch trình"): chỉ từ `from` trở đi, các ngày có sự kiện. */
export function agendaSections<T extends { start_time: string }>(events: T[], from: Date): { key: string; date: Date; items: T[] }[] {
  const startOfDay = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  return [...groupEventsByDay(events).entries()]
    .map(([key, items]) => ({ key, date: parseServerDate(items[0].start_time) as Date, items }))
    .filter((section) => new Date(section.date.getFullYear(), section.date.getMonth(), section.date.getDate()).getTime() >= startOfDay)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Hạn nộp / hạn quiz mà người xem đã nộp bài (server gắn metadata cho sinh viên) — không báo "quá hạn" nữa. */
export function deadlineDone(event: { event_type: string; metadata?: { is_submitted?: boolean; submission_status?: string | null } | null }): boolean {
  if (event.event_type !== 'ASSIGNMENT_DEADLINE' && event.event_type !== 'QUIZ_DEADLINE') return false;
  const meta = event.metadata;
  return !!meta && (meta.is_submitted === true || (!!meta.submission_status && meta.submission_status !== 'NOT_SUBMITTED'));
}
