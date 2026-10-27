/**
 * Chuyển đổi cho ô `<input type="datetime-local">`: ô này nhận/trả giờ ĐỊA PHƯƠNG không kèm múi giờ ("2026-10-27T23:59"),
 * còn API lưu ISO UTC. Dùng `toISOString().slice(0, 16)` để hiển thị sẽ ra giờ UTC, lưu lại bị lệch theo múi giờ
 * (VN: sớm 7 giờ sau mỗi lần lưu) — luôn đi qua hai hàm dưới đây.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO/Date từ API → giá trị cho ô datetime-local (giờ địa phương). */
export function toLocalInput(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Giá trị ô datetime-local (giờ địa phương) → ISO UTC để gửi API; rỗng/sai → null. */
export function fromLocalInput(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** "Bây giờ" cho thuộc tính `min` của ô datetime-local. */
export function localNowInput(now: Date = new Date()): string {
  return toLocalInput(now);
}
