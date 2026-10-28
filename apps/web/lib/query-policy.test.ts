import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STALE_MS, retryDelay, shouldRetry, staleTimeFor } from './query-policy.ts';

test('rarely changing data stays fresh longer', () => {
  assert.equal(staleTimeFor(['categories']), 10 * 60_000);
  assert.equal(staleTimeFor(['teaching-courses', 'u1']), 2 * 60_000);
  assert.equal(staleTimeFor(['something-else']), DEFAULT_STALE_MS);
});

test('client errors are not retried, network and server errors are', () => {
  assert.equal(shouldRetry(0, { status: 403 }), false);
  assert.equal(shouldRetry(0, { status: 404 }), false);
  assert.equal(shouldRetry(0, { status: 503 }), true);
  assert.equal(shouldRetry(0, new TypeError('Failed to fetch')), true);
  assert.equal(shouldRetry(2, { status: 503 }), false);
  assert.equal(retryDelay(0), 1000);
  assert.equal(retryDelay(10), 8000);
});
