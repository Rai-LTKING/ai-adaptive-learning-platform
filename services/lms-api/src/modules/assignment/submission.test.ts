import assert from 'node:assert/strict';
import test from 'node:test';
import { hasSubmittedWork, planSubmission, type ExistingSubmission } from './submission';

const due = new Date('2026-10-01T17:00:00.000Z');
const before = new Date('2026-09-30T09:00:00.000Z');
const after = new Date('2026-10-02T09:00:00.000Z');

const submitted: ExistingSubmission = {
  content: 'Bài làm v1',
  file_url: 'https://files.example/bai-v1.pdf',
  submitted_at: before,
  first_submitted_at: before,
  edit_count: 0,
};

test('the first submission records when it was first submitted', () => {
  const plan = planSubmission(null, { content: '  Bài làm  ', file_url: '' }, before, due);
  assert.equal(plan.kind, 'first');
  assert.deepEqual(plan.data, {
    content: 'Bài làm',
    file_url: null,
    status: 'SUBMITTED',
    submitted_at: before,
    first_submitted_at: before,
    last_edited_at: null,
    edit_count: 0,
  });
});

test('changing the work after submitting counts as an edit and keeps the first submission time', () => {
  const plan = planSubmission(submitted, { content: 'Bài làm v2', file_url: submitted.file_url }, after, due);
  assert.equal(plan.kind, 'edit');
  assert.equal(plan.data.first_submitted_at, before);
  assert.equal(plan.data.last_edited_at, after);
  assert.equal(plan.data.submitted_at, after);
  assert.equal(plan.data.edit_count, 1);
  assert.equal(plan.data.status, 'LATE', 'an edit after the deadline marks the submission late');

  const again = planSubmission({ ...submitted, edit_count: 1, first_submitted_at: null }, { content: 'v3', file_url: null }, after, due);
  assert.equal(again.kind === 'edit' && again.data.edit_count, 2);
  assert.equal(again.kind === 'edit' && again.data.first_submitted_at, before, 'legacy rows fall back to submitted_at');
});

test('re-submitting identical work is not an edit', () => {
  assert.deepEqual(planSubmission(submitted, { content: ' Bài làm v1 ', file_url: submitted.file_url }, after, due), { kind: 'unchanged' });
});

test('a grade-only record (student never submitted) turns into a first submission', () => {
  const gradedOnly: ExistingSubmission = { content: null, file_url: null, submitted_at: before, first_submitted_at: null, edit_count: 0 };
  assert.equal(hasSubmittedWork(gradedOnly), false);
  assert.equal(hasSubmittedWork(submitted), true);
  const plan = planSubmission(gradedOnly, { content: 'Nộp muộn' }, after, due);
  assert.equal(plan.kind, 'first');
  assert.equal(plan.kind === 'first' && plan.data.first_submitted_at, after);
});
