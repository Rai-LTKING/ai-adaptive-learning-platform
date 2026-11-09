/**
 * Bộ định tuyến của API Gateway: ánh xạ đường dẫn từ Client (Web, Mobile, PC) tới đúng microservice.
 *
 * Quy tắc phân tách đường dẫn:
 *  - `/socket.io/*`                            → collab-service (WebSocket + HTTP long-polling)
 *  - `/api/workspaces/*`, `/api/conversations/*` → collab-service
 *  - `/api/collab/health`                      → collab-service `/health`
 *  - `/api/collab/upload`                      → collab-service `/api/upload`
 *  - `/api/collab/*`                           → collab-service `/api/*`
 *  - `/api/analytics/health`                   → analytics-service `/health`
 *  - `/api/analytics/*`                        → analytics-service `/api/analytics/*`
 *  - `/api/ai/health`                          → ai-service `/health`
 *  - `/api/ai/*`, `/internal/*`                → ai-service
 *  - `/api/health`, `/api/health/lms`          → lms-api `/api/health`
 *  - `/api/*` (còn lại: auth, courses, lessons, quizzes, assignments, grades, upload, calendar, notifications...) → lms-api
 *  - `/__debug/query-count/:service`           → endpoint đếm câu SQL của từng service phục vụ đo hiệu năng
 */
import type { ServiceId } from './config';

export type RateLimitTier = 'auth' | 'ai' | 'upload' | 'general' | 'none';

export interface RouteMatch {
  service: ServiceId;
  upstreamPath: string;
  tier: RateLimitTier;
}

const AUTH_SENSITIVE_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/register/verify',
  '/api/auth/register/resend-otp',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/first-login/send-otp',
  '/api/auth/first-login/verify-otp',
]);

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

/** Xác định microservice đích, đường dẫn upstream tương ứng và nhóm giới hạn tần suất. */
export function resolveRoute(rawUrl: string): RouteMatch | null {
  const qIndex = rawUrl.indexOf('?');
  const rawPathname = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
  const search = qIndex >= 0 ? rawUrl.slice(qIndex) : '';
  const pathname = normalizePathname(rawPathname);

  // 1. Socket.IO (WebSocket + polling) → collab-service
  if (pathname === '/socket.io' || pathname.startsWith('/socket.io/')) {
    return { service: 'collab', upstreamPath: `${rawPathname}${search}`, tier: 'none' };
  }

  // 2. Endpoint đếm SQL phục vụ script đo hiệu năng
  if (pathname === '/__debug/query-count' || pathname === '/__debug/query-count/lms') {
    return { service: 'lms', upstreamPath: `/__debug/query-count${search}`, tier: 'none' };
  }
  if (pathname === '/__debug/query-count/collab') {
    return { service: 'collab', upstreamPath: `/__debug/query-count${search}`, tier: 'none' };
  }
  if (pathname === '/__debug/query-count/analytics') {
    return { service: 'analytics', upstreamPath: `/__debug/query-count${search}`, tier: 'none' };
  }

  // 3. Health check của từng microservice qua Gateway
  if (pathname === '/api/health' || pathname === '/api/health/lms') {
    return { service: 'lms', upstreamPath: `/api/health${search}`, tier: 'none' };
  }
  if (pathname === '/api/collab/health' || pathname === '/api/health/collab') {
    return { service: 'collab', upstreamPath: `/health${search}`, tier: 'none' };
  }
  if (pathname === '/api/analytics/health' || pathname === '/api/health/analytics') {
    return { service: 'analytics', upstreamPath: `/health${search}`, tier: 'none' };
  }
  if (pathname === '/api/ai/health' || pathname === '/api/health/ai') {
    return { service: 'ai', upstreamPath: `/health${search}`, tier: 'none' };
  }

  // 4. Collab REST API: Workspaces, Conversations, Collab Upload
  if (
    pathname === '/api/workspaces' ||
    pathname.startsWith('/api/workspaces/') ||
    pathname === '/api/conversations' ||
    pathname.startsWith('/api/conversations/')
  ) {
    return { service: 'collab', upstreamPath: `${rawPathname}${search}`, tier: 'general' };
  }

  if (pathname === '/api/collab/upload' || pathname.startsWith('/api/collab/upload/')) {
    const rewritten = rawPathname.replace(/^\/api\/collab\/upload/, '/api/upload');
    return { service: 'collab', upstreamPath: `${rewritten}${search}`, tier: 'upload' };
  }

  if (pathname === '/api/collab' || pathname.startsWith('/api/collab/')) {
    const rewritten = rawPathname.replace(/^\/api\/collab/, '/api');
    return { service: 'collab', upstreamPath: `${rewritten}${search}`, tier: 'general' };
  }

  // 5. Learning Analytics Service
  if (pathname === '/api/analytics' || pathname.startsWith('/api/analytics/')) {
    return { service: 'analytics', upstreamPath: `${rawPathname}${search}`, tier: 'general' };
  }

  // 6. AI Service (RAG, Tutor SSE, Adaptive, Flashcards, Practice, Risk, Internal)
  if (pathname === '/api/ai' || pathname.startsWith('/api/ai/')) {
    return { service: 'ai', upstreamPath: `${rawPathname}${search}`, tier: 'ai' };
  }
  if (pathname === '/internal' || pathname.startsWith('/internal/')) {
    return { service: 'ai', upstreamPath: `${rawPathname}${search}`, tier: 'none' };
  }

  // 7. LMS Core & Auth Service (mọi đường dẫn /api/* còn lại)
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    let tier: RateLimitTier = 'general';
    if (AUTH_SENSITIVE_PATHS.has(pathname)) {
      tier = 'auth';
    } else if (
      pathname === '/api/upload' ||
      pathname.startsWith('/api/upload/') ||
      pathname === '/api/quizzes/parse-file' ||
      pathname === '/api/quiz-templates/import-xml'
    ) {
      tier = pathname === '/api/upload/download' ? 'general' : 'upload';
    }
    return { service: 'lms', upstreamPath: `${rawPathname}${search}`, tier };
  }

  return null;
}

export const SERVICE_UNAVAILABLE_MESSAGES: Record<ServiceId, { code: string; message: string }> = {
  lms: {
    code: 'LMS_UNAVAILABLE',
    message: 'Không kết nối được dịch vụ LMS. Vui lòng thử lại sau.',
  },
  collab: {
    code: 'COLLAB_UNAVAILABLE',
    message: 'Không kết nối được dịch vụ cộng tác. Vui lòng thử lại sau.',
  },
  analytics: {
    code: 'ANALYTICS_UNAVAILABLE',
    message: 'Không kết nối được dịch vụ phân tích học tập. Vui lòng thử lại sau.',
  },
  ai: {
    code: 'AI_UNAVAILABLE',
    message: 'Không kết nối được dịch vụ AI. Vui lòng thử lại sau.',
  },
};

