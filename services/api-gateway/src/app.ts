import express, { type Request, type Response } from 'express';
import http from 'http';
import { loadGatewayConfig, type GatewayConfig, type ServiceId } from './config';
import { LoadBalancer } from './load-balancer';
import { createGatewayRateLimiter, RedisRateStore, type RateLimitStore } from './rate-limit';
import { resolveRoute } from './router';
import { gatewayContextMiddleware, securityMiddleware, type GatewayRequest } from './security';
import { proxyHttpRequest, proxyWebSocketUpgrade } from './proxy';

const HEALTH_PATHS: Record<ServiceId, string> = {
  lms: '/api/health',
  collab: '/health',
  analytics: '/health',
  ai: '/health',
};

async function probeServiceHealth(baseUrl: string, path: string, timeoutMs = 3000): Promise<{ ok: boolean; status: string; latencyMs: number; detail?: unknown }> {
  const started = Date.now();
  try {
    const res = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const raw = String(body.status ?? (res.ok ? 'ok' : 'down')).toLowerCase();
    const ok = res.ok && ['ok', 'healthy', 'up'].includes(raw);
    return { ok, status: raw, latencyMs: Date.now() - started, detail: body };
  } catch {
    return { ok: false, status: 'down', latencyMs: Date.now() - started };
  }
}

export interface CreateGatewayOptions {
  config?: GatewayConfig;
  rateStore?: RateLimitStore;
  loadBalancer?: LoadBalancer;
}

export function createGatewayServer(options: CreateGatewayOptions = {}) {
  const config = options.config ?? loadGatewayConfig();
  const lb = options.loadBalancer ?? new LoadBalancer(config.upstreams);
  const redisStore = options.rateStore ? null : new RedisRateStore(config.redisUrl);
  const rateStore: RateLimitStore = options.rateStore ?? redisStore!;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(securityMiddleware({ ...process.env, CORS_ORIGINS: config.corsOrigins }));
  app.use(gatewayContextMiddleware(config.jwtSecret));

  if (process.env.NODE_ENV !== 'test') {
    app.use((req, _res, next) => {
      console.log(`[Gateway ${new Date().toISOString()}] ${req.method} ${req.url}`);
      next();
    });
  }

  // 1. Health check của chính API Gateway + trạng thái Load Balancer & Rate Limit
  app.get(['/health', '/api/gateway/health'], (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'api-gateway',
      timestamp: new Date().toISOString(),
      rateLimit: {
        enabled: config.rateLimit.enabled,
        windowSeconds: config.rateLimit.windowSeconds,
        redisConnected: redisStore ? redisStore.isRedisReady() : true,
      },
      upstreams: lb.snapshot(),
    });
  });

  // 1b. Admin cập nhật nóng danh sách upstream của một microservice (vd: đổi máy chủ ai-service khi failover)
  app.put('/api/gateway/upstreams/:service', express.json({ limit: '64kb' }), (req: GatewayRequest, res: Response) => {
    if (req.gatewayIdentity?.role !== 'ADMIN') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Chỉ Quản trị viên mới được phép cập nhật địa chỉ upstream trên API Gateway.',
      });
    }
    const service = req.params.service as ServiceId;
    if (!['lms', 'collab', 'analytics', 'ai'].includes(service)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_SERVICE',
        message: 'Tên dịch vụ không hợp lệ.',
      });
    }
    const rawUrls = Array.isArray(req.body?.urls)
      ? (req.body.urls as string[])
      : typeof req.body?.url === 'string'
        ? [req.body.url]
        : [];
    try {
      const pool = lb.setPool(service, rawUrls);
      return res.json({
        success: true,
        message: `Đã cập nhật nóng upstream cho dịch vụ "${service}".`,
        data: { service, pool, upstreams: lb.snapshot() },
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_UPSTREAM_URLS',
        message: err?.message || 'Danh sách URL upstream không hợp lệ.',
      });
    }
  });

  // 2. Endpoint gom sức khỏe của cả 4 microservice phía sau Gateway
  app.get('/api/health/services', async (_req: Request, res: Response) => {
    const services: ServiceId[] = ['lms', 'collab', 'analytics', 'ai'];
    const checks = await Promise.all(
      services.map(async (service) => {
        const tried = new Set<string>();
        const total = Math.max(1, lb.poolSize(service));
        let lastTargetUrl = '';
        let lastResult: { ok: boolean; status: string; latencyMs: number; detail?: unknown } = {
          ok: false,
          status: 'down',
          latencyMs: 0,
        };
        for (let attempt = 0; attempt < total; attempt += 1) {
          const target = lb.selectTarget(service, tried);
          tried.add(target.url);
          lastTargetUrl = target.url;
          lb.markStart(service, target.url);
          const result = await probeServiceHealth(target.url, HEALTH_PATHS[service]);
          if (result.ok) {
            lb.markSuccess(service, target.url, result.latencyMs);
            return [service, { target: target.url, ...result }] as const;
          }
          lb.markFailure(service, target.url);
          lastResult = result;
        }
        return [service, { target: lastTargetUrl, ...lastResult }] as const;
      }),
    );
    const report = Object.fromEntries(checks);
    const allOk = checks.every(([, item]) => item.ok);
    res.json({
      status: allOk ? 'ok' : 'degraded',
      service: 'api-gateway',
      timestamp: new Date().toISOString(),
      services: report,
      loadBalancer: lb.snapshot(),
    });
  });

  // 3. Rate Limiter tập trung tại Gateway
  app.use(
    createGatewayRateLimiter({
      enabled: config.rateLimit.enabled,
      windowSeconds: config.rateLimit.windowSeconds,
      maxGeneral: config.rateLimit.maxGeneral,
      maxAuth: config.rateLimit.maxAuth,
      maxAi: config.rateLimit.maxAi,
      maxUpload: config.rateLimit.maxUpload,
      store: rateStore,
      tierForRequest: (req) => resolveRoute(req.originalUrl || req.url)?.tier ?? 'none',
    }),
  );

  // 4. Reverse Proxy tới các microservice
  app.use((req: GatewayRequest, res: Response) => {
    const route = resolveRoute(req.originalUrl || req.url);
    if (!route) {
      return res.status(404).json({
        success: false,
        code: 'ROUTE_NOT_FOUND',
        message: 'Không tìm thấy đường dẫn API yêu cầu.',
      });
    }
    return proxyHttpRequest(req, res, route, lb, { timeoutMs: config.proxyTimeoutMs });
  });

  const server = http.createServer(app);

  // 5. Nâng cấp kết nối WebSocket (Socket.IO) tới collab-service
  server.on('upgrade', (req, socket, head) => {
    proxyWebSocketUpgrade(req, socket as import('net').Socket, head, lb);
  });

  return {
    app,
    server,
    lb,
    config,
    connectRedis: () => (redisStore ? redisStore.connect() : Promise.resolve()),
    closeRedis: () => (redisStore ? redisStore.close() : Promise.resolve()),
  };
}
