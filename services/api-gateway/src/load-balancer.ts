/**
 * Load Balancer nội bộ của API Gateway (Round-Robin kết hợp Least-Active & Passive Circuit Breaker).
 *
 * - Mỗi phân hệ (`lms`, `collab`, `analytics`, `ai`) có một pool gồm 1 hoặc nhiều instance upstream.
 * - Khi chọn target (`selectTarget`): ưu tiên các instance đang khỏe (`healthy`) theo vòng tròn Round-Robin;
 *   nếu hai instance khỏe có chênh lệch số kết nối đang xử lý (`activeRequests`), ưu tiên instance ít bận hơn.
 * - Nếu một instance lỗi liên tiếp `maxFailures` lần, đánh dấu tạm ngưng trong `cooldownMs` (mặc định 15 giây)
 *   để chuyển lưu lượng sang instance khác; hết `cooldownMs` tự mở lại để thử kết nối (half-open).
 * - Nếu mọi instance trong pool đều đang tạm ngưng (ví dụ chỉ có 1 instance đang khởi động lại), vẫn trả về
 *   instance theo Round-Robin để tự phục hồi ngay khi service bật lên.
 */
import type { ServiceId } from './config';

export interface UpstreamInstance {
  url: string;
  healthy: boolean;
  consecutiveFailures: number;
  lastFailureAt: number | null;
  activeRequests: number;
  totalRequests: number;
  totalFailures: number;
  lastLatencyMs: number | null;
}

export interface LoadBalancerOptions {
  maxFailures?: number;
  cooldownMs?: number;
  now?: () => number;
}

export class LoadBalancer {
  private readonly pools = new Map<ServiceId, UpstreamInstance[]>();
  private readonly cursors = new Map<ServiceId, number>();
  private readonly maxFailures: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(upstreams: Record<ServiceId, string[]>, options: LoadBalancerOptions = {}) {
    this.maxFailures = options.maxFailures ?? 1;
    this.cooldownMs = options.cooldownMs ?? 15_000;
    this.now = options.now ?? (() => Date.now());

    (Object.keys(upstreams) as ServiceId[]).forEach((service) => {
      const urls = upstreams[service]?.length ? upstreams[service] : [];
      this.pools.set(
        service,
        urls.map((url) => ({
          url: url.replace(/\/+$/, ''),
          healthy: true,
          consecutiveFailures: 0,
          lastFailureAt: null,
          activeRequests: 0,
          totalRequests: 0,
          totalFailures: 0,
          lastLatencyMs: null,
        })),
      );
      this.cursors.set(service, 0);
    });
  }

  private refreshHealth(instance: UpstreamInstance): boolean {
    if (instance.healthy) return true;
    if (instance.lastFailureAt !== null && this.now() - instance.lastFailureAt >= this.cooldownMs) {
      instance.healthy = true;
      instance.consecutiveFailures = 0;
      return true;
    }
    return false;
  }

  /** Chọn một instance cho `service` (có thể loại trừ các URL vừa thử thất bại trong cùng request). */
  selectTarget(service: ServiceId, excludeUrls?: ReadonlySet<string>): UpstreamInstance {
    const pool = this.pools.get(service);
    if (!pool || pool.length === 0) {
      throw new Error(`Không có upstream nào được cấu hình cho dịch vụ "${service}".`);
    }

    const cursor = this.cursors.get(service) ?? 0;
    const ordered: UpstreamInstance[] = [];
    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[(cursor + i) % pool.length];
      this.refreshHealth(candidate);
      if (!excludeUrls || !excludeUrls.has(candidate.url)) {
        ordered.push(candidate);
      }
    }

    const candidates = ordered.length > 0 ? ordered : pool;
    const healthyCandidates = candidates.filter((item) => item.healthy);
    const activePool = healthyCandidates.length > 0 ? healthyCandidates : candidates;

    // Ưu tiên instance có ít request đang chạy nhất trong thứ tự Round-Robin.
    let chosen = activePool[0];
    for (let i = 1; i < activePool.length; i += 1) {
      if (activePool[i].activeRequests < chosen.activeRequests) {
        chosen = activePool[i];
      }
    }

    this.cursors.set(service, (cursor + 1) % pool.length);
    return chosen;
  }

  markStart(service: ServiceId, url: string): void {
    const instance = this.find(service, url);
    if (!instance) return;
    instance.activeRequests += 1;
    instance.totalRequests += 1;
  }

  markSuccess(service: ServiceId, url: string, latencyMs?: number): void {
    const instance = this.find(service, url);
    if (!instance) return;
    instance.activeRequests = Math.max(0, instance.activeRequests - 1);
    instance.healthy = true;
    instance.consecutiveFailures = 0;
    instance.lastFailureAt = null;
    if (typeof latencyMs === 'number' && latencyMs >= 0) {
      instance.lastLatencyMs = Math.round(latencyMs);
    }
  }

  markFailure(service: ServiceId, url: string): void {
    const instance = this.find(service, url);
    if (!instance) return;
    instance.activeRequests = Math.max(0, instance.activeRequests - 1);
    instance.consecutiveFailures += 1;
    instance.totalFailures += 1;
    instance.lastFailureAt = this.now();
    if (instance.consecutiveFailures >= this.maxFailures) {
      instance.healthy = false;
    }
  }

  poolSize(service: ServiceId): number {
    return this.pools.get(service)?.length ?? 0;
  }

  getPool(service: ServiceId): UpstreamInstance[] {
    const pool = this.pools.get(service) ?? [];
    return pool.map((instance) => {
      this.refreshHealth(instance);
      return { ...instance };
    });
  }

  /** Cập nhật nóng danh sách upstream của một microservice khi đang chạy (dành cho Admin failover). */
  setPool(service: ServiceId, urls: string[]): UpstreamInstance[] {
    const cleaned = Array.from(
      new Set(
        urls
          .map((u) => (u ?? '').trim().replace(/\/+$/, '').replace(/\/api\/ai$/, '').replace(/\/api$/, ''))
          .filter((u) => /^https?:\/\/.+/i.test(u)),
      ),
    );
    if (cleaned.length === 0) {
      throw new Error(`Danh sách upstream cho dịch vụ "${service}" không hợp lệ.`);
    }
    this.pools.set(
      service,
      cleaned.map((url) => ({
        url,
        healthy: true,
        consecutiveFailures: 0,
        lastFailureAt: null,
        activeRequests: 0,
        totalRequests: 0,
        totalFailures: 0,
        lastLatencyMs: null,
      })),
    );
    this.cursors.set(service, 0);
    return this.getPool(service);
  }

  snapshot(): Record<ServiceId, UpstreamInstance[]> {
    return {
      lms: this.getPool('lms'),
      collab: this.getPool('collab'),
      analytics: this.getPool('analytics'),
      ai: this.getPool('ai'),
    };
  }

  private find(service: ServiceId, url: string): UpstreamInstance | undefined {
    return this.pools.get(service)?.find((item) => item.url === url);
  }
}
