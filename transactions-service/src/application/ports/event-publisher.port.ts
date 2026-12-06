export const EVENT_PUBLISHER = Symbol('EVENT_PUBLISHER');

export interface OutboxMessage {
  topic: string;
  messageKey: string;
  payload: Record<string, unknown>;
}

export interface EventPublisherPort {
  publish(message: OutboxMessage): Promise<void>;
}
