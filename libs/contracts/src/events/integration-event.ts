// Fields that every event has.
export interface IntegrationEvent {
  // Used by consumers to ignore duplicated messages.
  eventId: string;
  // ISO-8601 date
  occurredAt: string;
}
