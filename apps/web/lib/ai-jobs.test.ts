import assert from 'node:assert/strict';
import test from 'node:test';
import { applyJobEvent, isJobActive, jobStatusText, type AiJob } from './ai-jobs.ts';

function job(extra: Partial<AiJob> = {}): AiJob {
  return {
    id: 'j1', course_id: 'c', lesson_id: 'l', quiz_id: null, kind: 'SUMMARY', status: 'RUNNING', progress: 5, params: {}, content: null,
    model: null, error: null, requested_by: 'u', approved_by: null, approved_at: null, created_at: '2026-10-20T10:00:00Z',
    updated_at: '2026-10-20T10:00:01Z', ...extra,
  };
}

test('status helpers', () => {
  assert.equal(isJobActive(job()), true);
  assert.equal(isJobActive(job({ status: 'READY' })), false);
  assert.equal(isJobActive(null), false);
  assert.equal(jobStatusText(job({ progress: 80 })), 'Đang tổng hợp kết quả...');
  assert.equal(jobStatusText(job({ status: 'FAILED' })), 'Tạo thất bại');
});

test('progress events update the tracked job only', () => {
  const current = job();
  assert.equal(applyJobEvent(current, job({ id: 'other', progress: 50 })), null);
  const next = applyJobEvent(current, job({ progress: 50, updated_at: '2026-10-20T10:00:05Z' }));
  assert.deepEqual([next?.job.progress, next?.needsContent], [50, false]);
});

test('finishing asks for content once and failures carry the error', () => {
  const done = applyJobEvent(job(), job({ status: 'READY', progress: 100, updated_at: '2026-10-20T10:00:09Z' }));
  assert.equal(done?.needsContent, true);
  const failed = applyJobEvent(job(), job({ status: 'FAILED', error: 'Lỗi', updated_at: '2026-10-20T10:00:09Z' }));
  assert.deepEqual([failed?.needsContent, failed?.job.error], [false, 'Lỗi']);
  assert.equal(applyJobEvent(job({ status: 'READY', progress: 100 }), job({ status: 'READY', progress: 100, updated_at: '2026-10-20T10:00:09Z' }))?.needsContent, false);
});
