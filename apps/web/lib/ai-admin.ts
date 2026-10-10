/** Thống kê AI cho Admin (ai-service `/api/ai/admin/stats`). */
export interface AiDailyRow {
  day: string;
  feature: string;
  calls: number;
  errors: number;
}

export const FEATURE_LABELS: Record<string, string> = {
  TUTOR: 'AI Tutor',
  TUTOR_CONDENSE: 'Tutor (viết lại câu hỏi)',
  SEARCH: 'Tìm kiếm ngữ nghĩa',
  GEN_SUMMARY: 'Tóm tắt bài',
  GEN_NOTES: 'Ghi chú học tập',
  GEN_QUIZ: 'Sinh câu hỏi quiz',
  GEN_PRACTICE: 'Câu luyện tập',
  GEN_FLASHCARDS: 'Thẻ ghi nhớ',
};

export function featureLabel(feature: string): string {
  return FEATURE_LABELS[feature] || feature;
}

/** Gom dòng (ngày, chức năng) thành một dòng mỗi ngày cho biểu đồ cột chồng; ngày không có dữ liệu = 0. */
export function pivotDaily(rows: AiDailyRow[], days: number, today = new Date()): { data: Array<Record<string, number | string>>; features: string[] } {
  const features = Array.from(new Set(rows.map((row) => row.feature))).sort();
  const byDay = new Map<string, Record<string, number | string>>();
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(today.getTime() + 7 * 3600_000 - offset * 86400_000).toISOString().slice(0, 10);
    byDay.set(date, { day: date.slice(5), ...Object.fromEntries(features.map((feature) => [feature, 0])) });
  }
  for (const row of rows) {
    const entry = byDay.get(row.day);
    if (entry) entry[row.feature] = Number(entry[row.feature] || 0) + Number(row.calls);
  }
  return { data: Array.from(byDay.values()), features };
}

export function percent(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : `${Math.round(value * 1000) / 10}%`;
}

export function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}
