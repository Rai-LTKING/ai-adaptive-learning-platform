import { config } from './env';

/**
 * Gọi ai-service tính lại nguy cơ. Nguy cơ chỉ là tín hiệu bổ sung: ai-service tắt hoặc chưa có mô hình
 * thì dashboard vẫn chạy bình thường (trả về null, ghi cảnh báo).
 */
export interface RiskRecomputeResult {
  course_id?: string;
  courses?: number;
  students: number;
  alerts: number;
  summary?: { HIGH: number; MEDIUM: number; LOW: number; INSUFFICIENT: number };
}

export async function requestRiskRecompute(
  body: { course_id?: string; user_ids?: string[] },
  timeoutMs = 60_000,
): Promise<RiskRecomputeResult | null> {
  if (!config.internalToken) return null;
  try {
    const res = await fetch(`${config.aiServiceUrl}/internal/risk/recompute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.internalToken },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload: any = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn(`⚠️ [Analytics] Risk recompute failed (${res.status}):`, payload?.message);
      return null;
    }
    return payload?.data ?? null;
  } catch (error: any) {
    console.warn('⚠️ [Analytics] ai-service unreachable for risk recompute:', error.message);
    return null;
  }
}

const pending = new Map<string, { users: Set<string>; timer: NodeJS.Timeout }>();

/** Sau khi có điểm mới: chờ giảng viên chấm xong cả loạt (không còn điểm mới trong riskDebounceMs) rồi tính 1 lần. */
export function scheduleRiskRecompute(courseId: string, userId: string): void {
  const entry = pending.get(courseId) ?? { users: new Set<string>(), timer: undefined as unknown as NodeJS.Timeout };
  entry.users.add(userId);
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    pending.delete(courseId);
    void requestRiskRecompute({ course_id: courseId, user_ids: [...entry.users] });
  }, config.riskDebounceMs);
  entry.timer.unref();
  pending.set(courseId, entry);
}
