import {
  ActorRole,
  ContentEventKey,
  LearningEventInput,
  LearningEventPublisher,
  toActivityLogRow,
} from '@khoaluanlms/learning-events';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { getRedisClient, isRedisConnected } from './redis.service';

/**
 * Phát sự kiện học tập của lms-api lên RabbitMQ (exchange `learning.events`).
 * analytics-service consume và ghi Activity_Logs theo lô. Khi RabbitMQ lỗi, sự kiện
 * nghiệp vụ được ghi thẳng vào Activity_Logs (cùng event_id, không bị đếm trùng).
 */
let publisher: LearningEventPublisher | null = null;

function getPublisher(): LearningEventPublisher {
  if (!publisher) {
    publisher = new LearningEventPublisher({
      url: process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
      source: 'lms-api',
      logPrefix: '⚠️ [LearningEvents]',
      fallback: async (event) => {
        const row = toActivityLogRow(event);
        await prisma.activity_Logs.createMany({
          data: [{ ...row, metadata: row.metadata as Prisma.InputJsonValue }],
          skipDuplicates: true,
        });
      },
    });
  }
  return publisher;
}

export type TrackEventInput = Omit<LearningEventInput, 'actor_role'> & { actor_role: string };

/**
 * Ghi nhận một sự kiện học tập. Không bao giờ throw; gọi kiểu `void trackEvent(...)`
 * để không làm chậm response của nghiệp vụ chính.
 */
export async function trackEvent(input: TrackEventInput): Promise<void> {
  await getPublisher().publish({ ...input, actor_role: input.actor_role as ActorRole });
}

/** Phát sự kiện thay đổi nội dung khóa học (ai-service dùng để cập nhật Qdrant). */
export async function publishContentEvent(key: ContentEventKey, payload: Record<string, unknown>): Promise<void> {
  await getPublisher().publishRaw(key, { ...payload, occurred_at: new Date().toISOString() });
}

/**
 * Chống trùng sự kiện xem (F5, mở lại trang): trả về true nếu đây là lần đầu trong
 * cửa sổ `ttlSeconds`. Redis lỗi thì vẫn ghi nhận (thà dư còn hơn mất).
 */
export async function isFirstWithin(key: string, ttlSeconds: number): Promise<boolean> {
  const redis = getRedisClient();
  if (!redis || !isRedisConnected()) return true;
  try {
    return (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  } catch {
    return true;
  }
}

/** Đóng kết nối RabbitMQ (tắt service / kết thúc test). */
export async function closeLearningEvents(): Promise<void> {
  await publisher?.close();
  publisher = null;
}
