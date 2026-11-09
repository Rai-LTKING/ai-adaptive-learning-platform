import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { extractIdentity, isAllowedOrigin, parseOrigins } from './security';

test('CORS origin check allows private LAN / localhost by default and enforces allowList when set', () => {
  assert.equal(isAllowedOrigin(undefined, null), true);
  assert.equal(isAllowedOrigin('http://localhost:3000', null), true);
  assert.equal(isAllowedOrigin('http://192.168.1.28:8081', null), true);
  assert.equal(isAllowedOrigin('http://10.0.2.2:8080', null), true);
  assert.equal(isAllowedOrigin('https://evil.example.com', null), false);

  const allow = parseOrigins('https://lms.iuh.edu.vn, https://app.lms.iuh.edu.vn/');
  assert.equal(isAllowedOrigin('https://lms.iuh.edu.vn', allow), true);
  assert.equal(isAllowedOrigin('https://app.lms.iuh.edu.vn', allow), true);
  assert.equal(isAllowedOrigin('http://localhost:3000', allow), false);
});

test('extractIdentity decodes valid JWT and ignores invalid or expired tokens without throwing', () => {
  const secret = 'test-gateway-jwt-secret';
  const token = jwt.sign({ id: 'u-123', role: 'STUDENT', email: 'sv@lms.edu.vn' }, secret, { expiresIn: '1h' });
  assert.deepEqual(extractIdentity(`Bearer ${token}`, secret), {
    userId: 'u-123',
    role: 'STUDENT',
    email: 'sv@lms.edu.vn',
  });
  assert.equal(extractIdentity('Bearer invalid.token.value', secret), null);
  assert.equal(extractIdentity(undefined, secret), null);
});

