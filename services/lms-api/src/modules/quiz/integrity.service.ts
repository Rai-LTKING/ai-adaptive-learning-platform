import { z } from 'zod';

/**
 * Giám sát trung thực khi làm quiz.
 * - LEAVE_TAB / LEAVE_WINDOW: sinh viên rời trang làm bài (chuyển tab, chuyển cửa sổ) -> tính là vi phạm.
 * - RETURN: quay lại trang, ghi thời gian đã rời đi vào lần vi phạm gần nhất.
 * - COPY / PASTE / CONTEXT_MENU: chỉ ghi nhận để giảng viên tham khảo, không tính vi phạm.
 */
export const INTEGRITY_EVENT_TYPES = ['LEAVE_TAB', 'LEAVE_WINDOW', 'RETURN', 'COPY', 'PASTE', 'CONTEXT_MENU'] as const;
export type IntegrityEventType = (typeof INTEGRITY_EVENT_TYPES)[number];

const VIOLATION_TYPES: ReadonlySet<IntegrityEventType> = new Set(['LEAVE_TAB', 'LEAVE_WINDOW']);
export const MAX_STORED_INTEGRITY_EVENTS = 200;
const MAX_AWAY_MS = 24 * 60 * 60 * 1000;

export const integrityEventSchema = z.object({
  type: z.enum(INTEGRITY_EVENT_TYPES),
  duration_ms: z.number().int().min(0).max(MAX_AWAY_MS).optional(),
  answers: z.array(z.object({ questionId: z.string().uuid(), answer: z.unknown() })).max(1000).optional(),
});

export type IntegrityEventInput = z.infer<typeof integrityEventSchema>;

export interface StoredIntegrityEvent {
  type: IntegrityEventType;
  at: string;
  duration_ms?: number;
}

export interface IntegrityState {
  tabSwitchCount: number;
  events: StoredIntegrityEvent[];
}

export interface IntegrityUpdate extends IntegrityState {
  isViolation: boolean;
  /** Vượt giới hạn rời trang của quiz: lượt làm phải được nộp ngay. */
  limitExceeded: boolean;
}

export function parseStoredEvents(value: unknown): StoredIntegrityEvent[] {
  if (!Array.isArray(value)) return [];
  return value.filter((event): event is StoredIntegrityEvent =>
    Boolean(event) && typeof event === 'object' && INTEGRITY_EVENT_TYPES.includes((event as StoredIntegrityEvent).type));
}

export function applyIntegrityEvent(
  state: IntegrityState,
  input: Pick<IntegrityEventInput, 'type' | 'duration_ms'>,
  maxTabSwitches: number,
  now: Date,
): IntegrityUpdate {
  const isViolation = VIOLATION_TYPES.has(input.type);
  const events = [...state.events];
  const tabSwitchCount = state.tabSwitchCount + (isViolation ? 1 : 0);

  if (input.type === 'RETURN') {
    // Gắn thời gian vắng mặt vào lần rời trang gần nhất chưa có thời lượng.
    for (let index = events.length - 1; index >= 0; index -= 1) {
      if (VIOLATION_TYPES.has(events[index].type)) {
        if (events[index].duration_ms === undefined && input.duration_ms !== undefined) {
          events[index] = { ...events[index], duration_ms: input.duration_ms };
        }
        break;
      }
    }
  } else {
    events.push({ type: input.type, at: now.toISOString() });
  }

  return {
    tabSwitchCount,
    events: events.slice(-MAX_STORED_INTEGRITY_EVENTS),
    isViolation,
    limitExceeded: isViolation && maxTabSwitches > 0 && tabSwitchCount > maxTabSwitches,
  };
}
