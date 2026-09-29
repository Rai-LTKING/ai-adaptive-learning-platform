import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAwayDuration,
  integrityEventLabel,
  integrityRuleText,
  integrityStatusLabel,
  isEditableTarget,
  remainingLeavesBeforeSubmit,
  summarizeIntegrityEvents,
} from './quiz-integrity.ts';

test('summarizes the monitoring log for instructors', () => {
  assert.deepEqual(summarizeIntegrityEvents([
    { type: 'LEAVE_TAB', at: 't1', duration_ms: 3000 },
    { type: 'COPY', at: 't2' },
    { type: 'LEAVE_WINDOW', at: 't3' },
    { type: 'PASTE', at: 't4' },
    { type: 'LEAVE_TAB', at: 't5', duration_ms: 1500 },
  ]), { leaves: 3, totalAwayMs: 4500, copies: 1, pastes: 1 });
  assert.deepEqual(summarizeIntegrityEvents(undefined), { leaves: 0, totalAwayMs: 0, copies: 0, pastes: 0 });
  assert.equal(integrityEventLabel('LEAVE_TAB'), 'Chuyển sang tab khác');
  assert.equal(integrityEventLabel('UNKNOWN'), 'UNKNOWN');
});

test('counts remaining leaves only when the quiz auto-submits', () => {
  assert.equal(remainingLeavesBeforeSubmit(1, 0), null);
  assert.equal(remainingLeavesBeforeSubmit(1, 3), 2);
  assert.equal(remainingLeavesBeforeSubmit(5, 3), 0);
  assert.equal(integrityStatusLabel(2, 3), 'Rời trang 2/3');
  assert.equal(integrityStatusLabel(2, 0), 'Rời trang 2 lần');
  assert.match(integrityRuleText(3), /quá 3 lần, bài sẽ tự động được nộp/);
  assert.doesNotMatch(integrityRuleText(0), /tự động/);
});

test('formats how long the student was away', () => {
  assert.equal(formatAwayDuration(300), '1 giây');
  assert.equal(formatAwayDuration(12_400), '12 giây');
  assert.equal(formatAwayDuration(120_000), '2 phút');
  assert.equal(formatAwayDuration(75_000), '1 phút 15 giây');
});

test('copying is allowed only inside answer inputs and editors', () => {
  assert.equal(isEditableTarget({ tagName: 'textarea' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', closest: (selector: string) => (selector.includes('.cm-editor') ? {} : null) }), true);
  assert.equal(isEditableTarget({ tagName: 'P', closest: () => null }), false);
  assert.equal(isEditableTarget(null), false);
});
