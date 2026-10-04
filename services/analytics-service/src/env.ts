import path from 'path';
import dotenv from 'dotenv';

// Import đầu tiên trong index.ts: nạp .env trước khi các module khác đọc process.env.
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const config = {
  port: parseInt(process.env.ANALYTICS_PORT || '5003', 10),
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
  redisUrl: process.env.COLLAB_SYNC_REDIS_URL || process.env.REDIS_URL || 'redis://localhost:6379',
  /** Gom các sự kiện của cùng sinh viên × khóa trước khi tính lại chỉ số. */
  recomputeDelayMs: parseInt(process.env.ANALYTICS_RECOMPUTE_DELAY_MS || '3000', 10),
  /** Mỗi room giảng viên nhận tối đa 1 lần cập nhật KPI trong khoảng này. */
  courseKpiDelayMs: parseInt(process.env.ANALYTICS_KPI_DELAY_MS || '2000', 10),
  /** Giờ chạy job ban đêm (giờ địa phương), dạng HH:mm. */
  nightlyAt: process.env.ANALYTICS_NIGHTLY_AT || '00:30',
};
