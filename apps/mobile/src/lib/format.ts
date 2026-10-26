/** Định dạng thời gian/số theo tiếng Việt (hàm thuần, test được). */

/** ai-service trả thời gian UTC không có hậu tố "Z" → coi là UTC. */
export function parseServerDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value);
  const date = new Date(hasZone || !/T\d{2}:\d{2}/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(value: string | Date | null | undefined): string {
  const d = typeof value === 'string' || value == null ? parseServerDate(value as string | null) : value;
  if (!d) return '—';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatTime(value: string | Date | null | undefined): string {
  const d = typeof value === 'string' || value == null ? parseServerDate(value as string | null) : value;
  if (!d) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  const d = typeof value === 'string' || value == null ? parseServerDate(value as string | null) : value;
  if (!d) return '—';
  return `${formatTime(d)} · ${formatDate(d)}`;
}

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
export function weekdayShort(d: Date): string {
  return WEEKDAYS[d.getDay()];
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "vừa xong", "5 phút trước", "3 giờ trước", "Hôm qua", "12/10/2026". */
export function relativeTime(value: string | null | undefined, now: Date = new Date()): string {
  const d = parseServerDate(value);
  if (!d) return '';
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400 && isSameDay(d, now)) return `${Math.floor(diff / 3600)} giờ trước`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, yesterday)) return `Hôm qua, ${formatTime(d)}`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} ngày trước`;
  return formatDate(d);
}

export type DueUrgency = 'overdue' | 'urgent' | 'soon' | 'later';

/** Mức gấp của hạn chót: quá hạn · <24h · <72h · còn xa. */
export function dueUrgency(due: string | null | undefined, now: Date = new Date()): DueUrgency {
  const d = parseServerDate(due);
  if (!d) return 'later';
  const hours = (d.getTime() - now.getTime()) / 3_600_000;
  if (hours < 0) return 'overdue';
  if (hours < 24) return 'urgent';
  if (hours < 72) return 'soon';
  return 'later';
}

/** "Còn 20 giờ", "Còn 3 ngày", "Quá hạn 2 ngày". */
export function dueLabel(due: string | null | undefined, now: Date = new Date()): string {
  const d = parseServerDate(due);
  if (!d) return 'Không có hạn';
  const ms = d.getTime() - now.getTime();
  const abs = Math.abs(ms);
  const minutes = Math.floor(abs / 60_000);
  const hours = Math.floor(abs / 3_600_000);
  const days = Math.floor(abs / 86_400_000);
  const span = days >= 1 ? `${days} ngày` : hours >= 1 ? `${hours} giờ` : `${Math.max(1, minutes)} phút`;
  return ms < 0 ? `Quá hạn ${span}` : `Còn ${span}`;
}

export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m} phút`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} giờ ${rest} phút` : `${h} giờ`;
}

/** Điểm hệ 10 kiểu Việt Nam: 7,75 */
export function formatScore(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return Number(value.toFixed(digits)).toString().replace('.', ',');
}

export function formatNumber(value: number): string {
  return value.toLocaleString('vi-VN');
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function firstName(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').replace(/^(TS|ThS|PGS|GS)\.\s*/i, '').trim().split(/\s+/);
  return parts[parts.length - 1] || '';
}

export function fileExtension(name: string): string {
  const match = /\.([a-z0-9]+)(?:\?|#|$)/i.exec(name);
  return match ? match[1].toLowerCase() : '';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
