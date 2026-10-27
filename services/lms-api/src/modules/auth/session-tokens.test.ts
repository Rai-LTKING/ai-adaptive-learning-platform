import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_LOGIN_PURPOSE, isAccessPayload, isFirstLoginPayload, tokenVersionOf, toSafeUser } from './session-tokens';

test('only purpose-free tokens count as access tokens', () => {
  assert.equal(isAccessPayload({ id: 'u1', role: 'STUDENT' }), true);
  assert.equal(isAccessPayload({ id: 'u1', purpose: FIRST_LOGIN_PURPOSE }), false, 'first-login temp token must not unlock the API');
  assert.equal(isAccessPayload({ id: 'u1', purpose: 'ANYTHING' }), false);
  assert.equal(isAccessPayload({ role: 'STUDENT' }), false);
  assert.equal(isAccessPayload('u1'), false);
  assert.equal(isAccessPayload(null), false);
});

test('first-login endpoints accept only the first-login temp token', () => {
  assert.equal(isFirstLoginPayload({ id: 'u1', purpose: FIRST_LOGIN_PURPOSE, student_code: '22692272' }), true);
  assert.equal(isFirstLoginPayload({ id: 'u1' }), false, 'a normal access token cannot drive the first-login flow');
  assert.equal(isFirstLoginPayload({ id: 'u1', purpose: 'OTHER' }), false);
});

test('safe user never carries the password hash', () => {
  const safe = toSafeUser({ id: 'u1', full_name: 'A', phone: '0900', password_hash: 'secret' });
  assert.deepEqual(safe, { id: 'u1', full_name: 'A', phone: '0900' });
});

test('token version defaults to 0 for tokens issued before versioning', () => {
  assert.equal(tokenVersionOf({ id: 'u' }), 0);
  assert.equal(tokenVersionOf({ id: 'u', tv: 3 }), 3);
  assert.equal(tokenVersionOf({ id: 'u', tv: -1 }), 0);
  assert.equal(tokenVersionOf({ id: 'u', tv: '2' }), 0);
  assert.equal(tokenVersionOf(null), 0);
});
