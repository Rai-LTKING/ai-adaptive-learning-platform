import assert from 'node:assert/strict';
import test from 'node:test';
import { isTokenError, SESSION_EXPIRED_MESSAGE, singleFlight } from './session.ts';

test('concurrent refreshes share one request', async () => {
  let calls = 0;
  let release: (value: string) => void = () => {};
  const refresh = singleFlight(() => {
    calls += 1;
    return new Promise<string>((resolve) => {
      release = resolve;
    });
  });
  const pending = [refresh(), refresh(), refresh()];
  release('new-token');
  assert.deepEqual(await Promise.all(pending), ['new-token', 'new-token', 'new-token']);
  assert.equal(calls, 1);
  // Lần sau chạy lại (không giữ kết quả cũ mãi).
  const again = refresh();
  release('newer');
  assert.equal(await again, 'newer');
  assert.equal(calls, 2);
});

test('token errors are told apart from permission errors', () => {
  assert.equal(isTokenError(403, { message: SESSION_EXPIRED_MESSAGE }), true);
  assert.equal(isTokenError(401, { code: 'SESSION_REVOKED' }), true);
  assert.equal(isTokenError(403, { message: 'Bạn không phụ trách khóa học này.' }), false);
  assert.equal(isTokenError(403, { code: 'ACCOUNT_LOCKED' }), false);
  assert.equal(isTokenError(500, { message: SESSION_EXPIRED_MESSAGE }), false);
});
