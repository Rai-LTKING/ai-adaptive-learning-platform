/**
 * Reverse Proxy của API Gateway:
 * - Chuyển tiếp HTTP REST, luồng SSE (`text/event-stream` của AI Tutor), tải tệp `multipart/form-data`
 *   lớn (video, tài liệu, XML) và phản hồi nén Gzip mà không đọc đệm toàn bộ vào RAM.
 * - Tự động thử sang instance tiếp theo trong Load Balancer nếu kết nối tới một instance bị từ chối
 *   với các request an toàn (`GET`, `HEAD`, `OPTIONS`).
 * - Nâng cấp kết nối WebSocket (`Upgrade: websocket`) trực tiếp tới `collab-service` (Socket.IO).
 */
import http from 'http';
import https from 'https';
import net from 'net';
import type { Socket } from 'net';
import type { Response } from 'express';
import type { LoadBalancer } from './load-balancer';
import { resolveRoute, SERVICE_UNAVAILABLE_MESSAGES, type RouteMatch } from './router';
import { clientIp } from './rate-limit';
import type { GatewayRequest } from './security';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function buildForwardHeaders(req: GatewayRequest, targetHost: string): http.OutgoingHttpHeaders {
  const headers: http.OutgoingHttpHeaders = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (HOP_BY_HOP_HEADERS.has(key.toLowerCase())) continue;
    headers[key] = value;
  }

  headers.host = targetHost;
  const ip = clientIp(req);
  const existingForwarded = req.headers['x-forwarded-for'];
  headers['x-forwarded-for'] = typeof existingForwarded === 'string' && existingForwarded ? `${existingForwarded}, ${ip}` : ip;
  headers['x-forwarded-proto'] = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  if (req.headers.host) {
    headers['x-forwarded-host'] = req.headers.host;
  }
  if (req.requestId) {
    headers['x-request-id'] = req.requestId;
  }
  if (req.gatewayIdentity?.userId) {
    headers['x-user-id'] = req.gatewayIdentity.userId;
    if (req.gatewayIdentity.role) {
      headers['x-user-role'] = req.gatewayIdentity.role;
    }
  }
  return headers;
}

export interface ProxyOptions {
  timeoutMs: number;
}

