import path from 'path';
import dotenv from 'dotenv';

// Import đầu tiên trong index.ts: nạp .env trước khi các module khác đọc process.env.
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const config = {
  port: parseInt(process.env.ANALYTICS_PORT || process.env.PORT || '5003', 10),
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  redisUrl: process.env.COLLAB_SYNC_REDIS_URL || process.env.REDIS_URL || 'redis://localhost:6379',
  /** Gom các sự kiện của cùng sinh viên × khóa trước khi tính lại chỉ số. */
  recomputeDelayMs: parseInt(process.env.ANALYTICS_RECOMPUTE_DELAY_MS || '3000', 10),
  /** Mỗi room giảng viên nhận tối đa 1 lần cập nhật KPI trong khoảng này. */
  courseKpiDelayMs: parseInt(process.env.ANALYTICS_KPI_DELAY_MS || '2000', 10),
  /** Giờ chạy job ban đêm (giờ địa phương), dạng HH:mm. */
  nightlyAt: process.env.ANALYTICS_NIGHTLY_AT || '00:30',
  /** ai-service tính nguy cơ (gọi nội bộ bằng X-Internal-Token). IPv4 vì uvicorn chỉ nghe 127.0.0.1. */
  aiServiceUrl: (process.env.AI_SERVICE_INTERNAL_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
  internalToken: process.env.INTERNAL_SERVICE_TOKEN || '',
  /** Gom các lần chấm điểm của một khóa rồi mới tính lại nguy cơ (giảng viên thường chấm cả loạt). */
  riskDebounceMs: parseInt(process.env.ANALYTICS_RISK_DEBOUNCE_MS || '600000', 10),
};
