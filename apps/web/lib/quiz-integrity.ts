/** Thông điệp giám sát rời trang khi làm quiz (dùng chung cho trang làm bài và trang thông tin quiz). */

/** Rời trang ngắn hơn khoảng này (VD: lỡ bấm ra ngoài) không bị tính. */
export const LEAVE_GRACE_MS = 800;

export function remainingLeavesBeforeSubmit(count: number, maxTabSwitches: number): number | null {
  if (maxTabSwitches <= 0) return null;
  return Math.max(0, maxTabSwitches - count);
}

export function integrityStatusLabel(count: number, maxTabSwitches: number): string {
  return maxTabSwitches > 0 ? `Rời trang ${count}/${maxTabSwitches}` : `Rời trang ${count} lần`;
}

export function integrityRuleText(maxTabSwitches: number): string {
  const base = 'Bài làm được giám sát: mỗi lần chuyển sang tab hoặc cửa sổ khác đều bị ghi nhận và giảng viên có thể xem.';
  return maxTabSwitches > 0
    ? `${base} Rời trang quá ${maxTabSwitches} lần, bài sẽ tự động được nộp.`
    : base;
}

export function formatAwayDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} giây`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} phút ${rest} giây` : `${minutes} phút`;
}

export interface IntegrityLogEvent {
  type: string;
  at: string;
  duration_ms?: number;
}

const EVENT_LABELS: Record<string, string> = {
  LEAVE_TAB: 'Chuyển sang tab khác',
  LEAVE_WINDOW: 'Chuyển sang cửa sổ / ứng dụng khác',
  COPY: 'Cố sao chép nội dung đề (đã chặn)',
  PASTE: 'Dán nội dung vào bài làm',
  CONTEXT_MENU: 'Mở menu chuột phải (đã chặn)',
};

export function integrityEventLabel(type: string): string {
  return EVENT_LABELS[type] || type;
}

export function summarizeIntegrityEvents(events: IntegrityLogEvent[] | null | undefined) {
  const list = Array.isArray(events) ? events : [];
  const leaves = list.filter((event) => event.type === 'LEAVE_TAB' || event.type === 'LEAVE_WINDOW');
  return {
    leaves: leaves.length,
    totalAwayMs: leaves.reduce((sum, event) => sum + (event.duration_ms || 0), 0),
    copies: list.filter((event) => event.type === 'COPY').length,
    pastes: list.filter((event) => event.type === 'PASTE').length,
  };
}

/** Vào ô nhập / trình soạn code thì được phép sao chép; nội dung đề thì không. */
export function isEditableTarget(target: { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown } | null): boolean {
  if (!target) return false;
  const tag = (target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return true;
  return Boolean(target.closest?.('[contenteditable="true"], .cm-editor, .monaco-editor'));
}
