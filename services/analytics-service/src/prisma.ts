import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var prismaGlobalAnalytics: PrismaClient | undefined;
}

/**
 * Đếm số câu SQL đã chạy (chỉ khi QUERY_STATS=1, dùng cho script đo hiệu năng scripts/perf-*.mjs).
 * Đọc qua GET /__debug/query-count; tắt mặc định nên không ảnh hưởng chạy thật.
 */
export const queryStats = { enabled: process.env.QUERY_STATS === '1', count: 0 };

export const prisma =
  globalThis.prismaGlobalAnalytics ??
  (queryStats.enabled ? new PrismaClient({ log: [{ emit: 'event', level: 'query' }] }) : new PrismaClient());

if (queryStats.enabled) {
  (prisma as unknown as { $on: (event: 'query', cb: () => void) => void }).$on('query', () => {
    queryStats.count += 1;
  });
}

if (process.env.NODE_ENV !== 'production') {
  globalThis.prismaGlobalAnalytics = prisma;
}
