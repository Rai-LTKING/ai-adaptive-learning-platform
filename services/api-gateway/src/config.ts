import dotenv from 'dotenv';
import path from 'path';

// Nạp biến môi trường từ thư mục gốc monorepo và thư mục cục bộ của gateway.
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export type ServiceId = 'lms' | 'collab' | 'analytics' | 'ai';

export interface GatewayConfig {
  port: number;
  redisUrl: string;
  jwtSecret: string;
  corsOrigins: string | undefined;
  upstreams: Record<ServiceId, string[]>;
  rateLimit: {
    enabled: boolean;
    windowSeconds: number;
    maxGeneral: number;
    maxAuth: number;
    maxAi: number;
    maxUpload: number;
  };
  proxyTimeoutMs: number;
}

/** Tách danh sách URL upstream (ngăn cách bởi dấu phẩy), bỏ dấu gạch chéo cuối. */
export function parseUpstreamUrls(value: string | undefined, fallback: string): string[] {
  const list = (value ?? '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? list : [fallback.replace(/\/+$/, '')];
}

export function loadGatewayConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const lmsPort = env.LMS_PORT || '4000';
  const collabPort = env.COLLAB_PORT || '5002';
  const analyticsPort = env.ANALYTICS_PORT || '5003';
  const aiPort = env.AI_SERVICE_PORT || '8000';

  const isTestOrPerf = env.NODE_ENV === 'test' || env.QUERY_STATS === '1' || env.GATEWAY_RATE_LIMIT_DISABLED === '1';

  return {
    port: Number(env.GATEWAY_PORT || env.PORT || 8080),
    redisUrl: env.REDIS_URL || 'redis://localhost:6379',
    jwtSecret: env.JWT_SECRET || '',
    corsOrigins: env.CORS_ORIGINS,
    upstreams: {
      lms: parseUpstreamUrls(env.LMS_SERVICE_URLS || env.LMS_SERVICE_URL, `http://127.0.0.1:${lmsPort}`),
      collab: parseUpstreamUrls(env.COLLAB_SERVICE_URLS || env.COLLAB_SERVICE_URL, `http://127.0.0.1:${collabPort}`),
      analytics: parseUpstreamUrls(env.ANALYTICS_SERVICE_URLS || env.ANALYTICS_SERVICE_URL, `http://127.0.0.1:${analyticsPort}`),
      ai: parseUpstreamUrls(env.AI_SERVICE_URLS || env.AI_SERVICE_URL, `http://127.0.0.1:${aiPort}`),
    },
    rateLimit: {
      enabled: env.GATEWAY_RATE_LIMIT_ENABLED === '1' ? true : !isTestOrPerf,
      windowSeconds: Math.max(1, Number(env.GATEWAY_RATE_LIMIT_WINDOW_SECONDS || 60)),
      maxGeneral: Math.max(1, Number(env.GATEWAY_RATE_LIMIT_MAX || 600)),
      maxAuth: Math.max(1, Number(env.GATEWAY_RATE_LIMIT_AUTH_MAX || 60)),
      maxAi: Math.max(1, Number(env.GATEWAY_RATE_LIMIT_AI_MAX || 120)),
      maxUpload: Math.max(1, Number(env.GATEWAY_RATE_LIMIT_UPLOAD_MAX || 40)),
    },
    proxyTimeoutMs: Math.max(5_000, Number(env.GATEWAY_PROXY_TIMEOUT_MS || 120_000)),
  };
}

