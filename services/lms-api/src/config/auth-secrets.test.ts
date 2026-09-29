import assert from 'node:assert/strict';
import test from 'node:test';
import { requireJwtSecrets } from './auth-secrets.validation';

test('JWT secrets must be explicitly configured', () => {
  assert.throws(() => requireJwtSecrets({}), /must be configured/);
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: 'access' }), /must be configured/);
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: ' ', JWT_REFRESH_SECRET: 'refresh' }), /must be configured/);
});

test('JWT secrets are passed through without a hardcoded fallback', () => {
  assert.deepEqual(requireJwtSecrets({ JWT_SECRET: 'access-example', JWT_REFRESH_SECRET: 'refresh-example' }), {
    access: 'access-example',
    refresh: 'refresh-example',
  });
});
