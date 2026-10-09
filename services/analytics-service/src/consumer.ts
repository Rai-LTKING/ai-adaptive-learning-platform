import amqp, { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import {
  ANALYTICS_ACTIVITY_QUEUE,
  LearningEvent,
  assertLearningTopology,
  isMetricOnlyEvent,
  learningEventSchema,
} from '@khoaluanlms/learning-events';
import { config } from './env';
import { prisma } from './prisma';
import { setLastSeen } from './redis';
import { applyDailyIncrements, collectDailyIncrements, persistActivity } from './store/activity';
import { pushActivityFeed, scheduleCourseKpi, scheduleStudentRecompute } from './realtime';
import { scheduleRiskRecompute } from './risk';

const BATCH_SIZE = 100;
const BATCH_WAIT_MS = 1000;
const PREFETCH = 200;
const RECONNECT_MS = 5000;

/** Sự kiện làm đổi chỉ số dù không cộng vào thống kê ngày (điểm, ghi danh). */
const METRIC_CHANGING_EVENTS = new Set(['QUIZ_GRADED', 'ASSIGNMENT_GRADED', 'GRADE_RECORDED', 'COURSE_ENROLL', 'COURSE_DROP']);
/** Điểm mới làm thay đổi nguy cơ trượt môn: tính lại nguy cơ (đã debounce theo khóa). */
const RISK_CHANGING_EVENTS = new Set(['QUIZ_GRADED', 'ASSIGNMENT_GRADED', 'GRADE_RECORDED']);

interface Pending { message: ConsumeMessage; event: LearningEvent | null }

let connection: ChannelModel | null = null;
let channel: Channel | null = null;
let buffer: Pending[] = [];
let flushTimer: NodeJS.Timeout | null = null;
let flushing: Promise<void> = Promise.resolve();
let stopping = false;

function parse(message: ConsumeMessage): LearningEvent | null {
  try {
    const result = learningEventSchema.safeParse(JSON.parse(message.content.toString()));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

async function databaseReachable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

async function processBatch(batch: Pending[], ch: Channel): Promise<void> {
  const invalid = batch.filter((item) => !item.event);
  for (const item of invalid) ch.nack(item.message, false, false); // -> DLQ

  const valid = batch.filter((item): item is { message: ConsumeMessage; event: LearningEvent } => Boolean(item.event));
  if (valid.length === 0) return;
  const events = valid.map((item) => item.event);

  const { inserted, failed } = await persistActivity(events);
  const persistableCount = events.filter((event) => !isMetricOnlyEvent(event.event_type)).length;
  if (persistableCount > 0 && failed.length === persistableCount && !(await databaseReachable())) {
    // DB đang lỗi: trả cả lô về queue để xử lý lại sau, không đẩy vào DLQ.
    for (const item of valid) ch.nack(item.message, false, true);
    await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
    return;
  }
  const failedIds = new Set(failed.map((event) => event.event_id));
  const accepted = events.filter((event) => !failedIds.has(event.event_id));

  await applyDailyIncrements(await collectDailyIncrements(accepted, inserted));

  const lastSeen = new Map<string, Date>();
  for (const event of accepted) {
    if (event.actor_role !== 'STUDENT' || !event.course_id) continue;
    const key = `${event.user_id}|${event.course_id}`;
    const at = new Date(event.occurred_at);
    if (!lastSeen.has(key) || at > lastSeen.get(key)!) lastSeen.set(key, at);
    if (isMetricOnlyEvent(event.event_type) || inserted.has(event.event_id) || METRIC_CHANGING_EVENTS.has(event.event_type)) {
      scheduleStudentRecompute(event.user_id, event.course_id);
    }
    if (inserted.has(event.event_id) && RISK_CHANGING_EVENTS.has(event.event_type)) scheduleRiskRecompute(event.course_id, event.user_id);
  }
  for (const [key, at] of lastSeen) {
    const [userId, courseId] = key.split('|');
    await setLastSeen(userId, courseId, at);
  }
  for (const event of accepted) {
    if (event.course_id && (event.event_type === 'COURSE_ENROLL' || event.event_type === 'COURSE_DROP')) scheduleCourseKpi(event.course_id);
  }
  await pushActivityFeed(accepted.filter((event) => inserted.has(event.event_id)));

  for (const item of valid) {
    if (failedIds.has(item.event.event_id)) ch.nack(item.message, false, false);
    else ch.ack(item.message);
  }
}

function flush(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  const batch = buffer;
  buffer = [];
  const ch = channel;
  if (batch.length === 0 || !ch) return flushing;
  flushing = flushing.then(() => processBatch(batch, ch)).catch((error) => {
    console.error('❌ [Analytics] Batch processing failed, requeueing:', error.message);
    for (const item of batch) {
      try { ch.nack(item.message, false, true); } catch { /* channel closed: broker requeues */ }
    }
  });
  return flushing;
}

function onMessage(message: ConsumeMessage | null) {
  if (!message) return;
  buffer.push({ message, event: parse(message) });
  if (buffer.length >= BATCH_SIZE) void flush();
  else if (!flushTimer) flushTimer = setTimeout(() => void flush(), BATCH_WAIT_MS);
}

export async function startConsumer(): Promise<void> {
  try {
    connection = await amqp.connect(config.rabbitmqUrl);
    channel = await connection.createChannel();
    await assertLearningTopology(channel);
    await channel.prefetch(PREFETCH);
    await channel.consume(ANALYTICS_ACTIVITY_QUEUE, onMessage, { noAck: false });

    const reconnect = () => {
      if (stopping) return;
      connection = null;
      channel = null;
      buffer = [];
      setTimeout(() => void startConsumer(), RECONNECT_MS);
    };
    connection.on('close', () => {
      console.warn('⚠️ [Analytics] RabbitMQ connection closed — reconnecting...');
      reconnect();
    });
    connection.on('error', (err: Error) => console.warn('⚠️ [Analytics] RabbitMQ error:', err.message));
    console.log(`✅ [Analytics] Consuming "${ANALYTICS_ACTIVITY_QUEUE}" from RabbitMQ.`);
  } catch (error: any) {
    console.warn(`⚠️ [Analytics] RabbitMQ unavailable (${error.message}) — retrying in ${RECONNECT_MS / 1000}s.`);
    setTimeout(() => void startConsumer(), RECONNECT_MS);
  }
}

export async function stopConsumer(): Promise<void> {
  stopping = true;
  await flush();
  try { await connection?.close(); } catch { /* ignore */ }
}
