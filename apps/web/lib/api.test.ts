import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, fetchApi, uploadFileApi } from './api.ts';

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

test('image uploads reuse the authenticated image upload endpoint', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  let requestedBody: BodyInit | null | undefined;
  globalThis.fetch = async (input, init) => {
    requestedUrl = String(input);
    requestedBody = init?.body;
    return new Response(JSON.stringify({ success: true, data: { secure_url: 'https://cdn.example/choice.png' } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    const uploaded = await uploadFileApi(new Blob(['image'], { type: 'image/png' }) as File, {
      folder: 'quiz-image-choices',
      type: 'image',
    });
    assert.match(requestedUrl, /\/upload\/image$/);
    assert.ok(requestedBody instanceof FormData);
    assert.equal((requestedBody as FormData).get('folder'), 'quiz-image-choices');
    assert.equal(uploaded.secure_url, 'https://cdn.example/choice.png');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
