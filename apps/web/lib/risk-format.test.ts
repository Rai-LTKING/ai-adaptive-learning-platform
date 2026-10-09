import assert from 'node:assert/strict';
import test from 'node:test';
import { filterStudentRows, sortStudentRows } from './analytics-format.ts';
import type { RiskUpdateEvent, StudentMetrics, StudentRow } from './analytics-types.ts';
import { applyRiskUpdate, attentionList, formatPercent, reminderTemplate, riskDistribution, visibleFactors } from './risk-format.ts';

function row(id: string, risk: Partial<StudentMetrics> | null): StudentRow {
  return {
    student: { id, full_name: `Sinh viên ${id}`, student_code: id, avatar_url: null },
    enrollment: { status: 'ACTIVE', enrolled_at: '2026-09-01T00:00:00Z' },
    progress_percentage: 40,
    metrics: risk === null ? null : {
      id: `m-${id}`, user_id: id, course_id: 'c1', engagement_score: 50, engagement_level: 'MEDIUM', engagement_breakdown: null,
      progress_percentage: 40, expected_progress: null, avg_score: null, on_time_rate: null, submitted_count: 0, due_count: 0,
      active_days_14d: 0, active_minutes_14d: 0, last_active_at: null, computed_at: '2026-10-09T00:00:00Z', updated_at: '2026-10-09T00:00:00Z',
      ...risk,
    },
    inactive_days: null,
    behind_schedule: false,
  };
}

const rows = [
  row('a', { risk_level: 'MEDIUM', dropout_risk: 0.2, performance_risk: 0.3 }),
  row('b', { risk_level: 'HIGH', dropout_risk: 0.3, performance_risk: 0.6 }),
  row('c', { risk_level: 'LOW', dropout_risk: 0.05, performance_risk: 0.1 }),
  row('d', { risk_level: 'HIGH', dropout_risk: 0.44, performance_risk: 0.84 }),
  row('e', null),
];

test('attention list keeps HIGH then MEDIUM, most likely first', () => {
  assert.deepEqual(attentionList(rows).map((r) => r.student.id), ['d', 'b', 'a']);
  assert.deepEqual(riskDistribution(rows), { HIGH: 2, MEDIUM: 1, LOW: 1, INSUFFICIENT: 1 });
});

test('risk filters and sorting', () => {
  const online = new Set<string>();
  assert.deepEqual(filterStudentRows(rows, 'risk', online).map((r) => r.student.id), ['a', 'b', 'd']);
  assert.deepEqual(filterStudentRows(rows, 'risk_high', online).map((r) => r.student.id), ['b', 'd']);
  assert.deepEqual(sortStudentRows(rows, 'risk', 'desc').map((r) => r.student.id), ['d', 'b', 'a', 'c', 'e']);
});

test('risk:updated patches rows, reports level changes and ignores stale events', () => {
  const event: RiskUpdateEvent = {
    courseId: 'c1', computed_at: '2026-10-09T10:00:00Z', model_version: 'oulad-v1', partial: true,
    summary: { HIGH: 1, MEDIUM: 0, LOW: 0, INSUFFICIENT: 0 },
    students: [
      { user_id: 'c', risk_level: 'HIGH', previous_level: 'LOW', dropout_risk: 0.3, performance_risk: 0.7, risk_factors: [{ code: 'INACTIVE', feature: 'x', text: '9 ngày chưa vào học', severity: 0.9 }], projected_completion: 40, prediction_id: 'p1', risk_updated_at: '2026-10-09T10:00:00Z' },
      { user_id: 'a', risk_level: 'MEDIUM', previous_level: 'MEDIUM', dropout_risk: 0.21, performance_risk: 0.3, risk_factors: [], projected_completion: 50, prediction_id: 'p2', risk_updated_at: '2026-10-09T10:00:00Z' },
    ],
  };
  const { rows: next, changed } = applyRiskUpdate(rows, event);
  assert.deepEqual(changed, ['c']);
  assert.equal(next.find((r) => r.student.id === 'c')!.metrics!.risk_level, 'HIGH');
  assert.equal(next.find((r) => r.student.id === 'a')!.metrics!.dropout_risk, 0.21);
  const stale = { ...event, students: [{ ...event.students[0], risk_level: 'LOW' as const, risk_updated_at: '2026-10-09T09:00:00Z' }] };
  assert.equal(applyRiskUpdate(next, stale).rows.find((r) => r.student.id === 'c')!.metrics!.risk_level, 'HIGH');
});

test('reminder template is supportive and never mentions risk', () => {
  const text = reminderTemplate('Bùi Thị Mai', 'Phân tích dữ liệu', [
    { code: 'INACTIVE', feature: null, text: '18 ngày chưa vào học', severity: 1 },
    { code: 'MISSING_WORK', feature: null, text: 'Chưa nộp 1/2 bài', severity: 0.8 },
  ]);
  assert.match(text, /^Chào Mai,/);
  assert.match(text, /quay lại học các bài đang dang dở và hoàn thành các bài tập còn thiếu/);
  assert.doesNotMatch(text, /nguy cơ|%/i);
  assert.match(reminderTemplate('An', 'X', null), /theo kịp lịch học/);
  assert.equal(formatPercent(0.444), '44%');
  assert.deepEqual(visibleFactors([{ code: 'INSUFFICIENT_DATA', feature: null, text: '', severity: 0 }]), []);
});