/** Chuyển tiếp một HTTP request tới microservice đích thông qua Load Balancer. */
export function proxyHttpRequest(
  req: GatewayRequest,
  res: Response,
  route: RouteMatch,
  lb: LoadBalancer,
  options: ProxyOptions,
  triedUrls: Set<string> = new Set(),
): void {
  const target = lb.selectTarget(route.service, triedUrls);
  triedUrls.add(target.url);
  lb.markStart(route.service, target.url);

  const parsedTarget = new URL(target.url);
  const isHttps = parsedTarget.protocol === 'https:';
  const transport = isHttps ? https : http;
  const startedAt = Date.now();
  const canRetry =
    (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') &&
    triedUrls.size < lb.poolSize(route.service);

  let settled = false;

  const upstreamReq = transport.request(
    {
      protocol: parsedTarget.protocol,
      hostname: parsedTarget.hostname,
      port: parsedTarget.port || (isHttps ? 443 : 80),
      method: req.method,
      path: route.upstreamPath,
      headers: buildForwardHeaders(req, parsedTarget.host),
      timeout: options.timeoutMs,
    },
    (upstreamRes) => {
      settled = true;
      lb.markSuccess(route.service, target.url, Date.now() - startedAt);

      const contentType = String(upstreamRes.headers['content-type'] || '');
      const isSse = contentType.includes('text/event-stream');

      res.status(upstreamRes.statusCode || 502);
      for (const [key, value] of Object.entries(upstreamRes.headers)) {
        if (value === undefined) continue;
        const lower = key.toLowerCase();
        if (HOP_BY_HOP_HEADERS.has(lower)) continue;
        // Giữ nguyên CORS & Security header do Gateway thiết lập để tránh trùng lặp.
        if (lower.startsWith('access-control-')) continue;
        res.setHeader(key, value as string | readonly string[]);
      }

      res.setHeader('X-Gateway-Service', route.service);
      // Địa chỉ upstream nội bộ chỉ dùng để debug; không lộ ra ngoài ở production.
      if (process.env.NODE_ENV !== 'production') res.setHeader('X-Gateway-Target', target.url);

      if (isSse) {
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.socket?.setNoDelay(true);
        res.flushHeaders();
        upstreamRes.on('data', (chunk) => {
          if (!res.writableEnded) {
            res.write(chunk);
          }
        });
        upstreamRes.on('end', () => {
          if (!res.writableEnded) {
            res.end();
          }
        });
        upstreamRes.on('error', () => {
          if (!res.writableEnded) {
            res.end();
          }
        });
        return;
      }

      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy(new Error('UPSTREAM_TIMEOUT'));
  });

  upstreamReq.on('error', () => {
    if (settled) return;
    settled = true;
    lb.markFailure(route.service, target.url);

    if (canRetry && !res.headersSent) {
      proxyHttpRequest(req, res, route, lb, options, triedUrls);
      return;
    }

    if (!res.headersSent) {
      const fallback = SERVICE_UNAVAILABLE_MESSAGES[route.service];
      res.status(503).json({
        success: false,
        code: fallback.code,
        message: fallback.message,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  // Nếu client hủy request giữa chừng (vd. bấm Dừng khi AI Tutor đang trả lời SSE), đóng kết nối upstream.
  res.on('close', () => {
    if (!res.writableFinished) {
      upstreamReq.destroy();
    }
  });

  if (req.method === 'GET' || req.method === 'HEAD') {
    upstreamReq.end();
  } else {
    req.pipe(upstreamReq);
  }
}

/**
 * Chuyển tiếp nâng cấp kết nối WebSocket (`HTTP/1.1 101 Switching Protocols`) tới `collab-service`
 * thông qua sự kiện `upgrade` chuẩn của Node HTTP, giữ nguyên độ trễ thời gian thực của Socket.IO.
 */
export function proxyWebSocketUpgrade(
  req: http.IncomingMessage,
  clientSocket: Socket,
  head: Buffer,
  lb: LoadBalancer,
): void {
  const url = req.url || '/';
  const route = resolveRoute(url) ?? { service: 'collab' as const, upstreamPath: url, tier: 'none' as const };
  const target = lb.selectTarget(route.service);
  lb.markStart(route.service, target.url);

  const parsedTarget = new URL(target.url);
  const isHttps = parsedTarget.protocol === 'https:';
  const transport = isHttps ? https : http;
  const startedAt = Date.now();
  const forwardedIp = req.socket?.remoteAddress || 'unknown';
  let upgraded = false;

  const headers: http.OutgoingHttpHeaders = {
    ...req.headers,
    host: parsedTarget.host,
    'x-forwarded-for': req.headers['x-forwarded-for']
      ? `${req.headers['x-forwarded-for']}, ${forwardedIp}`
      : forwardedIp,
  };

  const upstreamReq = transport.request({
    protocol: parsedTarget.protocol,
    hostname: parsedTarget.hostname,
    port: parsedTarget.port || (isHttps ? 443 : 80),
    method: req.method || 'GET',
    path: route.upstreamPath,
    headers,
  });

  upstreamReq.on('upgrade', (upstreamRes, upstreamSocket, upstreamHead) => {
    upgraded = true;
    lb.markSuccess(route.service, target.url, Date.now() - startedAt);
    clientSocket.setNoDelay(true);
    upstreamSocket.setNoDelay(true);

    const responseLines: string[] = [
      `HTTP/${upstreamRes.httpVersion || '1.1'} ${upstreamRes.statusCode || 101} ${upstreamRes.statusMessage || 'Switching Protocols'}`,
    ];
    for (let i = 0; i < upstreamRes.rawHeaders.length; i += 2) {
      responseLines.push(`${upstreamRes.rawHeaders[i]}: ${upstreamRes.rawHeaders[i + 1]}`);
    }
    responseLines.push('', '');
    clientSocket.write(responseLines.join('\r\n'));

    if (upstreamHead && upstreamHead.length > 0) {
      clientSocket.write(upstreamHead);
    }
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }

    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);

    const closeBoth = () => {
      if (!clientSocket.destroyed) clientSocket.destroy();
      if (!upstreamSocket.destroyed) upstreamSocket.destroy();
    };
    upstreamSocket.on('error', closeBoth);
    clientSocket.on('error', closeBoth);
    upstreamSocket.on('end', closeBoth);
    clientSocket.on('end', closeBoth);
    upstreamSocket.on('close', closeBoth);
    clientSocket.on('close', closeBoth);
  });

  upstreamReq.on('response', (res) => {
    lb.markSuccess(route.service, target.url, Date.now() - startedAt);
    if (!clientSocket.destroyed) {
      clientSocket.write(`HTTP/1.1 ${res.statusCode || 502} ${res.statusMessage || 'Bad Gateway'}\r\nConnection: close\r\n\r\n`);
      clientSocket.destroy();
    }
    res.resume();
  });

  upstreamReq.on('error', () => {
    if (!upgraded) {
      lb.markFailure(route.service, target.url);
    }
    if (!clientSocket.destroyed) {
      clientSocket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      clientSocket.destroy();
    }
  });

  clientSocket.on('error', () => {
    upstreamReq.destroy();
  });

  upstreamReq.end();
}
