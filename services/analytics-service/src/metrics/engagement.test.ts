import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEngagement, EngagementInput, expectedProgress, isBehindSchedule } from './engagement';

const base: EngagementInput = {
  activeDays: 0,
  activeMinutes: 0,
  contentItemsTouched: 0,
  contentItemsAvailable: 10,
  assessmentsDue: 2,
  assessmentsOnTime: 0,
  collabActions: 0,
  courseUsesCollaboration: true,
};

test('an inactive student scores zero and is LOW', () => {
  const result = computeEngagement(base);
  assert.equal(result.score, 0);
  assert.equal(result.level, 'LOW');
});

test('meeting every target gives 100 and HIGH', () => {
  const result = computeEngagement({ ...base, activeDays: 8, activeMinutes: 300, contentItemsTouched: 7, assessmentsOnTime: 2, collabActions: 9 });
  assert.equal(result.score, 100);
  assert.equal(result.level, 'HIGH');
});

test('components that do not apply are removed from the denominator', () => {
  // Không có bài tới hạn, lớp không dùng workspace: chỉ còn R, T, C (tổng trọng số 0.7).
  const result = computeEngagement({ ...base, assessmentsDue: 0, courseUsesCollaboration: false, activeDays: 6, activeMinutes: 240, contentItemsTouched: 5 });
  assert.equal(result.score, 100);
  assert.equal(result.components.find((c) => c.key === 'assessment')?.value, null);
  assert.equal(result.components.find((c) => c.key === 'collaboration')?.value, null);
});

test('partial activity is weighted by component', () => {
  // R = 3/6 = 0.5, T = 120/240 = 0.5, C = 5/5 = 1, A = 1/2 = 0.5, S = 0
  const result = computeEngagement({ ...base, activeDays: 3, activeMinutes: 120, contentItemsTouched: 5, assessmentsOnTime: 1 });
  // (0.25*0.5 + 0.2*0.5 + 0.25*1 + 0.2*0.5 + 0.1*0) / 1 = 0.575
  assert.equal(result.score, 57.5);
  assert.equal(result.level, 'MEDIUM');
});

test('content target shrinks for courses with few items', () => {
  const result = computeEngagement({ ...base, contentItemsAvailable: 2, contentItemsTouched: 2 });
  assert.equal(result.components.find((c) => c.key === 'content')?.value, 1);
});

test('expected progress follows elapsed course time and flags students far behind', () => {
  const start = new Date('2026-09-01T00:00:00Z');
  const end = new Date('2026-12-01T00:00:00Z');
  assert.equal(expectedProgress(start, end, new Date('2026-08-01T00:00:00Z')), 0);
  assert.equal(expectedProgress(start, end, new Date('2027-01-01T00:00:00Z')), 100);
  assert.equal(expectedProgress(null, end, new Date()), null);
  const mid = expectedProgress(start, end, new Date('2026-10-16T12:00:00Z'))!;
  assert.ok(mid > 49 && mid < 51);
  assert.equal(isBehindSchedule(25, mid), true);
  assert.equal(isBehindSchedule(40, mid), false);
  assert.equal(isBehindSchedule(10, null), false);
});
