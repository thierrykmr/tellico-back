import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Kafka, Producer } from 'kafkajs';

export interface KafkaPublishMessage {
  topic: string;
  key: string;
  value: string;
  headers?: Record<string, string>;
}

@Injectable()
export class KafkaProducerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaProducerService.name);
  private producer: Producer | null = null;
  private readonly enabled = process.env.KAFKA_ENABLED === 'true';

  async onModuleInit(): Promise<void> {
    if (!this.enabled) {
      this.logger.log('Kafka producer disabled (KAFKA_ENABLED !== true)');
      return;
    }

    const brokers = (process.env.KAFKA_BROKERS || 'localhost:9092')
      .split(',')
      .map((b) => b.trim());
    const clientId = process.env.KAFKA_CLIENT_ID || 'tellico-core';

    const kafka = new Kafka({ clientId, brokers });
    this.producer = kafka.producer({
      allowAutoTopicCreation: true,
      idempotent: true,
    });

    // Catch connection errors at startup so the relay can retry cleanly
    try {
      await this.producer.connect();
      this.logger.log(`Kafka producer connected to ${brokers.join(', ')}`);
    } catch (error) {
      this.logger.error(
        'Failed to connect Kafka producer on startup',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.producer) {
      return;
    }
    // Gracefully disconnect Kafka producer during application shutdown
    try {
      await this.producer.disconnect();
    } catch (error) {
      this.logger.warn(
        `Error disconnecting Kafka producer: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async publish(message: KafkaPublishMessage): Promise<void> {
    if (!this.producer) {
      throw new Error('Kafka producer is not initialized');
    }

    await this.producer.send({
      topic: message.topic,
      messages: [
        {
          key: message.key,
          value: message.value,
          headers: message.headers,
        },
      ],
    });
  }
}
