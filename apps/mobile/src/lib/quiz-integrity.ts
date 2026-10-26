/** Giám sát rời ứng dụng khi làm quiz (port từ apps/web/lib/quiz-integrity.ts, thêm phần cho mobile). */

/** Rời app ngắn hơn khoảng này (VD: kéo thanh thông báo) không bị tính. */
export const LEAVE_GRACE_MS = 800;

export function remainingLeavesBeforeSubmit(count: number, maxTabSwitches: number): number | null {
  if (maxTabSwitches <= 0) return null;
  return Math.max(0, maxTabSwitches - count);
}

export function integrityStatusLabel(count: number, maxTabSwitches: number): string {
  return maxTabSwitches > 0 ? `Rời ứng dụng ${count}/${maxTabSwitches}` : `Rời ứng dụng ${count} lần`;
}

export function integrityRuleText(maxTabSwitches: number): string {
  const base = 'Bài làm được giám sát: mỗi lần thoát ra màn hình chính hoặc chuyển sang ứng dụng khác đều bị ghi nhận và giảng viên có thể xem.';
  return maxTabSwitches > 0 ? `${base} Rời ứng dụng quá ${maxTabSwitches} lần, bài sẽ tự động được nộp.` : base;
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
  LEAVE_WINDOW: 'Thoát ra ngoài / chuyển ứng dụng',
  COPY: 'Cố sao chép nội dung đề (đã chặn)',
  PASTE: 'Dán nội dung vào bài làm',
  CONTEXT_MENU: 'Mở menu ngữ cảnh (đã chặn)',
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

/**
 * Theo dõi AppState của React Native: background/inactive = rời app; quay lại "active" thì trả về
 * thời gian rời đi nếu vượt ngưỡng — lúc đó mới gửi sự kiện LEAVE_WINDOW.
 */
export class LeaveMonitor {
  private leftAt: number | null = null;

  constructor(private readonly graceMs: number = LEAVE_GRACE_MS) {}

  onStateChange(state: string, now: number = Date.now()): { awayMs: number } | null {
    if (state === 'background' || state === 'inactive') {
      if (this.leftAt === null) this.leftAt = now;
      return null;
    }
    if (state === 'active' && this.leftAt !== null) {
      const awayMs = now - this.leftAt;
      this.leftAt = null;
      return awayMs >= this.graceMs ? { awayMs } : null;
    }
    return null;
  }
}
