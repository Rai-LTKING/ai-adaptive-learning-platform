import assert from 'node:assert/strict';
import test from 'node:test';
import { requireJwtSecrets } from './auth-secrets.validation';

test('JWT secrets must be explicitly configured', () => {
  assert.throws(() => requireJwtSecrets({}), /must be configured/);
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: 'access' }), /must be configured/);
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: ' ', JWT_REFRESH_SECRET: 'refresh' }), /must be configured/);
});

test('JWT secrets are passed through without a hardcoded fallback', () => {
  const access = 'a'.repeat(32);
  const refresh = 'r'.repeat(40);
  assert.deepEqual(requireJwtSecrets({ JWT_SECRET: access, JWT_REFRESH_SECRET: refresh }), { access, refresh });
});

test('JWT secrets must be long and different', () => {
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: 'short', JWT_REFRESH_SECRET: 'r'.repeat(40) }), /at least 32/);
  assert.throws(() => requireJwtSecrets({ JWT_SECRET: 's'.repeat(40), JWT_REFRESH_SECRET: 's'.repeat(40) }), /different/);
});
