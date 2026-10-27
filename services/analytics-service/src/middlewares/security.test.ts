// Bản sao của services/lms-api/src/middlewares/security.test.ts — giữ đồng bộ khi sửa.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { isAllowedOrigin, parseOrigins, securityMiddleware } from './security';
import { describeServerError, GENERIC_SERVER_ERROR, sendServerError } from './server-error';

test('origins: env list, wildcard and the private-network default', () => {
  assert.equal(parseOrigins(''), null);
  assert.deepEqual(parseOrigins(' https://lms.iuh.vn/ , https://admin.iuh.vn'), ['https://lms.iuh.vn', 'https://admin.iuh.vn']);

  const list = parseOrigins('https://lms.iuh.vn');
  assert.equal(isAllowedOrigin('https://lms.iuh.vn', list), true);
  assert.equal(isAllowedOrigin('https://evil.example', list), false);
  assert.equal(isAllowedOrigin(undefined, list), true, 'native apps and curl send no Origin');
  assert.equal(isAllowedOrigin('https://anything.example', ['*']), true);

  assert.equal(isAllowedOrigin('http://localhost:3000', null), true);
  assert.equal(isAllowedOrigin('http://192.168.1.20:3000', null), true);
  assert.equal(isAllowedOrigin('http://172.20.0.5:8081', null), true);
  assert.equal(isAllowedOrigin('http://172.40.0.5:8081', null), false);
  assert.equal(isAllowedOrigin('https://evil.example', null), false);
  assert.equal(isAllowedOrigin('not a url', null), false);
});

test('server errors keep 4xx messages, map Prisma codes and hide internals', () => {
  assert.deepEqual(describeServerError(Object.assign(new Error('Không có quyền.'), { status: 403 })), { status: 403, body: { success: false, message: 'Không có quyền.' } });
  assert.equal(describeServerError({ code: 'P2002', message: 'Unique constraint failed on the fields: (`email`)' }).status, 409);
  assert.equal(describeServerError({ code: 'P2025' }).status, 404);
  const hidden = describeServerError(new Error('connect ECONNREFUSED 10.0.0.5:5432'));
  assert.equal(hidden.status, 500);
  assert.equal(hidden.body.message, GENERIC_SERVER_ERROR);
  assert.doesNotMatch(JSON.stringify(hidden), /ECONNREFUSED/);
});

test('headers: helmet on, x-powered-by gone, CORS echoes only allowed origins', async () => {
  const app = express();
  app.use(securityMiddleware({ CORS_ORIGINS: 'https://lms.iuh.vn' }));
  app.get('/ok', (_req, res) => res.json({ ok: true }));
  app.get('/boom', (_req, res) => {
    const original = console.error;
    console.error = () => {};
    sendServerError(res, new Error('secret stack detail'));
    console.error = original;
  });
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const get = (path: string, origin?: string) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
      http
        .get({ port, path, headers: origin ? { Origin: origin } : {} }, (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
        })
        .on('error', reject);
    });
  try {
    const allowed = await get('/ok', 'https://lms.iuh.vn');
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://lms.iuh.vn');
    assert.equal(allowed.headers['x-powered-by'], undefined);
    assert.equal(allowed.headers['x-content-type-options'], 'nosniff');
    const blocked = await get('/ok', 'https://evil.example');
    assert.equal(blocked.headers['access-control-allow-origin'], undefined);
    const boom = await get('/boom');
    assert.equal(boom.status, 500);
    assert.doesNotMatch(boom.body, /secret stack detail/);
    assert.match(JSON.parse(boom.body).requestId, /^[0-9a-f]{8}$/);
  } finally {
    server.close();
  }
});
