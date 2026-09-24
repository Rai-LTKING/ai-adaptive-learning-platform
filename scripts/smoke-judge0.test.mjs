import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('Judge0 smoke sends RapidAPI credentials on every request', async () => {
  const requests = [];
  const server = createServer((request, response) => {
    requests.push({ path: request.url, headers: request.headers });
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/languages/') {
      response.end(JSON.stringify([{ id: 71 }]));
    } else if (request.method === 'POST' && request.url.startsWith('/submissions/batch')) {
      response.end(JSON.stringify([{ token: 'test-token' }]));
    } else if (request.method === 'GET' && request.url.startsWith('/submissions/batch')) {
      response.end(JSON.stringify({ submissions: [{ status_id: 3, stdout: Buffer.from('judge0-smoke\n').toString('base64') }] }));
    } else {
      response.statusCode = 404;
      response.end('{}');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address();
    const child = spawn(process.execPath, [fileURLToPath(new URL('./smoke-judge0.mjs', import.meta.url))], {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      env: {
        ...process.env,
        JUDGE0_URL: `http://127.0.0.1:${port}`,
        JUDGE0_API_KEY: 'test-key',
        JUDGE0_API_HOST: 'judge0-ce.p.rapidapi.com',
      },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, stderr);
    assert.match(stdout, /smoke test passed/);
    assert.equal(requests.length, 3);
    for (const request of requests) {
      assert.equal(request.headers['x-rapidapi-key'], 'test-key');
      assert.equal(request.headers['x-rapidapi-host'], 'judge0-ce.p.rapidapi.com');
    }
  } finally {
    server.close();
  }
});
