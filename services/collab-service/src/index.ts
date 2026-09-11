import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { initSocketIO } from './socket';
import workspaceRoutes from './routes/workspace.routes';
import conversationRoutes from './routes/conversation.routes';
import uploadRoutes from './routes/upload.routes';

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

// REST Routes
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/upload', uploadRoutes);

// Initialize Socket.IO
const io = initSocketIO(server);

const PORT = parseInt(process.env.COLLAB_PORT || '5002', 10);

server.listen(PORT, () => {
  console.log(`🚀 [Collab Service] Realtime server listening on port ${PORT}`);
  console.log(`🌐 [Collab Service] Socket.IO mounted at ws://localhost:${PORT}`);
});

export { app, server, io };
