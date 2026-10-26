import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { initSocketIO } from './socket';
import workspaceRoutes from './routes/workspace.routes';
import conversationRoutes from './routes/conversation.routes';
import uploadRoutes from './routes/upload.routes';
import { queryStats } from './prisma';
import { jsonResponse } from './middlewares/json-response';

dotenv.config();

const app = express();
const server = http.createServer(app);

// CORS configuration
app.use(
  cors({
    origin: '*',
    credentials: true,
  })
);

app.use(jsonResponse());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health check
app.get('/health', (req, res) => {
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
app.use('/api/upload', uploadRoutes);

const PORT = parseInt(process.env.COLLAB_PORT || '5002', 10);

server.listen(PORT, () => {
  console.log(`🚀 [Collab Service] Realtime server listening on port ${PORT}`);
  console.log(`🌐 [Collab Service] Socket.IO mounted at ws://localhost:${PORT}`);
});

export { app, server, io };
