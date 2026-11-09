import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { createGatewayServer } from './app';
import { MemoryRateStore } from './rate-limit';

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

function close(server: http.Server): Promise<void> {
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}

test('API Gateway routes REST, fails over via Load Balancer, enforces Rate Limit, streams SSE, and upgrades WebSocket', async () => {
  // 1. Mock LMS Service
  const lmsServer = http.createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'healthy', service: 'lms-api' }));
      return;
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          data: {
            service: 'lms',
            url: req.url,
            method: req.method,
            body: body ? JSON.parse(body) : null,
            forwardedFor: req.headers['x-forwarded-for'],
            requestId: req.headers['x-request-id'],
          },
        }),
      );
    });
  });

  // 2. Mock Collab Service (REST + WebSocket Upgrade)
  const collabServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'collab-service' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data: { service: 'collab', url: req.url } }));
  });
  collabServer.on('upgrade', (req, socket, head) => {
    socket.on('end', () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `X-Upgrade-Path: ${req.url}\r\n\r\n`,
    );
    if (head && head.length > 0) {
      socket.write(`echo:${head.toString()}`);
    }
    socket.on('data', (chunk) => {
      socket.write(`echo:${chunk.toString()}`);
    });
  });

  // 3. Mock Analytics Service
  const analyticsServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'analytics-service' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data: { service: 'analytics', url: req.url } }));
  });

  // 4. Mock AI Service (REST + SSE Stream)
  const aiServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'ai-service' }));
      return;
    }
    if (req.url?.includes('/tutor/conversations/')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('event: token\ndata: {"text":"Xin "}\n\n');
      setTimeout(() => {
        res.write('event: token\ndata: {"text":"chào"}\n\n');
        res.end();
      }, 20);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, data: { service: 'ai', url: req.url } }));
  });

  const [lmsPort, collabPort, analyticsPort, aiPort] = await Promise.all([
    listen(lmsServer),
    listen(collabServer),
    listen(analyticsServer),
    listen(aiServer),
  ]);

  // Cổng giả lập một instance chết (port 1) đứng trước instance sống để kiểm tra Load Balancer tự failover
  const gateway = createGatewayServer({
    rateStore: new MemoryRateStore(),
    config: {
      port: 0,
      redisUrl: '',
      jwtSecret: 'test-secret',
      corsOrigins: undefined,
      upstreams: {
        lms: ['http://127.0.0.1:1', `http://127.0.0.1:${lmsPort}`],
        collab: [`http://127.0.0.1:${collabPort}`],
        analytics: [`http://127.0.0.1:${analyticsPort}`],
        ai: [`http://127.0.0.1:${aiPort}`],
      },
      rateLimit: {
        enabled: true,
        windowSeconds: 60,
        maxGeneral: 50,
        maxAuth: 2,
        maxAi: 20,
        maxUpload: 10,
      },
      proxyTimeoutMs: 5000,
    },
  });

  const gwPort = await listen(gateway.server);
  const gwBase = `http://127.0.0.1:${gwPort}`;

  try {
    // A. Load Balancer failover: instance đầu tiên (port 1) chết, tự chuyển tiếp sang lmsPort thành công
    const coursesRes = await fetch(`${gwBase}/api/courses?page=1`);
    assert.equal(coursesRes.status, 200);
    assert.equal(coursesRes.headers.get('x-gateway-service'), 'lms');
    const coursesBody = (await coursesRes.json()) as { data: { service: string; url: string } };
    assert.equal(coursesBody.data.service, 'lms');
    assert.equal(coursesBody.data.url, '/api/courses?page=1');

    // B. Collab REST + Collab Upload rewrite
    const wsRes = await fetch(`${gwBase}/api/workspaces`);
    assert.equal(((await wsRes.json()) as { data: { service: string } }).data.service, 'collab');

    const collabUploadRes = await fetch(`${gwBase}/api/collab/upload`, { method: 'POST', body: 'test' });
    const collabUploadBody = (await collabUploadRes.json()) as { data: { service: string; url: string } };
    assert.equal(collabUploadBody.data.service, 'collab');
    assert.equal(collabUploadBody.data.url, '/api/upload');

    // C. Analytics REST
    const anaRes = await fetch(`${gwBase}/api/analytics/me`);
    assert.equal(((await anaRes.json()) as { data: { service: string } }).data.service, 'analytics');

    // D. AI Tutor SSE streaming qua Gateway
    const sseRes = await fetch(`${gwBase}/api/ai/tutor/conversations/conv1/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ question: 'RAG là gì?' }),
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    const sseText = await sseRes.text();
    assert.match(sseText, /Xin /);
    assert.match(sseText, /chào/);

    // E. Health check gom cho cả 4 service
    const allHealth = await fetch(`${gwBase}/api/health/services`);
    assert.equal(allHealth.status, 200);
    const allHealthJson = (await allHealth.json()) as { status: string };
    assert.equal(allHealthJson.status, 'ok');

    // F. Rate Limiter chặn khi vượt ngưỡng auth (maxAuth = 2)
    const login1 = await fetch(`${gwBase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'sv1', password: '123' }),
    });
    const login2 = await fetch(`${gwBase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'sv1', password: '123' }),
    });
    const login3 = await fetch(`${gwBase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'sv1', password: '123' }),
    });
    assert.equal(login1.status, 200);
    assert.equal(login2.status, 200);
    assert.equal(login3.status, 429);
    const login3Json = (await login3.json()) as { code: string };
    assert.equal(login3Json.code, 'RATE_LIMITED');

    // G. WebSocket Upgrade qua Gateway tới Collab Service
    const wsEcho = await new Promise<{ upgradePath: string; payload: string }>((resolve, reject) => {
      const wsReq = http.request({
        hostname: '127.0.0.1',
        port: gwPort,
        path: '/socket.io/?EIO=4&transport=websocket',
        method: 'GET',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version': '13',
        },
      });
      wsReq.on('upgrade', (res, socket, head) => {
        const upgradePath = String(res.headers['x-upgrade-path'] || '');
        let received = head ? head.toString() : '';
        socket.on('data', (chunk) => {
          received += chunk.toString();
          if (received.includes('echo:hello-socket-io')) {
            socket.destroy();
            resolve({ upgradePath, payload: received });
          }
        });
        socket.write('hello-socket-io');
      });
      wsReq.on('error', reject);
      wsReq.end();
    });
    assert.equal(wsEcho.upgradePath, '/socket.io/?EIO=4&transport=websocket');
    assert.match(wsEcho.payload, /echo:hello-socket-io/);
  } finally {
    await Promise.all([
      close(gateway.server),
      close(lmsServer),
      close(collabServer),
      close(analyticsServer),
      close(aiServer),
    ]);
  }
});
