import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTempPassword, TEMP_PASSWORD_LENGTH } from './temp-password';

const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\|,.<>\/?]).{8,}$/;

test('temporary passwords are random, readable and strong', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i += 1) {
    const password = generateTempPassword();
    assert.equal(password.length, TEMP_PASSWORD_LENGTH);
    assert.match(password, strongPasswordRegex);
    assert.doesNotMatch(password, /[0O1lI]/);
    seen.add(password);
  }
  assert.equal(seen.size, 500);
  assert.notEqual(generateTempPassword(), '123456789');
});
