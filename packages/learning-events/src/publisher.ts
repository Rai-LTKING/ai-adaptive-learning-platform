import amqp, { ChannelModel, ConfirmChannel } from 'amqplib';
import {
  LEARNING_EVENTS_EXCHANGE,
  LearningEvent,
  LearningEventInput,
  EventSource,
  activityRoutingKey,
  buildLearningEvent,
  isMetricOnlyEvent,
} from './events';
import { assertLearningTopology } from './topology';

export type PublishOutcome = 'published' | 'fallback' | 'dropped';

export interface LearningEventPublisherOptions {
  url: string;
  source: EventSource;
  /**
   * Ghi sự kiện nghiệp vụ thẳng vào DB khi RabbitMQ không nhận được.
   * Consumer insert theo `event_id` nên không bị đếm trùng khi broker hoạt động lại.
   */
  fallback?: (event: LearningEvent) => Promise<void>;
  /** Thời gian chờ trước khi thử kết nối lại sau một lần thất bại. */
  reconnectDelayMs?: number;
  confirmTimeoutMs?: number;
  logPrefix?: string;
}

/**
 * Publisher dùng confirm channel: chỉ coi là đã gửi khi broker xác nhận đã nhận.
 * Không bao giờ throw ra ngoài — lỗi analytics không được làm hỏng nghiệp vụ LMS.
 */
export class LearningEventPublisher {
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private connecting: Promise<ConfirmChannel | null> | null = null;
  private lastFailureAt = 0;
  private warned = false;

  constructor(private readonly options: LearningEventPublisherOptions) {}

  private log(message: string) {
    console.warn(`${this.options.logPrefix ?? '[LearningEvents]'} ${message}`);
  }

  private async getChannel(): Promise<ConfirmChannel | null> {
    if (this.channel) return this.channel;
    if (this.connecting) return this.connecting;
    if (Date.now() - this.lastFailureAt < (this.options.reconnectDelayMs ?? 5000)) return null;

    this.connecting = (async () => {
      try {
        const connection = await amqp.connect(this.options.url);
        const channel = await connection.createConfirmChannel();
        await assertLearningTopology(channel);
        const reset = () => {
          this.connection = null;
          this.channel = null;
        };
        connection.on('error', (err: Error) => this.log(`RabbitMQ connection error: ${err.message}`));
        connection.on('close', reset);
        channel.on('close', reset);
        channel.on('error', (err: Error) => this.log(`RabbitMQ channel error: ${err.message}`));
        this.connection = connection;
        this.channel = channel;
        this.warned = false;
        return channel;
      } catch (err: any) {
        this.lastFailureAt = Date.now();
        if (!this.warned) {
          this.log(`RabbitMQ unavailable (${err.message}) — business events fall back to direct DB writes.`);
          this.warned = true;
        }
        return null;
      } finally {
        this.connecting = null;
      }
    })();
    return this.connecting;
  }

  private publishConfirmed(channel: ConfirmChannel, routingKey: string, payload: unknown, persistent: boolean): Promise<void> {
    const timeoutMs = this.options.confirmTimeoutMs ?? 3000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Publish confirm timeout')), timeoutMs);
      try {
        channel.publish(
          LEARNING_EVENTS_EXCHANGE,
          routingKey,
          Buffer.from(JSON.stringify(payload)),
          { contentType: 'application/json', persistent },
          (err) => {
            clearTimeout(timer);
            if (err) reject(err);
            else resolve();
          },
        );
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  /** Phát một sự kiện học tập. Trả về cách sự kiện được xử lý, không throw. */
  async publish(input: LearningEventInput): Promise<PublishOutcome> {
    let event: LearningEvent;
    try {
      event = buildLearningEvent(input, this.options.source);
    } catch (err: any) {
      this.log(`Invalid learning event ${input.event_type}: ${err.message}`);
      return 'dropped';
    }

    const metricOnly = isMetricOnlyEvent(event.event_type);
    const channel = await this.getChannel();
    if (channel) {
      try {
        await this.publishConfirmed(channel, activityRoutingKey(event), event, !metricOnly);
        return 'published';
      } catch (err: any) {
        this.log(`Publish ${event.event_type} failed: ${err.message}`);
        this.lastFailureAt = Date.now();
        this.channel = null;
      }
    }

    if (metricOnly || !this.options.fallback) return 'dropped';
    try {
      await this.options.fallback(event);
      return 'fallback';
    } catch (err: any) {
      this.log(`Fallback write for ${event.event_type} failed: ${err.message}`);
      return 'dropped';
    }
  }

  /** Phát sự kiện không thuộc nhóm học tập (ví dụ `content.material.created`). */
  async publishRaw(routingKey: string, payload: unknown): Promise<boolean> {
    const channel = await this.getChannel();
    if (!channel) return false;
    try {
      await this.publishConfirmed(channel, routingKey, payload, true);
      return true;
    } catch (err: any) {
      this.log(`Publish ${routingKey} failed: ${err.message}`);
      this.channel = null;
      return false;
    }
  }

  async close(): Promise<void> {
    try {
      await this.connection?.close();
    } catch {
      // ignore
    }
    this.connection = null;
    this.channel = null;
  }
}
