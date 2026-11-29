import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import { initSocketIO } from './socket';
import workspaceRoutes from './routes/workspace.routes';
import conversationRoutes from './routes/conversation.routes';
import uploadRoutes from './routes/upload.routes';
import pushRoutes from './routes/push.routes';
import { ensurePushTable } from './services/push.service';
import { queryStats } from './prisma';
import { jsonResponse } from './middlewares/json-response';
import { securityMiddleware } from './middlewares/security';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Header bảo mật + CORS theo CORS_ORIGINS (mặc định: localhost và mạng nội bộ).
app.disable('x-powered-by');
app.use(securityMiddleware());

app.use(jsonResponse());
// Ghi chú nhóm (Live Docs) có thể dài; còn lại 1MB là đủ (tệp đi qua /api/upload dạng multipart).
app.use('/api/workspaces', express.json({ limit: '5mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Health check (hỗ trợ cả đường dẫn trực tiếp và qua API Gateway)
app.get(['/health', '/api/collab/health'], (req, res) => {
  res.json({
    status: 'ok',
    service: 'collab-service',
    timestamp: new Date().toISOString(),
  });
});

// Chỉ khi QUERY_STATS=1 (script đo hiệu năng): số câu SQL đã chạy kể từ khi khởi động.
if (queryStats.enabled) {
  app.get('/__debug/query-count', (_req, res) => {
    res.json({ count: queryStats.count });
  });
}

// Initialize Socket.IO before mounting REST routes so routes can emit realtime events
const io = initSocketIO(server);
app.set('io', io);

// REST Routes
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/conversations', conversationRoutes);
app.use(['/api/upload', '/api/collab/upload'], uploadRoutes);
// Qua gateway: /api/collab/push-tokens → /api/push-tokens.
app.use('/api/push-tokens', pushRoutes);

const PORT = parseInt(process.env.COLLAB_PORT || process.env.PORT || '5002', 10);

server.listen(PORT, () => {
  console.log(`🚀 [Collab Service] Realtime server listening on port ${PORT}`);
  void ensurePushTable();
  console.log(`🌐 [Collab Service] Socket.IO mounted at ws://localhost:${PORT}`);
});

export { app, server, io };
