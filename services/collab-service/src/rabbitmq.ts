import amqp, { Channel, ChannelModel } from 'amqplib';

/**
 * Best-effort xAPI-style activity event publisher for the (not-yet-built)
 * Learning Analytics Service, per collabserviceplan.md §2: collaboration
 * events are published to a topic exchange (`learning.events`) instead of
 * writing directly to Postgres on the hot socket path.
 *
 * Same graceful-degrade philosophy as redis.ts: if RabbitMQ is unreachable,
 * we log once and no-op — publishing activity events must never block or
 * break the realtime socket flow it's attached to.
 */

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const EXCHANGE = 'learning.events';

let connection: ChannelModel | null = null;
let channel: Channel | null = null;
let connecting = false;

async function connect(): Promise<void> {
  if (connection || connecting) return;
  connecting = true;
  try {
    connection = await amqp.connect(RABBITMQ_URL);
    channel = await connection.createChannel();
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });

    connection.on('error', (err: any) => {
      console.warn('⚠️ [Collab Service] RabbitMQ connection error:', err.message);
    });
    connection.on('close', () => {
      console.warn('⚠️ [Collab Service] RabbitMQ connection closed.');
      connection = null;
      channel = null;
    });

    console.log('✅ [Collab Service] RabbitMQ connected — publishing to exchange "learning.events".');
  } catch (err: any) {
    console.warn('⚠️ [Collab Service] RabbitMQ unavailable — activity events will not be published:', err.message);
    connection = null;
    channel = null;
  } finally {
    connecting = false;
  }
}

// Attempt connection at startup, non-blocking.
connect().catch(() => {});

/**
 * Publish an xAPI-shaped activity event. Never throws — failures are logged
 * and swallowed so they can't disrupt the socket handler that triggered them.
 */
export async function publishActivityEvent(routingKey: string, payload: Record<string, any>): Promise<void> {
  if (!channel) {
    // Try to (re)connect lazily; if it's still down this is a no-op for this event.
    await connect();
    if (!channel) return;
  }

  try {
    channel.publish(
      EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify({ ...payload, timestamp: new Date().toISOString() })),
      { contentType: 'application/json', persistent: false }
    );
  } catch (err: any) {
    console.warn('⚠️ [Collab Service] Failed to publish activity event:', err.message);
  }
}
