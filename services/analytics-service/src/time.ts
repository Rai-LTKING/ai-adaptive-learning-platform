/**
 * "Ngày học" được tính theo múi giờ Việt Nam (mặc định), không theo UTC — sinh viên học
 * lúc 23h30 tối thứ Hai vẫn tính cho thứ Hai.
 */
export const ANALYTICS_TIMEZONE = process.env.ANALYTICS_TIMEZONE || 'Asia/Ho_Chi_Minh';

const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: ANALYTICS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const minuteFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ANALYTICS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** 'YYYY-MM-DD' theo múi giờ phân tích. */
export function localDateKey(date: Date): string {
  return dateFormatter.format(date);
}

/** 'YYYYMMDDHHmm' theo múi giờ phân tích (khóa chống trùng phút học). */
export function localMinuteKey(date: Date): string {
  const parts = Object.fromEntries(minuteFormatter.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}`;
}

/** Date (UTC 00:00) dùng cho cột @db.Date. */
export function dateOnly(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/** Ngày đầu tiên của cửa sổ `days` ngày tính cả hôm nay. */
export function windowStartKey(now: Date, days: number): string {
  const today = dateOnly(localDateKey(now));
  return new Date(today.getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

/** Thời điểm bắt đầu cửa sổ (đủ cho so sánh với created_at / due_date). */
export function windowStartInstant(now: Date, days: number): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

/** Mili giây tới lần chạy kế tiếp lúc HH:mm theo múi giờ phân tích. */
export function msUntilNext(at: string, now = new Date()): number {
  const [hour, minute] = at.split(':').map(Number);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: ANALYTICS_TIMEZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map((part) => [part.type, part.value]),
  );
  const nowSeconds = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  let diff = hour * 3600 + minute * 60 - nowSeconds;
  if (diff <= 0) diff += 24 * 3600;
  return diff * 1000;
}
