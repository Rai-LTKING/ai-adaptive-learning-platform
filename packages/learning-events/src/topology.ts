import type { Channel } from 'amqplib';
import {
  ANALYTICS_ACTIVITY_DLQ,
  ANALYTICS_ACTIVITY_QUEUE,
  ANALYTICS_DEAD_LETTER_EXCHANGE,
  LEARNING_EVENTS_EXCHANGE,
} from './events';
import { AI_ADAPTIVE_QUEUE, AI_ADAPTIVE_ROUTING_KEYS, AI_INGEST_QUEUE } from './content-events';

/** Tham số queue phải giống hệt nhau ở mọi nơi khai báo, nếu không RabbitMQ trả PRECONDITION_FAILED. */
export const ANALYTICS_ACTIVITY_QUEUE_ARGS = { 'x-dead-letter-exchange': ANALYTICS_DEAD_LETTER_EXCHANGE } as const;

/**
 * Khai báo exchange, queue và binding dùng chung (idempotent).
 * Publisher cũng gọi hàm này để sự kiện nằm chờ trong queue bền vững ngay cả khi
 * analytics-service / ai-service chưa chạy — topic exchange sẽ bỏ sự kiện nếu chưa có queue nào được bind.
 */
export async function assertLearningTopology(channel: Channel): Promise<void> {
  await channel.assertExchange(LEARNING_EVENTS_EXCHANGE, 'topic', { durable: true });

  await channel.assertExchange(ANALYTICS_DEAD_LETTER_EXCHANGE, 'fanout', { durable: true });
  await channel.assertQueue(ANALYTICS_ACTIVITY_DLQ, { durable: true });
  await channel.bindQueue(ANALYTICS_ACTIVITY_DLQ, ANALYTICS_DEAD_LETTER_EXCHANGE, '');

  await channel.assertQueue(ANALYTICS_ACTIVITY_QUEUE, { durable: true, arguments: { ...ANALYTICS_ACTIVITY_QUEUE_ARGS } });
  await channel.bindQueue(ANALYTICS_ACTIVITY_QUEUE, LEARNING_EVENTS_EXCHANGE, 'activity.#');

  await channel.assertQueue(AI_INGEST_QUEUE, { durable: true });
  await channel.bindQueue(AI_INGEST_QUEUE, LEARNING_EVENTS_EXCHANGE, 'content.#');

  await channel.assertQueue(AI_ADAPTIVE_QUEUE, { durable: true });
  for (const key of AI_ADAPTIVE_ROUTING_KEYS) await channel.bindQueue(AI_ADAPTIVE_QUEUE, LEARNING_EVENTS_EXCHANGE, key);
}
