import { config } from './env';
import express, { NextFunction, Request, Response } from 'express';
import { prisma, queryStats } from './prisma';
import { connectRedis } from './redis';
import { startConsumer, stopConsumer } from './consumer';
import { bootstrap, scheduleNightly } from './jobs/nightly';
import analyticsRoutes from './routes/analytics.routes';
import { jsonResponse } from './middlewares/json-response';
import { securityMiddleware } from './middlewares/security';
import { describeServerError } from './middlewares/server-error';

const app = express();
app.disable('x-powered-by');
app.use(securityMiddleware());
app.use(jsonResponse());
app.use(express.json({ limit: '1mb' }));

app.get(['/health', '/api/analytics/health'], async (_req: Request, res: Response) => {
  let database = 'ok';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'unavailable';
  }
  res.json({ status: database === 'ok' ? 'ok' : 'degraded', service: 'analytics-service', database, timestamp: new Date().toISOString() });
});

// Chỉ khi QUERY_STATS=1 (script đo hiệu năng): số câu SQL đã chạy kể từ khi khởi động.
if (queryStats.enabled) {
  app.get('/__debug/query-count', (_req, res) => {
    res.json({ count: queryStats.count });
  });
}

app.use('/api/analytics', analyticsRoutes);

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const { status, body } = describeServerError(err);
  if (status >= 500) console.error('Unhandled analytics error:', req.method, req.originalUrl, err);
  res.status(status).json(body);
});

const server = app.listen(config.port, async () => {
  console.log(`📊 [Analytics Service] listening on http://localhost:${config.port}`);
  await connectRedis();
  await bootstrap();
  await startConsumer();
  scheduleNightly();
});

async function shutdown() {
  server.close();
  await stopConsumer();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export { app };
