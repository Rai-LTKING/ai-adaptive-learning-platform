import { isSameDay, parseServerDate } from '@/lib/format';
import type { AppNotification } from '@/types/domain';

/** Nhóm thông báo theo "Hôm nay / Hôm qua / Trước đó". */
export function groupByDay(items: AppNotification[], now: Date = new Date()): { title: string; data: AppNotification[] }[] {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const groups: Record<string, AppNotification[]> = { 'Hôm nay': [], 'Hôm qua': [], 'Trước đó': [] };
  items.forEach((item) => {
    const d = parseServerDate(item.created_at) ?? now;
    const key = isSameDay(d, now) ? 'Hôm nay' : isSameDay(d, yesterday) ? 'Hôm qua' : 'Trước đó';
    groups[key].push(item);
  });
  return Object.entries(groups)
    .filter(([, data]) => data.length > 0)
    .map(([title, data]) => ({ title, data }));
}
