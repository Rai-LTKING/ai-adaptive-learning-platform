/**
 * Engagement Score (0–100) của 1 sinh viên trong 1 khóa, cửa sổ 14 ngày gần nhất.
 *
 *   E = 100 × Σ(wᵢ × cᵢ) / Σ(wᵢ)   (chỉ cộng các thành phần áp dụng được)
 *
 * | Thành phần       | w    | cᵢ                                                   |
 * | R – Đều đặn      | 0.25 | min(1, số ngày có học / 6)                           |
 * | T – Thời gian    | 0.20 | min(1, phút học thực / 240)                          |
 * | C – Nội dung     | 0.25 | min(1, số bài/tài liệu khác nhau đã mở / min(5, số mục hiện có)) |
 * | A – Đánh giá     | 0.20 | số bài nộp đúng hạn / số bài tập + quiz tới hạn trong cửa sổ |
 * | S – Cộng tác     | 0.10 | min(1, số hoạt động cộng tác / 5)                     |
 *
 * Thành phần không áp dụng (không có bài tới hạn, khóa chưa có nội dung, cả lớp không
 * dùng workspace) bị bỏ khỏi cả tử và mẫu, để sinh viên không bị trừ điểm oan.
 */

export const ENGAGEMENT_WINDOW_DAYS = 14;

export interface EngagementConfig {
  weights: { regularity: number; time: number; content: number; assessment: number; collaboration: number };
  targets: { activeDays: number; activeMinutes: number; contentItems: number; collabActions: number };
  levels: { high: number; medium: number };
}

export const DEFAULT_ENGAGEMENT_CONFIG: EngagementConfig = {
  weights: { regularity: 0.25, time: 0.2, content: 0.25, assessment: 0.2, collaboration: 0.1 },
  targets: { activeDays: 6, activeMinutes: 240, contentItems: 5, collabActions: 5 },
  levels: { high: 70, medium: 40 },
};

export interface EngagementInput {
  activeDays: number;
  activeMinutes: number;
  /** Số bài học / tài liệu khác nhau sinh viên đã mở trong cửa sổ. */
  contentItemsTouched: number;
  /** Tổng số bài học + tài liệu của khóa. */
  contentItemsAvailable: number;
  /** Bài tập + quiz có hạn nộp nằm trong cửa sổ. */
  assessmentsDue: number;
  assessmentsOnTime: number;
  collabActions: number;
  /** Cả lớp có dùng không gian cộng tác trong cửa sổ hay không. */
  courseUsesCollaboration: boolean;
}

export type EngagementComponentKey = 'regularity' | 'time' | 'content' | 'assessment' | 'collaboration';
export type EngagementLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EngagementComponent {
  key: EngagementComponentKey;
  weight: number;
  /** null = không áp dụng trong cửa sổ hiện tại. */
  value: number | null;
  detail: string;
}

export interface EngagementResult {
  score: number;
  level: EngagementLevel;
  components: EngagementComponent[];
}

const ratio = (value: number, target: number) => (target > 0 ? Math.max(0, Math.min(1, value / target)) : 0);
const round1 = (value: number) => Math.round(value * 10) / 10;

export function engagementLevel(score: number, config: EngagementConfig = DEFAULT_ENGAGEMENT_CONFIG): EngagementLevel {
  if (score >= config.levels.high) return 'HIGH';
  if (score >= config.levels.medium) return 'MEDIUM';
  return 'LOW';
}

export function computeEngagement(input: EngagementInput, config: EngagementConfig = DEFAULT_ENGAGEMENT_CONFIG): EngagementResult {
  const { weights, targets } = config;
  const contentTarget = Math.min(targets.contentItems, input.contentItemsAvailable);

  const components: EngagementComponent[] = [
    {
      key: 'regularity',
      weight: weights.regularity,
      value: ratio(input.activeDays, targets.activeDays),
      detail: `${input.activeDays}/${targets.activeDays} ngày có học`,
    },
    {
      key: 'time',
      weight: weights.time,
      value: ratio(input.activeMinutes, targets.activeMinutes),
      detail: `${input.activeMinutes}/${targets.activeMinutes} phút học thực`,
    },
    {
      key: 'content',
      weight: weights.content,
      value: contentTarget > 0 ? ratio(input.contentItemsTouched, contentTarget) : null,
      detail: contentTarget > 0 ? `${Math.min(input.contentItemsTouched, contentTarget)}/${contentTarget} bài học, tài liệu đã mở` : 'Khóa chưa có nội dung',
    },
    {
      key: 'assessment',
      weight: weights.assessment,
      value: input.assessmentsDue > 0 ? ratio(input.assessmentsOnTime, input.assessmentsDue) : null,
      detail: input.assessmentsDue > 0 ? `${input.assessmentsOnTime}/${input.assessmentsDue} bài nộp đúng hạn` : 'Không có bài tới hạn',
    },
    {
      key: 'collaboration',
      weight: weights.collaboration,
      value: input.courseUsesCollaboration ? ratio(input.collabActions, targets.collabActions) : null,
      detail: input.courseUsesCollaboration ? `${input.collabActions}/${targets.collabActions} hoạt động nhóm` : 'Lớp chưa dùng không gian cộng tác',
    },
  ];

  const applicable = components.filter((component) => component.value !== null);
  const totalWeight = applicable.reduce((sum, component) => sum + component.weight, 0);
  const weighted = applicable.reduce((sum, component) => sum + component.weight * (component.value as number), 0);
  const score = totalWeight > 0 ? round1((weighted / totalWeight) * 100) : 0;

  return {
    score,
    level: engagementLevel(score, config),
    components: components.map((component) => ({ ...component, value: component.value === null ? null : round1(component.value * 100) / 100 })),
  };
}

/**
 * Tiến độ dự kiến theo thời gian của khóa: % thời gian đã trôi qua giữa start_date và end_date.
 * Khóa không có đủ ngày bắt đầu / kết thúc thì không có tiến độ dự kiến.
 */
export function expectedProgress(startDate: Date | null, endDate: Date | null, now: Date): number | null {
  if (!startDate || !endDate || endDate <= startDate) return null;
  const elapsed = (now.getTime() - startDate.getTime()) / (endDate.getTime() - startDate.getTime());
  return Math.round(Math.max(0, Math.min(1, elapsed)) * 1000) / 10;
}

/** Lệch tiến độ dưới -20 điểm % so với dự kiến thì coi là chậm tiến độ. */
export const BEHIND_SCHEDULE_THRESHOLD = -20;

export function isBehindSchedule(progress: number, expected: number | null): boolean {
  return expected !== null && progress - expected < BEHIND_SCHEDULE_THRESHOLD;
}
