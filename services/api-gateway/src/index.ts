import { createGatewayServer } from './app';

const { server, config, connectRedis, closeRedis } = createGatewayServer();

server.listen(config.port, async () => {
  await connectRedis();
  console.log(`
🌐 [API Gateway] Listening at: http://localhost:${config.port}
⚖️  [Load Balancer]
   ├─ LMS Service       → ${config.upstreams.lms.join(', ')}
   ├─ Collab Service    → ${config.upstreams.collab.join(', ')} (REST + WebSocket)
   ├─ Analytics Service → ${config.upstreams.analytics.join(', ')}
   └─ AI Service        → ${config.upstreams.ai.join(', ')} (REST + SSE)
🛡️  [Rate Limiter] ${config.rateLimit.enabled ? `Enabled (${config.rateLimit.maxGeneral} req/${config.rateLimit.windowSeconds}s)` : 'Bypassed (test/perf mode)'}
❤️  [Health Check] http://localhost:${config.port}/health | http://localhost:${config.port}/api/health/services
  `);
});

async function shutdown() {
  server.close();
  await closeRedis();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

