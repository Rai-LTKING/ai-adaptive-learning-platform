import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, fetchApi } from './api.ts';

test('fetchApi preserves HTTP status, stable code and details', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    success: false,
    code: 'QUIZ_NOT_OPEN',
    message: 'Bài kiểm tra chưa mở.',
    details: { opensAt: '2026-09-24T00:00:00.000Z' },
  }), { status: 409, headers: { 'Content-Type': 'application/json' } });
  try {
    await assert.rejects(() => fetchApi('/quizzes/example'), (error: unknown) => {
      return error instanceof ApiError
        && error.status === 409
        && error.code === 'QUIZ_NOT_OPEN'
        && (error.details as { opensAt: string }).opensAt.startsWith('2026');
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
