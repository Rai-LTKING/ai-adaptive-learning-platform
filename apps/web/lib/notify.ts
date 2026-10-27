/**
 * Hiện toast từ bất kỳ đâu (kể cả hàm xử lý ngoài component): phát sự kiện `lms:toast`, ToastProvider nhận và hiển thị.
 * Thay cho `window.alert` (chặn trang, không phân biệt lỗi/thành công).
 */
export type NotifyTone = 'success' | 'error' | 'info';

export function notify(message: string, tone: NotifyTone = 'info') {
  if (typeof window === 'undefined' || !message) return;
  window.dispatchEvent(new CustomEvent('lms:toast', { detail: { message, tone } }));
}

notify.success = (message: string) => notify(message, 'success');
notify.error = (message: string) => notify(message, 'error');
notify.info = (message: string) => notify(message, 'info');
