/**
 * Gộp nhiều cập nhật liên tiếp thành một lần mỗi khung hình (hoặc mỗi `intervalMs`): luồng AI Tutor gửi từng
 * chữ, cập nhật state cho mỗi token làm phân tích lại Markdown và cuộn danh sách vài chục lần mỗi giây.
 */
export function createBatcher<T>(apply: (value: T) => void, intervalMs = 60, schedule: (fn: () => void, ms: number) => unknown = setTimeout) {
  let latest: { value: T } | null = null;
  let scheduled = false;
  const run = () => {
    scheduled = false;
    if (latest) {
      const { value } = latest;
      latest = null;
      apply(value);
    }
  };
  return {
    push(value: T) {
      latest = { value };
      if (!scheduled) {
        scheduled = true;
        schedule(run, intervalMs);
      }
    },
    /** Áp dụng ngay giá trị đang chờ (khi luồng kết thúc / lỗi). */
    flush() {
      if (latest) run();
    },
  };
}
