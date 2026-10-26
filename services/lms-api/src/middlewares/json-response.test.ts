import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { gunzipSync } from 'node:zlib';
import express from 'express';
import { acceptsGzip, etagMatches, jsonResponse, weakEtag } from './json-response';

test('accept-encoding parsing honours q=0', () => {
  assert.equal(acceptsGzip('gzip, deflate, br'), true);
  assert.equal(acceptsGzip('br;q=1.0, gzip;q=0.8'), true);
  assert.equal(acceptsGzip('gzip;q=0'), false);
  assert.equal(acceptsGzip('*'), true);
  assert.equal(acceptsGzip('identity'), false);
  assert.equal(acceptsGzip(undefined), false);
});

test('etag matching', () => {
  const tag = weakEtag(Buffer.from('{"a":1}'));
  assert.match(tag, /^W\/"[\w-]+"$/);
  assert.equal(etagMatches(tag, tag), true);
  assert.equal(etagMatches(`W/"other", ${tag}`, tag), true);
  assert.equal(etagMatches(undefined, tag), false);
});

function call(app: express.Express, path: string, headers: Record<string, string> = {}, method = 'GET') {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const server = app.listen(0, () => {
      const { port } = server.address() as { port: number };
      const req = http.request({ port, path, method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          server.close();
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
        });
      });
      req.on('error', reject);
      req.end();
    });
  });
}

function app() {
  const a = express();
  a.use(jsonResponse());
  a.get('/big', (_req, res) => res.json({ success: true, data: { items: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `Sinh viên ${i}` })) } }));
  a.get('/small', (_req, res) => res.json({ success: true }));
  a.get('/missing', (_req, res) => res.status(404).json({ success: false, message: 'Không tìm thấy' }));
  a.post('/big', (_req, res) => res.json({ success: true, data: 'x'.repeat(5000) }));
  return a;
}

test('large JSON is gzipped and decodes to the same body', async () => {
  const res = await call(app(), '/big', { 'Accept-Encoding': 'gzip' });
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-encoding'], 'gzip');
  const json = JSON.parse(gunzipSync(res.body).toString('utf8'));
  assert.equal(json.data.items.length, 200);
  assert.ok(res.body.length < 2000, `compressed size ${res.body.length}`);
});

test('no gzip without Accept-Encoding or for small bodies', async () => {
  const plain = await call(app(), '/big');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(JSON.parse(plain.body.toString('utf8')).data.items.length, 200);
  const small = await call(app(), '/small', { 'Accept-Encoding': 'gzip' });
  assert.equal(small.headers['content-encoding'], undefined);
  assert.deepEqual(JSON.parse(small.body.toString('utf8')), { success: true });
});

test('GET 200 answers If-None-Match with 304, errors and POST never get an etag', async () => {
  const first = await call(app(), '/big');
  const etag = String(first.headers.etag);
  const again = await call(app(), '/big', { 'If-None-Match': etag });
  assert.equal(again.status, 304);
  assert.equal(again.body.length, 0);
  const missing = await call(app(), '/missing');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.etag, undefined);
  const post = await call(app(), '/big', { 'Accept-Encoding': 'gzip' }, 'POST');
  assert.equal(post.headers.etag, undefined);
  assert.equal(post.headers['content-encoding'], 'gzip');
});
