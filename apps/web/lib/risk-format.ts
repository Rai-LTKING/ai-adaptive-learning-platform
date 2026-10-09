/** Hiển thị nguy cơ trên dashboard giảng viên (hàm thuần để test được). */

import type { CourseKpi, RiskFactor, RiskLevel, RiskUpdateEvent, StudentRow } from './analytics-types';

export const RISK_LABEL: Record<RiskLevel, string> = { HIGH: 'Nguy cơ cao', MEDIUM: 'Cần theo dõi', LOW: 'Ổn định' };
export const RISK_RANK: Record<string, number> = { HIGH: 2, MEDIUM: 1, LOW: 0 };

export const INTERVENTION_LABEL = {
  REMINDER_SENT: 'Đã gửi nhắc nhở',
  CONTACTED: 'Đã liên hệ',
  DISMISSED: 'Bỏ qua cảnh báo',
  NOTE: 'Ghi chú',
} as const;

export function riskRank(level: RiskLevel | null | undefined): number {
  return level ? RISK_RANK[level] : -1;
}

/** Điểm để xếp hạng trong "Cần chú ý": mức trước, rồi xác suất lớn hơn trong hai nhãn. */
export function riskScore(row: StudentRow): number {
  const m = row.metrics;
  if (!m?.risk_level) return -1;
  return riskRank(m.risk_level) * 10 + Math.max(m.dropout_risk ?? 0, m.performance_risk ?? 0);
}

export function attentionList(rows: StudentRow[], limit = 8): StudentRow[] {
  return rows
    .filter((row) => riskRank(row.metrics?.risk_level) >= RISK_RANK.MEDIUM)
    .sort((a, b) => riskScore(b) - riskScore(a))
    .slice(0, limit);
}

export function riskDistribution(rows: StudentRow[]): NonNullable<CourseKpi['riskDistribution']> {
  const counts = { HIGH: 0, MEDIUM: 0, LOW: 0, INSUFFICIENT: 0 };
  for (const row of rows) counts[row.metrics?.risk_level ?? 'INSUFFICIENT'] += 1;
  return counts;
}

/** Áp sự kiện `risk:updated` vào bảng. Trả về bảng mới và danh sách SV có mức thay đổi (để nhấp nháy). */
export function applyRiskUpdate(rows: StudentRow[], event: RiskUpdateEvent): { rows: StudentRow[]; changed: string[] } {
  const updates = new Map(event.students.map((s) => [s.user_id, s]));
  const changed: string[] = [];
  const next = rows.map((row) => {
    const update = updates.get(row.student.id);
    if (!update || !row.metrics) return row;
    const current = row.metrics.risk_updated_at;
    if (current && new Date(current) > new Date(update.risk_updated_at)) return row; // tin đến trễ
    if ((row.metrics.risk_level ?? null) !== update.risk_level) changed.push(row.student.id);
    return {
      ...row,
      metrics: {
        ...row.metrics,
        risk_level: update.risk_level,
        dropout_risk: update.dropout_risk,
        performance_risk: update.performance_risk,
        risk_factors: update.risk_factors,
        projected_completion: update.projected_completion,
        risk_updated_at: update.risk_updated_at,
      },
    };
  });
  return { rows: next, changed };
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value * 100)}%`;
}

/** Lý do thật sự (bỏ dòng "chưa đủ dữ liệu"). */
export function visibleFactors(factors: RiskFactor[] | null | undefined): RiskFactor[] {
  return (factors ?? []).filter((factor) => factor.code !== 'INSUFFICIENT_DATA');
}

const REMINDER_HINTS: Record<string, string> = {
  INACTIVE: 'quay lại học các bài đang dang dở',
  NEVER_ACTIVE: 'bắt đầu với bài học đầu tiên của khóa',
  MISSING_WORK: 'hoàn thành các bài tập còn thiếu',
  LATE_WORK: 'sắp xếp thời gian để nộp bài đúng hạn',
  LOW_SCORE: 'ôn lại các phần còn chưa vững',
  SCORE_DROP: 'xem lại nhận xét của các bài gần đây',
  IRREGULAR: 'dành ra một khoảng thời gian cố định mỗi tuần để học',
  ACTIVITY_DROP: 'giữ nhịp học như những tuần trước',
  LOW_ACTIVITY: 'dành thêm thời gian cho khóa học',
};

/**
 * Mẫu nhắc nhở mang tính hỗ trợ, không nhắc tới "nguy cơ" hay xác suất (sinh viên không thấy điểm nguy cơ).
 * Giảng viên sửa lại trước khi gửi.
 */
export function reminderTemplate(fullName: string, courseTitle: string, factors: RiskFactor[] | null | undefined): string {
  const firstName = fullName.trim().split(/\s+/).pop() || fullName;
  const hints = visibleFactors(factors).map((f) => REMINDER_HINTS[f.code]).filter(Boolean).slice(0, 2);
  const action = hints.length ? `Em thử ${hints.join(' và ')} nhé.` : 'Em sắp xếp thời gian theo kịp lịch học của lớp nhé.';
  return `Chào ${firstName}, thầy/cô thấy thời gian gần đây em chưa theo kịp khóa "${courseTitle}". ${action} Nếu đang gặp khó khăn, em cứ nhắn cho thầy/cô để được hỗ trợ.`;
}
