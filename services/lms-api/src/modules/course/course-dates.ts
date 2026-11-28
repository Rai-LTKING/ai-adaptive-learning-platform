/** Ngày kết thúc khóa phải sau (hoặc trùng) ngày bắt đầu; thiếu một trong hai thì bỏ qua. */
export function courseDatesInvalid(start: Date | null | undefined, end: Date | null | undefined): boolean {
  return Boolean(start && end && end.getTime() < start.getTime());
}

export const COURSE_DATES_MESSAGE = 'Ngày kết thúc phải sau ngày bắt đầu.';
